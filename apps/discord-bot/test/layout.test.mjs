import test from 'node:test';
import assert from 'node:assert/strict';
import {syntaxLayout,genericCategory,dramatisLayout} from '../src/layout.mjs';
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

test('Dramatis has one category, 30 channels and preserves every source segment',()=>{
 let seq=0;const html=[];const make=(title,level=1)=>{
  const n=node(title,++seq);html.push('<h'+level+' id="'+n.anchor+'">'+title+'</h'+level+'><p>Marcador '+seq+' fim.</p>');return n;
 };
 const toc=[make('Dramatis personae na tragicomédia da vida'),make('Prefácio')];
 toc[1].children=[make('A psicologia dos eneatipos',2),make('O eneagrama',2)];
 for(let n=1;n<=9;n++){
  const top=make(n+'. Tipo '+n);
  top.children=[make('A psicodinâmica comparativa dos subtipos',2),make('E'+n+' Conservação: exemplo',2),make('E'+n+' Sexual: exemplo',2),make(n===9?'Os joviais E9 sociais':'E'+n+' Social: exemplo',2)];
  toc.push(top);
 }
 toc.push(make('Palavras finais aos leitores'),make('Notas'));
 const rows=dramatisLayout(toc);
 assert.equal(rows.length,30);
 assert.deepEqual(rows.slice(0,6).map(r=>r.name),['prefácio','introdução','índice','sp9','sx9','so9']);
 const plan=planReading({title:'Dramatis Personae',toc},[{id:'chapter-0001',html:html.join('')}]);
 assert.equal(plan.length,1);assert.equal(plan[0].sections.length,30);
 const all=plan[0].sections.flatMap(s=>s.messages).join('\n');
 for(let i=1;i<=seq;i++)assert.equal(all.split('Marcador '+i+' fim.').length,2,'segment '+i);
 assert.ok(plan[0].sections.every(s=>s.messages.every(m=>m.length<=1950)));
 assert.match(plan[0].sections.find(s=>s.name==='introdução').messages.join('\n'),/psicodinâmica comparativa/);
 assert.match(plan[0].sections.find(s=>s.name==='índice').messages.join('\n'),/Material complementar/);
});
