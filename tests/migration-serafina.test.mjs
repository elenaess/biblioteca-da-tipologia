import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {createSerafinaHandler} from "../workers/migration-app/serafina.mjs";
const origin="https://preview.test",a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
const history=[{role:"user",content:"Private synthetic history"}];
function fixture(infer){
 const db=new DatabaseSync(":memory:");
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE auth_users(id TEXT PRIMARY KEY); CREATE TABLE profiles(id TEXT PRIMARY KEY,display_name TEXT); CREATE TABLE serafina_chats(user_id TEXT PRIMARY KEY REFERENCES auth_users(id),messages TEXT NOT NULL,updated_at TEXT NOT NULL);");
 for(const [id,name] of [[a,"Reader"],[b,"Other"]]){db.prepare("INSERT INTO auth_users VALUES(?)").run(id);db.prepare("INSERT INTO profiles VALUES(?,?)").run(id,name);}
 db.prepare("INSERT INTO serafina_chats VALUES(?,?,?)").run(a,JSON.stringify(history),"2026-12-22");
 db.exec(readFileSync(new URL("../scripts/migration/serafina-stage.sql",import.meta.url),"utf8"));
 const env={MIGRATION_READONLY:"true",MIGRATION_SERAFINA:"true",AI:{run:async(model,params)=>{
  assert.equal(model,"@cf/qwen/qwen3.8-27b");
  assert.match(params.messages[0].content,/Serafina/);
  assert.equal(params.messages.at(-1).content,"Olá");
  return {response:"Olá! Sou Serafina."};
 }},SUPABASE_PUBLISHABLE_KEY:"not-for-serafina",MIGRATION_ASSET_SECRET:"not-for-serafina",DB:{prepare(sql){const s=db.prepare(sql);const wrap=args=>({bind:(...v)=>wrap(v),first:async()=>s.get(...args)??null,run:async()=>({meta:{changes:s.run(...args).changes}})});return wrap([]);}}};
 const handle=createSerafinaHandler(async req=>{const id=req.headers.get("Authorization")?.slice(7);return [a,b].includes(id)?id:null;},infer);
 const req=(path,method="GET",id=a,data,extra={})=>handle(new Request(origin+path,{method,headers:{"Origin":origin,...(id?{Authorization:"Bearer "+id}:{}),...(data===undefined?{}:{"Content-Type":"application/json"}),...extra},body:data===undefined?undefined:JSON.stringify(data)}),env);
 return {req,db,env};
}
const chat="/api/morgana",route="/v1/me/serafina";
const body={messages:[{role:"user",content:"Olá"}],locale:"pt",speak:false};
test("additive history migration preserves existing data and isolates both accounts",async()=>{
 const f=fixture();
 const r=await f.req(route);assert.equal(r.status,200);assert.match(r.headers.get("Cache-Control"),/no-store/);
 assert.deepEqual((await r.json()).messages,history);
 assert.equal(await (await f.req(route,"GET",b)).json(),null);
 assert.equal((await f.req(route,"GET",null)).status,401);
 assert.equal((await f.req(route,"PUT",null,{messages:[]})).status,401);
 assert.equal((await f.req(route,"PUT",b,{user_id:a,messages:[]})).status,400);
 assert.equal((await f.req(route,"PUT",b,{messages:history})).status,200);
 assert.equal((await f.req(route,"PUT",b,{messages:[]})).status,200);
 assert.deepEqual((await (await f.req(route,"GET",a)).json()).messages,history);
 assert.deepEqual((await (await f.req(route,"GET",b)).json()).messages,[]);
 const rev=(await (await f.req(route,"GET",b)).json()).updated_at;
 assert.equal((await f.req(route,"PUT",b,{messages:[],expectedUpdatedAt:null})).status,409);
 assert.equal((await f.req(route,"PUT",b,{messages:[],expectedUpdatedAt:rev})).status,200);
 assert.equal((await f.req(route,"PUT",b,{messages:[],expectedUpdatedAt:rev})).status,409);
 assert.equal((await f.req(route,"PUT",a,{messages:Array(101).fill(history[0])})).status,400);
 assert.equal((await f.req(route,"PUT",a,{messages:[{role:"user",content:"あ".repeat(60000)}]})).status,413);
 assert.equal((await f.req(route,"PUT",a,{messages:[]},{Origin:"https://other.test"})).status,403);
 f.env.MIGRATION_SERAFINA="false";assert.equal((await f.req(route)).status,404);
});
test("real model pipeline uses authenticated D1 profile, Qwen binding, never legacy Supabase",async()=>{
 const f=fixture();
 assert.equal((await f.req(chat,"POST",null,body)).status,401);
 assert.equal((await f.req(chat,"POST",a,{...body,user_id:b})).status,400);
 assert.equal((await f.req(chat,"POST",a,body,{Origin:"https://other.test"})).status,403);
 const original=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error("Unexpected external fetch")};
 try{
  const r=await f.req(chat,"POST",a,body);
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{answer:"Olá! Sou Serafina.",audio:null,audioProvider:null,model:"qwen",fallback:false});
  assert.equal(f.db.prepare("SELECT request_count FROM migration_serafina_usage WHERE user_id=?").get(a).request_count,1);
 }finally{globalThis.fetch=original;}
});
test("persistent rate limits, no arbitrary secrets forwarded, and global daily cap",async()=>{
 let calls=0;
 const f=fixture(async args=>{
  assert.equal(args.userId,a);assert.equal(args.displayName,"Reader");
  assert(!("SUPABASE_PUBLISHABLE_KEY" in args.env));assert(!("MIGRATION_ASSET_SECRET" in args.env));
  if(!await args.reserve())return Response.json({error:"limit"},{status:429});
  calls++;return Response.json({answer:"ok"});
 });
 f.env.GROQ_API_KEY="external-disabled";
 for(let i=0;i<8;i++)assert.equal((await f.req(chat,"POST",a,body)).status,200);
 assert.equal((await f.req(chat,"POST",a,body)).status,429);
 assert.equal(calls,8);
 const day=new Date().toISOString().slice(0,10);
 // Simulate other accounts using the shared account-level preview budget.
 for(let n=0;n<4;n++){const id="extra-"+n;f.db.prepare("INSERT INTO auth_users VALUES(?)").run(id);f.db.prepare("INSERT INTO migration_serafina_usage VALUES(?,?,8)").run(day,id);}
 assert.equal(f.db.prepare("SELECT SUM(request_count) n FROM migration_serafina_usage").get().n,40);
 // This account has no per-user usage yet, but the aggregate budget is full.
 const other=createSerafinaHandler(async()=>b,async args=>Response.json({allowed:await args.reserve()}));
 const r=await other(new Request(origin+chat,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)}),f.env);
 assert.deepEqual(await r.json(),{allowed:false});
});
