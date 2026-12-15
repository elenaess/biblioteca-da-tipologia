import test from 'node:test';
import assert from 'node:assert/strict';
import {planReading,describePlan,organizeGuild} from '../src/organizer.mjs';
const node=(title,chapterId,anchor,children=[])=>({title,chapterId,anchor,children});
const book={id:'book',title:'Eneatipo 1 - Ira',toc:[
 node('Introdução','a','s1'),
 node('Liber One — E1 Conservação','a','s2',[
  node('1. A paixão na esfera do instinto','a','s3'),
  node('2. A necessidade neurótica característica: preocupação','c','s4')
 ]),
 node('Liber Duo — E1 Sexual','c','s5',[node('1. A paixão na esfera do instinto','c','s6')]),
 node('Equivalências acadêmicas','d','s7')
]};
const chapters=[
 {id:'a',html:'<h1 id="s1">Introdução</h1><p>Geral</p><h1 id="s2">Liber One — E1 Conservação</h1><p>Créditos</p><h2 id="s3">1. A paixão na esfera do instinto</h2><p>Início</p>'},
 {id:'b',html:'<p>Continuação sem cabeçalho</p>'},
 {id:'c',html:'<p>Final da paixão</p><h2 id="s4">2. A necessidade neurótica característica: preocupação</h2><p>Preocupação.</p><h1 id="s5">Liber Duo — E1 Sexual</h1><h2 id="s6">1. A paixão na esfera do instinto</h2><p>Outro subtipo.</p>'},
 {id:'d',html:'<h1 id="s7">Equivalências acadêmicas</h1><p>Apêndice</p>'}
];
test('TOC real agrupa subtipos e mantém continuação no canal correto',()=>{
 const plan=planReading(book,chapters);
 assert.deepEqual(plan.map(g=>g.name),['E1','SP1','SX1']);
 const sp=plan[1];
 assert.deepEqual(sp.sections.map(s=>s.name),['créditos','paixão','preocupação']);
 const passion=sp.sections[1].messages.join('\n');
 assert.match(passion,/Início/);assert.match(passion,/Continuação sem cabeçalho/);assert.match(passion,/Final da paixão/);
 assert.doesNotMatch(passion,/Preocupação\./);
 assert.match(plan[0].sections.find(s=>s.name==='equivalências-acadêmicas').messages.join('\n'),/Apêndice/);
 assert.match(describePlan(plan),/# paixão/);
 assert.ok(plan.flatMap(g=>g.sections).flatMap(s=>s.messages).every(m=>m.length<=1950));
});
test('falha antes de criar canais quando falta uma âncora',()=>{
 assert.throws(()=>planReading(book,chapters.slice(0,3)),/índice não corresponde/);
});

import {Collection,ChannelType} from 'discord.js';

function sixFixture(){
 const toc=[],input=[];
 function section(title,children=[]){
   const id='chapter-'+String(input.length).padStart(4,'0');
   input.push({id,html:'<h1 id="section-0">'+title+'</h1><p>Texto '+id+'</p>'});
   return node(title,id,'section-0',children);
 }
 toc.push(section('Eneatipo 6 — Covardes, desafiadores e fanáticos'));
 toc.push(section('Introdução — Principais diferenças entre E6 Conservação, E6 Sexual e E6 Social'));
 for(const [number,sub] of [['I','Conservação'],['II','Sexual'],['III','Social']]){
   const top=section('Livro '+number+' — E6 '+sub);
   top.children.push(section('1. Como o medo atua no instinto '+(number==='I'?'de conservação':sub.toLowerCase())),
     section('5. Emoções e fantasia'),section('8. O amor'));
   toc.push(top,section('E6 '+sub+' — Uma autobiografia'));
 }
 toc.push(section('Apêndice — O E6 na literatura acadêmica'));
 const book={id:'six',title:'Eneatipo 6',toc};
 return {book,plan:planReading(book,input)};
}
test('E6 separa introdução, livros e autobiografias sem abreviar o texto',()=>{
 const {plan}=sixFixture();
 assert.deepEqual(plan.map(g=>g.name),['E6','SP6','SX6','SO6']);
 assert.deepEqual(plan[0].sections.map(s=>s.name),['medo','apresentação','prólogo','introdução','equivalências-acadêmicas','notas-e-referências','bibliografia']);
 for(const g of plan.slice(1)){
   assert.deepEqual(g.sections.map(s=>s.name),['créditos','paixão','emocionalidade-e-fantasia','amor','autobiografia']);
   assert.match(g.sections[1].messages.join(' '),/COMO O MEDO ATUA NO INSTINTO/);
 }
 for(const s of plan.flatMap(g=>g.sections).filter(s=>!s.reserved))assert.ok(s.messages.join(' ').includes('Texto '+s.key.split(':')[0]));
});
test('E6 corrige canais identificados sem reenviar nem sobrescrever nomes manuais',async()=>{
 const {book,plan}=sixFixture(),all=new Collection();
 const permissionsFor=()=>({has:()=>true});
 const edits=[];
 for(const group of plan){
   all.set(group.name,{name:group.name,id:group.name,type:ChannelType.GuildCategory,permissionsFor});
   for(const s of group.sections){
     const channel={id:s.key,parentId:group.name,name:s.name,type:ChannelType.GuildText,permissionsFor,
       topic:'biblioteca:six:'+s.key,async edit(o){
         edits.push(o);
         if(o.parent){assert.equal(o.lockPermissions,false);this.parentId=o.parent;}
         if(o.name)this.name=o.name;
       }};
     if(s.name==='introdução'){channel.parentId='SO6';channel.name='créditos';}
     if(s.name==='créditos'&&group.name==='SO6')channel.name='créditos-2';
     if(s.name==='autobiografia'){channel.parentId='E6';channel.name='autobiografia'+(['SP6','SX6','SO6'].indexOf(group.name)?'-'+plan.indexOf(group):'');}
     if(s.name==='amor')channel.name='nome-manual';
     all.set(s.key,channel);
   }
 }
 const guild={members:{fetchMe:async()=>({permissions:permissionsFor()})},channels:{fetch:async()=>all}};
 const opts={guild,book,plan,publish:false,publisher:{},onReady:async()=>{}};
 await organizeGuild(opts);
 assert.equal(edits.length,5);
 for(const g of plan)for(const s of g.sections){
   assert.equal(all.get(s.key).parentId,g.name);
   assert.equal(all.get(s.key).name,s.name==='amor'?'nome-manual':s.name);
 }
 await organizeGuild(opts);
 assert.equal(edits.length,5);
});
