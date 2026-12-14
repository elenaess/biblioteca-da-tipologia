import test from 'node:test';
import assert from 'node:assert/strict';
import {syntaxLayout,genericCategory} from '../src/layout.mjs';
import {planReading} from '../src/organizer.mjs';
const node=(title,n,children=[])=>({title,chapterId:'chapter-0001',anchor:'section-'+n,children});
test('Sintaxe groups all four aspects and keeps type codes and credits',()=>{
 const toc=[node('A Sintaxe do Amor',1),node('Introdução à Psicosofia',2,[
  node('Primeira função',3),node('Paleta dos sentimentos',4),node('“O Observador” (4ª Emoção)1',5),
  node('Para todo sábio, basta simplicidade',6),node('“O Dogmático” (1ª Lógica)',7),
  node('Me foi dado um corpo…',8),node('“O Trabalhador” (2ª Física)',9),
  node('O mundo como vontade e representação',10),node('“O Burguês” (3ª Vontade)',11)
 ]),node('Os Psicotipos',12,[node('Alexandre Tvardovsky (VFEL)',13)]),node('As Relações Interpessoais',14,[node('Eros',15)])];
 const rows=syntaxLayout(toc);
 for(const [group,name] of [['Emoção','4E'],['Lógica','1L'],['Física','2F'],['Vontade','3V'],['Psicotipos','VFEL'],['Relações interpessoais','Eros']])assert.ok(rows.some(r=>r.group===group&&r.name===name));
 assert.equal(rows.length,15);
 assert.equal(new Set(rows.map(r=>r.node.anchor)).size,15);
});
test('generic work preserves nested headings without inventing DP categories',()=>{
 const book={title:'A natureza dual do homem',toc:[node('Apresentação',1,[node('Créditos',2)]),node('Complementaridade',3)]};
 const html='<h1 id="section-1">Apresentação</h1><h2 id="section-2">Créditos</h2><p>Texto interno.</p><h1 id="section-3">Complementaridade</h1><p>Outro texto.</p>';
 const plan=planReading(book,[{id:'chapter-0001',html}]);
 assert.equal(plan.length,1);assert.equal(plan[0].name,book.title);
 assert.equal(plan[0].sections.length,2);
 assert.match(plan[0].sections[0].messages.join('\n'),/Texto interno/);
});
test('TXT without TOC uses chapter boundaries and respects category capacity',()=>{
 const book={title:'Livro de teste',toc:[]};
 const chapters=Array.from({length:51},(_,i)=>({id:'chapter-'+i,title:'Parte '+i,plain_text:'Texto '+i}));
 const plan=planReading(book,chapters);
 assert.deepEqual(plan.map(g=>g.sections.length),[50,1]);
 assert.equal(plan[1].name,genericCategory(book,1));
 assert.match(plan[1].sections[0].messages.join('\n'),/Texto 50/);
});
