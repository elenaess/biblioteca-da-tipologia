import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createMobileAuthHandler} from "../workers/migration-app/mobile-auth.mjs";
const origin="https://preview.example";
const uid="11111111-1111-4111-8111-111111111111";
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE auth_users(id TEXT PRIMARY KEY); INSERT INTO auth_users VALUES ('"+uid+"');");
 db.exec(readFileSync(new URL("../scripts/migration/mobile-stage.sql",import.meta.url),"utf8"));
 const env={MIGRATION_READONLY:"true",MIGRATION_MOBILE:"true",MIGRATION_DISCORD:"true",MIGRATION_FIREBASE_SIGNER:"test",MIGRATION_MOBILE_REDIRECT_URI:"bibliotecadatipologia-migration://auth/callback",FIREBASE_WEB_API_KEY:"test-api",FIREBASE_PROJECT_ID:"test-project",DB:{prepare(sql){const s=db.prepare(sql);const wrap=args=>({bind:(...v)=>wrap(v),first:async()=>s.get(...args)??null,run:async()=>s.run(...args)});return wrap([]);}}};
 const resolve=async i=>i&&i.firebaseUid===uid?{uid,firebaseUid:uid,provider:i.provider}:null;
 const handle=createMobileAuthHandler(async req=>{const provider=req.headers.get("Authorization");return ["google","discord"].includes(provider)?{firebaseUid:uid,provider,subject:"1234567890123456789"}:null;},resolve,async(e,id,subject,provider,mobile)=>{assert.equal(id,uid);assert.equal(mobile,true);return "custom-"+provider;});
 const req=(path,data,auth,from=origin)=>handle(new Request(origin+"/v1/auth/mobile/"+path,{method:data===undefined?"GET":"POST",headers:{"Content-Type":"application/json",Origin:from,...(auth?{Authorization:auth}:{})},body:data===undefined?undefined:JSON.stringify(data)}),env);
 return {db,env,req};
}
test("mobile authorization separates verifier, checks provider and consumes grant once",async()=>{
 const {db,req}=fixture();
 const start=await (await req("start",{provider:"google"})).json();
 assert.match(start.flow,/^[a-z0-9_-]{43}$/i);assert.notEqual(start.flow,start.verifier);
 assert(!start.url.includes(start.verifier));assert(!JSON.stringify(db.prepare("SELECT * FROM migration_mobile_grants").get()).includes(start.flow));
 const pair={flow:start.flow,verifier:start.verifier};
 assert.equal((await req("redeem",pair)).status,401);
 assert.equal((await req("authorize",{flow:start.flow})).status,401);
 assert.equal((await req("authorize",{flow:start.flow},"discord")).status,409);
 assert.equal((await req("authorize",{flow:start.flow},"google","https://other.test")).status,403);
 const authorized=await (await req("authorize",{flow:start.flow},"google")).json();
 assert.equal(authorized.redirectUri,"bibliotecadatipologia-migration://auth/callback?flow="+start.flow);
 assert.equal((await req("authorize",{flow:start.flow},"google")).status,409);
 assert.equal((await req("redeem",{...pair,verifier:"a".repeat(43)})).status,401);
 const redeemed=await (await req("redeem",pair)).json();
 assert.equal(redeemed.customToken,"custom-google");assert.equal(redeemed.firebaseUid,uid);
 assert.equal((await req("redeem",pair)).status,401);
});
test("expired mobile flow and disabled feature fail closed",async()=>{
 const {db,env,req}=fixture();
 const start=await (await req("start",{provider:"discord"})).json();
 db.exec("UPDATE migration_mobile_grants SET expires_at=0");
 assert.equal((await req("authorize",{flow:start.flow},"discord")).status,409);
 env.MIGRATION_MOBILE="false";assert.equal((await req("status")).status,404);
});
