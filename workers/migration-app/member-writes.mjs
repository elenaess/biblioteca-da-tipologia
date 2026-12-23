// Explicit authenticated member operations. Never expose generic D1 mutations.
import {verifiedUid} from "../migration-preview/index.mjs";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const err=(message,status=400)=>reply({error:message},status);
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const first=(env,sql,...args)=>q(env,sql,...args).first();
const run=(env,sql,...args)=>q(env,sql,...args).run();
const changed=r=>r.meta.changes>0;
const string=(x,max)=>typeof x==="string"&&x.length>0&&x.length<=max;
const fraction=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
const numeric=(x,max)=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=max;
const keysAre=(obj,keys)=>obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
class InputError extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
async function readBytes(request,max){
  const len=request.headers.get("Content-Length");
  if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))throw new InputError("Arquivo excede o limite.",413);
  if(!request.body)throw new InputError("Corpo obrigatório.");
  const reader=request.body.getReader(),chunks=[];let size=0;
  while(true){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>max){await reader.cancel();throw new InputError("Arquivo excede o limite.",413);}
    chunks.push(value);
  }
  const out=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}
  return out;
}
async function readJSON(request){
  if(!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))throw new InputError("JSON obrigatório.",415);
  const bytes=await readBytes(request,32768);
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{throw new InputError("JSON inválido.");}
}
function imageType(bytes){
  if(bytes.length<16)return null;
  const match=(start,...values)=>values.every((v,i)=>bytes[start+i]===v);
  if(match(0,0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a)&&match(12,0x49,0x48,0x44,0x52))return {mime:"image/png",ext:"png"};
  if(match(0,0xff,0xd8,0xff)&&match(bytes.length-2,0xff,0xd9))return {mime:"image/jpeg",ext:"jpg"};
  if(match(0,0x52,0x49,0x46,0x46)&&match(8,0x57,0x45,0x42,0x50))return {mime:"image/webp",ext:"webp"};
  return null;
}
function routeKind(method,path){
  if(method==="PATCH"&&path==="/v1/me/profile")return ["profile"];
  if(method==="PUT"&&path==="/v1/me/avatar")return ["avatar"];
  let m=path.match(/^\/v1\/me\/progress\/([^/]+)$/);
  if(method==="PUT"&&m&&uuid.test(m[1]))return ["progress",m[1]];
  m=path.match(/^\/v1\/catalog\/(books|publications)\/([^/]+)\/comments$/);
  if(method==="POST"&&m&&uuid.test(m[2]))return ["comment",m[1],m[2]];
  m=path.match(/^\/v1\/me\/comments\/([^/]+)$/);
  if(method==="DELETE"&&m&&uuid.test(m[1]))return ["remove-comment",m[1]];
  return null;
}
export function createMemberWriteHandler(verify=verifiedUid){
  return async function memberWrite(request,env){
    const url=new URL(request.url),route=routeKind(request.method,url.pathname);
    if(env.MIGRATION_MEMBER_WRITES!=="true"||!route)return err("Operação não habilitada nesta prévia.",405);
    if(request.headers.has("Origin")&&request.headers.get("Origin")!==url.origin)return err("Origem não autorizada.",403);
    const uid=await verify(request,env);
    if(!uid)return err("Entre com uma conta migrada.",401);
    const account=await first(env,"SELECT p.id,r.role FROM profiles p JOIN private_member_roles r ON r.user_id=p.id WHERE p.id=?",uid);
    if(!account)return err("Conta migrada não encontrada.",403);
    const now=new Date().toISOString();
    try{
      switch(route[0]){
        case "profile": {
          const data=await readJSON(request);
          if(!keysAre(data,["display_name"])||typeof data.display_name!=="string")return err("Nome inválido.");
          const name=data.display_name.trim();
          if(!string(name,80)||/[\u0000-\u001f\u007f]/.test(name))return err("Use um nome de 1 a 80 caracteres.");
          await run(env,"UPDATE profiles SET display_name=? WHERE id=?",name,uid);
          return reply({ok:true});
        }
        case "avatar": {
          const data=await readBytes(request,3*1024*1024);
          const format=imageType(data);
          if(!format||request.headers.get("Content-Type")!==format.mime)return err("Use PNG, JPEG ou WebP de até 3 MB.",415);
          // Immutable paths keep the migrated photo and all previous images intact.
          // Rate-limit new objects per account via the already migrated rate-limit table.
          const day=now.slice(0,10), cutoff=new Date(Date.now()-30000).toISOString();
          const allowed=await run(env,"INSERT INTO private_community_rate_limits(user_id,action,last_at,day,daily_count) VALUES(?, 'migration_avatar', ?, ?, 1) ON CONFLICT(user_id,action) DO UPDATE SET last_at=excluded.last_at,day=excluded.day,daily_count=CASE WHEN private_community_rate_limits.day=excluded.day THEN private_community_rate_limits.daily_count+1 ELSE 1 END WHERE julianday(private_community_rate_limits.last_at)<=julianday(?) AND (private_community_rate_limits.day<>excluded.day OR private_community_rate_limits.daily_count<20)",uid,now,day,cutoff);
          if(!changed(allowed))return err("Aguarde antes de trocar a foto novamente.",429);
          const path=uid+"/profile-"+crypto.randomUUID()+"."+format.ext;
          const stored=await env.FILES.put("profile-photos/"+path,data,{httpMetadata:{contentType:format.mime},onlyIf:{etagDoesNotMatch:"*"}});
          if(!stored)return err("Não foi possível salvar a foto.",409);
          await run(env,"UPDATE profiles SET avatar_path=? WHERE id=?",path,uid);
          return reply({ok:true,avatar_path:path});
        }
        case "progress": {
          const bookId=route[1],data=await readJSON(request);
          if(!keysAre(data,["revision","chapter_id","section_id","progress","chapter_progress","scroll_offset","updated_at"])||
            !string(data.revision,160)||!string(data.chapter_id,160)||
            !(data.section_id==null||string(data.section_id,256))||!fraction(data.progress)||!fraction(data.chapter_progress)||
            !numeric(data.scroll_offset??0,100000000)||!string(data.updated_at,80))return err("Posição de leitura inválida.");
          const updated=Date.parse(data.updated_at);
          if(!Number.isFinite(updated)||updated>Date.now()+300000)return err("Data de leitura inválida.");
          const timestamp=new Date(updated).toISOString();
          const match=await first(env,"SELECT 1 AS ok FROM book_readers r JOIN books b ON b.id=r.book_id JOIN book_chapters c ON c.book_id=r.book_id WHERE r.book_id=? AND r.revision=? AND c.id=? AND b.status='published'",bookId,data.revision,data.chapter_id);
          if(!match)return err("O capítulo ou a revisão não está disponível.",409);
          await run(env,"INSERT INTO reading_progress(user_id,book_id,revision,chapter_id,section_id,progress,chapter_progress,scroll_offset,updated_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM book_readers r JOIN books b ON b.id=r.book_id JOIN book_chapters c ON c.book_id=r.book_id WHERE r.book_id=? AND r.revision=? AND c.id=? AND b.status='published') ON CONFLICT(user_id,book_id) DO UPDATE SET revision=excluded.revision,chapter_id=excluded.chapter_id,section_id=excluded.section_id,progress=excluded.progress,chapter_progress=excluded.chapter_progress,scroll_offset=excluded.scroll_offset,updated_at=excluded.updated_at WHERE julianday(excluded.updated_at)>=julianday(reading_progress.updated_at)",uid,bookId,data.revision,data.chapter_id,data.section_id??null,data.progress,data.chapter_progress,data.scroll_offset??0,timestamp,bookId,data.revision,data.chapter_id);
          return reply({ok:true});
        }
        case "comment": {
          const [,table,id]=route,data=await readJSON(request);
          if(!keysAre(data,["body"])||typeof data.body!=="string")return err("Comentário inválido.");
          const body=data.body.trim();
          if(!string(body,3000))return err("Use um comentário de 1 a 3.000 caracteres.");
          // table is derived exclusively from the two static route alternatives.
          if(!await first(env,"SELECT id FROM "+table+" WHERE id=? AND status='published'",id))return err("Publicação não encontrada.",404);
          const cid=crypto.randomUUID(),cutoff=new Date(Date.now()-10000).toISOString();
          const result=await run(env,"INSERT INTO comments(id,user_id,book_id,publication_id,body,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM "+table+" WHERE id=? AND status='published') AND NOT EXISTS(SELECT 1 FROM comments WHERE user_id=? AND julianday(created_at)>julianday(?))",cid,uid,table==="books"?id:null,table==="publications"?id:null,body,now,id,uid,cutoff);
          if(!changed(result))return err("Aguarde alguns segundos antes de comentar novamente.",429);
          return reply({ok:true,id:cid},201);
        }
        case "remove-comment": {
          const id=route[1];
          // Server-side role check on every operation. Log and removal are atomic.
          const permitted="(user_id=? OR EXISTS(SELECT 1 FROM private_member_roles WHERE user_id=? AND role IN ('admin','owner')))";
          const result=await env.DB.batch([
            q(env,"INSERT INTO private_audit_log(actor_id,action,target_id,details,created_at) SELECT ?,'remove_comment',id,json_object('original_author',user_id),? FROM comments WHERE id=? AND "+permitted,uid,now,id,uid,uid),
            q(env,"DELETE FROM comments WHERE id=? AND "+permitted,id,uid,uid)
          ]);
          if(!changed(result[1]))return err("Comentário não encontrado ou sem permissão.",404);
          return reply({ok:true});
        }
        default:return err("Operação indisponível.",405);
      }
    }catch(error){
      if(error instanceof InputError)return err(error.message,error.status);
      throw error;
    }
  };
}
export const memberWrite=createMemberWriteHandler();
