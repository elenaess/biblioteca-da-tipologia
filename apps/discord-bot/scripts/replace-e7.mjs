import {Client,GatewayIntentBits,ChannelType as T,PermissionFlagsBits as P,OverwriteType} from 'discord.js';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createCatalog} from '../src/catalog.mjs';
import {planReading,describePlan} from '../src/organizer.mjs';
import {Publisher} from '../src/publisher.mjs';
import {checkRole} from '../src/filter.mjs';
import {planCleanup,executeCleanup,readOwnership,recordCreated,describeCleanup,digestPlan} from '../src/cleanup.mjs';

export const BOOK_ID='84ef9633-8aec-40b5-8c7f-bf23d7765bf6';
export const GROUPS=['E7','SP7','SX7','SO7'];
const marker=/^biblioteca:([0-9a-f-]{36}):chapter-\d+:section-\d+$/i;
const topic=(book,s)=>'biblioteca:'+book.id+':'+s.key;
const required=[P.ManageChannels,P.ManageRoles,P.ViewChannel,P.SendMessages,P.ReadMessageHistory];
const idSort=(a,b)=>a.rawPosition-b.rawPosition||a.id.length-b.id.length||a.id.localeCompare(b.id);
const rank=name=>{
  const m=/^(E|SP|SX|SO)([1-9])$/i.exec(name);
  return m?Number(m[2])*4+['E','SP','SX','SO'].indexOf(m[1].toUpperCase()):null;
};
const children=(all,id)=>[...all.values()].filter(c=>c?.parentId===id);
const validTag=c=>c?.type===T.GuildText&&marker.test(c.topic||'');
const isReading=(all,c)=>children(all,c.id).some(validTag);
const scopeName=c=>GROUPS.includes(c.name.toUpperCase());

