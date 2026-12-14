import test from 'node:test';
import assert from 'node:assert/strict';
import {planReading,describePlan} from '../src/organizer.mjs';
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
 assert.match(plan[0].sections[1].messages.join('\n'),/Apêndice/);
 assert.match(describePlan(plan),/# paixão/);
 assert.ok(plan.flatMap(g=>g.sections).flatMap(s=>s.messages).every(m=>m.length<=1950));
});
test('falha antes de criar canais quando falta uma âncora',()=>{
 assert.throws(()=>planReading(book,chapters.slice(0,3)),/índice não corresponde/);
});
