import {ChannelType as T,PermissionFlagsBits as P} from 'discord.js';
import {createHash} from 'node:crypto';
import {bookType} from './types.mjs';
import {planReading} from './organizer.mjs';
import {executeCleanup,readOwnership,recordCreated} from './cleanup.mjs';
import {syncFilter} from './filter.mjs';

const tag=/^biblioteca:([0-9a-f-]{36}):(chapter-\d+:section-\d+)$/i;
const previews=new Map();
const text=c=>c.type===T.GuildText;
export async function preview(all,catalog,publisher){
  const categories=[...all.values()].filter(c=>c.type===T.GuildCategory);
  const books=await catalog.books();
  const plan={groups:[],channels:[],categories:[],dramatis:[],skipped:[]};
  for(const cat of categories){
    const children=[...all.values()].filter(c=>c.parentId===cat.id&&text(c)&&tag.test(c.topic||''));
    if(/^dramatis personae$/i.test(cat.name)&&children.length){plan.dramatis.push(cat.id);continue;}
    const n=/^E([1-9])$/i.exec(cat.name)?.[1];
    if(!n||!children.length)continue;
    const ids=new Set(children.map(c=>tag.exec(c.topic)[1]));
    const book=books.find(b=>ids.has(b.id)&&bookType(b)===n);
    if(ids.size!==1||!book){plan.skipped.push(cat.name);continue;}
    const [general]=planReading(book,await catalog.chapters(book,true));
    const byKey=new Map(children.map(c=>[tag.exec(c.topic)[2],c]));
    const keys=new Set(general.sections.flatMap(s=>[s.key,...s.mergedKeys||[]]));
    // A changed edition can reuse anchor numbers. Never guess what to delete.
    if(general.name!=='E'+n||byKey.size!==children.length||children.some(c=>{
      const job=publisher.get(c.id);
      return !keys.has(tag.exec(c.topic)[2])||job&&(job.book!==book.id||job.revision!==book.revision||job.chapter!==tag.exec(c.topic)[2]);
    })){plan.skipped.push(cat.name);continue;}
    const slots=general.sections.map(s=>{
      const current=byKey.get(s.key);
      return {key:s.key,id:current?.id,old:current?.name,name:s.name};
    });
    if([...all.values()].some(c=>c.parentId===cat.id&&!children.includes(c)&&slots.some(s=>s.name===c.name))){
      plan.skipped.push(cat.name);continue;
    }
    for(const c of children)if(!slots.some(s=>s.id===c.id)){
      plan.channels.push({id:c.id,parentId:cat.id,name:c.name,bookId:book.id,legacy:true});
    }
    plan.groups.push({id:cat.id,bookId:book.id,revision:book.revision,name:cat.name,slots});
  }
  return plan;
}
export function describe(plan){
  return [...plan.groups.map(g=>g.name+'\n'+g.slots.map(s=>'  '+(!s.id?'Criar canal vazio':s.old===s.name?'Manter':'Renomear #'+s.old+' →')+' #'+s.name).join('\n')),
    ...plan.channels.map(c=>'EXCLUIR com todas as mensagens: #'+c.name+' ('+c.id+')'),
    ...plan.skipped.map(n=>'Preservar '+n+' — confira versão, canais e marcadores.'),
    plan.dramatis.length?'Mover Dramatis Personae e seus canais para o fim.':'Dramatis Personae não identificado.'].join('\n\n');
}
export async function reorder(i,publisher,catalog,attachment){
  const guild=i.guild,all=await guild.channels.fetch();
  const plan=await preview(all,catalog,publisher);
  const key=guild.id+':'+i.user.id;
  const digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  if(!i.options.getBoolean('confirmar')){
    previews.set(key,{digest,until:Date.now()+600000});
    return i.editReply({content:'Prévia de '+plan.groups.length+' tipos. '+plan.channels.length+' canais excedentes serão excluídos com TODAS as mensagens. Confira o arquivo antes de usar /reorganizar confirmar: verdadeiro em até 10 minutos. Não republica textos.',files:[attachment('reorganizacao.txt',describe(plan))]});
  }
  const prev=previews.get(key);
  if(!prev||prev.until<Date.now()||prev.digest!==digest)throw new Error('Gere uma nova prévia com /reorganizar antes de confirmar.');
  if(plan.channels.some(c=>c.id===i.channelId))throw new Error('Confirme em um canal fora da lista de exclusão.');
  previews.delete(key);
  const me=await guild.members.fetchMe();
  const required=plan.groups.flatMap(g=>[g.id,...g.slots.map(s=>s.id).filter(Boolean)]);
  for(const id of [...required,...plan.dramatis])if(!all.get(id).permissionsFor(me)?.has(P.ManageChannels))throw new Error('Sem permissão para gerenciar '+all.get(id).name);
  await i.editReply('Aplicando a organização confirmada…');
  if(plan.channels.length){
    const result=await executeCleanup({guild,publisher,plan,entries:await readOwnership(publisher)});
    if(result.errors.length)throw new Error(result.errors.join('\n'));
  }
  for(const group of plan.groups){
    for(const s of group.slots){
      if(!s.id){
        const c=await guild.channels.create({type:T.GuildText,name:s.name,parent:group.id,topic:'biblioteca:'+group.bookId+':'+s.key,reason:'Estrutura comum dos eneatipos'});
        s.id=c.id;
        await recordCreated(publisher,c,group.bookId);
      }else if(s.name!==s.old)await all.get(s.id).setName(s.name,'Estrutura comum dos eneatipos');
    }
    await guild.channels.setPositions(group.slots.map((s,position)=>({channel:s.id,position})));
  }
  // A category move includes all children without detaching or reordering them.
  for(const id of plan.dramatis){
    const categories=all.filter(c=>c.type===T.GuildCategory);
    await all.get(id).setPosition(categories.size-1);
  }
  const filter=await syncFilter(guild,publisher);
  return i.editReply('Organização concluída. Tipos: '+plan.groups.length+'. Excluídos: '+plan.channels.length+'. Dramatis no fim: '+(plan.dramatis.length?'sim':'não encontrado')+'.'+(plan.skipped.length?' Preservados: '+plan.skipped.join(', '):'')+(filter?.warnings.length?' Confira as permissões com /filtro.':''));
}