export function existingRole(roles){
  const matches=[...roles.values()].filter(r=>r.name==='E7');
  if(matches.length!==1)throw new Error('Esperava exatamente um cargo existente E7; encontrei '+matches.length+'. Nada alterado.');
  checkRole(matches[0],'7');
  return matches[0];
}
export function buildPlan(book,chapters){
  if(book.id!==BOOK_ID||book.format!=='markdown'||!book.revision)throw new Error('O E7 não está disponível como leitura Markdown publicada.');
  const plan=planReading(book,chapters,{images:false});
  if(plan.map(g=>g.name).join(',')!==GROUPS.join(','))throw new Error('Índice do E7 incompleto ou fora de ordem; esperava E7, SP7, SX7 e SO7.');
  for(const group of plan){
    if(!group.sections.length||group.sections.length>50)throw new Error('Quantidade inválida de canais em '+group.name);
    if(group.name!=='E7'&&(!group.sections.some(s=>s.name==='autobiografia')||!group.sections.some(s=>s.name==='piadas-e-charges')||group.sections.length<13))
      throw new Error('Subtipo incompleto: '+group.name);
    for(const s of group.sections){
      if(!marker.test(topic(book,s))||!s.reserved&&(!s.messages.length||s.messages.some(m=>!m.trim()||m.length>1950)))throw new Error('Seção inválida: '+s.name);
      // No attachments, embeds or data URLs. The formatter may retain a caption as text.
      if(s.images?.length||s.messages.some(m=>/data:image\//i.test(m)))throw new Error('Imagem incorporada inesperada em '+s.name);
    }
  }
  return plan;
}
export function scopedCleanup({all,entries,jobs,guildId,book}){
  const cleanup=planCleanup({all,entries,jobs,guildId,books:[book],bookId:book.id});
  const old=[...all.values()].filter(c=>c?.type===T.GuildCategory&&scopeName(c));
  const oldIds=new Set(old.map(c=>c.id));
  if(new Set(old.map(c=>c.name.toUpperCase())).size!==old.length)throw new Error('Categorias E7 duplicadas. Confira manualmente, nada foi alterado.');
  if(cleanup.channels.some(c=>!oldIds.has(c.parentId))||cleanup.categories.some(c=>!oldIds.has(c.id)))
    throw new Error('Há marcações deste livro fora de E7/SP7/SX7/SO7. Nada será excluído.');
  const channelIds=new Set(cleanup.channels.map(c=>c.id));
  const categoryIds=new Set(cleanup.categories.map(c=>c.id));
  for(const c of old){
    if(!categoryIds.has(c.id)||children(all,c.id).some(x=>!channelIds.has(x.id)||!validTag(x)||marker.exec(x.topic)[1]!==book.id))
      throw new Error('Categoria '+c.name+' contém estrutura não reconhecida ou manual. Preserve/mova esses canais antes de executar.');
  }
  return cleanup;
}
// Order only managed reading categories, keeping the relative order of all
// unrelated categories. No rename, deletion, role change or publication elsewhere.
export function categoryOrder(all){
  const current=[...all.values()].filter(c=>c?.type===T.GuildCategory).sort(idSort);
  const managed=current.filter(c=>rank(c.name)!==null&&isReading(all,c));
  const dp=current.filter(c=>/^dramatis personae$/i.test(c.name)&&isReading(all,c));
  const ids=new Set([...managed,...dp].map(c=>c.id));
  const start=current.filter(c=>!dp.includes(c)).findIndex(c=>managed.includes(c));
  const rest=current.filter(c=>!ids.has(c.id));
  if(managed.length)rest.splice(start,0,...managed.sort((a,b)=>rank(a.name)-rank(b.name)));
  rest.push(...dp);
  return {desired:rest,managedIds:ids,current};
}
const hash=payload=>createHash('sha256').update(JSON.stringify(payload)).digest('hex');
export function fingerprint({book,plan,cleanup,role,guildId}){
  return hash([guildId,book.id,book.revision,role.id,digestPlan(cleanup),plan.map(g=>[g.name,g.sections.map(s=>[s.key,s.name,s.reserved??false,s.messages])])]);
}
export function overwrites(guildId,roleId,botId){
  return [
    {id:guildId,type:OverwriteType.Role,deny:[P.ViewChannel]},
    {id:roleId,type:OverwriteType.Role,allow:[P.ViewChannel,P.ReadMessageHistory]},
    {id:botId,type:OverwriteType.Member,allow:required}
  ];
}
function verifyAccess(c,guild,role,me){
  const p=c.permissionOverwrites.cache;
  if(!p.get(guild.id)?.deny.has(P.ViewChannel)||!p.get(role.id)?.allow.has([P.ViewChannel,P.ReadMessageHistory])||!c.permissionsFor(me)?.has(required))
    throw new Error('Permissões inesperadas em '+c.name+'. Publicação interrompida.');
}
async function saveJson(path,value){
  await writeFile(path+'.tmp',JSON.stringify(value,null,2),{mode:0o600});
  await rename(path+'.tmp',path);
}
async function inspect(guild,catalog,publisher){
  const book=await catalog.book(BOOK_ID);
  const plan=buildPlan(book,await catalog.chapters(book,true));
  const [all,roles,me,entries]=await Promise.all([guild.channels.fetch(),guild.roles.fetch(),guild.members.fetchMe(),readOwnership(publisher)]);
  const role=existingRole(roles);
  if(!me.permissions.has(required))throw new Error('O bot precisa de Gerenciar canais, Gerenciar cargos, Ver canais, Enviar mensagens e Ler histórico.');
  const cleanup=scopedCleanup({all,entries,jobs:publisher.jobs,guildId:guild.id,book});
  const total=plan.reduce((n,g)=>n+g.sections.length,0);
  if(all.size-cleanup.channels.length-cleanup.categories.length+plan.length+total>500)throw new Error('A nova estrutura excederia 500 canais.');
  for(const x of [...cleanup.channels,...cleanup.categories]){
    if(!all.get(x.id)?.permissionsFor(me)?.has(P.ManageChannels))throw new Error('Sem permissão para excluir '+x.name);
  }
  for(const c of categoryOrder(all).current){
    if((rank(c.name)!==null||/^dramatis personae$/i.test(c.name))&&isReading(all,c)&&!c.permissionsFor(me)?.has(P.ManageChannels))throw new Error('Sem permissão para ordenar '+c.name);
  }
  return {book,plan,cleanup,role,me,entries,guildId:guild.id,total};
}
async function orderCategories(guild){
  const before=categoryOrder(await guild.channels.fetch());
  const rows=before.desired.flatMap((c,position)=>before.managedIds.has(c.id)&&before.current[position]?.id!==c.id?[{channel:c.id,position}]:[]);
  if(rows.length)await guild.channels.setPositions(rows);
  const after=[...(await guild.channels.fetch()).values()].filter(c=>c?.type===T.GuildCategory).sort(idSort);
  const expected=before.desired.filter(c=>before.managedIds.has(c.id)).map(c=>c.id);
  const actual=after.filter(c=>before.managedIds.has(c.id)).map(c=>c.id);
  if(expected.join(',')!==actual.join(',')||before.desired.at(-1)?.id!==after.at(-1)?.id)
    throw new Error('O Discord não confirmou a ordem das categorias; confira antes de publicar.');
  console.log('Categorias ordenadas: '+after.filter(c=>before.managedIds.has(c.id)).map(c=>c.name).join(' → '));
}
export async function createAndPublish(guild,publisher,info){
  const {book,role,me,plan}=info;
  const acl=overwrites(guild.id,role.id,me.id);
  const prepared=[];
  for(const group of plan){
    const category=await guild.channels.create({name:group.name,type:T.GuildCategory,permissionOverwrites:acl,reason:'Atualização E7'});
    await recordCreated(publisher,category,book.id);
    verifyAccess(category,guild,role,me);
    const channels=[];
    for(const [position,s] of group.sections.entries()){
      const c=await guild.channels.create({name:s.name,type:T.GuildText,parent:category.id,topic:topic(book,s),position,permissionOverwrites:acl,reason:'Atualização E7'});
      await recordCreated(publisher,c,book.id);
      verifyAccess(c,guild,role,me);
      channels.push({c,s});
      if(!s.reserved)await publisher.create(c.id,book,s.key,s.messages);
    }
    await guild.channels.setPositions(channels.map(({c},position)=>({channel:c.id,position})));
    const fresh=await guild.channels.fetch();
    const ordered=children(fresh,category.id).sort(idSort).map(c=>c.id);
    if(ordered.join(',')!==channels.map(({c})=>c.id).join(','))throw new Error('Ordem não confirmada em '+group.name);
    for(const {c} of channels)verifyAccess(fresh.get(c.id),guild,role,me);
    prepared.push(...channels);
    console.log(group.name+': '+channels.length+' canais criados com cargo E7.');
  }
  await publishPrepared(guild,publisher,prepared);
}
async function publishPrepared(guild,publisher,prepared){
  await orderCategories(guild);
  // The actual send is exactly the existing text-only Publisher; no charges().
  for(const {c,s} of prepared){
    if(s.reserved)continue;
    console.log('Publicando #'+c.name+' ('+s.messages.length+' mensagens)…');
    if(publisher.get(c.id).status!=='complete')await publisher.start(c.id);
    if(publisher.get(c.id).status!=='complete')throw new Error('Publicação pausada em #'+c.name);
  }
  console.log('CONCLUÍDO: '+prepared.length+' canais. Nenhuma imagem enviada ou cargo criado.');
}

async function resume(guild,publisher,info){
  const all=await guild.channels.fetch(),prepared=[];
  for(const g of info.plan){
    const cats=[...all.values()].filter(c=>c?.type===T.GuildCategory&&c.name===g.name);
    if(cats.length!==1)throw new Error('Estrutura incompleta em '+g.name+'. Gere nova prévia para reconstruir.');
    const cat=cats[0];
    verifyAccess(cat,guild,info.role,info.me);
    const actual=children(all,cat.id).sort(idSort);
    if(actual.length!==g.sections.length)throw new Error('Estrutura incompleta ou alterada em '+g.name);
    for(const [idx,s] of g.sections.entries()){
      const c=actual[idx],job=publisher.get(c.id);
      if(c.type!==T.GuildText||c.topic!==topic(info.book,s)||c.name!==s.name)throw new Error('Canal inesperado em '+g.name);
      verifyAccess(c,guild,info.role,info.me);
      if(!s.reserved&&(!job||job.book!==info.book.id||job.chapter!==s.key||job.revision!==info.book.revision||hash(job.messages)!==hash(s.messages)||job.status==='deleting'))
        throw new Error('Registro/revisão incompatível em #'+s.name+'. Nada foi republicado.');
      if(job?.pending&&Date.now()-job.pending.at>60000)throw new Error('Envio incerto em #'+s.name+'. Não reenviei para evitar duplicação; confira antes de reconstruir.');
      prepared.push({c,s});
    }
  }
  await publishPrepared(guild,publisher,prepared);
}
async function main(){
  const args=process.argv.slice(2);
  if(args.some(a=>!['--apply','--resume'].includes(a))||args.length>1)throw new Error('Uso: node --env-file=.env scripts/replace-e7.mjs [--apply|--resume]');
  const apply=args.includes('--apply');
  const {DISCORD_TOKEN,DISCORD_GUILD_ID,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}=process.env;
  if(!DISCORD_TOKEN||!DISCORD_GUILD_ID||!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)throw new Error('Confira o .env do bot (Discord e Supabase). Não compartilhe o token.');
  if(process.env.DISCORD_CHANNEL_IDS?.trim())throw new Error('DISCORD_CHANNEL_IDS limita a atuação do bot. Confira e deixe vazio antes de prosseguir.');
  const dir=resolve(process.env.BOT_DATA_DIR||'./data','replace-e7-'+DISCORD_GUILD_ID);
  await mkdir(dir,{recursive:true,mode:0o700});
  const lockPath=join(dir,'operation.lock');
  const lock=await open(lockPath,'wx').catch(()=>{throw new Error('Outra execução ou interrupção detectada em '+lockPath+'. Só remova o lock após verificar que não há processo ativo.');});
  const client=new Client({intents:[GatewayIntentBits.Guilds],allowedMentions:{parse:[]}});
  try{
    await client.login(DISCORD_TOKEN);
    const guild=await client.guilds.fetch(DISCORD_GUILD_ID);
    const publisher=new Publisher(client,dir);
    await publisher.load();
    const catalog=createCatalog(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
    const info=await inspect(guild,catalog,publisher);
    if(args.includes('--resume')){await resume(guild,publisher,info);return;}
    const digest=fingerprint(info);
    const previewPath=join(dir,'preview.json');
    console.log('Servidor: '+guild.name+' | Livro: '+info.book.title+' | Revisão: '+info.book.revision);
    console.log('Cargo existente: '+info.role.name+' ('+info.role.id+')');
    console.log(describeCleanup(info.cleanup)+'\n\nNOVA ESTRUTURA:\n'+describePlan(info.plan));
    console.log('Total: '+info.total+' canais, '+info.plan.flatMap(g=>g.sections).reduce((n,s)=>n+s.messages.length,0)+' mensagens de texto.');
    console.log('Apenas a posição das demais categorias de leitura marcadas poderá mudar (E1–E9, Dramatis no fim).');
    if(!apply){
      await saveJson(previewPath,{digest,until:Date.now()+30*60*1000});
      console.log('PRÉVIA: nada alterado no Discord. Confira a lista. A exclusão é irreversível, incluindo mensagens e imagens antigas. Execute novamente com --apply em até 30 minutos.');
      return;
    }
    const previous=JSON.parse(await readFile(previewPath,'utf8').catch(()=>'{ }'));
    if(previous.digest!==digest||previous.until<Date.now())throw new Error('Prévia ausente, expirada ou revisão/estrutura alterada. Gere nova prévia.');
    await unlink(previewPath);
    const result=await executeCleanup({guild,publisher,plan:info.cleanup,entries:info.entries});
    if(result.errors.length)throw new Error('Limpeza incompleta; nenhuma nova publicação iniciada. '+result.errors.join('\n'));
    console.log('Excluídos: '+result.channels+' canais e '+result.categories+' categorias. Registro: '+result.archive);
    await createAndPublish(guild,publisher,info);
  }finally{
    client.destroy();
    await lock.close();
    await unlink(lockPath);
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main().catch(e=>{console.error('ERRO: '+e.message);process.exitCode=1;});
}
