import test from 'node:test';
import assert from 'node:assert/strict';
import {formatReading,LIMIT} from '../src/formatter.mjs';
const book={title:'E8 Conservação',authors:['Autor']};
const chapter=(html,title='Paixão')=>({html,title,plain_text:''});
test('estética nativa, cabeçalhos, negritos, itálicos e citações',()=>{
  const result=formatReading(book,[chapter('<h2>Paixão</h2><p>Texto <strong>forte</strong> e <em>leve</em>.</p><blockquote><p>Uma citação.</p></blockquote><ul><li>Item</li></ul>')]).join('\n');
  assert.match(result,/E8 CONSERVAÇÃO/);assert.match(result,/## Paixão/);
  assert.match(result,/Texto \*\*forte\*\* e \*leve\*\./);
  assert.match(result,/> Uma citação\./);assert.match(result,/- Item/);
  assert.equal(result.match(/## Paixão/g).length,1);
});
test('parágrafos grandes, estilos fechados e limite por mensagem',()=>{
  const text='palavra '.repeat(900).trim();
  const result=formatReading(book,[chapter('<p><strong>'+text+'</strong></p>')]);
  assert.ok(result.length>2);
  for(const message of result){assert.ok(message.length<=LIMIT);assert.equal((message.match(/\*\*/g)||[]).length%2,0);}
  assert.equal(result.join(' ').match(/palavra/g).length,900);
});
test('palavra enorme e emoji não são descartados',()=>{
  const result=formatReading(book,[chapter('<p>'+ '😀'.repeat(3000)+'</p>')]);
  assert.equal(result.join('').match(/😀/gu).length,3000);
  for(const message of result)assert.ok(message.length<=LIMIT);
});
test('aspas e texto escapado, conteúdo ativo ignorado',()=>{
  const result=formatReading(book,[chapter('<script>NAO_PUBLICAR</script><p>2 &lt; 3; a * b</p><p><a href="javascript:alert(1)">link</a></p>')]).join('\n');
  assert.ok(!result.includes('NAO_PUBLICAR'));assert.ok(!result.includes('javascript:'));
  assert.ok(result.includes('2 \\< 3; a \\* b'));
});
test('tabelas e texto simples',()=>{
  const result=formatReading(book,[chapter('<table><tr><th>A</th><td>B</td></tr></table>'),{title:'TXT',html:'',plain_text:'Primeiro.\n\nSegundo.'}]).join('\n');
  assert.ok(result.includes('**A**  \\|  B'));assert.ok(result.includes('Primeiro.\n\nSegundo.'));
});
