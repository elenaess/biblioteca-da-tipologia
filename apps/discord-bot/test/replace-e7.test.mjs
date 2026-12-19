import test from 'node:test';
import assert from 'node:assert/strict';
import {ChannelType as T, Collection, PermissionsBitField, PermissionFlagsBits as P} from 'discord.js';
import {BOOK_ID,GROUPS,buildPlan,scopedCleanup,existingRole,categoryOrder,fingerprint,overwrites} from '../scripts/replace-e7.mjs';
const guildId='server',other='33333333-3333-3333-3333-333333333333';
const book={id:BOOK_ID,title:'Eneatipo 7 - Gula',revision:'rev',format:'markdown',toc:[]};
function fixture(){
 const toc=[],chapters=[];
 function section(title,depth=1){
   const id='chapter-'+chapters.length,anchor='section-0';
   chapters.push({id,html:'<h'+depth+' id="'+anchor+'">'+title+'</h'+depth+'><p>Texto '+id+'</p>'+(title.includes('Piadas')?'<img src="data:image/png;base64,abc" alt="Charge">':'')});
   return {title,chapterId:id,anchor,children:[]};
 }
 toc.push(section('Eneatipo 7 — Gula'),section('Apresentação'),section('Prólogo ao quarto volume'),section('Introdução — Principais contrastes entre os subtipos do E7'));
 for(const [i,sub] of ['Conservação','Sexual','Social'].entries()){
   const top=section('Livro '+['I','II','III'][i]+' — E7 '+sub);
   for(const [j,t] of ['A paixão na esfera do instinto e a gula','A necessidade neurótica característica','Estratégia interpessoal e ideias irracionais associadas','Outros traços característicos','Emocionalidade e fantasia','Infância','Persona e sombra','O amor','Personagem histórico','Exemplos cinematográficos e literários','Piadas e quadrinhos','Processo de transformação e recomendações terapêuticas','Autobiografia — Testemunho'].entries())
      top.children.push(section((j===12?'':(j+1)+'. ')+t,2));
   toc.push(top);
 }
 toc.push(section('Apêndice — Equivalências do E7 no meio acadêmico'),section('Bibliografia'),section('Sobre o autor e a obra'));
 return {book:{...book,toc},chapters};
}
function oldStructure(){
 const all=new Collection();
 for(const [i,name] of ['Dramatis Personae','Equipe','E9','SP7','E1','E7','SX7','SO7','E8','E6'].entries()){
   all.set(name,{id:name,name,type:T.GuildCategory,guildId,rawPosition:i});
   if(name!=='Equipe'){
     const id='channel-'+name;
     all.set(id,{id,name:'amor',type:T.GuildText,guildId,parentId:name,topic:'biblioteca:'+(GROUPS.includes(name)?BOOK_ID:other)+':chapter-1:section-0'});
   }
 }
 return all;
}
test('E7 atualizado: quatro grupos, canais completos, texto sem imagens',()=>{
 const f=fixture(),plan=buildPlan(f.book,f.chapters);
 assert.deepEqual(plan.map(g=>g.name),GROUPS);
 assert.deepEqual(plan.slice(1).map(g=>g.sections.length),[14,14,14]);
 assert.equal(plan.flatMap(g=>g.sections).length,49);
 for(const g of plan.slice(1)){
   assert.ok(g.sections.some(s=>s.name==='autobiografia'));
   assert.ok(g.sections.some(s=>s.name==='piadas-e-charges'));
   assert.ok(g.sections.flatMap(s=>s.messages).every(m=>m.length<=1950&&!m.includes('data:image')));
 }
 assert.throws(()=>buildPlan({...f.book,format:'txt'},f.chapters));
 assert.throws(()=>buildPlan({...f.book,toc:f.book.toc.filter(t=>!t.title.includes('Livro III'))},f.chapters));
});
test('limpeza exclusivamente da estrutura marcada de E7; Dramatis preservado',()=>{
 const all=oldStructure(),params={all,entries:{},jobs:{},guildId,book};
 const cleanup=scopedCleanup(params);
 assert.equal(cleanup.channels.length,4);
 assert.equal(cleanup.categories.length,4);
 assert.ok(cleanup.channels.every(c=>GROUPS.includes(c.parentId)));
 all.set('manual',{id:'manual',name:'chat',type:T.GuildText,guildId,parentId:'E7',topic:''});
 assert.throws(()=>scopedCleanup(params),/não reconhecida|manual/);
 all.delete('manual');
 all.get('channel-Dramatis Personae').topic='biblioteca:'+BOOK_ID+':chapter-2:section-0';
 assert.throws(()=>scopedCleanup(params),/fora de/);
});
test('mantém cargo E7 e restringe novas categorias/canais sem criar cargos',()=>{
 const role={id:'r7',name:'E7',permissions:new PermissionsBitField(0n),editable:true,managed:false};
 assert.equal(existingRole(new Collection([['r7',role]])),role);
 assert.throws(()=>existingRole(new Collection()),/exatamente um/);
 assert.throws(()=>existingRole(new Collection([['r7',role],['r8',{...role,id:'r8'}]])),/exatamente um/);
 const acl=overwrites(guildId,role.id,'bot');
 assert.deepEqual(acl.map(x=>x.id),[guildId,role.id,'bot']);
 assert.ok(acl[0].deny.includes(P.ViewChannel));
 assert.ok(acl[1].allow.includes(P.ViewChannel));
});
test('categorias em ordem 1–9 e Dramatis no fim; manuais não são gerenciadas',()=>{
 const {desired,managedIds}=categoryOrder(oldStructure());
 assert.deepEqual(desired.map(c=>c.name),['Equipe','E1','E6','E7','SP7','SX7','SO7','E8','E9','Dramatis Personae']);
 assert.ok(!managedIds.has('Equipe'));
});
test('confirmação vinculada à revisão, identidade do cargo e plano',()=>{
 const f=fixture(),plan=buildPlan(f.book,f.chapters),all=oldStructure();
 const cleanup=scopedCleanup({all,entries:{},jobs:{},guildId,book:f.book});
 const info={book:f.book,plan,cleanup,role:{id:'r7'},guildId};
 assert.equal(fingerprint(info),fingerprint(info));
 assert.notEqual(fingerprint(info),fingerprint({...info,role:{id:'new'}}));
 assert.notEqual(fingerprint(info),fingerprint({...info,book:{...f.book,revision:'new'}}));
});

