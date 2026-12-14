import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEditorial,cleanTitle} from '../src/editorial.mjs';
import {joinQuoteAttributions,joinAdjacentQuotes} from '../src/quotes.mjs';
import {formatReading} from '../src/formatter.mjs';
import {compareModel} from '../src/model.mjs';
test('signed quotation with two dashes',()=>{
  const input='> “Citação.”\n\n> — *-MERCE FALCÓ*\n\nTexto.';
  assert.equal(joinQuoteAttributions(input).text,'> “Citação.” — *MERCE FALCÓ*\n\nTexto.');
});
test('separates source-like Roman and letter markers',()=>{
  assert.equal(normalizeEditorial('I.“Um.” II.“Dois.” III.“Três.”').text,'I. “Um.”\nII. “Dois.”\nIII. “Três.”');
  assert.equal(normalizeEditorial('b)**Reestruturação**: texto. c)**Outro**: texto.').text,'b) **Reestruturação**: texto.\nc) **Outro**: texto.');
  assert.equal(normalizeEditorial('I. Um\nII. Dois\nII. Três\nIV. Quatro').text,'I. Um\nII. Dois\nIII. Três\nIV. Quatro');
  assert.equal(normalizeEditorial('1.5 — 2.0; auto-observação').text,'1.5 — 2.0; auto-observação');
});
test('strips editorial Liber prefix, not prose',()=>{
  assert.equal(cleanTitle('Liber Tertius — E1 Social'),'E1 Social');
  assert.equal(cleanTitle('LIBER ONE — E1 CONSERVAÇÃO'),'E1 CONSERVAÇÃO');
  assert.equal(normalizeEditorial('Um livro chamado Liber One.').text,'Um livro chamado Liber One.');
});
test('cross-message correction requires room and remaining text',()=>{
  assert.deepEqual(joinAdjacentQuotes('> “Citação.”','> — *AUTOR*\n\nTexto.'),{previous:'> “Citação.” — *AUTOR*',current:'Texto.'});
  assert.deepEqual(joinAdjacentQuotes('> “Citação.”','> — *AUTOR*'),{blocked:true});
});
test('formatter uses common editorial rules',()=>{
  const result=formatReading({title:'Liber One — E1 Conservação'},[{html:'<p>I.“Um.” II.“Dois.”</p><blockquote><p>“Texto.”</p><p>— <em>-AUTOR</em></p></blockquote>',title:'',plain_text:''}]).join('\n');
  assert.match(result,/E1 CONSERVAÇÃO/);assert.doesNotMatch(result,/LIBER ONE/);
  assert.match(result,/I\. “Um\.”\nII\. “Dois\.”/);assert.match(result,/> “Texto\.” — \*AUTOR\*/);
});
test('compares saved structure and original publication',()=>{
 const base={channels:[{id:'a',name:'paixão',category:{name:'SP1'},expected:{name:'paixão',category:'SP1'},messages:[{id:'m',changed:false,current:'original'}]}],structure:[{id:'a',name:'paixão',position:1,parentId:'p'}]};
 const current={channels:[{...base.channels[0],name:'ira',messages:[{id:'m',changed:true,current:'editado'}]}],structure:[{...base.structure[0],name:'ira',position:2}]};
 const report=compareModel(current,base);assert.equal(report.edited,1);assert.equal(report.renamed,1);assert.equal(report.sinceSaved,1);assert.equal(report.structureChanges.length,1);
});
