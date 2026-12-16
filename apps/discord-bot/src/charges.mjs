import {createHash} from 'node:crypto';
import {ChannelType,PermissionFlagsBits as P} from 'discord.js';
import {planReading} from './organizer.mjs';
import {bookType} from './types.mjs';
import {e5Fallback,isE5Vignette} from './e5-charges.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,22);
const signatures={png:'89504e470d0a1a0a',jpeg:'ffd8ff',gif:'47494638',webp:'52494646'};
export function imagePayload({src,alt}){
  const description=alt?.trim().slice(0,512)||undefined;
  if(/^https:\/\//i.test(src)){
    const url=new URL(src);
    if(url.username||url.password||url.href.length>2048)throw new Error('URL de imagem inválida');
    return {key:url.href,body:{embeds:[{image:{url:url.href}}]}};
  }
  const match=/^data:image\/(png|jpe?g|gif|webp);base64,/i.exec(src);
  if(!match)throw new Error('imagem sem fonte compatível na leitura rápida');
  const format=match[1].toLowerCase().replace(/^jpg$/,'jpeg');
  const bytes=Buffer.from(src.slice(match[0].length),'base64');
  if(!bytes.subarray(0,8).toString('hex').startsWith(signatures[format])||
    (format==='webp'&&bytes.toString('ascii',8,12)!=='WEBP'))throw new Error('arquivo de imagem inválido');
  const name='charge-'+hash(bytes)+'.'+format;
  return {key:name,body:{files:[{attachment:bytes,name,description}]}};
}

// Read the bot's own attachments so retries also work after a crash or restart.
async function sentImages(channel,botId,first){
  const sent=new Map();
  let before;
  do{
    const batch=await channel.messages.fetch({limit:100,before,cache:false});
    for(const m of batch.values()){
      if(m.author.id!==botId)continue;
      for(const a of m.attachments.values())if(a.name?.startsWith('charge-'))sent.set(a.name,m.id);
      for(const e of m.embeds)if(e.image?.url)sent.set(e.image.url,m.id);
    }
    if(batch.size<100||batch.has(first))break;
    before=batch.last().id;
  }while(before);
  return sent;
}
export async function charges(i,catalog,publisher,allow,file){
  const confirm=i.options.getBoolean('confirmar')===true;
  const selected=i.options.getString('livro');
  const books=(await catalog.books()).filter(b=>bookType(b)&&(!selected||b.id===selected));
  if(!books.length)throw new Error('Escolha um livro de eneatipo disponível.');
  const all=await i.guild.channels.fetch(),me=await i.guild.members.fetchMe();
  const report=[];
  let added=0,existing=0,errors=0;
  for(const book of books){
    const prefix='biblioteca:'+book.id+':';
    const channels=all.filter(c=>c.type===ChannelType.GuildText&&c.topic?.startsWith(prefix));
    if(!channels.size){if(selected)report.push(book.title+' — sem canais organizados.');continue;}
    let plan;
    try{plan=planReading(book,await catalog.chapters(book,true),{images:true});}
    catch(e){report.push(book.title+' — '+e.message);errors++;continue;}
    const fallback=e5Fallback(book,catalog);
    for(const group of plan)for(const s of group.sections){
      if(!s.images)continue;
      const label=group.name+' / #'+s.name;
      if(!s.images.length&&isE5Vignette(book,group.name,s)){
        try{s.images=[await fallback(group.name)];}
        catch(e){errors++;report.push(label+' — '+String(e.message).slice(0,240));continue;}
      }
      if(!s.images.length){report.push(label+' — sem imagens no capítulo.');continue;}
      try{
        const matches=channels.filter(c=>c.topic===prefix+s.key);
        const channel=matches.first();
        if(matches.size!==1||all.get(channel.parentId)?.name!==group.name)throw new Error('canal ausente, duplicado ou em outra categoria');
        if(allow.size&&!allow.has(channel.id))throw new Error('canal fora de DISCORD_CHANNEL_IDS');
        const job=publisher.get(channel.id);
        if(job&&(job.status!=='complete'||job.book!==book.id||job.chapter!==s.key||job.pending))
          throw new Error('publicação incompleta ou incompatível');
        const needed=[P.ViewChannel,P.ReadMessageHistory,P.SendMessages];
        if(!channel.permissionsFor(me)?.has(needed))throw new Error('faltam permissões de leitura ou envio');
        const sent=await sentImages(channel,me.id,job?.ids[0]);
        const unique=new Set();
        let count=0;
        for(const image of s.images){
          try{
            const {key,body}=imagePayload(image);
            if(unique.has(key))continue;
            unique.add(key);
            if(sent.has(key)){existing++;continue;}
            if(!channel.permissionsFor(me).has(body.files?P.AttachFiles:P.EmbedLinks))
              throw new Error(body.files?'falta Anexar arquivos':'falta Inserir links');
            if(confirm){
              const msg=await channel.send({...body,allowedMentions:{parse:[]},nonce:hash(channel.id+':'+key),enforceNonce:true});
              if(job){
                job.chargeIds??=[];
                job.chargeIds.push(msg.id);
                await publisher.save();
              }
            }
            count++;added++;
          }catch(e){errors++;report.push(label+' — '+String(e.message).slice(0,160));}
        }
        report.push(label+' — '+count+' nova(s), '+s.images.length+' imagem(ns) na fonte.');
      }catch(e){errors++;report.push(label+' — '+String(e.message).slice(0,160));}
    }
  }
  const summary=(confirm?'Enviadas: ':'Prévia • novas imagens: ')+added+'. Já enviadas: '+existing+'. Erros: '+errors+'.';
  await i.editReply({content:summary+(!confirm&&added?' Repita com confirmar: verdadeiro para enviar.':''),
    files:[file('charges.txt',report.join('\n')||'Nenhum capítulo de piadas e charges identificado nos canais organizados.')]});
}
