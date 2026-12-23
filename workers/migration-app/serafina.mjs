// Private chat history and AI inference for the isolated Firebase/D1 preview.
// No Supabase credentials, generic table routes, or admin bypasses.
import { verifiedUid } from "../migration-preview/index.mjs";
const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
const statement=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const one=(env,sql,...args)=>statement(env,sql,...args).first();
const textSize=value=>new TextEncoder().encode(value).length;
const missing=()=>json({error:"Not found"},404);
const enabled=env=>env.MIGRATION_READONLY==="true"&&env.MIGRATION_SERAFINA==="true";
async function limitedBody(request,max){
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||""))return {error:415};
  if(Number(request.headers.get("Content-Length"))>max)return {error:413};
  try{
    if(!request.body)return {error:400};
    const reader=request.body.getReader(),parts=[];let length=0;
    try{
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        length+=value.byteLength;
        if(length>max){await reader.cancel();return {error:413};}
        parts.push(value);
      }
    }finally{reader.releaseLock();}
    const bytes=new Uint8Array(length);let offset=0;
    for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
    return {body:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))};
  }catch{return {error:400};}
}
function validMessages(messages,max){
  return Array.isArray(messages)&&messages.length<=max&&messages.every(m=>m&&typeof m==="object"&&
    !Array.isArray(m)&&Object.keys(m).length===2&&["user","assistant"].includes(m.role)&&typeof m.content==="string");
}
async function reserve(env,uid){
  const day=new Date().toISOString().slice(0,10);
  // Atomic per-user and aggregate daily budget for the preview. Cloudflare's
  // account-level Free-plan quota remains the ultimate resource limit.
  const row=await one(env,`INSERT INTO migration_serafina_usage(day,user_id,request_count)
    SELECT ?,?,1 WHERE COALESCE((SELECT SUM(request_count) FROM migration_serafina_usage WHERE day=?),0)<40
    ON CONFLICT(day,user_id) DO UPDATE SET request_count=request_count+1
    WHERE request_count<8 RETURNING request_count`,day,uid,day);
  return !!row;
}
async function defaultInfer(args){
  // Lazy load so public catalogue requests don't load Serafina's dictionaries.
  const {handleSerafinaConversation}=await import("../../functions/api/morgana.js");
  return handleSerafinaConversation(args);
}
export function createSerafinaHandler(auth=verifiedUid,infer=defaultInfer){
  return async function handle(request,env){
    const u=new URL(request.url),path=u.pathname;
    if(!enabled(env))return missing();
    if(path==="/v1/serafina/status"&&request.method==="GET"){
      return json({enabled:true,ai:!!env.AI,external:env.MIGRATION_SERAFINA_EXTERNAL==="true"});
    }
    const history=path==="/v1/me/serafina",chat=path==="/api/morgana";
    if(!history&&!chat)return missing();
    if(history&&!["GET","PUT"].includes(request.method)||chat&&request.method!=="POST")return json({error:"Method not allowed"},405);
    if(request.method!=="GET"&&request.headers.get("Origin")!==u.origin)return json({error:"Origem inválida."},403);
    const uid=await auth(request,env);
    if(!uid)return json({error:"Entre na Biblioteca para conversar com Serafina."},401);
    if(history&&request.method==="GET"){
      const row=await one(env,"SELECT messages,updated_at FROM serafina_chats WHERE user_id=?",uid);
      if(!row)return json(null);
      const messages=JSON.parse(row.messages);
      if(!validMessages(messages,100))return json({error:"Histórico indisponível."},503);
      return json({messages,updated_at:row.updated_at});
    }
    const {body,error}=await limitedBody(request,history?151000:300000);
    if(error)return json({error:"Mensagem ou histórico inválido."},error);
    if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Dados inválidos."},400);
    if(history){
      // Never accept user_id, role, timestamp or any other client-selected field.
      if(Object.keys(body).some(k=>!["messages","expectedUpdatedAt"].includes(k))||!validMessages(body.messages,100)||("expectedUpdatedAt" in body && body.expectedUpdatedAt!==null && (typeof body.expectedUpdatedAt!=="string"||body.expectedUpdatedAt.length>40)))return json({error:"Histórico inválido."},400);
      const serialized=JSON.stringify(body.messages);
      if(textSize(serialized)>150000)return json({error:"Histórico longo demais."},413);
      const previous=await one(env,"SELECT updated_at FROM serafina_chats WHERE user_id=?",uid);
      const stamp=new Date(Math.max(Date.now(),(Date.parse(previous?.updated_at)||0)+1)).toISOString();
      let saved;
      if("expectedUpdatedAt" in body){
        if(body.expectedUpdatedAt===null)saved=await one(env,"INSERT INTO serafina_chats(user_id,messages,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO NOTHING RETURNING updated_at",uid,serialized,stamp);
        else saved=await one(env,"UPDATE serafina_chats SET messages=?,updated_at=? WHERE user_id=? AND updated_at=? RETURNING updated_at",serialized,stamp,uid,body.expectedUpdatedAt);
      }else saved=await one(env,"INSERT INTO serafina_chats(user_id,messages,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET messages=excluded.messages,updated_at=excluded.updated_at RETURNING updated_at",uid,serialized,stamp);
      if(!saved)return json({error:"Histórico alterado em outro dispositivo."},409);
      return json({saved:true,updated_at:saved.updated_at});
    }
    if(Object.keys(body).some(k=>!["messages","locale","speak"].includes(k))||
      !validMessages(body.messages,21)||!body.messages.length||body.messages.at(-1).role!=="user"||
      !body.messages.at(-1).content.trim())return json({error:"Envie uma mensagem válida."},400);
    const profile=await one(env,"SELECT display_name FROM profiles WHERE id=?",uid);
    if(!profile)return json({error:"Perfil indisponível."},403);
    const displayName=String(profile.display_name||"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,80);
    // Explicitly allow only approved model bindings, never other Worker secrets.
    const modelEnv={AI:env.AI};
    if(env.MIGRATION_SERAFINA_EXTERNAL==="true")for(const key of ["GROQ_API_KEY","GEMINI_API_KEY","FISH_API_KEY","TAVILY_API_KEY"])if(env[key])modelEnv[key]=env[key];
    if(!modelEnv.AI&&!modelEnv.GROQ_API_KEY&&!modelEnv.GEMINI_API_KEY)return json({error:"Modelos indisponíveis."},503);
    const response=await infer({request,env:modelEnv,userId:uid,displayName,body,reserve:()=>reserve(env,uid)});
    // No authenticated response (including errors) may be cached.
    const headers=new Headers(response.headers);headers.set("Cache-Control","private, no-store");
    headers.set("X-Content-Type-Options","nosniff");headers.set("Referrer-Policy","no-referrer");
    return new Response(response.body,{status:response.status,headers});
  };
}
export const serafinaHandler=createSerafinaHandler();
