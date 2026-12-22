import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Collection,PermissionsBitField,PermissionFlagsBits as P} from 'discord.js';
import {planReading} from '../src/organizer.mjs';
import {choose,target,menu,syncFilter,panel,checkRole} from '../src/filter.mjs';
import {preview,reorder} from '../src/reorder.mjs';
import {baseNames} from '../src/types.mjs';
const id='11111111-1111-1111-1111-111111111111';
function fixture(n,extra=[]){
 const titles=['Eneatipo '+n,'Introdução','Apresentação','Índice',...extra];
 const toc=titles.map((title,i)=>({title,chapterId:'chapter-'+i,anchor:'section-0'}));
 const book={title:titles[0],id,toc};
 const chapters=toc.map(t=>({id:t.chapterId,html:'<h1 id="section-0">'+t.title+'</h1><p>Texto '+t.chapterId+'</p>'}));
 return {book,chapters};
}
test('todos os tipos têm a mesma base, sem inventar textos, e notas opcionais',()=>{
 for(let n=1;n<=9;n++){
   const {book,chapters}=fixture(n,n===9?['Posfácio do tradutor']:[]);
   const [g]=planReading(book,chapters);
   assert.deepEqual(g.sections.map(s=>s.name),baseNames(n).slice(0,n===9?8:7));
   assert.deepEqual(g.sections[2].messages,[]);
   assert.match(g.sections[0].messages.join(' '),/Texto chapter-3/);
   assert.equal(g.sections.flatMap(s=>s.messages).join(' ').match(/Texto chapter-/g).length,chapters.length);
 }
});
test('filtro mapeia os nove grupos e os 27 subtipos do Dramatis',()=>{
 for(let i=1;i<=9;i++){
   for(const code of ['SP','SX','SO']){
     assert.equal(target(code+i,'amor'),String(i));
     assert.equal(target('Dramatis Personae',code.toLowerCase()+i),String(i));
   }
   assert.equal(target('E'+i,'introdução'),String(i));
 }
 for(const s of ['índice','introdução','prefácio'])assert.equal(target('Dramatis Personae',s),undefined);
 assert.equal(target('Equipe','sp6'),undefined);
 assert.equal(panel().components[0].toJSON().components.length,1);
 assert.equal(menu(['1'])[0].toJSON().components[0].options.length,9);
 assert.throws(()=>checkRole({name:'Biblioteca · E1',editable:true,permissions:{bitfield:8n}},'1'));
});
test('painel persiste, troca apenas cargos de leitura e preserva canais privados e manuais',async t=>{
 const p={dir:await mkdtemp(join(tmpdir(),'leituras-'))};
 t.after(()=>rm(p.dir,{recursive:true,force:true}));
 const roles=new Collection(),all=new Collection(),held=new Map([['manual',true]]);
 const member={roles:{cache:held,add:async id=>held.set(id,true),remove:async id=>held.delete(id)}};
 const me={id:'bot',permissions:{has:()=>true}};
 const guild={id:'server',roles:{everyone:{id:'server'},fetch:async()=>roles,create:async o=>{
   const r={id:'r'+roles.size,name:o.name,editable:true,permissions:new PermissionsBitField(0n)};
   roles.set(r.id,r);return r;
 }},members:{fetchMe:async()=>me,fetch:async()=>member},channels:{fetch:async()=>all}};
 all.set('cat',{type:4,name:'SX6'});
 for(const name of ['amor','manual','privado']){
   const cache=new Collection();
   all.set(name,{id:name,name,parentId:'cat',type:0,topic:name==='manual'?null:'biblioteca:'+id+':chapter-1:section-0',
     permissionsFor:r=>({has:()=>r===me||name!=='privado'}),
     permissionOverwrites:{cache,edit:async(r,o)=>cache.set(r.id||r,{id:r.id||r,allow:new PermissionsBitField(o.ViewChannel?P.ViewChannel:0n),deny:new PermissionsBitField(o.ViewChannel===false?P.ViewChannel:0n)})}});
 }
 const post={id:'painel',send:async()=>({id:'panel'})};
 await syncFilter(guild,p,post);await syncFilter(guild,p);
 assert.equal(roles.size,9);
 const access=all.get('amor').permissionOverwrites.cache;
 assert.ok(access.get('server').deny.has(P.ViewChannel));
 assert.ok(access.get('r5').allow.has(P.ViewChannel));
 assert.equal(all.get('manual').permissionOverwrites.cache.size,0);
 assert.equal(all.get('privado').permissionOverwrites.cache.size,0);
 const i={guild,guildId:guild.id,user:{id:'a'},message:{author:me},client:{user:me},deferUpdate:async()=>{},editReply:async()=>{},customId:'leituras:salvar',values:['3','6']};
 await choose(i,p);assert.deepEqual([...held.keys()],['manual','r2','r5']);
 await choose({...i,values:['6']},p);assert.deepEqual([...held.keys()],['manual','r5']);
 await choose({...i,customId:'leituras:limpar'},p);assert.deepEqual([...held.keys()],['manual']);
});
test('prévia só inclui excedentes marcados e exige confirmação, Dramatis vai para o fim',async()=>{
 const {book,chapters}=fixture(1);
 const catalog={books:async()=>[book],chapters:async()=>chapters},p={get:()=>null,dir:'/nonexistent'};
 const all=new Collection(),permissionsFor=()=>({has:()=>true});
 let end;
 all.set('dp',{type:4,name:'Dramatis Personae',id:'dp',rawPosition:0,permissionsFor});
 all.set('type',{type:4,name:'E1',id:'type',rawPosition:1,permissionsFor});
 for(let i=0;i<4;i++)all.set(String(i),{id:String(i),parentId:'type',name:'item'+i,topic:'biblioteca:'+id+':chapter-'+i+':section-0',type:0});
 all.set('manual',{id:'manual',parentId:'type',name:'chat',type:0});
 all.set('sp1',{id:'sp1',name:'sp1',type:0,parentId:'dp',topic:all.get('1').topic});
 assert.deepEqual((await preview(all,catalog,p)).channels.map(c=>c.id),['3']);
 all.get('type').name='Equipe';
 const i={user:{id:'u'},guild:{id:'g',channels:{fetch:async()=>all,setPositions:async rows=>{end=rows.find(x=>x.channel==='dp').position;}},members:{fetchMe:async()=>({})}},options:{getBoolean:()=>true},editReply:async()=>{}};
 await assert.rejects(reorder(i,p,catalog),/prévia/);
 i.options.getBoolean=()=>false;await reorder(i,p,catalog,()=>null);
 assert.equal(end,undefined);
 i.options.getBoolean=()=>true;await reorder(i,p,catalog);
 assert.equal(end,1);
});
test('ordena os blocos 9, 8, 1 a 7 com subtipos, sem alterar categorias manuais',async()=>{
 const all=new Collection(),catalog={books:async()=>[]};
 const expected=[9,8,1,2,3,4,5,6,7].flatMap(n=>['E','SP','SX','SO'].map(p=>p+n));
 const initial=['Avisos','Dramatis Personae',...expected.slice().reverse(),'Equipe'];
 for(const [rawPosition,name] of initial.entries()){
   all.set(name,{id:name,type:4,name,rawPosition});
   if(!['Avisos','Equipe'].includes(name))all.set('#'+name,{type:0,parentId:name,topic:'biblioteca:'+id+':chapter-1:section-0'});
 }
 const {order}=await preview(all,catalog,{});
 assert.deepEqual(order.map(c=>c.name),[...expected,'Dramatis Personae']);
 assert.equal(order[0].position,1);
 assert.equal(order.at(-1).position,initial.length-1);
 for(const row of order)all.get(row.channel).rawPosition=row.position;
 all.get('Equipe').rawPosition=initial.length-2;
 assert.ok((await preview(all,catalog,{})).order.every(c=>!c.changed));
 for(const k of ['SP9','E8','SX1','E4','SO7'])all.delete(k);
 const partial=await preview(all,catalog,{});
 assert.deepEqual(partial.order.map(c=>c.name),[...expected.filter(x=>all.has(x)),'Dramatis Personae']);
});
