// Isolated migration smoke-test Worker; deliberately not the production API.
// No writes, no public frontend dependency, no generic SQL/object-key route.
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const bookFields='id,title,authors,translators,published_date,translation_date,edition,language,description,topics,schools,drive_id,resource_key,cover_url,source_title,status,created_at,updated_at,source_type,file_name,file_size';
function book(row){
  for(const field of ['authors','translators','topics','schools']) row[field]=JSON.parse(row[field]||'[]');
  // Canonical Supabase URLs are kept in D1 for rollback, but never returned by
  // this staging API until an authorized R2 image resolver is implemented.
  delete row.cover_url; return row;
}
function tokenClaims(token,project) {
  if(typeof token!=='string'||token.length>16384) return null;
  const parts=token.split('.');
  if(parts.length!==3||parts.some(p=>!p||!/^[a-zA-Z0-9_-]+$/.test(p))) return null;
  try{
    const decode=p=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0))));
    const header=decode(parts[0]),c=decode(parts[1]),now=Math.floor(Date.now()/1000);
    if(header.alg!=='RS256'||!header.kid||c.aud!==project||c.iss!=='https://securetoken.google.com/'+project||!uuid.test(c.sub)||
        !Number.isFinite(c.exp)||c.exp<=now||!Number.isFinite(c.iat)||c.iat>now||!Number.isFinite(c.auth_time)||c.auth_time>now) return null;
    return c;
  }catch{return null;}
}
export async function verifiedUid(request,env,fetcher=fetch) {
  const token=request.headers.get('Authorization')?.match(/^Bearer ([^ ]+)$/)?.[1];
  if(!env.FIREBASE_PROJECT_ID||!env.FIREBASE_WEB_API_KEY) return null;
  const claims=tokenClaims(token,env.FIREBASE_PROJECT_ID);
  if(!claims)return null;
  // Claims above are ONLY preflight. Google's token-authenticated account
  // lookup is the authority; no access is granted to a decoded unsigned JWT.
  const response=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_WEB_API_KEY),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),redirect:'error',
  });
  if(!response.ok)return null;
  const {users}=await response.json();
  const user=Array.isArray(users)&&users.length===1?users[0]:null;
  if(!user||user.disabled||user.localId!==claims.sub)return null;
  // A known migrated identity must match the original provider subject, not email.
  const mapped=await env.DB.prepare('SELECT subject FROM auth_identities WHERE user_id=? AND provider=?').bind(claims.sub,'google').first();
  if(!mapped||claims.firebase?.sign_in_provider!=='google.com'||!user.providerUserInfo?.some(p=>p.providerId==='google.com'&&(p.rawId===mapped.subject||p.federatedId===mapped.subject||p.federatedId==='https://accounts.google.com/'+mapped.subject)))return null;
  return claims.sub;
}
async function handle(request,env){
  // Unconfigured deployments are fail closed, and the preview secret is
  // independent from Firebase credentials. Never put this secret in a frontend.
  if(!env.MIGRATION_PREVIEW_TOKEN||env.MIGRATION_PREVIEW_TOKEN.length<32||
    request.headers.get('X-Migration-Preview')!==env.MIGRATION_PREVIEW_TOKEN)return json({error:'Not found'},404);
  if(!['GET','HEAD'].includes(request.method))return json({error:'Method not allowed'},405);
  const u=new URL(request.url);
  if(u.pathname==='/v1/health'){
    const counts=await env.DB.prepare("SELECT (SELECT count(*) FROM books) books,(SELECT count(*) FROM book_chapters) chapters,(SELECT count(*) FROM auth_users) users").first();
    return json({status:'preview-only',...counts});
  }
  if(u.pathname==='/v1/me'){
    const uid=await verifiedUid(request,env);
    if(!uid)return json({error:'Unauthorized'},401);
    const role=await env.DB.prepare('SELECT role FROM private_member_roles WHERE user_id=?').bind(uid).first();
    return role ? json({uid,role:role.role}) : json({error:'Unauthorized'},403);
  }
  if(u.pathname==='/v1/catalog/books'){
    const result=await env.DB.prepare("SELECT "+bookFields+" FROM books WHERE status='published' ORDER BY title LIMIT 250").all();
    return json({books:result.results.map(book)});
  }
  const match=u.pathname.match(/^\/v1\/catalog\/books\/([^/]+)\/(chapters|original)$/);
  if(!match||!uuid.test(match[1]))return json({error:'Not found'},404);
  const b=await env.DB.prepare("SELECT id,source_type,file_path,file_name,file_size FROM books WHERE id=? AND status='published'").bind(match[1]).first();
  if(!b)return json({error:'Not found'},404);
  if(match[2]==='chapters'){
    const list=await env.DB.prepare('SELECT id,title,"order",text_length,error FROM book_chapters WHERE book_id=? ORDER BY "order"').bind(b.id).all();
    return json({chapters:list.results});
  }
  if(b.source_type!=='upload'||typeof b.file_path!=='string'||b.file_path.split('/').some(p=>!p||p==='.'||p==='..'||p.includes('\\')))return json({error:'Not found'},404);
  const key='library-files/'+b.file_path;
  const object=await env.FILES.head(key);
  if(!object||object.size!==b.file_size)return json({error:'Object unavailable'},404);
  let start=0,end=object.size-1,status=200;
  const range=request.headers.get('Range');
  if(range){
    const m=range.match(/^bytes=(\d*)-(\d*)$/);
    if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+object.size}});
    if(!m[1])start=Math.max(0,object.size-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=object.size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+object.size}});
    status=206;
  }
  const headers=new Headers({'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Length':String(end-start+1),'ETag':object.httpEtag});
  if(status===206)headers.set('Content-Range',`bytes ${start}-${end}/${object.size}`);
  if(request.method==='HEAD')return new Response(null,{status,headers});
  const data=await env.FILES.get(key,{range:{offset:start,length:end-start+1},onlyIf:{etagMatches:object.etag}});
  if(!data||!('body'in data))return json({error:'Object changed; retry'},409);
  return new Response(data.body,{status,headers});
}
export default {async fetch(request,env){try{return await handle(request,env);}catch{return json({error:'Preview unavailable'},503);}}};
