import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{verifiedUid} from './index.mjs';
import {planUsers,matches} from '../../scripts/migration/import_firebase.mjs';
const uid='fe84d666-4021-4fdd-9679-237dccf3b111';
const secret='this-is-a-staging-secret-for-unit-tests-only';
const project='test-firebase-project';
const env={MIGRATION_PREVIEW_TOKEN:secret,FIREBASE_PROJECT_ID:project,FIREBASE_WEB_API_KEY:'test-api-key'};
const req=(path,headers={},method='GET')=>new Request('https://example.test'+path,{method,headers});
test('preview fails closed, unsupported methods cannot write',async()=>{
  assert.equal((await worker.fetch(req('/v1/health'),{})).status,404);
  assert.equal((await worker.fetch(req('/v1/health'),env)).status,404);
  assert.equal((await worker.fetch(req('/v1/health',{'X-Migration-Preview':secret},'POST'),env)).status,405);
});
test('only matching trusted Firebase account and Google subject grants identity',async()=>{
  const now=Math.floor(Date.now()/1000);
  const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const token=enc({alg:'RS256',kid:'example'})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,exp:now+60,iat:now,auth_time:now,firebase:{sign_in_provider:'google.com'}})+'.not-a-real-signature';
  const r=req('/v1/me',{Authorization:'Bearer '+token});
  const db={prepare:()=>({bind:()=>({first:async()=>({subject:'subject-1'})})})};
  assert.equal(await verifiedUid(r,{...env,DB:db},async()=>new Response(null,{status:401})),null);
  assert.equal(await verifiedUid(r,{...env,DB:db},async()=>Response.json({users:[{localId:uid,providerUserInfo:[{providerId:'google.com',federatedId:'wrong'}]}]})),null);
  assert.equal(await verifiedUid(r,{...env,DB:db},async()=>Response.json({users:[{localId:uid,providerUserInfo:[{providerId:'google.com',federatedId:'subject-1'}]}]})),uid);
});
test('R2 originals use fixed keys, validated sizes and explicit ranges',async()=>{
  const E={...env,DB:{prepare:(sql)=>({bind:(id)=>({first:async()=>{assert.match(sql,/status='published'/);assert.equal(id,uid);return {id,source_type:'upload',file_path:id+'/file.pdf',file_size:3}}})})},FILES:{head:async()=>({size:3,httpEtag:'"abc"',etag:'abc'}),get:async(key,opts)=>{assert.equal(key,'library-files/'+uid+'/file.pdf');assert.deepEqual(opts.range,{offset:1,length:2});return {body:'bc'}}}};
  const r=await worker.fetch(req('/v1/catalog/books/'+uid+'/original',{'X-Migration-Preview':secret,Range:'bytes=1-2'}),E);
  assert.equal(r.status,206);assert.equal(r.headers.get('Content-Range'),'bytes 1-2/3');assert.equal(await r.text(),'bc');
});
test('Firebase migration preserves UIDs and keeps Discord placeholders email-free',()=>{
  const second='602f191e-a2e5-4085-b4fe-428e70c68eb8';
  const planned=planUsers([{uid,email:'a@example.test',emailVerified:true,providerData:[{providerId:'google.com',uid:'google-subject'}]},{uid:second,email:'b@example.test',emailVerified:true}]);
  assert.equal(planned[0].providerData[0].uid,'google-subject');
  assert.deepEqual(planned[1],{uid:second});
  assert(matches({...planned[0],disabled:false},planned[0]));
  assert(!matches({...planned[0],email:'different@example.test'},planned[0]));
  assert.throws(()=>planUsers([{uid},{uid}]));
});
