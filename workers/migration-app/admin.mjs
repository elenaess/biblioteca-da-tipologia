// Administrative API for the separate migration preview. No generic writes,
// no physical R2 deletes, no production resource names.
import {verifiedUid} from "../migration-preview/index.mjs";
const UUID="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}";
const uuid=new RegExp("^"+UUID+"$");
const original=new RegExp("^"+UUID+"/"+UUID+"\\.(pdf|epub|html|md|txt)$","i");
const editorial=new RegExp("^"+UUID+"\\.(png|jpg|jpeg|webp)$","i");
const assets=new RegExp("^"+UUID+"/"+UUID+"/"+UUID+"\\.(png|jpg|webp|gif)$","i");
const allowedKey=(bucket,path)=>typeof path==="string"&&((bucket==="library-files"&&original.test(path))||(bucket==="editorial-images"&&editorial.test(path))||(bucket==="book-assets"&&assets.test(path)));
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const err=(message,status=400,code)=>reply({error:message,...(code?{code}:{})},status);
const missing=()=>err("Não encontrado.",404);
const denied=()=>err("Permissão administrativa necessária.",403,"42501");
const q=(env,sql,...args)=>{const s=env.DB.prepare(sql);return args.length?s.bind(...args):s;};
const one=(env,sql,...args)=>q(env,sql,...args).first();
const all=async(env,sql,...args)=>(await q(env,sql,...args).all()).results;
const run=(env,sql,...args)=>q(env,sql,...args).run();
const changed=r=>r.meta.changes>0;
const encoder=new TextEncoder();
const bytesOf=s=>encoder.encode(s).length;
const text=(s,max,min=0)=>typeof s==="string"&&s.length>=min&&s.length<=max;
const list=(v,max=100)=>Array.isArray(v)&&v.length<=max&&v.every(s=>text(s,250,1));
const allowed=(v,k)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(x=>k.includes(x));
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const validDate=v=>typeof v==="string"&&v.length<=80&&Number.isFinite(Date.parse(v));
class BadInput extends Error{constructor(message,status=400){super(message);this.status=status;}}
async function readBytes(request,max){
  const length=request.headers.get("Content-Length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw new BadInput("Arquivo excede o limite.",413);
  if(!request.body)throw new BadInput("Corpo obrigatório.");
  const reader=request.body.getReader(),parts=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new BadInput("Arquivo excede o limite.",413);}parts.push(value);}
  const out=new Uint8Array(size);let pos=0;for(const part of parts){out.set(part,pos);pos+=part.byteLength;}return out;
}
async function jsonBody(request,max=2000000){
  if(!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))throw new BadInput("JSON obrigatório.",415);
  const b=await readBytes(request,max);try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));}catch{throw new BadInput("JSON inválido.");}
}
function externalURL(value){
  if(value==null||value==="")return null;
  if(!text(value,4096))throw new BadInput("URL inválida.");
  try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password)throw Error();return u.href;}catch{throw new BadInput("Use uma URL HTTPS válida.");}
}
function canonical(value,origin){
  if(!value)return null;
  const u=new URL(value);
  if(u.protocol==="bdt-r2:"){const bucket=u.hostname,key=u.pathname.slice(1);if(!allowedKey(bucket,key))throw new BadInput("Arquivo inválido.");return "bdt-r2://"+bucket+"/"+key;}
  let m;
  if(u.origin===origin)m=u.pathname.match(/^\/v1\/(?:catalog|signed)\/(editorial-images|book-assets|library-files)\/(.+)$/);
  else if(u.origin==="https://ghendeqnxybayhzhsjgz.supabase.co")m=u.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(editorial-images|book-assets)\/(.+)$/);
  if(m){const key=decodeURIComponent(m[2]);if(!allowedKey(m[1],key))throw new BadInput("Arquivo inválido.");return "bdt-r2://"+m[1]+"/"+key;}
  return externalURL(value);
}
function canonicalHtml(html,origin){
  if(typeof html!=="string"||bytesOf(html)>1750000)throw new BadInput("HTML excede o limite do D1.");
  // The unchanged client renders through DOMPurify. Reject common active markup
  // at the API as an additional layer; stored HTML is always returned as JSON.
  if(/<(?:script|iframe|object|embed|svg|math|form|style|link|meta|base)\b|\son[a-z]+\s*=|javascript\s*:|data:text\/html/i.test(html))throw new BadInput("HTML contém conteúdo ativo não permitido.");
  return html.replace(/\b(src|href)=(["'])(.*?)\2/g,(match,attr,quote,url)=>{
    if(url.startsWith("bdt-r2://")||url.startsWith(origin+"/v1/")||url.startsWith("https://ghendeqnxybayhzhsjgz.supabase.co/storage/")){
      const normalized=canonical(url,origin);return attr+"="+quote+(normalized||"")+quote;
    }
    return match;
  });
}
function audit(env,uid,action,target,now,description="{}"){
  return q(env,"INSERT INTO private_audit_log(actor_id,action,target_id,details,created_at) VALUES(?,?,?,?,?)",uid,action,target,description,now);
}
function formatFor(bucket,path){
  const ext=path.split(".").pop().toLowerCase();
  return ({pdf:"application/pdf",epub:"application/epub+zip",html:"text/html",md:"text/markdown",txt:"text/plain",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif"})[ext];
}
function validMagic(b,mime){
  const match=(i,...a)=>a.every((x,j)=>b[i+j]===x);
  if(mime==="application/pdf")return match(0,37,80,68,70,45);
  if(mime==="application/epub+zip")return match(0,80,75,3,4);
  if(mime==="image/png")return match(0,137,80,78,71,13,10,26,10)&&match(12,73,72,68,82);
  if(mime==="image/jpeg")return match(0,255,216,255)&&match(b.length-2,255,217);
  if(mime==="image/webp")return match(0,82,73,70,70)&&match(8,87,69,66,80);
  if(mime==="image/gif")return match(0,71,73,70,56)&&(b[4]===55||b[4]===57)&&b[5]===97;
  return b.length>0; // text formats never served inline as executable HTML
}
async function hmacKey(env){
  const secret=env.MIGRATION_ASSET_SECRET;
  if(typeof secret!=="string"||! /^[a-f0-9]{64}$/.test(secret))throw new BadInput("Assinatura privada não configurada.",503);
  return crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
const toHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const fromHex=s=>Uint8Array.from(s.match(/../g).map(x=>parseInt(x,16)));
async function signURL(env,key,origin,bucket,path,expires){
  const signature=toHex(await crypto.subtle.sign("HMAC",key,encoder.encode(bucket+"/"+path+"\n"+expires)));
  return origin+"/v1/signed/"+bucket+"/"+path.split("/").map(encodeURIComponent).join("/")+"?expires="+expires+"&sig="+signature;
}
export async function signedAsset(request,env,serveBytes){
  if(env.MIGRATION_ADMIN!=="true"||!["GET","HEAD"].includes(request.method))return missing();
  const u=new URL(request.url),m=u.pathname.match(/^\/v1\/signed\/(library-files|editorial-images|book-assets)\/(.+)$/);
  if(!m)return missing();let path;try{path=decodeURIComponent(m[2]);}catch{return missing();}
  const expiry=u.searchParams.get("expires"),sig=u.searchParams.get("sig"),now=Math.floor(Date.now()/1000);
  if(!allowedKey(m[1],path)||!/^\d{1,12}$/.test(expiry||"")||Number(expiry)<now||Number(expiry)>now+3600||! /^[a-f0-9]{64}$/.test(sig||""))return missing();
  try{
    const key=await hmacKey(env);
    if(!await crypto.subtle.verify("HMAC",key,fromHex(sig),encoder.encode(m[1]+"/"+path+"\n"+expiry)))return missing();
    const r=await serveBytes(request,env,m[1]+"/"+path,null,m[1]==="library-files");
    const headers=new Headers(r.headers);headers.set("Cache-Control","private, no-store");headers.set("X-Robots-Tag","noindex, nofollow");headers.set("Referrer-Policy","no-referrer");
    return new Response(r.body,{status:r.status,headers});
  }catch{return missing();}
}
const bookKeys=["id","title","authors","translators","published_date","translation_date","edition","language","description","topics","schools","source_type","drive_id","resource_key","file_path","file_name","file_size","file_provider","cover_url","status","source_title","created_at","updated_at"];
const bookCols=bookKeys.filter(k=>k!=="created_at"&&k!=="updated_at");
const pubKeys=["id","title","kind","summary","html","topics","schools","author_name","published_at","status","source_url","created_at","updated_at"];
const pubCols=pubKeys.filter(k=>k!=="created_at"&&k!=="updated_at");
async function saveBook(request,env,id,uid,origin,now){
  const b=await jsonBody(request);
  if(!allowed(b,bookKeys)||b.id!==id||typeof b.title!=="string"||!text(b.title.trim(),250,1)||!list(b.authors)||!list(b.translators)||!list(b.topics)||!list(b.schools)||!["draft","published"].includes(b.status)||!["drive","upload"].includes(b.source_type))return err("Ficha inválida.");
  for(const field of ["published_date","translation_date","edition","language","source_title"])if(!text(b[field],1000))return err("Campo da ficha inválido.");
  if(!text(b.description,100000))return err("Descrição muito extensa.");
  let source;
  if(b.source_type==="drive"){
    if(!/^[a-zA-Z0-9_-]{20,150}$/.test(b.drive_id||"")||!(b.resource_key==null||/^[a-zA-Z0-9_-]{1,200}$/.test(b.resource_key)))return err("Link do Drive inválido.");
    source={drive_id:b.drive_id,resource_key:b.resource_key??null,file_path:null,file_name:null,file_size:null,file_provider:"supabase"};
  }else{
    if(!allowedKey("library-files",b.file_path)||!b.file_path.startsWith(id+"/")||!text(b.file_name,500,1)||!integer(b.file_size,1,25*1024*1024))return err("Arquivo original inválido.");
    const obj=await env.FILES.head("library-files/"+b.file_path);
    if(!obj||obj.size!==b.file_size)return err("Original não encontrado no R2 ou tamanho divergente.",409);
    source={drive_id:null,resource_key:null,file_path:b.file_path,file_name:b.file_name,file_size:b.file_size,file_provider:"r2"};
  }
  let cover=null;
  if(b.cover_url){try{cover=canonical(b.cover_url,origin);}catch{return err("Capa inválida.");}
    if(cover?.startsWith("bdt-r2://")){const key=cover.slice("bdt-r2://".length);if(!key.startsWith("editorial-images/")||!await env.FILES.head(key))return err("Capa não encontrada no R2.",409);}}
  const row={...b,...source,title:b.title.trim(),cover_url:cover,authors:JSON.stringify(b.authors),translators:JSON.stringify(b.translators),topics:JSON.stringify(b.topics),schools:JSON.stringify(b.schools)};
  const sql="INSERT INTO books("+bookCols.join(",")+",created_at,updated_at) VALUES("+[...bookCols,"created_at","updated_at"].map(()=>"?").join(",")+") ON CONFLICT(id) DO UPDATE SET "+bookCols.filter(k=>k!=="id").map(k=>k+"=excluded."+k).join(",")+",updated_at=excluded.updated_at";
  try{await env.DB.batch([q(env,sql,...bookCols.map(k=>row[k]??null),now,now),audit(env,uid,"migration_save_book",id,now)]);}
  catch(e){if(String(e?.message).includes("UNIQUE"))return err("Ficha ou link duplicado (books_drive_id_key).",409,"23505");throw e;}
  return reply({id});
}
async function savePublication(request,env,id,uid,origin,now){
  const p=await jsonBody(request);
  if(!allowed(p,pubKeys)||p.id!==id||typeof p.title!=="string"||!text(p.title.trim(),250,1)||!["article","base_text","post"].includes(p.kind)||!list(p.topics)||!list(p.schools)||!text(p.summary,100000)||!text(p.author_name,1000)||!["draft","published"].includes(p.status))return err("Publicação inválida.");
  const html=canonicalHtml(p.html,origin);
  if(bytesOf(html)+bytesOf(p.summary)>1800000)return err("Publicação excede o limite do D1.",413);
  const published=p.status==="published"?(validDate(p.published_at)?new Date(p.published_at).toISOString():now):null;
  let source;try{source=externalURL(p.source_url);}catch{return err("Link de origem inválido.");}
  const row={...p,title:p.title.trim(),html,source_url:source,published_at:published,topics:JSON.stringify(p.topics),schools:JSON.stringify(p.schools)};
  const sql="INSERT INTO publications("+pubCols.join(",")+",created_at,updated_at) VALUES("+[...pubCols,"created_at","updated_at"].map(()=>"?").join(",")+") ON CONFLICT(id) DO UPDATE SET "+pubCols.filter(k=>k!=="id").map(k=>k+"=excluded."+k).join(",")+",updated_at=excluded.updated_at";
  await env.DB.batch([q(env,sql,...pubCols.map(k=>row[k]??null),now,now),audit(env,uid,"migration_save_publication",id,now)]);
  return reply({id});
}
function descriptor(c){return allowed(c,["id","title","order","textLength","error"])&&text(c.id,160,1)&&text(c.title,2000)&&integer(c.order,0,100000)&&integer(c.textLength,0,2000000)&&(c.error===undefined||typeof c.error==="boolean");}
async function startReader(request,env,book,uid,now){
  const d=await jsonBody(request,1100000);
  if(!allowed(d,["revision","format","metadata","toc","chapters"])||!uuid.test(d.revision||"")||!["markdown","txt"].includes(d.format)||!d.metadata||typeof d.metadata!=="object"||Array.isArray(d.metadata)||!Array.isArray(d.toc)||!Array.isArray(d.chapters)||!integer(d.chapters.length,1,2000)||!d.chapters.every(descriptor))return err("Manifesto da leitura inválido.");
  if(new Set(d.chapters.map(c=>c.id)).size!==d.chapters.length||new Set(d.chapters.map(c=>c.order)).size!==d.chapters.length)return err("Capítulos duplicados.");
  const metadata=JSON.stringify(d.metadata),toc=JSON.stringify(d.toc),chapters=JSON.stringify(d.chapters);
  if(bytesOf(metadata)+bytesOf(toc)+bytesOf(chapters)>850000)return err("Manifesto excede o limite.",413);
  const row=await one(env,"SELECT b.file_path,r.revision AS base_revision FROM books b LEFT JOIN book_readers r ON r.book_id=b.id WHERE b.id=?",book);
  if(!row)return missing();
  const id=crypto.randomUUID(),expiration=new Date(Date.now()+86400000).toISOString();
  await env.DB.batch([q(env,"DELETE FROM migration_reader_stages WHERE expires_at<?",now),q(env,"INSERT INTO migration_reader_stages(id,actor_id,book_id,revision,base_revision,source_path,format,metadata,toc,chapters,expected,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",id,uid,book,d.revision,row.base_revision,row.file_path,d.format,metadata,toc,chapters,d.chapters.length,now,expiration)]);
  return reply({id},201);
}
async function uploadChapters(request,env,stage,uid,origin,now){
  const s=await one(env,"SELECT chapters FROM migration_reader_stages WHERE id=? AND actor_id=? AND state='uploading' AND expires_at>?",stage,uid,now);
  if(!s)return missing();
  const data=await jsonBody(request,3500000);
  if(!Array.isArray(data)||!integer(data.length,1,16))return err("Lote inválido.");
  const expected=new Map(JSON.parse(s.chapters).map(c=>[c.id,c])),stmts=[];
  for(const item of data){
    if(!allowed(item,["id","title","order","html","plainText","textLength","error"]))return err("Capítulo inválido.");
    const d=expected.get(item.id);
    if(!d||item.title!==d.title||item.order!==d.order||item.textLength!==d.textLength||Boolean(item.error)!==Boolean(d.error)||typeof item.plainText!=="string")return err("Capítulo não corresponde ao manifesto.");
    const html=canonicalHtml(item.html,origin);
    if(bytesOf(html)+bytesOf(item.plainText)+bytesOf(item.title)>1850000)return err("Capítulo excede o limite do D1.",413);
    stmts.push(q(env,'INSERT INTO migration_reader_stage_chapters(stage_id,id,title,"order",html,plain_text,text_length,error) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(stage_id,id) DO UPDATE SET html=excluded.html,plain_text=excluded.plain_text',stage,item.id,item.title,item.order,html,item.plainText,item.textLength,Number(Boolean(item.error))));
  }
  await env.DB.batch(stmts);return reply({ok:true,count:data.length});
}
async function finalizeReader(env,id,uid,now){
  // The commit marker is set only on complete, unexpired stages and only if
  // the reader did not change since staging began. Every later SQL statement
  // is conditional on the marker in the SAME atomic D1 batch.
  const where="id=? AND actor_id=? AND state='committing'";
  const result=await env.DB.batch([
    q(env,"UPDATE migration_reader_stages SET state='committing' WHERE id=? AND actor_id=? AND state='uploading' AND expires_at>? AND expected=(SELECT count(*) FROM migration_reader_stage_chapters WHERE stage_id=migration_reader_stages.id) AND base_revision IS (SELECT revision FROM book_readers WHERE book_id=migration_reader_stages.book_id) AND source_path IS (SELECT file_path FROM books WHERE id=migration_reader_stages.book_id)",id,uid,now),
    q(env,"INSERT INTO book_readers(book_id,revision,source_path,format,processing_status,message,metadata,toc,chapters,updated_at) SELECT book_id,revision,source_path,format,'ready','',metadata,toc,chapters,? FROM migration_reader_stages WHERE "+where+" ON CONFLICT(book_id) DO UPDATE SET revision=excluded.revision,source_path=excluded.source_path,format=excluded.format,processing_status=excluded.processing_status,message=excluded.message,metadata=excluded.metadata,toc=excluded.toc,chapters=excluded.chapters,updated_at=excluded.updated_at",now,id,uid),
    q(env,"DELETE FROM book_chapters WHERE book_id IN (SELECT book_id FROM migration_reader_stages WHERE "+where+")",id,uid),
    q(env,'INSERT INTO book_chapters(book_id,id,title,"order",html,plain_text,text_length,error) SELECT s.book_id,c.id,c.title,c."order",c.html,c.plain_text,c.text_length,c.error FROM migration_reader_stage_chapters c JOIN migration_reader_stages s ON s.id=c.stage_id WHERE s.id=? AND s.actor_id=? AND s.state=\'committing\'',id,uid),
    q(env,"INSERT INTO private_audit_log(actor_id,action,target_id,details,created_at) SELECT ?,'migration_publish_reader',book_id,json_object('revision',revision,'chapters',expected),? FROM migration_reader_stages WHERE "+where,uid,now,id,uid),
    q(env,"DELETE FROM migration_reader_stages WHERE "+where,id,uid)
  ]);
  return changed(result[0])?reply({ok:true}):err("Leitura incompleta ou alterada por outra edição; original preservado.",409);
}
export function createAdminHandler(verify=verifiedUid){
 return async function admin(request,env,helpers){
  if(env.MIGRATION_ADMIN!=="true"||env.MIGRATION_MEMBER_WRITES!=="true")return missing();
  const u=new URL(request.url),origin=u.origin,path=u.pathname.slice("/v1/admin/".length),mth=request.method,read=["GET","HEAD"].includes(mth);
  if(!read&&request.headers.has("Origin")&&request.headers.get("Origin")!==origin)return denied();
  const uid=await verify(request,env);if(!uid)return err("Entre com uma conta migrada.",401);
  const account=await one(env,"SELECT role FROM private_member_roles WHERE user_id=?",uid);
  if(!["admin","owner"].includes(account?.role))return denied();
  const owner=account.role==="owner",now=new Date().toISOString(),{bookRow,publicationRow,profile,rewriteHtml}=helpers;
  let m;
  try{
    if(read&&path==="books")return reply((await all(env,"SELECT * FROM books ORDER BY title LIMIT 1000")).map(r=>bookRow(r,origin)));
    if(read&&path==="publications")return reply((await all(env,"SELECT id,title,kind,summary,topics,schools,author_name,published_at,status,source_url,created_at FROM publications ORDER BY created_at DESC LIMIT 1000")).map(r=>publicationRow(r,origin)));
    if(read&&path==="members"){
      if(!owner)return denied();
      return reply((await all(env,"SELECT p.id,p.display_name,p.avatar_url,p.avatar_path,r.role FROM profiles p JOIN private_member_roles r ON r.user_id=p.id ORDER BY p.display_name LIMIT 1000")).map(r=>({...profile(r,origin),role:r.role})));
    }
    if(path==="assets/sign"&&mth==="POST"){
      const d=await jsonBody(request,60000);
      if(!allowed(d,["items"])||!Array.isArray(d.items)||!integer(d.items.length,1,100)||d.items.some(x=>!allowed(x,["bucket","path"])||!allowedKey(x.bucket,x.path)))return err("Arquivos inválidos.");
      const key=await hmacKey(env),expires=Math.floor(Date.now()/1000)+1800;
      return reply({items:await Promise.all(d.items.map(async x=>({path:x.path,signedUrl:await signURL(env,key,origin,x.bucket,x.path,expires),error:null})))});
    }
    m=path.match(/^storage\/(library-files|editorial-images|book-assets)\/(.+)$/);
    if(m&&mth==="PUT"){
      const bucket=m[1],key=decodeURIComponent(m[2]);if(!allowedKey(bucket,key))return err("Caminho inválido.");
      const mime=formatFor(bucket,key),capacity=bucket==="library-files"?25*1024*1024:bucket==="editorial-images"?5*1024*1024:8*1024*1024;
      if(request.headers.get("Content-Type")!==mime)return err("Formato incompatível.",415);
      const data=await readBytes(request,capacity);if(!validMagic(data,mime))return err("Arquivo inválido.",415);
      const stored=await env.FILES.put(bucket+"/"+key,data,{httpMetadata:{contentType:mime},onlyIf:{etagDoesNotMatch:"*"}});
      if(!stored)return err("Arquivo já existe; use um novo identificador.",409);
      const checked=await env.FILES.head(bucket+"/"+key);if(!checked||checked.size!==data.byteLength)return err("Falha ao verificar o tamanho no R2.",503);
      return reply({ok:true,size:checked.size},201);
    }
    m=path.match(/^members\/([^/]+)$/);
    if(m&&uuid.test(m[1])&&mth==="PATCH"){
      if(!owner)return denied();const d=await jsonBody(request,1000),id=m[1];
      if(!allowed(d,["role"])||!["admin","member"].includes(d.role))return err("Cargo inválido.");
      const result=await env.DB.batch([q(env,"INSERT INTO private_audit_log(actor_id,action,target_id,details,created_at) SELECT ?,'set_role',user_id,json_object('before',role,'after',?),? FROM private_member_roles WHERE user_id=? AND role<>'owner' AND EXISTS(SELECT 1 FROM private_member_roles WHERE user_id=? AND role='owner')",uid,d.role,now,id,uid),q(env,"UPDATE private_member_roles SET role=? WHERE user_id=? AND role<>'owner' AND EXISTS(SELECT 1 FROM private_member_roles WHERE user_id=? AND role='owner')",d.role,id,uid)]);
      return changed(result[1])?reply({id}):denied();
    }
    m=path.match(/^books\/([^/]+)\/original$/);
    if(m&&uuid.test(m[1])&&read){
      const r=await one(env,"SELECT file_path,file_size FROM books WHERE id=? AND source_type='upload'",m[1]);
      if(!r||!allowedKey("library-files",r.file_path))return missing();
      const key=await hmacKey(env),expires=Math.floor(Date.now()/1000)+1800;
      return reply({url:await signURL(env,key,origin,"library-files",r.file_path,expires)});
    }
    m=path.match(/^(books|publications)\/([^/]+)$/);
    if(m&&uuid.test(m[2])){
      const [,table,id]=m;
      if(read){const r=await one(env,"SELECT * FROM "+table+" WHERE id=?",id);return r?reply(table==="books"?bookRow(r,origin):publicationRow(r,origin)):missing();}
      if(mth==="PUT")return table==="books"?await saveBook(request,env,id,uid,origin,now):await savePublication(request,env,id,uid,origin,now);
      if(mth==="DELETE"){
        const result=await env.DB.batch([q(env,"INSERT INTO private_audit_log(actor_id,action,target_id,details,created_at) SELECT ?,?,id,'{}',? FROM "+table+" WHERE id=?",uid,"migration_delete_"+table,now,id),q(env,"DELETE FROM "+table+" WHERE id=?",id)]);
        if(!changed(result[1]))return missing();
        return reply({id,warning:table==="books"?"Ficha excluída na prévia. Arquivos R2 preservados.":null});
      }
    }
    m=path.match(/^readers\/([^/]+)(?:\/(stage|chapters)(?:\/([^/]+))?)?$/);
    if(m&&uuid.test(m[1])){
      const [,id,action,chapter]=m;
      if(read&&!action){
        const r=await one(env,"SELECT * FROM book_readers WHERE book_id=?",id);
        if(r)for(const key of ["metadata","toc","chapters"])r[key]=JSON.parse(r[key]);
        return reply(r||null);
      }
      if(read&&action==="chapters"&&chapter){
        const ch=decodeURIComponent(chapter);if(!text(ch,160,1))return missing();
        const r=await one(env,"SELECT * FROM book_chapters WHERE book_id=? AND id=?",id,ch);
        if(!r)return missing();r.error=Boolean(r.error);r.html=rewriteHtml(r.html,origin);return reply(r);
      }
      if(mth==="POST"&&action==="stage"&&!chapter)return await startReader(request,env,id,uid,now);
      if(mth==="DELETE"&&!action){
        await env.DB.batch([audit(env,uid,"migration_remove_reader",id,now),q(env,"DELETE FROM book_readers WHERE book_id=?",id)]);return reply({ok:true,id});
      }
    }
    m=path.match(/^reader-stages\/([^/]+)\/(chapters|finish)$/);
    if(m&&uuid.test(m[1])){
      if(m[2]==="chapters"&&mth==="PUT")return await uploadChapters(request,env,m[1],uid,origin,now);
      if(m[2]==="finish"&&mth==="POST")return await finalizeReader(env,m[1],uid,now);
    }
    if(read&&path==="storage/status")return reply({available:true,connected:true});
    return missing();
  }catch(e){if(e instanceof BadInput)return err(e.message,e.status);throw e;}
 };
}
export const adminHandler=createAdminHandler();
