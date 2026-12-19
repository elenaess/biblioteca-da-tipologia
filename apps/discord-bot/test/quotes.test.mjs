import test from 'node:test';
import assert from 'node:assert/strict';
import {joinQuoteAttributions} from '../src/quotes.mjs';
import {formatReading} from '../src/formatter.mjs';
test('joins signed quotation and preserves formatting and other content',()=>{
  const input='Texto **editado**.\n\n> “Citação.”\n\n> — *BLANCA MARTÍNEZ*\n\n> “Outra.”\n\n> *— SÉRGIO ISLA*\n\nFim.';
  const result=joinQuoteAttributions(input);
  assert.equal(result.joined,2);
  assert.equal(result.text,'Texto **editado**.\n\n> “Citação.” — *BLANCA MARTÍNEZ*\n\n> “Outra.” *— SÉRGIO ISLA*\n\nFim.');
  assert.equal(joinQuoteAttributions(result.text).joined,0);
});
test('leaves ordinary dialogue, isolated attribution and code intact',()=>{
  const input='> “Citação.”\n\n> — Não é um autor.\n\n> — AUTOR\n\n'+'\x60'.repeat(3)+'\n> “Código.”\n\n> — AUTOR\n'+'\x60'.repeat(3);
  assert.equal(joinQuoteAttributions(input).text,input);
});
test('new publications merge separate quote blocks and keep signature in final chunk',()=>{
  const html='<blockquote><p>“'+('texto '.repeat(400))+'fim.”</p></blockquote><blockquote><p><em>— AUTOR</em></p></blockquote>';
  const result=formatReading({title:'Teste'},[{html,title:'',plain_text:''}],300);
  assert.ok(result.every(m=>m.length<=300));
  assert.match(result.at(-1),/fim\.” \*— AUTOR\*$/);
  assert.ok(!result.some(m=>m.startsWith('> *— AUTOR')));
});
