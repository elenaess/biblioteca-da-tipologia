import {normalizeEditorial} from './editorial.mjs';
// Only recognize standalone attribution lines with a name in uppercase.
// Keep the original Markdown (including emphasis), and ignore fenced code.
export function isAuthorName(value){
  const name=value.trim().replace(/^\*{1,3}|\*{1,3}$/g,'').replace(/^_{1,3}|_{1,3}$/g,'').trim();
  return name.length<=100 && /^[\p{Lu}\p{M}][\p{Lu}\p{M} .’'\-]+$/u.test(name) && /\p{Lu}.*\p{Lu}/u.test(name);
}
export function joinQuoteAttributions(text){
  const clean=normalizeEditorial(text);
  const lines=clean.text.split('\n');let fenced=false,joined=0;
  for(let i=0;i<lines.length;i++){
    if(/^\s*(?:>\s*)?[\x60~]{3,}/.test(lines[i])){fenced=!fenced;continue;}
    if(fenced)continue;
    const m=/^> +(?:([*_]{1,3})—\s+(.+?)\1|—\s+(.+?))\s*$/u.exec(lines[i]);
    if(!m||!isAuthorName(m[2]||m[3]))continue;
    let prev=i-1;
    while(prev>=0&&/^\s*(?:>\s*)?$/.test(lines[prev]))prev--;
    if(prev<0||!/^> +\S/.test(lines[prev])||/^> +[*_]*—/.test(lines[prev]))continue;
    // A closing quotation mark is required for automated edits to old posts.
    if(!/[”»"’'](?:[*_~]+)?[.!?]?\s*$/u.test(lines[prev]))continue;
    const author=lines[i].replace(/^> +/,'').trim();
    lines.splice(prev,i-prev+1,lines[prev].trimEnd()+' '+author);
    i=prev;joined++;
  }
  return {...clean,text:lines.join('\n'),joined};
}
export function joinAdjacentQuotes(previous,current,limit=1950){
  const m=/^(> +(?:([*_]{1,3})—\s+(.+?)\2|—\s+(.+?)))[ \t]*(?:\r?\n|$)/u.exec(current);
  if(!m||!isAuthorName(m[3]||m[4]))return null;
  const tail=previous.trimEnd().split('\n').at(-1);
  if(!/^> +\S/.test(tail)||/^> +[*_]*—/.test(tail)||!/[”»"’'](?:[*_~]+)?[.!?]?\s*$/u.test(tail))return null;
  const rest=current.slice(m[0].length).replace(/^\s*\n/,'').trimStart();
  const before=previous.trimEnd()+' '+m[1].replace(/^> +/,'');
  if(!rest||before.length>limit||rest.length>limit)return {blocked:true};
  return {previous:before,current:rest};
}
export async function fixPublishedQuotes({publisher,guildId,bookId,confirm,botId,allowed,editorId,fetchChannel}){
  const summary={channels:0,scanned:0,changed:0,joined:0,lists:0,dashes:0,titles:0,crossMessage:0,skipped:0,errors:[]};
  for(const job of Object.values(publisher.jobs)){
    if(job.book!==bookId||(allowed.size&&!allowed.has(job.channel)))continue;
    if(job.status!=='complete'||job.pending||publisher.running.has(job.channel)){summary.skipped++;continue;}
    publisher.running.add(job.channel);
    try{
      const channel=await fetchChannel(job.channel);
      if(!channel||channel.guildId!==guildId||!channel.isTextBased()) {summary.skipped++;continue;}
      summary.channels++;
      let prior=null;
      for(const [index,id] of job.ids.entries()){
        try{
          const m=await channel.messages.fetch({message:id,force:true});
          if(m.author?.id!==botId||m.webhookId||!m.content){summary.skipped++;prior=null;continue;}
          summary.scanned++;
          const original=m.content;
          const next=joinQuoteAttributions(original);
          if(next.text.length>1950){summary.skipped++;prior=null;continue;}
          const adjacent=prior&&prior.index===index-1?joinAdjacentQuotes(prior.text,next.text):null;
          if(adjacent?.blocked)summary.skipped++;
          let cross=false;
          if(adjacent&&!adjacent.blocked){
            if(confirm){
              const fresh=await channel.messages.fetch({message:prior.id,force:true});
              if(fresh.content!==prior.text)throw new Error('Mensagem anterior mudou durante a correção.');
              await fresh.edit({content:adjacent.previous,allowedMentions:{parse:[],repliedUser:false}});
              try{await m.edit({content:adjacent.current,allowedMentions:{parse:[],repliedUser:false}});}
              catch(e){try{await fresh.edit({content:prior.text,allowedMentions:{parse:[],repliedUser:false}});}catch{throw new Error('Falha ao reverter assinatura duplicada entre mensagens; confira os dois IDs: '+prior.id+' e '+id);}throw e;}
              job.manualEdits??={};
              job.manualEdits[prior.id]={index:prior.index,original:job.manualEdits[prior.id]?.original??prior.original,content:adjacent.previous,editedAt:new Date().toISOString(),editorId,automatic:'editorial-normalization'};
            }
            if(!prior.changed)summary.changed++;
            summary.crossMessage++;summary.joined++;cross=true;next.text=adjacent.current;
          }
          if(next.text===original&&!cross){prior={id,index,text:original,original,changed:false};continue;}
          if(confirm){
            if(!cross)await m.edit({content:next.text,allowedMentions:{parse:[],repliedUser:false}});
            job.manualEdits??={};
            job.manualEdits[id]={index,original:job.manualEdits[id]?.original??original,content:next.text,editedAt:new Date().toISOString(),editorId,automatic:'editorial-normalization'};
            await publisher.save();
          }
          summary.changed++;summary.joined+=next.joined;summary.lists+=next.lists;summary.dashes+=next.dashes;summary.titles+=next.titles;prior={id,index,text:next.text,original,changed:true};
        }catch(e){prior=null;summary.errors.push(job.channel+'/'+id+': '+String(e.message).slice(0,180));}
      }
    }catch(e){summary.errors.push(job.channel+': '+String(e.message).slice(0,180));}
    finally{publisher.running.delete(job.channel);}
  }
  return summary;
}