test('criação e publicação simuladas: ACL desde a criação e somente envio de texto do E7',async t=>{
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {createAndPublish}=await import('../scripts/replace-e7.mjs');
 const dir=await mkdtemp(join(tmpdir(),'replace-e7-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const f=fixture(),plan=buildPlan(f.book,f.chapters);
 const all=new Collection(),jobs={},created=[],sent=[];
 const role={id:'r7'},me={id:'bot'};
 let seq=0;
 const guild={id:guildId,channels:{
   fetch:async()=>all,
   create:async options=>{
     assert.deepEqual(options.permissionOverwrites.map(o=>o.id),[guildId,role.id,me.id]);
     assert.ok(!('files' in options));
     const id=String(++seq),c={id,name:options.name,type:options.type,parentId:options.parent||null,guildId,
       topic:options.topic,rawPosition:options.position??seq,
       permissionsFor:()=>({has:()=>true}),
       permissionOverwrites:{cache:new Collection(options.permissionOverwrites.map(o=>[o.id,{allow:new PermissionsBitField(o.allow||[]),deny:new PermissionsBitField(o.deny||[])}]))}};
     all.set(id,c);created.push(c);return c;
   },
   setPositions:async rows=>{for(const r of rows)all.get(r.channel).rawPosition=r.position;}
 }};
 const publisher={dir,get:id=>jobs[id],create:async(id,b,key,messages)=>{
   assert.equal(b.id,BOOK_ID);
   assert.ok(messages.every(m=>typeof m==='string'&&!m.includes('data:image')));
   jobs[id]={status:'paused',messages};
 },start:async id=>{sent.push(id);jobs[id].status='complete';}};
 await createAndPublish(guild,publisher,{book:f.book,plan,role,me});
 assert.equal(created.filter(c=>c.type===T.GuildCategory).length,4);
 assert.equal(created.filter(c=>c.type===T.GuildText).length,49);
 assert.equal(sent.length,plan.flatMap(g=>g.sections).filter(s=>!s.reserved).length);
 assert.ok(sent.every(id=>all.get(id).topic.startsWith('biblioteca:'+BOOK_ID+':')));
});
