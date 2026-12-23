import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createMemberWriteHandler} from "../workers/migration-app/member-writes.mjs";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",owner="33333333-3333-4333-8333-333333333333";
const book="44444444-4444-4444-8444-444444444444",draft="55555555-5555-4555-8555-555555555555";
const origin="https://preview.test";
function fixture(){
  const db=new DatabaseSync(":memory:");db.exec(`
    CREATE TABLE profiles(id TEXT PRIMARY KEY,display_name TEXT,avatar_path TEXT);
    CREATE TABLE private_member_roles(user_id TEXT PRIMARY KEY,role TEXT);
    CREATE TABLE books(id TEXT PRIMARY KEY,status TEXT);
    CREATE TABLE publications(id TEXT PRIMARY KEY,status TEXT);
    CREATE TABLE book_readers(book_id TEXT PRIMARY KEY,revision TEXT);
    CREATE TABLE book_chapters(book_id TEXT,id TEXT,PRIMARY KEY(book_id,id));
    CREATE TABLE reading_progress(user_id TEXT,book_id TEXT,revision TEXT,chapter_id TEXT,section_id TEXT,progress REAL,chapter_progress REAL,scroll_offset REAL,updated_at TEXT,PRIMARY KEY(user_id,book_id));
    CREATE TABLE comments(id TEXT PRIMARY KEY,user_id TEXT,book_id TEXT,publication_id TEXT,body TEXT,created_at TEXT);
    CREATE TABLE private_audit_log(id INTEGER PRIMARY KEY,actor_id TEXT,action TEXT,target_id TEXT,details TEXT,created_at TEXT);
    CREATE TABLE private_community_rate_limits(user_id TEXT,action TEXT,last_at TEXT,day TEXT,daily_count INTEGER,PRIMARY KEY(user_id,action));
  `);
  for(const [id,name,role] of [[a,"Alice","member"],[b,"Bob","member"],[owner,"Owner","owner"]]){
    db.prepare("INSERT INTO profiles VALUES(?,?,?)").run(id,name,id+"/profile.png");
    db.prepare("INSERT INTO private_member_roles VALUES(?,?)").run(id,role);
  }
  for(const [id,status] of [[book,"published"],[draft,"draft"]]){
    db.prepare("INSERT INTO books VALUES(?,?)").run(id,status);
    db.prepare("INSERT INTO book_readers VALUES(?,?)").run(id,"rev");
    db.prepare("INSERT INTO book_chapters VALUES(?,?)").run(id,"ch-1");
  }
  const objects=new Map();
  const binding={prepare(sql){const statement=db.prepare(sql);const wrap=args=>({bind:(...v)=>wrap(v),first:async()=>statement.get(...args)??null,run:async()=>({meta:{changes:Number(statement.run(...args).changes)}})});return wrap([]);},
    async batch(stmts){db.exec("BEGIN");try{const out=[];for(const s of stmts)out.push(await s.run());db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}}};
  const env={DB:binding,FILES:{async put(key,bytes){objects.set(key,bytes);return {key};}},MIGRATION_MEMBER_WRITES:"true"};
  const handler=createMemberWriteHandler(async req=>req.headers.get("Authorization")?.replace(/^Bearer /,"")||null);
  async function req(method,path,data,uid=a,extra={}){
    const headers={...(uid?{"Authorization":"Bearer "+uid}:{}),...(data!==undefined?{"Content-Type":"application/json"}:{}),...extra};
    const body=data===undefined?undefined:headers["Content-Type"]==="application/json"?JSON.stringify(data):data;
    return handler(new Request(origin+"/v1/"+path,{method,headers,body}),env);
  }
  return {db,env,objects,req};
}
test("mode defaults closed, no anonymous or cross-origin writes; only own name",async()=>{
 const {db,env,req}=fixture();
 env.MIGRATION_MEMBER_WRITES="false";
 assert.equal((await req("PATCH","me/profile",{display_name:"New"})).status,405);
 env.MIGRATION_MEMBER_WRITES="true";
 assert.equal((await req("PATCH","me/profile",{display_name:"New"},null)).status,401);
 assert.equal((await req("PATCH","me/profile",{display_name:"New"},a,{Origin:"https://other.test"})).status,403);
 assert.equal((await req("PATCH","me/profile",{display_name:"New",id:b})).status,400);
 assert.equal((await req("PATCH","me/profile",{display_name:"New",role:"owner"})).status,400);
 assert.equal((await req("PATCH","me/profile",{display_name:" New "})).status,200);
 assert.equal(db.prepare("SELECT display_name FROM profiles WHERE id=?").get(a).display_name,"New");
 assert.equal(db.prepare("SELECT display_name FROM profiles WHERE id=?").get(b).display_name,"Bob");
 assert.equal((await req("POST","catalog/books",{title:"Forbidden"})).status,405);
});
test("comments honor published target, user identity, rate limit, and audited moderation",async()=>{
 const {db,req}=fixture();
 assert.equal((await req("POST","catalog/books/"+draft+"/comments",{body:"test"})).status,404);
 assert.equal((await req("POST","catalog/books/"+book+"/comments",{body:"test",user_id:b})).status,400);
 const c=await req("POST","catalog/books/"+book+"/comments",{body:"  test  "});
 assert.equal(c.status,201);const {id}=await c.json();
 assert.equal(db.prepare("SELECT user_id,body FROM comments WHERE id=?").get(id).user_id,a);
 assert.equal((await req("POST","catalog/books/"+book+"/comments",{body:"again"})).status,429);
 assert.equal((await req("DELETE","me/comments/"+id,undefined,b)).status,404);
 assert.equal((await req("DELETE","me/comments/"+id,undefined,owner)).status,200);
 assert.equal(db.prepare("SELECT count(*) AS n FROM private_audit_log").get().n,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM comments").get().n,0);
});
test("progress only on own published chapter and revision; stale positions never overwrite",async()=>{
 const {db,req}=fixture();const p={revision:"rev",chapter_id:"ch-1",section_id:null,progress:.3,chapter_progress:.4,scroll_offset:300,updated_at:new Date().toISOString()};
 assert.equal((await req("PUT","me/progress/"+draft,p)).status,409);
 assert.equal((await req("PUT","me/progress/"+book,{...p,user_id:b})).status,400);
 assert.equal((await req("PUT","me/progress/"+book,{...p,progress:1.2})).status,400);
 assert.equal((await req("PUT","me/progress/"+book,{...p,revision:"old"})).status,409);
 assert.equal((await req("PUT","me/progress/"+book,p)).status,200);
 assert.equal((await req("PUT","me/progress/"+book,{...p,progress:.1,updated_at:new Date(Date.now()-10000).toISOString()})).status,200);
 assert.equal(db.prepare("SELECT progress FROM reading_progress WHERE user_id=? AND book_id=?").get(a,book).progress,.3);
 assert.equal(db.prepare("SELECT count(*) AS n FROM reading_progress WHERE user_id=?").get(b).n,0);
});
test("avatar refuses forged media, saves new immutable path, limits repeated upload",async()=>{
 const {db,objects,req}=fixture();
 const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1]);
 assert.equal((await req("PUT","me/avatar",new Uint8Array(20),a,{"Content-Type":"image/png"})).status,415);
 const response=await req("PUT","me/avatar",png,a,{"Content-Type":"image/png"});
 assert.equal(response.status,200);const result=await response.json();
 assert.match(result.avatar_path,new RegExp("^"+a+"/profile-[0-9a-f-]{36}\\.png$"));
 assert(objects.has("profile-photos/"+result.avatar_path));
 assert.equal(db.prepare("SELECT avatar_path FROM profiles WHERE id=?").get(a).avatar_path,result.avatar_path);
 assert.equal(db.prepare("SELECT avatar_path FROM profiles WHERE id=?").get(b).avatar_path,b+"/profile.png");
 assert.equal((await req("PUT","me/avatar",png,a,{"Content-Type":"image/png"})).status,429);
});
