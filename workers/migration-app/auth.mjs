// Isolated, verified provider-subject identity mapping. Never merge by email.
import { verifiedFirebase, resolveFirebase } from "../migration-preview/index.mjs";
const encoder=new TextEncoder();
const res=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff",...headers}});
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const hash=async value=>b64(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(value))));
const now=()=>Math.floor(Date.now()/1000);
const stateCookie="__Host-bdt-discord-state",grantCookie="__Host-bdt-discord-grant";
const cookie=(name,value,maxAge)=>name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+maxAge;
const readCookie=(request,name)=>{
  const values=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="));
  const v=values.length===1?values[0].slice(name.length+1):"";
  return /^[A-Za-z0-9_-]{43}$/.test(v)?v:null;
};
const stmt=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const one=(env,sql,...args)=>stmt(env,sql,...args).first();
const run=(env,sql,...args)=>stmt(env,sql,...args).run();
const unauthorized=()=>res({error:"Identidade não autorizada."},401);
const sameOrigin=(request,url)=>request.headers.get("Origin")===url.origin;
function displayName(value){return typeof value==="string"&&value.trim()?Array.from(value.trim()).slice(0,80).join(""):"Leitor";}
function photo(value){
  if(typeof value!=="string"||value.length>1000)return null;
  try{const u=new URL(value);return u.protocol==="https:"&&(u.hostname==="lh3.googleusercontent.com"||u.hostname==="cdn.discordapp.com")?u.href:null;}catch{return null;}
}
async function createMember(env,identity){
  const {provider,subject,firebaseUid,name,avatar}=identity;
  const id=crypto.randomUUID(),created=new Date().toISOString();
  const link=provider==="google"?[stmt(env,"INSERT INTO migration_firebase_links(firebase_uid,user_id,provider,subject) VALUES(?,?,?,?)",firebaseUid,id,provider,subject)]:[];
  await env.DB.batch([
    stmt(env,"INSERT INTO auth_users(id) VALUES(?)",id),
    stmt(env,"INSERT INTO auth_identities(provider,subject,user_id) VALUES(?,?,?)",provider,subject,id),
    stmt(env,"INSERT INTO profiles(id,display_name,avatar_url,created_at) VALUES(?,?,?,?)",id,displayName(name),photo(avatar),created),
    stmt(env,"INSERT INTO private_member_roles(user_id,role) VALUES(?,'member')",id),...link
  ]);
  return id;
}
async function registerGoogle(request,env,fetcher){
  const identity=await verifiedFirebase(request,env,fetcher);
  if(!identity||identity.provider!=="google")return unauthorized();
  const existing=await resolveFirebase(identity,env);
  if(existing)return res(existing);
  if(identity.mobile)return unauthorized();
  // No linking by email or replacing a migrated account's Firebase UID.
  if(await one(env,"SELECT user_id FROM auth_identities WHERE provider='google' AND subject=?",identity.subject)||
     await one(env,"SELECT id FROM auth_users WHERE id=?",identity.firebaseUid)||
     await one(env,"SELECT user_id FROM migration_firebase_links WHERE firebase_uid=?",identity.firebaseUid))return res({error:"Conta existente não corresponde à identidade migrada."},409);
  try{await createMember(env,identity);}catch{
    const raced=await resolveFirebase(identity,env);if(raced)return res(raced);
    return res({error:"Não foi possível cadastrar esta identidade."},409);
  }
  const session=await resolveFirebase(identity,env);
  return session?res(session,201):unauthorized();
}
function redirect(url,success,grant){
  const headers=new Headers({"Location":url.origin+"/#/conta?discord="+(success?"1":"error"),"Cache-Control":"no-store","Referrer-Policy":"no-referrer"});
  headers.append("Set-Cookie",cookie(stateCookie,"",0));
  headers.append("Set-Cookie",cookie(grantCookie,grant||"",grant?120:0));
  return new Response(null,{status:303,headers});
}
function signerConfig(env){
  const s=JSON.parse(env.MIGRATION_FIREBASE_SIGNER||"null");
  if(!s||s.project_id!==env.FIREBASE_PROJECT_ID||typeof s.client_email!=="string"||
    !s.client_email.endsWith("@"+env.FIREBASE_PROJECT_ID+".iam.gserviceaccount.com")||
    typeof s.private_key!=="string"||!s.private_key.startsWith("-----BEGIN PRIVATE KEY-----"))throw new Error("Signer unavailable");
  return s;
}
export async function customToken(env,uid,subject,provider="discord",mobile=false){
  const s=signerConfig(env),iat=now(),header={alg:"RS256",typ:"JWT",...(s.private_key_id?{kid:s.private_key_id}:{})};
  const payload={iss:s.client_email,sub:s.client_email,aud:"https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",iat,exp:iat+300,uid,claims:provider==="google"?{bdt_provider:"google",bdt_google_subject:subject,bdt_mobile:true}:{bdt_provider:"discord",bdt_discord_subject:subject,...(mobile?{bdt_mobile:true}:{})}};
  const toPart=x=>b64(encoder.encode(JSON.stringify(x)));
  const data=toPart(header)+"."+toPart(payload);
  const keyBytes=Uint8Array.from(atob(s.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",keyBytes,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  return data+"."+b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,encoder.encode(data))));
}
function discordReady(env,url){
  return env.MIGRATION_DISCORD==="true"&&/^\d{15,24}$/.test(env.MIGRATION_DISCORD_CLIENT_ID||"")&&
    typeof env.MIGRATION_DISCORD_CLIENT_SECRET==="string"&&env.MIGRATION_DISCORD_CLIENT_SECRET.length>=20&&
    env.MIGRATION_DISCORD_REDIRECT_URI===url.origin+"/v1/auth/discord/callback"&&!!env.MIGRATION_FIREBASE_SIGNER;
}
async function start(env){
  // State and cookie are independent random values. Only hashes are persisted.
  const state=random(),browser=random(),time=now();
  await env.DB.batch([stmt(env,"DELETE FROM migration_discord_states WHERE expires_at<=?",time),stmt(env,"DELETE FROM migration_discord_grants WHERE expires_at<=?",time),
    stmt(env,"INSERT INTO migration_discord_states(state_hash,browser_hash,expires_at) VALUES(?,?,?)",await hash(state),await hash(browser),time+600)]);
  const u=new URL("https://discord.com/oauth2/authorize");
  u.search=new URLSearchParams({client_id:env.MIGRATION_DISCORD_CLIENT_ID,redirect_uri:env.MIGRATION_DISCORD_REDIRECT_URI,response_type:"code",scope:"identify",state}).toString();
  return res({url:u.href},200,{"Set-Cookie":cookie(stateCookie,browser,600)});
}
async function callback(request,env,url,fetcher){
  try{
    const browser=readCookie(request,stateCookie),state=url.searchParams.get("state"),code=url.searchParams.get("code");
    if(!browser||!state||!/^[A-Za-z0-9_-]{43}$/.test(state)||!code||code.length>1024)return redirect(url,false);
    const consumed=await one(env,"DELETE FROM migration_discord_states WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING state_hash",await hash(state),await hash(browser),now());
    if(!consumed)return redirect(url,false);
    const tokenResponse=await fetcher("https://discord.com/api/v10/oauth2/token",{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:env.MIGRATION_DISCORD_CLIENT_ID,client_secret:env.MIGRATION_DISCORD_CLIENT_SECRET,grant_type:"authorization_code",code,redirect_uri:env.MIGRATION_DISCORD_REDIRECT_URI})});
    if(!tokenResponse.ok)return redirect(url,false);
    const token=await tokenResponse.json();
    if(typeof token.access_token!=="string"||token.access_token.length>4096)return redirect(url,false);
    const userResponse=await fetcher("https://discord.com/api/v10/users/@me",{redirect:"error",headers:{Authorization:"Bearer "+token.access_token}});
    if(!userResponse.ok)return redirect(url,false);
    const user=await userResponse.json(),subject=user.id;
    if(typeof subject!=="string"||!/^\d{15,24}$/.test(subject))return redirect(url,false);
    let existing=await one(env,"SELECT user_id FROM auth_identities WHERE provider='discord' AND subject=?",subject);
    if(!existing){
      const avatar=typeof user.avatar==="string"&&/^(a_)?[a-f0-9]{32}$/.test(user.avatar)?"https://cdn.discordapp.com/avatars/"+subject+"/"+user.avatar+".png":null;
      try{await createMember(env,{provider:"discord",subject,name:user.global_name||user.username,avatar});}catch{}
      existing=await one(env,"SELECT user_id FROM auth_identities WHERE provider='discord' AND subject=?",subject);
    }
    if(!existing)return redirect(url,false);
    const grant=random();
    await run(env,"INSERT INTO migration_discord_grants(grant_hash,user_id,subject,expires_at) VALUES(?,?,?,?)",await hash(grant),existing.user_id,subject,now()+120);
    return redirect(url,true,grant);
  }catch{return redirect(url,false);}
}
async function finish(request,env){
  const grant=readCookie(request,grantCookie),clear={"Set-Cookie":cookie(grantCookie,"",0)};
  if(!grant)return res({error:"Sessão Discord expirada."},401,clear);
  const entry=await one(env,"DELETE FROM migration_discord_grants WHERE grant_hash=? AND expires_at>? RETURNING user_id,subject",await hash(grant),now());
  if(!entry||!await one(env,"SELECT user_id FROM auth_identities WHERE provider='discord' AND subject=? AND user_id=?",entry.subject,entry.user_id))return res({error:"Sessão Discord inválida."},401,clear);
  const token=await customToken(env,entry.user_id,entry.subject);
  return res({customToken:token},200,clear);
}
export async function authHandler(request,env,fetcher=fetch){
  const url=new URL(request.url),route=url.pathname;
  if(env.MIGRATION_AUTH_EXTENDED!=="true")return res({error:"Not found"},404);
  if(route==="/v1/auth/status"&&request.method==="GET")return res({googleSignup:true,discord:discordReady(env,url)});
  if(route==="/v1/auth/register"&&request.method==="POST")return sameOrigin(request,url)?registerGoogle(request,env,fetcher):res({error:"Origem inválida."},403);
  if(!discordReady(env,url))return res({error:"Not found"},404);
  if(route==="/v1/auth/discord/callback"&&request.method==="GET")return callback(request,env,url,fetcher);
  if(request.method!=="POST"||!sameOrigin(request,url))return res({error:"Origem inválida."},403);
  if(route==="/v1/auth/discord/start")return start(env);
  if(route==="/v1/auth/discord/finish")return finish(request,env);
  return res({error:"Not found"},404);
}
