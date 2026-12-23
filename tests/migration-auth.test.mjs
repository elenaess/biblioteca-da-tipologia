import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {authHandler} from "../workers/migration-app/auth.mjs";
import {verifiedSession} from "../workers/migration-preview/index.mjs";
const origin="https://preview.test",project="fixture-project";
const googleUid="11111111-1111-4111-8111-111111111111",discordUid="22222222-2222-4222-8222-222222222222";
const googleSubject="123456789012345678901",discordSubject="987654321012345678";
const b64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
function token(uid,subject,provider="google.com",extra={}){
 const t=Math.floor(Date.now()/1000);
 return b64({alg:"RS256",kid:"fixture"})+"."+b64({aud:project,iss:"https://securetoken.google.com/"+project,sub:uid,iat:t-1,auth_time:t-1,exp:t+3600,firebase:{sign_in_provider:provider,identities:{"google.com":[subject]}},...extra})+".fixture";
}
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE auth_users(id TEXT PRIMARY KEY);
 CREATE TABLE auth_identities(provider TEXT,subject TEXT,user_id TEXT REFERENCES auth_users(id),PRIMARY KEY(provider,subject));
 CREATE TABLE profiles(id TEXT PRIMARY KEY REFERENCES auth_users(id),display_name TEXT NOT NULL,avatar_url TEXT,created_at TEXT NOT NULL);
 CREATE TABLE private_member_roles(user_id TEXT PRIMARY KEY REFERENCES auth_users(id),role TEXT CHECK(role IN ('owner','admin','member')));`);
 db.exec(readFileSync(new URL("../scripts/migration/auth-stage.sql",import.meta.url),"utf8"));
 for(const [uid,provider,subject,role] of [[googleUid,"google",googleSubject,"owner"],[discordUid,"discord",discordSubject,"admin"]]){
   db.prepare("INSERT INTO auth_users VALUES(?)").run(uid);db.prepare("INSERT INTO auth_identities VALUES(?,?,?)").run(provider,subject,uid);
   db.prepare("INSERT INTO profiles VALUES(?,?,NULL,?)").run(uid,provider,"2026-01-01");db.prepare("INSERT INTO private_member_roles VALUES(?,?)").run(uid,role);
 }
 const DB={prepare(sql){const stmt=db.prepare(sql),wrap=args=>({bind:(...a)=>wrap(a),first:async()=>stmt.get(...args)||null,run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})});return wrap([]);},async batch(stmts){db.exec("BEGIN");try{for(const s of stmts)await s.run();db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}}};
 const env={DB,MIGRATION_AUTH_EXTENDED:"true",MIGRATION_DISCORD:"true",FIREBASE_PROJECT_ID:project,FIREBASE_WEB_API_KEY:"fixture",MIGRATION_DISCORD_CLIENT_ID:"123456789012345678",MIGRATION_DISCORD_CLIENT_SECRET:"test-secret-".repeat(3),MIGRATION_DISCORD_REDIRECT_URI:origin+"/v1/auth/discord/callback",MIGRATION_FIREBASE_SIGNER:"fixture"};
 const accepted=new Map();
 let discordUser={id:discordSubject,username:"Discord"};
 const fetcher=async(url,opts)=>{
   if(url.startsWith("https://identitytoolkit.googleapis.com/")){
     const idToken=JSON.parse(opts.body).idToken;
     return accepted.has(idToken)?Response.json({users:[accepted.get(idToken)]}):new Response("",{status:401});
   }
   if(url==="https://discord.com/api/v10/oauth2/token"){assert.equal(opts.body.get("redirect_uri"),env.MIGRATION_DISCORD_REDIRECT_URI);return Response.json({access_token:"fixture"});}
   if(url==="https://discord.com/api/v10/users/@me"){assert.equal(opts.headers.Authorization,"Bearer fixture");return Response.json(discordUser);}
   throw Error("unknown fetch");
 };
 const google=(uid,subject,extra={})=>{const t=token(uid,subject);accepted.set(t,{localId:uid,providerUserInfo:[{providerId:"google.com",rawId:subject}],displayName:"Reader",...extra});return t;};
 const req=(path,method="POST",t,headers={})=>new Request(origin+"/v1/auth/"+path,{method,headers:{Origin:origin,...(t?{Authorization:"Bearer "+t}:{}),...headers}});
 const call=(...args)=>authHandler(req(...args),env,fetcher);
 const session=t=>verifiedSession(req("status","GET",t),env,fetcher);
 return {db,env,accepted,google,call,session,setDiscord:u=>{discordUser=u;}};
}
test("migrated Google account keeps original owner; unverified, disabled and mismatched identities rejected",async()=>{
 const f=fixture();const t=f.google(googleUid,googleSubject);
 assert.deepEqual(await f.session(t),{uid:googleUid,firebaseUid:googleUid,provider:"google"});
 assert.equal((await f.call("register","POST",t)).status,200);
 assert.equal(await f.session(token(googleUid,googleSubject,"google.com",{jti:"forged"})),null);
 const wrong=f.google("new-firebase-uid",googleSubject);
 assert.equal(await f.session(wrong),null);assert.equal((await f.call("register","POST",wrong)).status,409);
 assert.equal((await f.call("register","POST",f.google("disabled","1111111111111111",{disabled:true}))).status,401);
 assert.equal(f.db.prepare("SELECT role FROM private_member_roles WHERE user_id=?").get(googleUid).role,"owner");
 assert.equal(f.db.prepare("SELECT count(*) n FROM auth_users").get().n,2);
});
test("new Google signup is member, stable UUID, no duplicate records or takeover by same subject",async()=>{
 const f=fixture(),t=f.google("newFirebaseUID12345","345678901234567890123");
 assert.equal((await f.call("register","POST",null)).status,401);
 assert.equal((await f.call("register","POST",t,{Origin:"https://bad.test"})).status,403);
 assert.equal(await f.session(t),null);
 const r=await f.call("register","POST",t);assert.equal(r.status,201);const me=await r.json();
 assert.match(me.uid,/^[a-f0-9-]{36}$/);
 assert.equal(f.db.prepare("SELECT role FROM private_member_roles WHERE user_id=?").get(me.uid).role,"member");
 assert.deepEqual(await f.session(t),me);
 assert.equal((await f.call("register","POST",t)).status,200);
 assert.equal((await f.call("register","POST",f.google("differentUID","345678901234567890123"))).status,409);
 assert.equal(f.db.prepare("SELECT count(*) n FROM auth_users").get().n,3);
});
async function signer(env){
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const pkcs8=Buffer.from(await crypto.subtle.exportKey("pkcs8",privateKey)).toString("base64");
 env.MIGRATION_FIREBASE_SIGNER=JSON.stringify({project_id:project,client_email:"signer@"+project+".iam.gserviceaccount.com",private_key:"-----BEGIN PRIVATE KEY-----\n"+pkcs8+"\n-----END PRIVATE KEY-----",private_key_id:"fixture"});
 return publicKey;
}
async function begin(f){
 const response=await f.call("discord/start");assert.equal(response.status,200);
 const url=new URL((await response.json()).url);assert.equal(url.origin,"https://discord.com");assert.equal(url.searchParams.get("scope"),"identify");
 const browser=response.headers.getSetCookie()[0].split(";")[0];assert.match(response.headers.getSetCookie()[0],/Secure; HttpOnly; SameSite=Lax/);
 return {browser,state:url.searchParams.get("state")};
}
test("Discord state bound to browser, consumed once; grant only in HttpOnly cookie and signs existing UID",async()=>{
 const f=fixture(),pub=await signer(f.env);
 const {browser,state}=await begin(f),path="discord/callback?code=fixture&state="+state;
 const bad=await f.call(path,"GET");assert.match(bad.headers.get("Location"),/discord=error$/);
 const callback=await f.call(path,"GET",null,{Cookie:browser});
 assert.match(callback.headers.get("Location"),/discord=1$/);
 const grant=callback.headers.getSetCookie().find(s=>s.startsWith("__Host-bdt-discord-grant=")).split(";")[0];
 assert.match(grant,/^__Host-bdt-discord-grant=[A-Za-z0-9_-]{43}$/);
 assert.match((await f.call(path,"GET",null,{Cookie:browser})).headers.get("Location"),/discord=error$/);
 assert.equal((await f.call("discord/finish","POST",null,{Cookie:grant,Origin:"https://bad.test"})).status,403);
 const result=await f.call("discord/finish","POST",null,{Cookie:grant});assert.equal(result.status,200);
 const jwt=(await result.json()).customToken,[h,p,s]=jwt.split(".");
 assert.equal(await crypto.subtle.verify("RSASSA-PKCS1-v1_5",pub,Buffer.from(s,"base64url"),Buffer.from(h+"."+p)),true);
 const claims=JSON.parse(Buffer.from(p,"base64url"));
 assert.equal(claims.uid,discordUid);assert.equal(claims.claims.bdt_discord_subject,discordSubject);
 assert.equal((await f.call("discord/finish","POST",null,{Cookie:grant})).status,401);
 const t=token(discordUid,discordSubject,"custom",{bdt_provider:"discord",bdt_discord_subject:discordSubject});f.accepted.set(t,{localId:discordUid});
 assert.deepEqual(await f.session(t),{uid:discordUid,firebaseUid:discordUid,provider:"discord"});
 const forged=token(googleUid,discordSubject,"custom",{bdt_provider:"discord",bdt_discord_subject:discordSubject});f.accepted.set(forged,{localId:googleUid});
 assert.equal(await f.session(forged),null);assert.equal(f.db.prepare("SELECT count(*) n FROM auth_users").get().n,2);
});
test("New Discord subject creates only member; disabled OAuth and expired state fail closed",async()=>{
 const f=fixture();await signer(f.env);
 f.setDiscord({id:"777777777777777777",username:"New reader"});
 let session=await begin(f);
 f.db.exec("UPDATE migration_discord_states SET expires_at=0");
 let r=await f.call("discord/callback?code=x&state="+session.state,"GET",null,{Cookie:session.browser});
 assert.match(r.headers.get("Location"),/discord=error$/);
 session=await begin(f);
 r=await f.call("discord/callback?code=x&state="+session.state,"GET",null,{Cookie:session.browser});
 assert.match(r.headers.get("Location"),/discord=1$/);
 assert.equal(f.db.prepare("SELECT role FROM private_member_roles r JOIN auth_identities a ON a.user_id=r.user_id WHERE a.subject=?").get("777777777777777777").role,"member");
 f.env.MIGRATION_DISCORD="false";assert.equal((await f.call("discord/start")).status,404);
});
