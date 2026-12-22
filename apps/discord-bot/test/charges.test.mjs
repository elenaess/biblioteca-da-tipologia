import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Collection,ChannelType} from 'discord.js';
import {charges,imagePayload} from '../src/charges.mjs';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
function fixture(){
 const node=(title,anchor)=>({title,anchor,chapterId:'chapter-1'});
 const book={id:'abc',title:'Eneatipo 6',toc:[{...node('Livro II — E6 Sexual','section-1'),children:[
   node('11. Piadas e charges','section-2'),node('12. Processo de transformação','section-3')
 ]}]};
 const html='<h1 id="section-1">Créditos</h1><img src="https://example.org/capa.jpg"><h2 id="section-2">11. Piadas e charges</h2><p>Piada</p><img src="'+png+'" alt="Charge"><img src="'+png+'">';
 const tail='<img src="https://example.org/segunda.jpg"><h2 id="section-3">12. Processo de transformação</h2><img src="https://example.org/fim.jpg">';
 const catalog={books:async()=>[book]};
 catalog.chapters=async()=>[{id:'chapter-1',html:html+tail}];
 const cache=new Collection(),posts=[];
 const channel={id:'c',parentId:'sx',type:ChannelType.GuildText,topic:'biblioteca:abc:chapter-1:section-2',permissionsFor:()=>({has:()=>true}),messages:{fetch:async()=>cache},
  send:async body=>{
   posts.push(body);
   const m={id:String(posts.length),author:{id:'bot'},attachments:body.files||[],embeds:body.embeds||[]};
   cache.set(m.id,m);return m;
  }};
 const all=new Collection([['sx',{name:'SX6',type:4}],['c',channel]]);
 const job={status:'complete',book:'abc',chapter:'chapter-1:section-2',ids:['text']};
 const run=(confirm,allow=new Set())=>charges({options:{getBoolean:()=>confirm,getString:()=>null},guild:{channels:{fetch:async()=>all},members:{fetchMe:async()=>({id:'bot'})}},editReply:async()=>{}},catalog,{get:()=>job,save:async()=>{}},allow,()=>null);
 return {run,posts,channel,job,all,cache};
}
test('charges publica apenas imagens da seção, na ordem, sem repetir texto ou anexos',async()=>{
 const {run,posts,job,cache}=fixture();
 await run(false);assert.equal(posts.length,0);
 await run(true);assert.equal(posts.length,2);
 assert.ok(Buffer.isBuffer(posts[0].files[0].attachment));
 assert.equal(posts[1].embeds[0].image.url,'https://example.org/segunda.jpg');
 assert.ok(posts.every(x=>!x.content));
 assert.deepEqual(job.ids,['text']);assert.deepEqual(job.chargeIds,['1','2']);
 await run(true);assert.equal(posts.length,2);
 cache.delete('2');await run(true);assert.equal(posts.length,3);
});
test('charges respeita canais autorizados, publicações incompletas e subtipo de destino',async()=>{
 const {run,posts,job,all}=fixture();
 await run(true,new Set(['outro']));
 job.status='paused';await run(true);
 job.status='complete';all.get('sx').name='SP6';await run(true);
 assert.equal(posts.length,0);
});
test('charges rejeita dados inválidos e fontes locais',()=>{
 for(const src of ['data:image/png;base64,AAAA','file:///tmp/a','javascript:x',''])assert.throws(()=>imagePayload({src}));
});
