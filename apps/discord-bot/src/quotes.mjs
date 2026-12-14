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
export async function fixPublishedQuotes({publisher,guildId,bookId,confirm,botId,allowed,editorId,fetchChannel}){
  const summary={channels:0,scanned:0,changed:0,joined:0,lists:0,dashes:0,titles:0,skipped:0,errors:[]};
  for(const job of Object.values(publisher.jobs)){
    if(job.book!==bookId||(allowed.size&&!allowed.has(job.channel)))continue;
    if(job.status!=='complete'||job.pending||publisher.running.has(job.channel)){summary.skipped++;continue;}
    publisher.running.add(job.channel);
    try{
      const channel=await fetchChannel(job.channel);
      if(!channel||channel.guildId!==guildId||!channel.isTextBased()) {summary.skipped++;continue;}
      summary.channels++;
      for(const [index,id] of job.ids.entries()){
        try{
          const m=await channel.messages.fetch({message:id,force:true});
          if(m.author?.id!==botId||m.webhookId||!m.content){summary.skipped++;continue;}
          summary.scanned++;
          const original=m.content;
          const next=joinQuoteAttributions(original);
          if(next.text===original)continue;
          if(next.text.length>1950){summary.skipped++;continue;}
          if(confirm){
            await m.edit({content:next.text,allowedMentions:{parse:[],repliedUser:false}});
            job.manualEdits??={};
            job.manualEdits[id]={index,original:job.manualEdits[id]?.original??original,content:next.text,editedAt:new Date().toISOString(),editorId,automatic:'editorial-normalization'};
            await publisher.save();
          }
          summary.changed++;summary.joined+=next.joined;summary.lists+=next.lists;summary.dashes+=next.dashes;summary.titles+=next.titles;
        }catch(e){summary.errors.push(job.channel+'/'+id+': '+String(e.message).slice(0,180));}
      }
    }catch(e){summary.errors.push(job.channel+': '+String(e.message).slice(0,180));}
    finally{publisher.running.delete(job.channel);}
  }
  return summary;
}
