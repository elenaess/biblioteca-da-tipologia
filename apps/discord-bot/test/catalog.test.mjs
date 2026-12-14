import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalog} from '../src/catalog.mjs';
test('recusa chave secreta',()=>assert.throws(()=>createCatalog('https://example.com','sb_secret_test')));
test('catálogo aceita todos os temas, mantendo status e formato',async t=>{
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url.searchParams.get('books.status'),'eq.published');
    assert.equal(url.searchParams.has('books.topics'),false);
    assert.equal(url.searchParams.get('format'),'in.(markdown,txt)');
    assert.equal(url.searchParams.get('processing_status'),'eq.ready');
    assert.equal(options.headers.apikey,'sb_publishable_test');
    return new Response(JSON.stringify([{book_id:'1',revision:'r',format:'markdown',books:{id:'1',title:'Livro',authors:[],topics:['psicossofia'],status:'published'}}]));
  });
  const catalog=createCatalog('https://example.com','sb_publishable_test');
  assert.equal((await catalog.books())[0].title,'Livro');
});
