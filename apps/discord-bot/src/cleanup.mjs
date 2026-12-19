import {bookType} from './types.mjs';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {ChannelType,PermissionFlagsBits} from 'discord.js';
const marker=/^biblioteca:([0-9a-f-]{36}):(chapter-\d+:section-\d+)$/i;
const pathFor=p=>join(p.dir,'estrutura-criada.json');
export async function readOwnership(p){
  try{return JSON.parse(await readFile(pathFor(p),'utf8'));}catch(e){if(e.code==='ENOENT')return {};throw e;}
}
async function saveOwnership(p,entries){
  await mkdir(p.dir,{recursive:true});
  const path=pathFor(p);await writeFile(path+'.tmp',JSON.stringify(entries,null,2),{mode:0o600});await rename(path+'.tmp',path);
}
export async function recordCreated(p,c,bookId){
  const entries=await readOwnership(p);
  entries[c.id]={guildId:c.guildId,bookId,type:c.type};
  await saveOwnership(p,entries);
}
function categoryNames(book){
  const type=bookType(book||{title:''});
  return type?['E','SP','SX','SO'].map(x=>x+type):book?.title==='Dramatis Personae'?['Dramatis Personae',...Array.from({length:9},(_,i)=>'DP · E'+(i+1))]:[];
}
export function planCleanup({all,entries,jobs,guildId,books,allowed=new Set(),bookId=null}){
  const byBook=new Map(books.map(b=>[b.id,b]));
  const channels=[],categories=[],protectedCategories=[];
  const own=(c)=>entries[c.id]?.guildId===guildId&&entries[c.id]?.type===c.type;
  for(const c of all.values()){
    if(!c||c.guildId!==guildId||c.type!==ChannelType.GuildText||(allowed.size&&!allowed.has(c.id)))continue;
    const tag=marker.exec(c.topic||'');
    const job=jobs[c.id];
    // Old versions created marked channels, but never marked /publicar's
    // preexisting channels. Require a valid catalog or matching local job.
    const legacy=tag&&(byBook.has(tag[1])||(job?.book===tag[1]&&job.chapter===tag[2]))&&(!job||(job.book===tag[1]&&job.chapter===tag[2]));
    if(!own(c)&&!legacy)continue;
    const ownerBook=own(c)?entries[c.id].bookId:tag[1];
    if(bookId&&(ownerBook!==bookId||(job&&job.book!==bookId)||(tag&&tag[1]!==bookId)))continue;
    channels.push({id:c.id,name:c.name,parentId:c.parentId??null,bookId:ownerBook,legacy:!own(c)});
  }
  const target=new Map(channels.map(c=>[c.id,c]));
  for(const c of all.values()){
    if(!c||c.guildId!==guildId||c.type!==ChannelType.GuildCategory)continue;
    const children=[...all.values()].filter(x=>x?.parentId===c.id);
    const candidates=children.map(x=>target.get(x.id)).filter(Boolean);
    // Legacy categories were not recorded. Only infer those with the
    // expected editorial name and exclusively marked children of one book.
    const inferred=candidates.length>0&&new Set(candidates.map(x=>x.bookId)).size===1&&categoryNames(byBook.get(candidates[0].bookId)||Object.values(jobs).find(j=>j.book===candidates[0].bookId)).includes(c.name);
    if(!own(c)&&!inferred)continue;
    const registeredBook=own(c)?entries[c.id].bookId:null;
    const ownerBook=registeredBook||(inferred?candidates[0].bookId:null);
    if(bookId&&ownerBook!==bookId)continue;
    if(children.some(x=>!target.has(x.id))){protectedCategories.push({id:c.id,name:c.name});continue;}
    categories.push({id:c.id,name:c.name,bookId:ownerBook,legacy:!own(c)});
  }
  return {channels,categories,protectedCategories};
}
export const digestPlan=plan=>createHash('sha256').update(JSON.stringify({channels:plan.channels.map(x=>[x.id,x.name,x.parentId,x.bookId]).sort(),categories:plan.categories.map(x=>[x.id,x.name,x.bookId]).sort()})).digest('hex');
export function describeCleanup(plan){
  return ['CANAIS (exclusão inclui todas as mensagens):',...plan.channels.map(x=>'#'+x.name+' ['+x.id+']'+(x.legacy?' (marcação anterior)':'')),'','CATEGORIAS:',...plan.categories.map(x=>x.name+' ['+x.id+']'+(x.legacy?' (inferida da estrutura anterior)':'')),'','CATEGORIAS PRESERVADAS (contêm outros canais):',...plan.protectedCategories.map(x=>x.name)].join('\n');
}
export async function executeCleanup({guild,publisher,plan,entries}){
  if(publisher.running.size)throw new Error('Há publicações ou edições em andamento.');
  const me=await guild.members.fetchMe();
  if(!me.permissions.has(PermissionFlagsBits.ManageChannels))throw new Error('O bot precisa de Gerenciar canais.');
  const all=await guild.channels.fetch();
  for(const x of [...plan.channels,...plan.categories]){
    const c=all.get(x.id);
    if(!c||!c.permissionsFor(me)?.has(PermissionFlagsBits.ManageChannels))throw new Error('Canal indisponível ou sem permissão: '+x.name);
  }
  // Archive the local publication state before any deletion; do not touch models.
  const archive=join(publisher.dir,'limpeza-'+guild.id+'-'+Date.now()+'.json');
  await writeFile(archive,JSON.stringify({plan,jobs:plan.channels.map(c=>publisher.get(c.id)).filter(Boolean)},null,2),{mode:0o600,flag:'wx'});
  // Retain eligible legacy categories in the registry for retry after a
  // partial deletion (the evidence from their children may disappear).
  for(const c of plan.categories)if(!entries[c.id])entries[c.id]={guildId:guild.id,type:ChannelType.GuildCategory,bookId:c.bookId,legacy:true};
  await saveOwnership(publisher,entries);
  const result={channels:0,categories:0,errors:[],archive};
  for(const x of plan.channels){
    try{
      const c=await guild.channels.fetch(x.id,{force:true});
      if(!c||c.type!==ChannelType.GuildText||c.guildId!==guild.id||c.name!==x.name||(c.parentId??null)!==x.parentId)throw new Error('Canal mudou.');
      const taggedBook=marker.exec(c.topic||'')?.[1];
      if((x.legacy&&taggedBook!==x.bookId)||(taggedBook&&taggedBook!==x.bookId)||(publisher.get(x.id)&&publisher.get(x.id).book!==x.bookId))throw new Error('Marcação ou livro da publicação mudou.');
      await c.delete('Limpeza confirmada da Biblioteca');
      delete publisher.jobs[x.id];delete entries[x.id];
      await publisher.save();await saveOwnership(publisher,entries);result.channels++;
    }catch(e){result.errors.push('#'+x.name+': '+String(e.message));}
  }
  for(const x of plan.categories){
    try{
      const fresh=await guild.channels.fetch();const c=fresh.get(x.id);
      if(!c||c.type!==ChannelType.GuildCategory||c.guildId!==guild.id||c.name!==x.name)throw new Error('Categoria mudou.');
      if([...fresh.values()].some(y=>y?.parentId===x.id))throw new Error('Categoria ainda contém canais; preservada.');
      await c.delete('Limpeza confirmada da Biblioteca');
      delete entries[x.id];await saveOwnership(publisher,entries);result.categories++;
    }catch(e){result.errors.push(x.name+': '+String(e.message));}
  }
  return result;
}
