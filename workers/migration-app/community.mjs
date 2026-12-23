// Explicit social routes for the isolated D1/Firebase migration.
// Public opt-in profiles, posts and aggregate poll results; private votes,
// notifications and reports are never queried without the verified viewer.
import {verifiedUid} from "../migration-preview/index.mjs";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const username=/^[a-z0-9_]{3,24}$/;
const reserved=new Set(["admin","owner","moderador","biblioteca","bibliotecadatipologia","support"]);
const avatarPath=/^[a-f0-9-]{36}\/profile(?:-[a-f0-9-]{36})?\.(png|jpg|webp)$/i;
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const error=(message,status=400,code="")=>response({error:message,...(code?{code}:{})},status);
const q=(env,sql,...args)=>{const stmt=env.DB.prepare(sql);return args.length?stmt.bind(...args):stmt;};
const get=(env,sql,...args)=>q(env,sql,...args).first();
const all=async(env,sql,...args)=>(await q(env,sql,...args).all()).results;
const run=(env,sql,...args)=>q(env,sql,...args).run();
const changed=r=>r.meta.changes>0;
const text=(v,min,max)=>typeof v==="string"&&v.length>=min&&v.length<=max;
const keys=(v,allowed)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
const timestamp=v=>typeof v==="string"&&v.length<=80&&Number.isFinite(Date.parse(v));
const outDate=v=>timestamp(v)?new Date(v).toISOString():v;
const denied=()=>error("Sem permissão.",403,"42501");
const notFound=()=>error("Não encontrado.",404);
const duplicate=()=>error("Este registro já existe.",409,"23505");
const limited=()=>error("Aguarde alguns instantes ou tente novamente amanhã.",429,"P0001");
function photo(row,origin){
  if(row.avatar_path&&avatarPath.test(row.avatar_path)&&row.avatar_path.startsWith(row.id+"/"))return origin+"/v1/catalog/profile-photos/"+row.avatar_path;
  try{const u=new URL(row.avatar_url);if(u.protocol==="https:"&&!u.username&&!u.password&&!u.hostname.endsWith(".supabase.co"))return u.href;}catch{}
  return null;
}
const profileCols="c.id,c.username,c.bio,c.typing,p.display_name,p.avatar_url,p.avatar_path";
const profileJoin="community_profiles c JOIN profiles p ON p.id=c.id";
function person(row,origin){
  if(!row)return null;
  return {id:row.id,username:row.username,bio:row.bio,typing:row.typing,account:{display_name:row.display_name,avatar_url:photo(row,origin),avatar_path:row.avatar_path||null}};
}
async function findPerson(env,id,origin){return person(await get(env,"SELECT "+profileCols+" FROM "+profileJoin+" WHERE c.id=?",id),origin);}
async function data(request){
  if(!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))return null;
  const reader=request.body?.getReader();if(!reader)return null;
  const chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>260000){await reader.cancel();return null;}chunks.push(value);}
  const bytes=new Uint8Array(size);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return null;}
}
async function throttle(env,uid,action,seconds,daily){
  const now=new Date().toISOString(),day=now.slice(0,10),cutoff=new Date(Date.now()-seconds*1000).toISOString();
  return changed(await run(env,"INSERT INTO private_community_rate_limits(user_id,action,last_at,day,daily_count) VALUES(?,?,?,?,1) ON CONFLICT(user_id,action) DO UPDATE SET last_at=excluded.last_at,day=excluded.day,daily_count=CASE WHEN private_community_rate_limits.day=excluded.day THEN private_community_rate_limits.daily_count+1 ELSE 1 END WHERE julianday(private_community_rate_limits.last_at)<=julianday(?) AND (private_community_rate_limits.day<>excluded.day OR private_community_rate_limits.daily_count<?)",uid,action,now,day,cutoff,daily));
}
function notification(env,recipient,actor,kind,subject,post,now){
  return q(env,"INSERT INTO community_notifications(id,recipient_id,actor_id,kind,subject_id,post_id,read_at,created_at) SELECT ?,?,?,?,?,?,NULL,? WHERE ?<>? ON CONFLICT(recipient_id,actor_id,kind,subject_id) DO NOTHING",crypto.randomUUID(),recipient,actor,kind,subject,post,now,recipient,actor);
}
function validateDraft(d){
  if(!keys(d,["kind","title","body","options"])||!["post","article","poll"].includes(d.kind)||typeof d.title!=="string"||typeof d.body!=="string"||!Array.isArray(d.options))return null;
  const title=d.title.trim(),body=d.body.trim();
  if(d.kind==="post"&&(title!==""||!text(body,1,2800)||d.options.length))return null;
  if(d.kind==="article"&&(!text(title,1,180)||!text(body,1,50000)||d.options.length))return null;
  if(d.kind==="poll"&&(!text(title,1,180)||!text(body,0,1500)||d.options.length<2||d.options.length>6||d.options.some(x=>typeof x!=="string"||!text(x.trim(),1,120))||new Set(d.options.map(x=>x.trim().toLowerCase())).size!==d.options.length))return null;
  return {title,body,kind:d.kind,options:d.options.map(x=>x.trim())};
}
async function feed(env,params,uid,origin){
  const mode=params.get("mode")||"recent",author=params.get("author"),post=params.get("post"),before=params.get("before"),beforeId=params.get("beforeId");
  if(!["recent","following","articles"].includes(mode)||author&&!uuid.test(author)||post&&!uuid.test(post)||before&&!timestamp(before)||beforeId&&!uuid.test(beforeId)||Boolean(before)!==Boolean(beforeId))return error("Filtro inválido.");
  const predicates=[],args=[];
  if(author){predicates.push("p.author_id=?");args.push(author);}
  if(post){predicates.push("p.id=?");args.push(post);}
  if(mode==="articles")predicates.push("p.kind='article'");
  if(mode==="following"){if(!uid)return response({posts:[],more:false});predicates.push("EXISTS(SELECT 1 FROM community_follows f WHERE f.follower_id=? AND f.following_id=p.author_id)");args.push(uid);}
  if(before){predicates.push("(julianday(p.created_at)<julianday(?) OR (julianday(p.created_at)=julianday(?) AND p.id<?))");args.push(before,before,beforeId);}
  const stmt="SELECT p.id,p.author_id,p.kind,p.title,CASE WHEN p.kind='article' AND ? IS NULL THEN substr(p.body,1,600) ELSE p.body END AS body,p.poll_options,p.created_at,c.username,c.typing,b.display_name,b.avatar_url,b.avatar_path,(SELECT count(*) FROM community_likes l WHERE l.post_id=p.id) AS like_count,(SELECT count(*) FROM community_replies r WHERE r.post_id=p.id) AS reply_count,EXISTS(SELECT 1 FROM community_likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked,(SELECT choice FROM community_votes v WHERE v.post_id=p.id AND v.voter_id=?) AS my_vote FROM community_posts p JOIN community_profiles c ON c.id=p.author_id JOIN profiles b ON b.id=c.id";
  const rows=await all(env,stmt+(predicates.length?" WHERE "+predicates.join(" AND "):"")+" ORDER BY julianday(p.created_at) DESC,p.id DESC LIMIT 15",post,uid,uid,...args);
  const output=await Promise.all(rows.map(async row=>{
    const options=JSON.parse(row.poll_options||"[]");
    const counts=row.kind==="poll"?await all(env,"SELECT choice,count(*) AS n FROM community_votes WHERE post_id=? GROUP BY choice",row.id):[];
    const {avatar_path,...r}=row;
    return {...r,created_at:outDate(r.created_at),avatar_url:photo({...row,id:row.author_id},origin),poll_options:options,liked:Boolean(row.liked),my_vote:row.my_vote??null,vote_counts:options.map((_,i)=>counts.find(v=>v.choice===i+1)?.n||0)};
  }));
  return response({posts:output,more:rows.length===15});
}
export function createCommunityHandler(verify=verifiedUid){
 return async function community(request,env){
  if(env.MIGRATION_COMMUNITY!=="true"||env.MIGRATION_MEMBER_WRITES!=="true")return notFound();
  const url=new URL(request.url),path=url.pathname.slice("/v1/community/".length),method=request.method,origin=url.origin;
  const reads=method==="GET"||method==="HEAD";
  if(!reads&&request.headers.has("Origin")&&request.headers.get("Origin")!==origin)return denied();
  let uid=null,role=null;
  if(request.headers.has("Authorization")){
    uid=await verify(request,env);if(!uid)return error("Entre com uma conta migrada.",401);
    const acc=await get(env,"SELECT r.role FROM private_member_roles r JOIN profiles p ON p.id=r.user_id WHERE p.id=?",uid);
    if(!acc)return denied();role=acc.role;
  }
  const editor=role==="owner"||role==="admin",params=url.searchParams,now=new Date().toISOString();
  const authorized=()=>uid!==null;
  const hasProfile=async()=>uid&&await get(env,"SELECT id FROM community_profiles WHERE id=?",uid);
  const requireLogin=()=>error("Entre na sua conta.",401);
  let m;
  if(reads){
    if(path==="feed")return feed(env,params,uid,origin);
    if(path==="profiles"){
      const needle=(params.get("q")||"").toLowerCase();if(!/^[a-z0-9_]{0,24}$/.test(needle))return error("Busca inválida.");
      return response((await all(env,"SELECT "+profileCols+" FROM "+profileJoin+" WHERE instr(c.username,?)>0 OR ?='' ORDER BY julianday(c.created_at) DESC,c.id DESC LIMIT 8",needle,needle)).map(r=>person(r,origin)));
    }
    if(path==="profile"){
      const id=params.get("id"),name=params.get("username");
      if(Boolean(id)===Boolean(name)||id&&!uuid.test(id)||name&&!username.test(name))return error("Perfil inválido.");
      const r=await get(env,"SELECT "+profileCols+" FROM "+profileJoin+" WHERE "+(id?"c.id=?":"c.username=?"),id||name);
      return response(person(r,origin));
    }
    m=path.match(/^profiles\/([^/]+)\/(stats|followers|following)$/);
    if(m&&uuid.test(m[1])){
      const [,id,kind]=m;
      if(kind==="stats"){
        const r=await get(env,"SELECT (SELECT count(*) FROM community_follows WHERE following_id=?) AS followers,(SELECT count(*) FROM community_follows WHERE follower_id=?) AS following,EXISTS(SELECT 1 FROM community_follows WHERE follower_id=? AND following_id=?) AS followed",id,id,uid,id);
        return response({...r,followed:Boolean(r.followed)});
      }
      const from=params.get("before");if(from&&!uuid.test(from))return error("Cursor inválido.");
      const other=kind==="followers"?"follower_id":"following_id",target=kind==="followers"?"following_id":"follower_id";
      const rows=await all(env,"SELECT "+profileCols+" FROM community_follows f JOIN community_profiles c ON c.id=f."+other+" JOIN profiles p ON p.id=c.id WHERE f."+target+"=? AND (? IS NULL OR f."+other+">?) ORDER BY f."+other+" LIMIT 30",id,from,from);
      return response(rows.map(r=>person(r,origin)));
    }
    m=path.match(/^posts\/([^/]+)\/replies$/);
    if(m&&uuid.test(m[1])){
      const before=params.get("after"),afterId=params.get("afterId");
      if(before&&!timestamp(before)||afterId&&!uuid.test(afterId)||Boolean(before)!==Boolean(afterId))return error("Cursor inválido.");
      const list=await all(env,"SELECT r.id AS reply_id,r.post_id,r.author_id,r.body,r.created_at,"+profileCols+" FROM community_replies r JOIN community_profiles c ON c.id=r.author_id JOIN profiles p ON p.id=c.id WHERE r.post_id=? AND (? IS NULL OR julianday(r.created_at)>julianday(?) OR (julianday(r.created_at)=julianday(?) AND r.id>?)) ORDER BY julianday(r.created_at),r.id LIMIT 30",m[1],before,before,before,afterId);
      return response(list.map(r=>({id:r.reply_id,post_id:r.post_id,author_id:r.author_id,body:r.body,created_at:outDate(r.created_at),author:person(r,origin)})));
    }
    if(path==="notifications"||path==="notifications/unread"){
      if(!authorized())return requireLogin();
      if(path.endsWith("/unread"))return response((await get(env,"SELECT count(*) AS n FROM community_notifications WHERE recipient_id=? AND read_at IS NULL",uid)).n);
      const rows=await all(env,"SELECT n.id AS notification_id,n.kind,n.post_id,n.read_at,n.created_at,"+profileCols+" FROM community_notifications n JOIN community_profiles c ON c.id=n.actor_id JOIN profiles p ON p.id=c.id WHERE n.recipient_id=? ORDER BY julianday(n.created_at) DESC,n.id DESC LIMIT 30",uid);
      return response(rows.map(r=>({id:r.notification_id,kind:r.kind,post_id:r.post_id,read_at:r.read_at,created_at:outDate(r.created_at),actor:person(r,origin)})));
    }
    if(path==="reports"){
      if(!authorized())return requireLogin();if(!editor)return denied();
      const rows=await all(env,"SELECT r.id,r.post_id,r.reason,r.created_at,p.title,p.body,p.kind,c.username FROM community_reports r LEFT JOIN community_posts p ON p.id=r.post_id LEFT JOIN community_profiles c ON c.id=r.reporter_id WHERE r.resolved=0 ORDER BY julianday(r.created_at),r.id LIMIT 40");
      return response(rows.map(r=>({id:r.id,post_id:r.post_id,reason:r.reason,created_at:outDate(r.created_at),post:r.kind?{title:r.title,body:r.body,kind:r.kind}:null,reporter:r.username?{username:r.username}:null})));
    }
    return notFound();
  }
  if(!authorized())return requireLogin();
  if(method==="PUT"&&path==="me/profile"){
    const d=await data(request);
    if(!keys(d,["username","bio","typing"])||typeof d.username!=="string"||!username.test(d.username)||reserved.has(d.username)||!text(d.bio,0,500)||!text(d.typing,0,80))return error("Perfil inválido.");
    if(!await throttle(env,uid,"migration_community_profile",1,50))return limited();
    try{await run(env,"INSERT INTO community_profiles(id,username,bio,typing,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username,bio=excluded.bio,typing=excluded.typing",uid,d.username,d.bio.trim(),d.typing.trim(),now);}
    catch(e){if(String(e?.message).includes("UNIQUE"))return duplicate();throw e;}
    return response({ok:true});
  }
  if(method==="DELETE"&&path==="me/profile"){
    // Snapshot is isolated; only the authenticated user's own opt-in social profile.
    if(!changed(await run(env,"DELETE FROM community_profiles WHERE id=?",uid)))return notFound();
    return response({ok:true});
  }
  if(path==="notifications/read"&&method==="PATCH"){
    await run(env,"UPDATE community_notifications SET read_at=? WHERE recipient_id=? AND read_at IS NULL",now,uid);return response({ok:true});
  }
  m=path.match(/^reports\/([^/]+)$/);
  if(m&&uuid.test(m[1])&&method==="PATCH"){
    if(!editor)return denied();if(!changed(await run(env,"UPDATE community_reports SET resolved=1 WHERE id=? AND resolved=0",m[1])))return notFound();return response({ok:true});
  }
  if(!await hasProfile()&&!(editor&&method==="DELETE"&&/^(posts|replies)\/[a-f0-9-]{36}$/i.test(path)))return error("Crie seu perfil público primeiro.",403,"42501");
  m=path.match(/^profiles\/([^/]+)\/follow$/);
  if(m&&uuid.test(m[1])&&["PUT","DELETE"].includes(method)){
    const other=m[1];if(other===uid)return error("Você não pode seguir a própria conta.");
    if(method==="DELETE"){await run(env,"DELETE FROM community_follows WHERE follower_id=? AND following_id=?",uid,other);return response({ok:true});}
    if(!await get(env,"SELECT id FROM community_profiles WHERE id=?",other))return notFound();
    if(await get(env,"SELECT 1 FROM community_follows WHERE follower_id=? AND following_id=?",uid,other))return response({ok:true});
    if(!await throttle(env,uid,"follow",1,120))return limited();
    await env.DB.batch([q(env,"INSERT INTO community_follows(follower_id,following_id,created_at) VALUES(?,?,?) ON CONFLICT(follower_id,following_id) DO NOTHING",uid,other,now),notification(env,other,uid,"follow",other,null,now)]);
    return response({ok:true});
  }
  if(method==="POST"&&path==="posts"){
    const d=validateDraft(await data(request));if(!d)return error("Publicação inválida.");
    if(!await throttle(env,uid,"post",20,40))return limited();
    const id=crypto.randomUUID();await run(env,"INSERT INTO community_posts(id,author_id,kind,title,body,poll_options,created_at) VALUES(?,?,?,?,?,?,?)",id,uid,d.kind,d.title,d.body,JSON.stringify(d.options),now);return response({ok:true,id},201);
  }
  m=path.match(/^replies\/([^/]+)$/);
  if(m&&uuid.test(m[1])&&method==="DELETE"){
    const id=m[1],r=await get(env,"SELECT author_id FROM community_replies WHERE id=?",id);if(!r)return notFound();
    if(r.author_id!==uid&&!editor)return denied();
    await env.DB.batch([q(env,"DELETE FROM community_notifications WHERE kind='reply' AND subject_id=? AND EXISTS(SELECT 1 FROM community_replies WHERE id=? AND (author_id=? OR ?=1))",id,id,uid,Number(editor)),q(env,"DELETE FROM community_replies WHERE id=? AND (author_id=? OR ?=1)",id,uid,Number(editor))]);
    return response({ok:true});
  }
  m=path.match(/^posts\/([^/]+)(?:\/(like|vote|replies|report))?$/);
  if(m&&uuid.test(m[1])){
    const [,id,action]=m,p=await get(env,"SELECT id,author_id,kind,poll_options FROM community_posts WHERE id=?",id);if(!p)return notFound();
    if(!action&&method==="PATCH"){
      if(p.author_id!==uid||p.kind==="poll")return denied();
      const d=await data(request);if(!keys(d,["title","body"])||typeof d.title!=="string"||typeof d.body!=="string")return error("Edição inválida.");
      const valid=validateDraft({kind:p.kind,title:d.title.trim(),body:d.body.trim(),options:[]});if(!valid)return error("Publicação inválida.");
      if(!await throttle(env,uid,"migration_community_edit",1,150))return limited();
      if(!changed(await run(env,"UPDATE community_posts SET title=?,body=? WHERE id=? AND author_id=? AND kind<>'poll'",valid.title,valid.body,id,uid)))return denied();
      return response({ok:true});
    }
    if(!action&&method==="DELETE"){
      if(p.author_id!==uid&&!editor)return denied();
      if(!changed(await run(env,"DELETE FROM community_posts WHERE id=? AND (author_id=? OR ?=1)",id,uid,Number(editor))))return denied();
      return response({ok:true});
    }
    if(action==="like"&&["PUT","DELETE"].includes(method)){
      if(method==="DELETE"){await run(env,"DELETE FROM community_likes WHERE post_id=? AND user_id=?",id,uid);return response({ok:true});}
      if(await get(env,"SELECT 1 FROM community_likes WHERE post_id=? AND user_id=?",id,uid))return response({ok:true});
      if(!await throttle(env,uid,"like",0,400))return limited();
      await env.DB.batch([q(env,"INSERT INTO community_likes(post_id,user_id,created_at) VALUES(?,?,?) ON CONFLICT(post_id,user_id) DO NOTHING",id,uid,now),notification(env,p.author_id,uid,"like",id,id,now)]);return response({ok:true});
    }
    if(action==="vote"&&method==="POST"){
      const d=await data(request),options=JSON.parse(p.poll_options||"[]");
      if(!keys(d,["choice"])||p.kind!=="poll"||!Number.isInteger(d.choice)||d.choice<1||d.choice>options.length)return error("Voto inválido.");
      if(!await throttle(env,uid,"migration_community_vote",0,100))return limited();
      if(!changed(await run(env,"INSERT INTO community_votes(post_id,voter_id,choice,created_at) VALUES(?,?,?,?) ON CONFLICT(post_id,voter_id) DO NOTHING",id,uid,d.choice,now)))return duplicate();
      return response({ok:true});
    }
    if(action==="replies"&&method==="POST"){
      const d=await data(request);if(!keys(d,["body"])||typeof d.body!=="string"||!text(d.body.trim(),1,1800))return error("Resposta inválida.");
      if(!await throttle(env,uid,"reply",8,160))return limited();
      const rid=crypto.randomUUID();await env.DB.batch([q(env,"INSERT INTO community_replies(id,post_id,author_id,body,created_at) VALUES(?,?,?,?,?)",rid,id,uid,d.body.trim(),now),notification(env,p.author_id,uid,"reply",rid,id,now)]);return response({ok:true,id:rid},201);
    }
    if(action==="report"&&method==="POST"){
      const d=await data(request);if(!keys(d,["reason"])||typeof d.reason!=="string"||!text(d.reason.trim(),3,500))return error("Motivo inválido.");
      if(!await throttle(env,uid,"report",10,30))return limited();
      if(!changed(await run(env,"INSERT INTO community_reports(id,post_id,reporter_id,reason,resolved,created_at) VALUES(?,?,?,?,0,?) ON CONFLICT(post_id,reporter_id) DO NOTHING",crypto.randomUUID(),id,uid,d.reason.trim(),now)))return duplicate();
      return response({ok:true});
    }
  }
  return notFound();
 };
}
export const communityHandler=createCommunityHandler();
