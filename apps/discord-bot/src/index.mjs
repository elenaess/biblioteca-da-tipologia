import {charges} from './charges.mjs';
import {choose,syncFilter} from './filter.mjs';
import {reorder} from './reorder.mjs';
import {Client,GatewayIntentBits,Events,SlashCommandBuilder,PermissionFlagsBits,MessageFlags,AttachmentBuilder,ChannelType,ContextMenuCommandBuilder,ApplicationCommandType} from 'discord.js';
import {createCatalog} from './catalog.mjs';
import {formatReading} from './formatter.mjs';
import {Publisher,sendOptions} from './publisher.mjs';
import {planReading,describePlan,organizeGuild} from './organizer.mjs';
import {EDIT_COMMAND,parseMessageId,checkEditable,editModal,applyEdit} from './editor.mjs';
import {fixPublishedQuotes} from './quotes.mjs';
import {captureModel,saveModel,loadModel,compareModel} from './model.mjs';
import {gzipSync} from 'node:zlib';
import {readOwnership,planCleanup,digestPlan,describeCleanup,executeCleanup} from './cleanup.mjs';
let organizing=false,fixingQuotes=false,capturingModel=false,cleaning=false;
const cleanupPreviews=new Map();
const {DISCORD_TOKEN,DISCORD_GUILD_ID,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}=process.env;
if(!DISCORD_TOKEN||!DISCORD_GUILD_ID||!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)throw new Error('Preencha o arquivo .env conforme .env.example.');
const allow=new Set((process.env.DISCORD_CHANNEL_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
const catalog=createCatalog(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
const client=new Client({intents:[GatewayIntentBits.Guilds],allowedMentions:{parse:[]}});
const publisher=new Publisher(client,process.env.BOT_DATA_DIR||'./data');
await publisher.load();
const cmd=(name,description)=>new SlashCommandBuilder().setName(name).setDescription(description).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
const bookOption=c=>c.addStringOption(o=>o.setName('livro').setDescription('Selecione um livro da Biblioteca').setRequired(true).setAutocomplete(true));
const chapterOption=c=>c.addStringOption(o=>o.setName('capitulo').setDescription('Capítulo; vazio publica todo o livro').setAutocomplete(true));
const commands=[
  cmd('charges','Enviar apenas as imagens no fim dos canais de piadas e charges')
    .addStringOption(o=>o.setName('livro').setDescription('Vazio inclui todos os eneatipos organizados').setAutocomplete(true))
    .addBooleanOption(o=>o.setName('confirmar').setDescription('Enviar as imagens pendentes. Sem confirmação, apenas prévia')),
  cmd('reorganizar','Padronizar os tipos e mover Dramatis para o fim').addBooleanOption(o=>o.setName('confirmar').setDescription('Confirma a prévia, inclusive a exclusão dos canais excedentes')),
  cmd('filtro','Publicar o painel E1–E9 e configurar a visibilidade das leituras'),
  new ContextMenuCommandBuilder().setName(EDIT_COMMAND).setType(ApplicationCommandType.Message).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  cmd('editar','Editar uma mensagem publicada sem reenviar').addStringOption(o=>o.setName('mensagem').setDescription('ID ou link da mensagem neste canal').setRequired(true)),
  cmd('biblioteca','Listar leituras rápidas disponíveis'),
  bookOption(cmd('buscar','Listar capítulos de um livro')),
  chapterOption(bookOption(cmd('visualizar','Gerar prévia privada da publicação'))),
  chapterOption(bookOption(cmd('publicar','Publicar uma leitura no canal atual'))).addBooleanOption(o=>o.setName('confirmar').setDescription('Confirmo o envio e tenho autorização para distribuir o texto').setRequired(false)),
  bookOption(cmd('organizar','Criar categorias e canais temáticos a partir do índice do livro')).addBooleanOption(o=>o.setName('confirmar').setDescription('Confirmo a criação dos canais e a distribuição autorizada')).addBooleanOption(o=>o.setName('publicar').setDescription('Enviar textos nos canais (padrão: sim)')),
  bookOption(cmd('corrigir-citacoes','Unir citações e assinaturas nas mensagens já publicadas')).addBooleanOption(o=>o.setName('confirmar').setDescription('Aplicar a correção sem republicar; vazio apenas verifica')),
  bookOption(cmd('corrigir-formatacao','Corrigir citações, traços, listas e títulos nas mensagens existentes')).addBooleanOption(o=>o.setName('confirmar').setDescription('Aplicar sem republicar; vazio apenas verifica')),
  bookOption(cmd('salvar-modelo','Salvar o modelo editorial atual de um livro')).addStringOption(o=>o.setName('preferencias').setDescription('Regras adicionais de formatação e organização').setMaxLength(2000)),
  bookOption(cmd('verificar-modelo','Exportar comparação entre mensagens originais, atuais e modelo salvo')),
  bookOption(cmd('apagar-livro','Apagar somente os canais e categorias do livro escolhido')).addBooleanOption(o=>o.setName('confirmar').setDescription('Confirma exclusão irreversível dos canais listados na prévia')),
  cmd('limpar-biblioteca','Apagar canais e categorias criados pelo bot, após prévia').addBooleanOption(o=>o.setName('confirmar').setDescription('Confirma exclusão irreversível dos canais listados na prévia')),
  cmd('status','Consultar o estado da publicação neste canal'),
  cmd('pausar','Pausar a publicação'),
  cmd('retomar','Retomar uma publicação pausada'),
  cmd('sincronizar','Verificar se a leitura publicada tem nova revisão'),
  cmd('desfazer','Apagar apenas as mensagens registradas desta publicação').addBooleanOption(o=>o.setName('confirmar').setDescription('Confirmar a remoção').setRequired(true)),
  cmd('resolver','Resolver envio incerto após falha ou reinício').addStringOption(o=>o.setName('resultado').setDescription('Confira o canal antes de escolher').setRequired(true).addChoices({name:'Mensagem não enviada',value:'nao'},{name:'Mensagem enviada',value:'enviada'})).addStringOption(o=>o.setName('mensagem').setDescription('ID da mensagem, se foi enviada'))
];
const isAuthorized=i=>i.guildId===DISCORD_GUILD_ID&&i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
const ephemeral={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const normalized=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const choices=(list,q)=>list.filter(x=>normalized(x.name).includes(normalized(q))).slice(0,25).map(x=>({name:x.name.slice(0,100),value:x.value}));
const file=(name,text)=>new AttachmentBuilder(Buffer.from(text,'utf8'),{name});
function status(job){return job?job.title+'\nEstado: '+job.status+'\nMensagens: '+job.ids.length+'/'+job.messages.length+(job.pending?'\nHá um envio incerto.':''):'Não há publicação registrada neste canal.';}
async function reading(i){
  const entry=await catalog.book(i.options.getString('livro',true));
  const chapter=i.options.getString('capitulo');
  let chapters=await catalog.chapters(entry,true);
  if(chapter)chapters=chapters.filter(c=>c.id===chapter);
  if(!chapters.length||!chapters.some(c=>c.plain_text?.trim()||c.html?.trim()))throw new Error('Nenhum capítulo disponível.');
  return {entry,chapter,messages:formatReading(entry,chapters)};
}
async function launch(i,id){
  await i.editReply('Envio iniciado. Use /status, /pausar ou /retomar neste canal.');
  publisher.start(id,async msg=>{await i.followUp({content:msg,...ephemeral}).catch(()=>{});}).catch(async e=>{
    console.error('Publicação interrompida:',e.message);
    await i.followUp({content:'Envio interrompido. Consulte /status. '+String(e.message).slice(0,500),...ephemeral}).catch(()=>{});
  });
}
client.once(Events.ClientReady,async c=>{
  try{const guild=await c.guilds.fetch(DISCORD_GUILD_ID);await guild.commands.set(commands.map(x=>x.toJSON()));console.log('Biblioteca conectada: '+c.user.tag);}
  catch(e){console.error('Falha ao registrar comandos:',e.message);process.exitCode=1;client.destroy();}
});
client.on(Events.InteractionCreate,async i=>{
  if(i.guildId===DISCORD_GUILD_ID&&(i.isButton()||i.isStringSelectMenu())&&/^leituras:(abrir|salvar|todos|limpar)$/.test(i.customId)){
    try{await choose(i,publisher);}
    catch(e){
      console.error('Filtro:',e.message);
      const msg={content:'Não foi possível concluir a seleção. Abra o painel novamente ou avise a administração.',...ephemeral};
      if(i.deferred||i.replied)await i.followUp(msg).catch(()=>{});else await i.reply(msg).catch(()=>{});
    }
    return;
  }
  if(i.isAutocomplete()){
    try{
      if(!isAuthorized(i)){await i.respond([]);return;}
      const focus=i.options.getFocused(true);
      if(focus.name==='livro'){
        const list=await catalog.books();await i.respond(choices(list.map(b=>({name:b.title,value:b.id})),focus.value));
      }else{
        const entry=await catalog.book(i.options.getString('livro',true));const list=await catalog.chapters(entry);
        await i.respond(choices(list.filter(c=>!c.error&&c.id.length<=100).map(c=>({name:(c.order+1)+'. '+c.title,value:c.id})),focus.value));
      }
    }catch{await i.respond([]).catch(()=>{});}
    return;
  }
  if((i.isMessageContextMenuCommand()&&i.commandName===EDIT_COMMAND)||(i.isChatInputCommand()&&i.commandName==='editar')||(i.isModalSubmit()&&i.customId.startsWith('biblioteca-editar:'))){
    try{
      if(!isAuthorized(i))throw new Error('Comando restrito à administração do servidor configurado.');
      if(cleaning)throw new Error('Limpeza em andamento.');
      if(!i.channel||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(i.channel.type)||(allow.size&&!allow.has(i.channelId)))throw new Error('Use um canal de texto autorizado.');
      if(i.isModalSubmit()){
        await i.deferReply(ephemeral);
        const [,messageId,expected]=i.customId.split(':');
        const changed=await applyEdit({publisher,channelId:i.channelId,messageId,expected,text:i.fields.getTextInputValue('texto'),botId:client.user.id,editorId:i.user.id});
        await i.editReply(changed?'Mensagem editada no lugar. Nenhuma mensagem foi republicada.':'Nenhuma alteração necessária.');
      }else{
        const message=i.isMessageContextMenuCommand()?i.targetMessage:await i.channel.messages.fetch({message:parseMessageId(i.options.getString('mensagem',true),i.guildId,i.channelId),force:true});
        checkEditable(publisher,i.channelId,message,client.user.id);
        await i.showModal(editModal(message));
      }
    }catch(e){
      const content=String(e.message||'Erro ao editar.').slice(0,900);
      if(i.deferred||i.replied)await i.editReply({content,allowedMentions:{parse:[]}}).catch(()=>{});
      else await i.reply({content,...ephemeral}).catch(()=>{});
    }
    return;
  }
  if(!i.isChatInputCommand())return;
  if(!isAuthorized(i)){await i.reply({content:'Comando restrito à administração do servidor configurado.',...ephemeral});return;}
  try{
    await i.deferReply(ephemeral);
    const name=i.commandName,id=i.channelId;
    if(cleaning)throw new Error('Limpeza em andamento.');
    if(name==='charges'){
      if(organizing||fixingQuotes||capturingModel||publisher.running.size)throw new Error('Aguarde a operação atual terminar.');
      cleaning=true;
      try{return await charges(i,catalog,publisher,allow,file);}
      finally{cleaning=false;}
    }
    if(name==='filtro'||name==='reorganizar'){
      if(!i.memberPermissions.has(PermissionFlagsBits.ManageChannels))throw new Error('Você precisa de Gerenciar canais.');
      if(allow.size&&!allow.has(id))throw new Error('Use um canal autorizado.');
      if(organizing||fixingQuotes||capturingModel||publisher.running.size)throw new Error('Aguarde a operação atual terminar.');
      cleaning=true;
      try{
        if(name==='reorganizar')return await reorder(i,publisher,catalog,file);
        if(!i.memberPermissions.has(PermissionFlagsBits.ManageRoles))throw new Error('Você precisa de Gerenciar cargos.');
        if(![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(i.channel?.type)||!i.channel.permissionsFor(i.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel))throw new Error('Use um canal de texto visível para todos.');
        await i.editReply('Configurando os cargos e os canais de leitura…');
        const result=await syncFilter(i.guild,publisher,i.channel);
        return await i.editReply({content:'Painel publicado. Canais analisados: '+result.count+'. Avisos: '+result.warnings.length+'.',files:result.warnings.length?[file('permissoes.txt',result.warnings.join('\n'))]:[]});
      }finally{cleaning=false;}
    }
    if(name==='limpar-biblioteca'||name==='apagar-livro'){
      if(!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels))throw new Error('Você precisa de Gerenciar canais.');
      if(organizing||fixingQuotes||capturingModel||publisher.running.size)throw new Error('Há uma operação em andamento. Conclua ou pause primeiro.');
      cleaning=true;
      try{
        const entries=await readOwnership(publisher);
        const all=await i.guild.channels.fetch();
        const books=await catalog.books();
        const bookId=name==='apagar-livro'?i.options.getString('livro',true):null;
        const selected=bookId?books.find(b=>b.id===bookId):null;
        if(bookId&&!selected)throw new Error('Selecione um livro disponível na Biblioteca.');
        const label=selected?selected.title:'Biblioteca inteira';
        const command='/'+name+(selected?' livro: '+selected.title:'');
        const plan=planCleanup({all,entries,jobs:publisher.jobs,guildId:i.guildId,books,allowed:allow,bookId});
        const key=i.guildId+':'+i.user.id+':'+name+':'+(bookId||'*');
        const hash=digestPlan(plan);
        if(!plan.channels.length&&!plan.categories.length){await i.editReply('Nenhuma estrutura identificada para excluir.');return;}
        if(!i.options.getBoolean('confirmar')){
          cleanupPreviews.set(key,{hash,expires:Date.now()+10*60*1000});
          await i.editReply({content:'Prévia — '+label+': '+plan.channels.length+' canais e '+plan.categories.length+' categorias. A exclusão inclui TODAS as mensagens desses canais e é irreversível. Confira a lista. Para aplicar em até 10 minutos, execute '+command+' confirmar: verdadeiro em um canal fora da lista.',files:[file('limpeza-previa.txt',describeCleanup(plan))]});return;
        }
        const previous=cleanupPreviews.get(key);
        if(!previous||previous.expires<Date.now()||previous.hash!==hash)throw new Error('Faça uma nova prévia com '+command+'; a estrutura pode ter mudado.');
        if(plan.channels.some(c=>c.id===id))throw new Error('Execute a confirmação em um canal que não será apagado, como #geral.');
        cleanupPreviews.delete(key);
        const result=await executeCleanup({guild:i.guild,publisher,plan,entries});
        const msg='Limpeza — '+label+': '+result.channels+' canais e '+result.categories+' categorias removidos. '+result.errors.length+' erros. Estado local arquivado em '+result.archive+'. Modelos e relatórios preservados.';
        console.log(msg);await i.editReply({content:msg,files:result.errors.length?[file('erros-limpeza.txt',result.errors.join('\n'))]:[]}).catch(e=>console.error('Resposta da limpeza:',e.message));
      }finally{cleaning=false;}
      return;
    }
    if(name==='biblioteca'){
      const books=await catalog.books();
      const text=books.map(b=>b.title+' — '+(b.authors||[]).join(', ')+' ['+b.format+' · '+(b.topics||[]).join(', ')+']').join('\n');
      await i.editReply({content:books.length+' leituras rápidas da Biblioteca. Use /publicar ou /visualizar para selecionar.',files:books.length?[file('biblioteca.txt',text)]:[]});return;
    }
    if(name==='buscar'){
      const entry=await catalog.book(i.options.getString('livro',true));const chapters=await catalog.chapters(entry);
      await i.editReply({content:entry.title+' — '+chapters.length+' capítulos.',files:[file('capitulos.txt',chapters.map(c=>(c.order+1)+'. '+c.title).join('\n'))]});return;
    }
    if(name==='visualizar'){
      const {messages}=await reading(i);
      await i.editReply({content:'Prévia: '+messages.length+' mensagens. O arquivo contém a divisão completa.',files:[file('previa.md',messages.join('\n\n-----\n\n'))]});
      await i.followUp({content:messages[0],...ephemeral,...sendOptions,flags:MessageFlags.Ephemeral|MessageFlags.SuppressEmbeds});return;
    }
    if(name==='corrigir-citacoes'||name==='corrigir-formatacao'){
      if(organizing||fixingQuotes||capturingModel)throw new Error('Já existe uma operação em andamento.');
      const entry=await catalog.book(i.options.getString('livro',true));
      const confirm=i.options.getBoolean('confirmar')===true;
      if(organizing||fixingQuotes||capturingModel)throw new Error('Já existe uma operação em andamento.');
      if(cleaning)throw new Error('Limpeza em andamento.');
      fixingQuotes=true;
      try{
        await i.editReply(confirm?'Corrigindo as citações existentes, sem republicar.':'Verificando as citações existentes, sem editar.');
        const result=await fixPublishedQuotes({publisher,guildId:i.guildId,bookId:entry.id,confirm,botId:client.user.id,allowed:allow,editorId:i.user.id,fetchChannel:id=>i.guild.channels.fetch(id)});
        const msg=(confirm?'Correção aplicada':'Prévia')+': '+result.joined+' assinaturas, '+result.dashes+' traços, '+result.lists+' ajustes de listas e '+result.titles+' títulos em '+result.changed+' mensagens. '+result.scanned+' mensagens verificadas em '+result.channels+' canais. '+result.skipped+' itens indisponíveis/ignorados; '+result.errors.length+' erros.';
        console.log(msg);
        if(result.errors.length)console.error(result.errors.join('\n'));
        await i.editReply({content:msg,files:result.errors.length?[file('erros-citacoes.txt',result.errors.join('\n'))]:[]}).catch(()=>{});
      }finally{fixingQuotes=false;}
      return;
    }
    if(name==='salvar-modelo'||name==='verificar-modelo'){
      if(organizing||fixingQuotes||capturingModel)throw new Error('Já existe uma operação em andamento.');
      capturingModel=true;
      try{
        const entry=await catalog.book(i.options.getString('livro',true));
        await i.editReply('Lendo as mensagens registradas e a estrutura atual do livro.');
        const previous=await loadModel(publisher,entry.id);
        const preferences=name==='salvar-modelo'?(i.options.getString('preferencias')??previous?.preferences??''):(previous?.preferences??'');
        const plan=planReading(entry,await catalog.chapters(entry,true));
        const snapshot=await captureModel({guild:i.guild,book:entry,publisher,plan,allowed:allow,preferences});
        const comparison=compareModel(snapshot,previous);
        const saving=name==='salvar-modelo';
        if(saving)await saveModel(publisher,snapshot);
        const report={...snapshot,comparison};
        const raw=Buffer.from(JSON.stringify(report,null,2),'utf8');
        const attach=raw.length>7_000_000?new AttachmentBuilder(gzipSync(raw),{name:'modelo-editorial.json.gz'}):new AttachmentBuilder(raw,{name:'modelo-editorial.json'});
        const msg=(saving?'Modelo salvo localmente.':'Relatório gerado.')+' '+comparison.total+' mensagens; '+comparison.edited+' diferentes do original; '+comparison.renamed+' canais com nomes/categorias diferentes do índice; '+comparison.sinceSaved+' mensagens diferentes do último modelo salvo; '+snapshot.warnings.length+' avisos. Nenhuma publicação alterada.';
        console.log(msg);
        // Keep a local report even when a long interaction expires.
        const fs=await import('node:fs/promises');const path=await import('node:path');
        await fs.writeFile(path.join(publisher.dir,'relatorio-'+entry.id+'.json'),raw,{mode:0o600});
        await i.editReply({content:msg,files:[attach]}).catch(()=>{});
      }finally{capturingModel=false;}
      return;
    }
    if(name==='organizar'){
      if(fixingQuotes||capturingModel)throw new Error('Correção de citações em andamento.');
      if(!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels))throw new Error('Você precisa da permissão Gerenciar canais.');
      const entry=await catalog.book(i.options.getString('livro',true));
      const plan=planReading(entry,await catalog.chapters(entry,true));
      const total=plan.reduce((n,g)=>n+g.sections.length,0);
      const messages=plan.reduce((n,g)=>n+g.sections.reduce((m,s)=>m+s.messages.length,0),0);
      if(!i.options.getBoolean('confirmar')){
        await i.editReply({content:plan.length+' categorias, '+total+' canais e '+messages+' mensagens previstas. Nada foi criado. Use /organizar confirmar: verdadeiro para executar.',files:[file('estrutura.txt',describePlan(plan))]});return;
      }
      if(allow.size)throw new Error('Para organizar novos canais, deixe DISCORD_CHANNEL_IDS vazio no .env e reinicie o bot. Isso também libera os comandos manuais nos canais acessíveis.');
      if(organizing||cleaning||fixingQuotes||capturingModel)throw new Error('Já existe uma operação em andamento. Aguarde a conclusão ou pausa.');
      organizing=true;
      const publish=i.options.getBoolean('publicar')??true;
      try{await i.editReply('Organizando '+total+' canais. '+(publish?'O envio será sequencial. Consulte /status em cada canal.':'Somente a estrutura será criada.'));}
      catch(e){organizing=false;throw e;}
      organizeGuild({guild:i.guild,book:entry,plan,publisher,publish,onReady:async n=>{
        const filter=await syncFilter(i.guild,publisher);
        if(filter?.warnings.length)await i.followUp({...ephemeral,content:'Confira as exceções de visibilidade.',files:[file('permissoes.txt',filter.warnings.join('\n'))]});
        console.log('Estrutura pronta: '+n+' canais.');
        await i.followUp({content:'Estrutura pronta: '+n+' canais.',...ephemeral}).catch(()=>{});
      }}).then(async result=>{
        const msg='Organização concluída: '+result.channels+' canais; '+result.published+' publicados.';
        console.log(msg);await i.followUp({content:msg,...ephemeral}).catch(()=>{});
      }).catch(async e=>{
        console.error('Organização interrompida:',e.message);
        await i.followUp({content:'Organização interrompida: '+String(e.message).slice(0,900),...ephemeral}).catch(()=>{});
      }).finally(()=>{organizing=false;});
      return;
    }
    if(!i.channel||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(i.channel.type)||(allow.size&&!allow.has(id)))throw new Error('Use um canal de texto autorizado.');
    if(name==='status'){await i.editReply(status(publisher.get(id)));return;}
    if(name==='publicar'){
      if(!i.options.getBoolean('confirmar'))throw new Error('Use /visualizar e depois /publicar com confirmar: verdadeiro. Publique apenas conteúdo cuja distribuição foi autorizada.');
      const {entry,chapter,messages}=await reading(i);
      if(cleaning)throw new Error('Limpeza em andamento.');
      await publisher.create(id,entry,chapter,messages);await launch(i,id);return;
    }
    if(name==='pausar'){await publisher.pause(id);await i.editReply('Pausa solicitada; uma mensagem em trânsito pode terminar.');return;}
    if(name==='retomar'){
      const job=publisher.get(id);if(!job)throw new Error('Nenhuma publicação.');
      if(publisher.running.has(id)||['complete','deleting'].includes(job.status))throw new Error('Não é possível retomar neste estado.');
      if(job.pending&&Date.now()-job.pending.at>60000)throw new Error('Use /resolver antes de retomar.');
      await launch(i,id);return;
    }
    if(name==='resolver'){await publisher.resolve(id,i.options.getString('resultado',true),i.options.getString('mensagem'));await i.editReply('Envio conciliado. Use /retomar ou /desfazer.');return;}
    if(name==='sincronizar'){
      const job=publisher.get(id);if(!job)throw new Error('Nenhuma publicação registrada.');
      const latest=await catalog.book(job.book);
      await i.editReply(latest.revision===job.revision?'A leitura está atualizada.':'Há nova revisão. Confira /visualizar; para substituir, use /desfazer e depois /publicar. Nenhuma mensagem foi alterada.');return;
    }
    if(name==='desfazer'){
      if(!i.options.getBoolean('confirmar'))throw new Error('Confirme a remoção.');
      await publisher.undo(id);await i.editReply('Mensagens registradas removidas.');return;
    }
  }catch(e){
    const content=String(e.message||'Erro inesperado.').slice(0,900);
    console.error('Comando:',i.commandName,content);
    if(i.deferred||i.replied)await i.editReply({content,allowedMentions:{parse:[]}}).catch(()=>{});
    else await i.reply({content,...ephemeral}).catch(()=>{});
  }
});
await client.login(DISCORD_TOKEN);
