// Isolated migration preview, read-only by default. The production Pages site is untouched.
// All database statements are fixed/parameterized; no generic SQL/table proxy.
import { verifiedSession } from "../migration-preview/index.mjs";
import { mobileAuthHandler } from "./mobile-auth.mjs";
import { paymentHandler } from "./payments.mjs";
import { serafinaHandler } from "./serafina.mjs";
import { authHandler } from "./auth.mjs";
import { memberWrite } from "./member-writes.mjs";
import { communityHandler } from "./community.mjs";
import { adminHandler, signedAsset } from "./admin.mjs";
const UUID="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}";
const uuid=new RegExp("^"+UUID+"$");
const editorial=new RegExp("^"+UUID+"\\.(?:png|jpe?g|webp)$","i");
const avatar=new RegExp("^"+UUID+"/profile(?:-"+UUID+")?\\.(?:jpg|png|webp)$","i");
const asset=new RegExp("^"+UUID+"/"+UUID+"/"+UUID+"\\.(?:png|jpg|webp|gif)$","i");
const original=new RegExp("^"+UUID+"/"+UUID+"\\.(?:pdf|epub|html|md|txt)$","i");
const oldOrigin="https://ghendeqnxybayhzhsjgz.supabase.co";
const json=(body,status=200,privateData=false)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":privateData||status!==200?"private, no-store":"public, max-age=60","X-Content-Type-Options":"nosniff"}});
const missing=()=>json({error:"Not found"},404);
const fields="id,title,authors,translators,published_date,translation_date,edition,language,description,topics,schools,source_type,drive_id,resource_key,file_path,file_name,file_size,cover_url,status,source_title,created_at,updated_at";
const summary="id,title,kind,summary,topics,schools,author_name,published_at,status,source_url,created_at";
const query=(env,sql,...values)=>{const statement=env.DB.prepare(sql);return values.length?statement.bind(...values):statement;};
const all=async(env,sql,...values)=>(await query(env,sql,...values).all()).results;
const one=async(env,sql,...values)=>query(env,sql,...values).first();
function decodeFields(row,keys){for(const k of keys){row[k]=JSON.parse(row[k]||"[]");}return row;}
function canonicalUrl(value,origin){
  if(typeof value!=="string"||!value)return value;
  try{
    const u=new URL(value);
    if(u.protocol==="bdt-r2:"){
      const bucket=u.hostname,path=u.pathname.slice(1);
      const rule=bucket==="editorial-images"?editorial:bucket==="book-assets"?asset:bucket==="profile-photos"?avatar:null;
      return rule&&rule.test(path)?origin+"/v1/catalog/"+bucket+"/"+path:null;
    }
    if(u.origin!==oldOrigin)return value;
    const match=u.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(editorial-images|book-assets|profile-photos)\/(.+)$/);
    if(!match)return null;
    const [,bucket,raw]=match,path=decodeURIComponent(raw);
    const rule=bucket==="editorial-images"?editorial:bucket==="book-assets"?asset:avatar;
    if(!rule.test(path))return null;
    return origin+"/v1/catalog/"+bucket+"/"+path;
  }catch{return value;}
}
function rewriteHtml(html,origin){
  return (html||"").replace(/\b(src|href)=(["'])(.*?)\2/g,(m,attr,q,value)=>{
    const converted=canonicalUrl(value,origin);
    return converted===value?m:attr+"="+q+(converted||"")+q;
  });
}
function profile(row,origin){
  if(!row)return null;
  const {id,display_name,avatar_path,avatar_url}=row;
  return {id,display_name,avatar_path,avatar_url:avatar_path&&avatar.test(avatar_path)?origin+"/v1/catalog/profile-photos/"+avatar_path:canonicalUrl(avatar_url,origin)};
}
function bookRow(row,origin){
  decodeFields(row,["authors","translators","topics","schools"]);
  row.cover_url=canonicalUrl(row.cover_url,origin);
  row.file_provider=row.source_type==="upload"?"r2":"supabase";
  return row;
}
function publicationRow(row,origin){
  decodeFields(row,["topics","schools"]);
  if("html"in row)row.html=rewriteHtml(row.html,origin);
  return row;
}
function mimetype(key){
  const ext=key.split(".").pop().toLowerCase();
  return ({pdf:"application/pdf",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp"})[ext]||"application/octet-stream";
}
async function bytes(request,env,key,expected,attachment=false){
  const object=await env.FILES.head(key);
  if(!object||!Number.isSafeInteger(object.size)||object.size<=0||(expected!=null&&object.size!==expected))return missing();
  const etag=object.httpEtag;
  const headers=new Headers({"Content-Type":mimetype(key),"Content-Length":String(object.size),"Accept-Ranges":"bytes","Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff","ETag":etag});
  if(attachment){headers.set("Content-Disposition","attachment");headers.set("Content-Security-Policy","sandbox; default-src 'none'");}
  let start=0,end=object.size-1,status=200;
  const range=request.headers.get("Range");
  const rejectRange=()=>new Response(null,{status:416,headers:{"Content-Range":"bytes */"+object.size}});
  if(range&&(!request.headers.get("If-Range")||request.headers.get("If-Range")===etag)){
    const m=range.match(/^bytes=(\d*)-(\d*)$/);
    if(!m||(!m[1]&&!m[2]))return rejectRange();
    if(!m[1]){
      const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return rejectRange();
      start=Math.max(0,object.size-suffix);
    }else{
      start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));
    }
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=object.size)return rejectRange();
    headers.set("Content-Range",`bytes ${start}-${end}/${object.size}`);
    headers.set("Content-Length",String(end-start+1));
    status=206;
  }
  if(status===200&&request.headers.get("If-None-Match")?.split(",").map(x=>x.trim()).includes(etag)){
    headers.delete("Content-Length");return new Response(null,{status:304,headers});
  }
  if(request.method==="HEAD")return new Response(null,{status,headers});
  const data=await env.FILES.get(key,{...(status===206?{range:{offset:start,length:end-start+1}}:{}),onlyIf:{etagMatches:object.etag}});
  if(!data||!("body"in data))return json({error:"Object changed"},409);
  return new Response(data.body,{status,headers});
}
async function comments(env,kind,id,origin){
  if(!uuid.test(id))return missing();
  const target=kind==="book"?"books":"publications",column=kind==="book"?"book_id":"publication_id";
  const exists=await one(env,"SELECT id FROM "+target+" WHERE id=? AND status='published'",id);
  if(!exists)return missing();
  const rows=await all(env,"SELECT c.id,c.user_id,c.book_id,c.publication_id,c.body,c.created_at,p.id AS profile_id,p.display_name,p.avatar_url,p.avatar_path FROM comments c LEFT JOIN profiles p ON p.id=c.user_id WHERE c."+column+"=? ORDER BY c.created_at LIMIT 500",id);
  return json(rows.map(({profile_id,display_name,avatar_url,avatar_path,...c})=>({...c,profiles:profile_id?profile({id:profile_id,display_name,avatar_url,avatar_path},origin):null})),200,env.MIGRATION_MEMBER_WRITES==="true");
}
async function route(request,env){
  const url=new URL(request.url),origin=url.origin,path=url.pathname;
  if(path.startsWith("/v1/payments/"))return paymentHandler(request,env);
  if(path==="/api/morgana"||path==="/v1/me/serafina"||path==="/v1/serafina/status")return serafinaHandler(request,env);
  if(!path.startsWith("/v1/"))return env.ASSETS?env.ASSETS.fetch(request):missing();
  if(env.MIGRATION_READONLY!=="true")return missing();
  if(path.startsWith("/v1/auth/mobile/"))return mobileAuthHandler(request,env);
  if(path.startsWith("/v1/auth/"))return authHandler(request,env);
  if(path.startsWith("/v1/community/"))return communityHandler(request,env);
  if(path.startsWith("/v1/admin/"))return adminHandler(request,env,{bookRow,publicationRow,profile,rewriteHtml});
  if(path.startsWith("/v1/signed/"))return signedAsset(request,env,bytes);
  if(!["GET","HEAD"].includes(request.method))return env.MIGRATION_MEMBER_WRITES==="true"?memberWrite(request,env):json({error:"Migration preview is read-only"},405);
  if(path==="/v1/health"){
    const counts=await one(env,"SELECT (SELECT count(*) FROM books WHERE status='published') AS books,(SELECT count(*) FROM publications WHERE status='published') AS publications");
    return json({status:env.MIGRATION_ADMIN==="true"&&env.MIGRATION_COMMUNITY==="true"&&env.MIGRATION_MEMBER_WRITES==="true"?"admin":env.MIGRATION_COMMUNITY==="true"&&env.MIGRATION_MEMBER_WRITES==="true"?"community":env.MIGRATION_MEMBER_WRITES==="true"?"member-writes":"read-only",...counts});
  }
  if(path==="/v1/me"||path.startsWith("/v1/me/progress/")){
    const session=await verifiedSession(request,env),uid=session?.uid;
    if(!uid)return json({error:"Migrated Google identity required"},401,true);
    if(path==="/v1/me"){
      const role=await one(env,"SELECT role FROM private_member_roles WHERE user_id=?",uid);
      const p=await one(env,"SELECT id,display_name,avatar_url,avatar_path FROM profiles WHERE id=?",uid);
      if(!role||!p)return json({error:"Migrated profile required"},403,true);
      return json({...session,role:role.role,profile:profile(p,origin)},200,true);
    }
    const id=path.slice("/v1/me/progress/".length);
    if(!uuid.test(id))return missing();
    const progress=await one(env,"SELECT rp.* FROM reading_progress rp JOIN books b ON b.id=rp.book_id WHERE rp.user_id=? AND rp.book_id=? AND b.status='published'",uid,id);
    return json(progress||null,200,true);
  }
  if(path==="/v1/catalog/books"){
    const books=await all(env,"SELECT "+fields+" FROM books WHERE status='published' ORDER BY title LIMIT 250");
    return json(books.map(b=>bookRow(b,origin)));
  }
  if(path==="/v1/catalog/publications"){
    const rows=await all(env,"SELECT "+summary+" FROM publications WHERE status='published' ORDER BY created_at DESC LIMIT 250");
    return json(rows.map(p=>publicationRow(p,origin)));
  }
  let m=path.match(/^\/v1\/catalog\/publications\/([^/]+)(?:\/(comments))?$/);
  if(m){
    if(!uuid.test(m[1]))return missing();
    if(m[2])return comments(env,"publication",m[1],origin);
    const row=await one(env,"SELECT "+summary+",html FROM publications WHERE id=? AND status='published'",m[1]);
    return row?json(publicationRow(row,origin)):missing();
  }
  m=path.match(/^\/v1\/catalog\/books\/([^/]+)\/(reader|original|comments|chapters)(?:\/([^/]+))?$/);
  if(m){
    const [,id,kind,encodedChapter]=m;
    if(!uuid.test(id))return missing();
    if(kind==="comments"&&!encodedChapter)return comments(env,"book",id,origin);
    if(kind==="reader"&&!encodedChapter){
      const r=await one(env,"SELECT r.* FROM book_readers r JOIN books b ON b.id=r.book_id WHERE r.book_id=? AND b.status='published'",id);
      if(!r)return json(null);
      for(const k of ["metadata","toc","chapters"])r[k]=JSON.parse(r[k]||(k==="metadata"?"{}":"[]"));
      return json(r);
    }
    if(kind==="chapters"&&encodedChapter){
      const chapter=decodeURIComponent(encodedChapter);
      if(!chapter||chapter.length>160)return missing();
      const row=await one(env,"SELECT c.* FROM book_chapters c JOIN books b ON b.id=c.book_id WHERE c.book_id=? AND c.id=? AND b.status='published'",id,chapter);
      if(!row)return missing();
      row.html=rewriteHtml(row.html,origin);row.error=Boolean(row.error);
      return json(row);
    }
    if(kind==="original"&&!encodedChapter){
      const r=await one(env,"SELECT id,source_type,file_path,file_size FROM books WHERE id=? AND status='published'",id);
      if(!r||r.source_type!=="upload"||!original.test(r.file_path||"")||!r.file_path.startsWith(id+"/"))return missing();
      return bytes(request,env,"library-files/"+r.file_path,r.file_size,true);
    }
    return missing();
  }
  m=path.match(/^\/v1\/catalog\/(editorial-images|profile-photos|book-assets)\/(.+)$/);
  if(m){
    const [,bucket,raw]=m,key=decodeURIComponent(raw);
    if(bucket==="editorial-images"){
      if(!editorial.test(key))return missing();
      const suffix="/editorial-images/"+key;
      const allowed=await one(env,"SELECT 1 AS ok WHERE EXISTS(SELECT 1 FROM books WHERE status='published' AND substr(cover_url,-length(?))=?) OR EXISTS(SELECT 1 FROM publications WHERE status='published' AND (instr(html,?)>0 OR instr(html,?)>0))",suffix,suffix,suffix+'"',suffix+"'");
      if(!allowed)return missing();
    }else if(bucket==="profile-photos"){
      if(!avatar.test(key)||!await one(env,"SELECT id FROM profiles WHERE avatar_path=? LIMIT 1",key))return missing();
    }else{
      if(!asset.test(key)||!await one(env,"SELECT id FROM books WHERE id=? AND status='published'",key.split("/")[0]))return missing();
    }
    return bytes(request,env,bucket+"/"+key,null);
  }
  return missing();
}
export default {async fetch(request,env){
  try{return await route(request,env);}catch{return json({error:"Migration service unavailable"},503,true);}
}};
