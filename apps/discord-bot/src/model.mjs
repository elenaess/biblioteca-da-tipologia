import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {ChannelType} from 'discord.js';
const stats=text=>({
  length:text.length,paragraphs:text.split(/\n\s*\n/u).length,
  bold:(text.match(/\*\*[^*]+\*\*/gu)||[]).length,
  italic:(text.match(/(?<!\*)\*[^*\n]+\*(?!\*)/gu)||[]).length,
  quoteLines:(text.match(/^> /gm)||[]).length,headings:(text.match(/^#{1,3} /gm)||[]).length,
  codeBlocks:Math.floor((text.match(/^[\x60]{3}/gm)||[]).length/2)
});
const rules=[
 'Assinatura no mesmo bloco da citação, com um único travessão.',
 'Listas romanas, alfabéticas e numéricas com marcadores espaçados e itens distintos.',
 'Não repetir traços de pontuação nem alterar hífens legítimos.',
 'Não exibir Liber One, Liber Duo, Liber Tertius ou equivalentes nos títulos editoriais.',
 'Preservar palavras, ênfases, ordem de leitura e mensagens existentes.',
 'Limite de 1950 caracteres por mensagem.'
];
export async function captureModel({guild,book,publisher,plan,allowed,preferences}){
  const all=await guild.channels.fetch();
  const jobs=Object.values(publisher.jobs).filter(j=>j.book===book.id&&(!allowed.size||allowed.has(j.channel)));
  if(!jobs.length)throw new Error('Nenhuma publicação registrada para este livro. Preserve data/jobs.json.');
  const expected=new Map(plan.flatMap(g=>g.sections.map((s,i)=>[s.key,{category:g.name,name:s.name,position:i,title:s.title}])));
  const categoryIds=new Set(jobs.map(j=>all.get(j.channel)?.parentId).filter(Boolean));
  const warnings=[],channels=[];
  const sorted=jobs.sort((a,b)=>{
    const x=all.get(a.channel),y=all.get(b.channel);
    return (x?.parent?.rawPosition??0)-(y?.parent?.rawPosition??0)||(x?.rawPosition??0)-(y?.rawPosition??0);
  });
  for(const job of sorted){
    const c=all.get(job.channel);
    if(!c?.isTextBased()||c.guildId!==guild.id){warnings.push('Canal ausente: '+job.channel);continue;}
    if(job.status!=='complete'||job.pending||publisher.running.has(job.channel)){warnings.push('Canal não estável: '+c.name);continue;}
    const baseline=expected.get(job.chapter)||null;
    const channel={id:c.id,name:c.name,position:c.rawPosition,category:{id:c.parentId,name:c.parent?.name||null,position:c.parent?.rawPosition??null},section:job.chapter,expected:baseline,revision:job.revision,messages:[]};
    publisher.running.add(job.channel);
    try{
      for(const [index,id] of job.ids.entries()){
        try{
          const m=await c.messages.fetch({message:id,force:true});
          if(m.author?.id!==publisher.client.user.id||m.webhookId){warnings.push('Autor divergente: '+c.name+'/'+id);continue;}
          const original=job.messages[index]??null,current=m.content;
          channel.messages.push({id,index,changed:original!==current,original,current,editedAt:m.editedAt?.toISOString()??null,automatic:job.manualEdits?.[id]?.automatic??null,originalStyle:original===null?null:stats(original),currentStyle:stats(current)});
        }catch(e){warnings.push('Mensagem indisponível: '+c.name+'/'+id+' '+String(e.message).slice(0,120));}
      }
    }finally{publisher.running.delete(job.channel);}
    channels.push(channel);
  }
  const structure=[...all.values()].filter(c=>c.type===ChannelType.GuildCategory?categoryIds.has(c.id):categoryIds.has(c.parentId)&&(!allowed.size||allowed.has(c.id))).map(c=>({id:c.id,name:c.name,type:c.type,position:c.rawPosition,parentId:c.parentId??null,registered:jobs.some(j=>j.channel===c.id)})).sort((a,b)=>a.position-b.position);
  return {schema:1,capturedAt:new Date().toISOString(),book:{id:book.id,title:book.title,revision:book.revision},rules,preferences:preferences||'',structure,channels,warnings};
}
const filename=(publisher,bookId)=>join(publisher.dir,'modelo-'+bookId+'.json');
export async function loadModel(publisher,bookId){
  try{return JSON.parse(await readFile(filename(publisher,bookId),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}
}
export async function saveModel(publisher,snapshot){
  if(snapshot.warnings.length)throw new Error('Captura incompleta: '+snapshot.warnings.length+' avisos. Use /verificar-modelo para conferir antes de salvar.');
  await mkdir(publisher.dir,{recursive:true});
  const path=filename(publisher,snapshot.book.id);
  await writeFile(path+'.tmp',JSON.stringify(snapshot,null,2),{mode:0o600});
  await rename(path+'.tmp',path);
  return path;
}
export function compareModel(snapshot,previous){
  const oldChannels=new Map((previous?.channels||[]).map(c=>[c.id,c]));
  const oldStructure=new Map((previous?.structure||[]).map(c=>[c.id,c]));
  const changes=[];
  let total=0,edited=0,renamed=0,sinceSaved=0;
  for(const c of snapshot.channels){
    const before=oldChannels.get(c.id);
    if(c.expected&&(c.name!==c.expected.name||c.category.name!==c.expected.category))renamed++;
    const oldMessages=new Map((before?.messages||[]).map(m=>[m.id,m]));
    for(const m of c.messages){
      total++;if(m.changed)edited++;
      if(previous&&oldMessages.get(m.id)?.current!==m.current){sinceSaved++;changes.push({channel:c.name,id:m.id,previous:oldMessages.get(m.id)?.current??null,current:m.current});}
    }
  }
  const structureChanges=previous?snapshot.structure.filter(c=>{const old=oldStructure.get(c.id);return !old||old.name!==c.name||old.position!==c.position||old.parentId!==c.parentId;}).map(c=>({before:oldStructure.get(c.id)??null,after:c})): [];
  if(previous)for(const old of previous.structure)if(!snapshot.structure.some(c=>c.id===old.id))structureChanges.push({before:old,after:null});
  return {total,edited,renamed,sinceSaved,structureChanges,changes,previousCapturedAt:previous?.capturedAt??null};
}
