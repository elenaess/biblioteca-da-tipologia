// Browser-to-native auth handoff. The custom scheme carries ONLY a random flow
// ID; the independent verifier is delivered over TLS solely to the app.
import {verifiedFirebase,resolveFirebase} from "../migration-preview/index.mjs";
import {customToken} from "./auth.mjs";
const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const valid=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{43}$/.test(s);
const now=()=>Math.floor(Date.now()/1000);
const one=(env,sql,...values)=>env.DB.prepare(sql).bind(...values).first();
const run=(env,sql,...values)=>env.DB.prepare(sql).bind(...values).run();
const ready=env=>env.MIGRATION_READONLY==="true"&&env.MIGRATION_MOBILE==="true"&&!!env.MIGRATION_FIREBASE_SIGNER&&
 ["bibliotecadatipologia://auth/callback","bibliotecadatipologia-migration://auth/callback"].includes(env.MIGRATION_MOBILE_REDIRECT_URI);
async function body(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||"")||Number(request.headers.get("Content-Length"))>2048||!request.body)return null;
 const reader=request.body.getReader();let total=0,text="";const d=new TextDecoder("utf-8",{fatal:true});
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2048){await reader.cancel();return null;}text+=d.decode(value,{stream:true});}return JSON.parse(text+d.decode());}
 catch{return null;}finally{reader.releaseLock();}
}
export function createMobileAuthHandler(verify=verifiedFirebase,resolve=resolveFirebase,sign=customToken){
 return async function handle(request,env){
  const url=new URL(request.url),path=url.pathname.slice("/v1/auth/mobile/".length);
  if(!ready(env))return json({error:"Not found"},404);
  if(path==="status"&&request.method==="GET")return json({enabled:true,redirectUri:env.MIGRATION_MOBILE_REDIRECT_URI});
  if(request.method!=="POST")return json({error:"Method not allowed"},405);
  if(request.headers.has("Origin")&&request.headers.get("Origin")!==url.origin)return json({error:"Origem inválida."},403);
  const data=await body(request);
  if(!data||typeof data!=="object"||Array.isArray(data))return json({error:"Dados inválidos."},400);
  if(path==="start"){
   if(Object.keys(data).length!==1||!["google","discord"].includes(data.provider)||data.provider==="discord"&&env.MIGRATION_DISCORD!=="true")return json({error:"Provedor indisponível."},400);
   const flow=random(),verifier=random(),time=now();
   await run(env,"DELETE FROM migration_mobile_grants WHERE expires_at<=?",time);
   const inserted=await one(env,"INSERT INTO migration_mobile_grants(flow_hash,verifier_hash,provider,expires_at) SELECT ?,?,?,? WHERE (SELECT count(*) FROM migration_mobile_grants)<200 RETURNING flow_hash",await hash(flow),await hash(verifier),data.provider,time+600);
   if(!inserted)return json({error:"Muitas tentativas. Aguarde alguns minutos."},429);
   return json({flow,verifier,url:url.origin+"/#/conta?mobile="+flow+"&provider="+data.provider,redirectUri:env.MIGRATION_MOBILE_REDIRECT_URI});
  }
  if(path==="authorize"){
   if(request.headers.get("Origin")!==url.origin)return json({error:"Origem inválida."},403);
   if(Object.keys(data).length!==1||!valid(data.flow))return json({error:"Solicitação inválida."},400);
   const identity=await verify(request,env),session=await resolve(identity,env);
   if(!session||!identity)return json({error:"Entre na Biblioteca."},401);
   // No linking by name/email. Only the provider chosen on the device can authorize.
   const updated=await one(env,"UPDATE migration_mobile_grants SET user_id=?,firebase_uid=?,subject=? WHERE flow_hash=? AND provider=? AND user_id IS NULL AND expires_at>? RETURNING user_id",session.uid,session.firebaseUid,identity.subject,await hash(data.flow),session.provider,now());
   if(!updated)return json({error:"Solicitação expirada, já utilizada ou de outro provedor."},409);
   return json({redirectUri:env.MIGRATION_MOBILE_REDIRECT_URI+"?flow="+data.flow});
  }
  if(path==="redeem"){
   if(Object.keys(data).length!==2||!valid(data.flow)||!valid(data.verifier))return json({error:"Solicitação inválida."},400);
   const row=await one(env,"DELETE FROM migration_mobile_grants WHERE flow_hash=? AND verifier_hash=? AND expires_at>? AND user_id IS NOT NULL RETURNING user_id,firebase_uid,provider,subject",await hash(data.flow),await hash(data.verifier),now());
   if(!row)return json({error:"Autorização inválida ou expirada."},401);
   const identity={firebaseUid:row.firebase_uid,provider:row.provider,subject:row.subject};
   const session=await resolve(identity,env);
   if(!session||session.uid!==row.user_id)return json({error:"Identidade inválida."},401);
   const custom=await sign(env,session.firebaseUid,row.subject,row.provider,true);
   return json({customToken:custom,apiKey:env.FIREBASE_WEB_API_KEY,projectId:env.FIREBASE_PROJECT_ID,firebaseUid:session.firebaseUid});
  }
  return json({error:"Not found"},404);
 };
}
export const mobileAuthHandler=createMobileAuthHandler();
