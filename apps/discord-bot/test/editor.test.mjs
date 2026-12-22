import test from 'node:test';
import assert from 'node:assert/strict';
import {applyEdit,fingerprint,parseMessageId,editModal} from '../src/editor.mjs';
const make=()=>{
  const message={id:'123456789012345678',channelId:'channel',author:{id:'bot'},content:'Original',async edit(options){this.content=options.content;assert.deepEqual(options.allowedMentions.parse,[]);}};
  const job={status:'complete',pending:null,ids:[message.id],messages:['Original']};
  const publisher={get:()=>job,running:new Set(),channel:async()=>({messages:{fetch:async()=>message}}),save:async()=>{}};
  const args={publisher,channelId:'channel',messageId:message.id,expected:fingerprint('Original'),text:'**Editado**',botId:'bot',editorId:'admin'};
  return {message,job,publisher,args};
};
test('edita no lugar, mantém ID e texto original para relatório',async()=>{
  const {message,job,args}=make();
  assert.equal(await applyEdit(args),true);
  assert.equal(message.content,'**Editado**');
  assert.deepEqual(job.ids,[message.id]);assert.deepEqual(job.messages,['Original']);
  assert.equal(job.manualEdits[message.id].original,'Original');
  await applyEdit({...args,expected:fingerprint('**Editado**'),text:'Outra edição'});
  assert.equal(job.manualEdits[message.id].original,'Original');
  assert.equal(job.manualEdits[message.id].content,'Outra edição');
});
test('rejeita conflitos, envio em andamento, texto grande e autor errado',async()=>{
  const {message,job,args}=make();
  await assert.rejects(applyEdit({...args,expected:'antigo'}),/mudou/);
  await assert.rejects(applyEdit({...args,text:'a'.repeat(1951)}),/1.950/);
  job.status='running';await assert.rejects(applyEdit(args),/conclusão/);
  job.status='complete';message.author.id='outro';await assert.rejects(applyEdit(args),/próprio bot/);
});
test('modal contém texto original e limite',()=>{
  const {message}=make();const json=editModal(message).toJSON();
  assert.equal(json.components[0].components[0].value,'Original');
  assert.equal(json.components[0].components[0].max_length,1950);
});
test('link só pode apontar para o canal atual',()=>{
  const guild='123456789012345678',channel='223456789012345678',id='323456789012345678';
  assert.equal(parseMessageId('https://discord.com/channels/'+guild+'/'+channel+'/'+id,guild,channel),id);
  assert.throws(()=>parseMessageId('https://discord.com/channels/'+guild+'/'+channel+'/'+id,guild,id));
});
