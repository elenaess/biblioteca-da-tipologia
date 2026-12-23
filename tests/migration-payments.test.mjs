import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createPaymentHandler} from "../workers/migration-app/payments.mjs";
const origin="https://preview.test",uid="11111111-1111-4111-8111-111111111111",rid="22222222-2222-4222-8222-222222222222";
const body={amount:500,mode:"test",requestId:rid};
function fixture(){
 const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON; CREATE TABLE auth_users(id TEXT PRIMARY KEY)");
 db.prepare("INSERT INTO auth_users VALUES(?)").run(uid);
 db.exec(readFileSync(new URL("../scripts/migration/payments-stage.sql",import.meta.url),"utf8"));
 const env={MIGRATION_READONLY:"true",MIGRATION_PAYMENTS:"true",STRIPE_TEST_SECRET_KEY:"sk_test_fixturekey",DB:{prepare(sql){const q=db.prepare(sql);return {bind:(...args)=>({first:async()=>q.get(...args)||null})};}}};
 const calls=[];let responseOverride=null;
 const handle=createPaymentHandler(async req=>req.headers.get("Authorization")==="Bearer test"?uid:null,async(url,options)=>{
   calls.push({url,options});return responseOverride||Response.json({livemode:false,amount:Number(options.body.get("amount")),currency:"brl",id:"pi_fixture123",client_secret:"pi_fixture123_secret_test"});
 });
 const req=(data=body,options={})=>handle(new Request(origin+"/v1/payments/support",{method:"POST",headers:{Origin:origin,Authorization:"Bearer test","Content-Type":"application/json",...options.headers},body:JSON.stringify(data)}),env);
 return {req,env,calls,db,setResponse:r=>responseOverride=r};
}
test("anonymous, forged origin, invalid amount, live mode and live secret all fail before Stripe",async()=>{
 const f=fixture();
 assert.equal((await f.req(body,{headers:{Authorization:""}})).status,401);
 assert.equal((await f.req(body,{headers:{Origin:"https://bad.test"}})).status,403);
 assert.equal((await f.req({...body,amount:1})).status,400);
 assert.equal((await f.req({...body,mode:"live"})).status,400);
 assert.equal((await f.req({...body,user_id:"other"})).status,400);
 f.env.STRIPE_TEST_SECRET_KEY="sk_live_fixture";
 assert.equal((await f.req()).status,503);assert.equal(f.calls.length,0);
});
test("creates only fixed-amount BRL card intent, no confirmation, stable idempotency and no cached secret",async()=>{
 const f=fixture();
 const r=await f.req();assert.equal(r.status,200);assert.match(r.headers.get("Cache-Control"),/no-store/);
 assert.deepEqual(await r.json(),{clientSecret:"pi_fixture123_secret_test"});
 const c=f.calls[0];assert.equal(c.url,"https://api.stripe.com/v1/payment_intents");
 assert.equal(c.options.body.get("amount"),"500");assert.equal(c.options.body.get("currency"),"brl");
 assert.equal(c.options.body.get("payment_method_types[]"),"card");assert.equal(c.options.body.has("confirm"),false);
 assert.equal(c.options.body.has("customer"),false);assert.match(c.options.headers["Idempotency-Key"],/^bdt-stage-[a-f0-9]{64}$/);
 await f.req();assert.equal(f.calls[1].options.headers["Idempotency-Key"],c.options.headers["Idempotency-Key"]);
 assert.equal(f.db.prepare("SELECT request_count FROM migration_payment_test_usage").get().request_count,2);
});
test("rejects unexpected live or wrong amount response, limits persistent preview usage",async()=>{
 const f=fixture();
 f.setResponse(Response.json({livemode:true,amount:500,currency:"brl",id:"pi_fixture123",client_secret:"pi_fixture123_secret_test"}));
 assert.equal((await f.req()).status,502);
 f.setResponse(Response.json({livemode:false,amount:1000,currency:"brl",id:"pi_fixture123",client_secret:"pi_fixture123_secret_test"}));
 assert.equal((await f.req()).status,502);
 f.setResponse(null);
 for(let i=2;i<20;i++)assert.equal((await f.req()).status,200);
 assert.equal((await f.req()).status,429);assert.equal(f.calls.length,20);
 f.env.MIGRATION_PAYMENTS="false";assert.equal((await f.req()).status,404);
});
