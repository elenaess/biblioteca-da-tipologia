import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createCommunityHandler} from "../workers/migration-app/community.mjs";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",owner="33333333-3333-4333-8333-333333333333",poll="44444444-4444-4444-8444-444444444444",post="55555555-5555-4555-8555-555555555555";
const note="66666666-6666-4666-8666-666666666666",report="77777777-7777-4777-8777-777777777777", origin="https://preview.test";
function fixture(){
 const db=new DatabaseSync(":memory:");db.exec(`
 CREATE TABLE profiles(id TEXT PRIMARY KEY,display_name TEXT,avatar_url TEXT,avatar_path TEXT);
 CREATE TABLE private_member_roles(user_id TEXT PRIMARY KEY,role TEXT);
 CREATE TABLE community_profiles(id TEXT PRIMARY KEY,username TEXT UNIQUE,bio TEXT,typing TEXT,created_at TEXT);
 CREATE TABLE community_posts(id TEXT PRIMARY KEY,author_id TEXT,kind TEXT,title TEXT,body TEXT,poll_options TEXT,created_at TEXT);
 CREATE TABLE community_replies(id TEXT PRIMARY KEY,post_id TEXT,author_id TEXT,body TEXT,created_at TEXT);
 CREATE TABLE community_follows(follower_id TEXT,following_id TEXT,created_at TEXT,PRIMARY KEY(follower_id,following_id));
 CREATE TABLE community_likes(post_id TEXT,user_id TEXT,created_at TEXT,PRIMARY KEY(post_id,user_id));
 CREATE TABLE community_votes(post_id TEXT,voter_id TEXT,choice INTEGER,created_at TEXT,PRIMARY KEY(post_id,voter_id));
 CREATE TABLE community_reports(id TEXT PRIMARY KEY,post_id TEXT,reporter_id TEXT,reason TEXT,resolved INTEGER,created_at TEXT,UNIQUE(post_id,reporter_id));
 CREATE TABLE community_notifications(id TEXT PRIMARY KEY,recipient_id TEXT,actor_id TEXT,kind TEXT,subject_id TEXT,post_id TEXT,read_at TEXT,created_at TEXT,UNIQUE(recipient_id,actor_id,kind,subject_id));
 CREATE TABLE private_community_rate_limits(user_id TEXT,action TEXT,last_at TEXT,day TEXT,daily_count INTEGER,PRIMARY KEY(user_id,action));
 `);
 const now=new Date().toISOString();
 for(const [id,name,role] of [[a,"alice","member"],[b,"bob","member"],[owner,"moderator","owner"]]){
   db.prepare("INSERT INTO profiles VALUES(?,?,?,?)").run(id,name,null,id+"/profile.png");
   db.prepare("INSERT INTO private_member_roles VALUES(?,?)").run(id,role);
   // Owner intentionally does not have an opt-in public profile.
   if(id!==owner)db.prepare("INSERT INTO community_profiles VALUES(?,?,?,?,?)").run(id,name,"","",now);
 }
 db.prepare("INSERT INTO community_posts VALUES(?,?,?,?,?,?,?)").run(poll,a,"poll","Poll","", '["A","B"]', now);
 db.prepare("INSERT INTO community_posts VALUES(?,?,?,?,?,?,?)").run(post,b,"article","Article","x".repeat(1000),"[]",now);
 db.prepare("INSERT INTO community_votes VALUES(?,?,?,?)").run(poll,b,2,now);
 db.prepare("INSERT INTO community_notifications VALUES(?,?,?,?,?,?,?,?)").run(note,a,b,"like",poll,poll,null,now);
 db.prepare("INSERT INTO community_reports VALUES(?,?,?,?,?,?)").run(report,post,a,"test",0,now);
 const binding={prepare(sql){const stmt=db.prepare(sql);const wrap=v=>({bind:(...args)=>wrap(args),first:async()=>stmt.get(...v)??null,all:async()=>({results:stmt.all(...v)}),run:async()=>({meta:{changes:Number(stmt.run(...v).changes)}})});return wrap([]);},async batch(stmts){db.exec("BEGIN");try{const out=[];for(const s of stmts)out.push(await s.run());db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}}};
 const env={DB:binding,MIGRATION_MEMBER_WRITES:"true",MIGRATION_COMMUNITY:"true"};
 const handler=createCommunityHandler(async req=>req.headers.get("Authorization")?.replace(/^Bearer /,"")||null);
 const req=(method,path,uid=null,data=undefined,extra={})=>handler(new Request(origin+"/v1/community/"+path,{method,headers:{...(uid?{Authorization:"Bearer "+uid}:{}),...(data===undefined?{}:{"Content-Type":"application/json"}),...extra},body:data===undefined?undefined:JSON.stringify(data)}),env);
 return {db,req,env};
}
test("public feeds preserve aggregate results, no individual votes, opt-in profiles",async()=>{
 const {req,env}=fixture();
 env.MIGRATION_COMMUNITY="false";assert.equal((await req("GET","feed")).status,404);env.MIGRATION_COMMUNITY="true";
 const guest=await (await req("GET","feed?mode=recent")).json();
 const p=guest.posts.find(r=>r.id===poll);
 assert.deepEqual(p.vote_counts,[0,1]);assert.equal(p.my_vote,null);assert.equal(p.liked,false);
 assert.equal(guest.posts.find(r=>r.id===post).body.length,600);
 assert.equal((await (await req("GET","feed?post="+post)).json()).posts[0].body.length,1000);
 assert.equal((await (await req("GET","feed?post="+poll,b)).json()).posts[0].my_vote,2);
 assert.equal((await (await req("GET","feed?post="+poll,a)).json()).posts[0].my_vote,null);
 const profiles=await (await req("GET","profiles")).json();assert.equal(profiles.length,2);assert.ok(profiles.every(x=>x.id!==owner));
 assert.equal(await (await req("GET","profile?id="+owner)).json(),null);
});
test("private notification and report routes verify viewer and moderation role",async()=>{
 const {req,db}=fixture();
 assert.equal((await req("GET","notifications")).status,401);
 assert.equal((await (await req("GET","notifications",a)).json()).length,1);
 assert.equal((await (await req("GET","notifications?recipient_id="+a,b)).json()).length,0);
 assert.equal(await (await req("GET","notifications/unread",a)).json(),1);
 assert.equal((await req("PATCH","notifications/read",b)).status,200);
 assert.equal(db.prepare("SELECT read_at FROM community_notifications WHERE id=?").get(note).read_at,null);
 assert.equal((await req("GET","reports",a)).status,403);
 assert.equal((await (await req("GET","reports",owner)).json()).length,1);
 assert.equal((await req("PATCH","reports/"+report,a)).status,403);
 assert.equal((await req("PATCH","reports/"+report,owner)).status,200);
 assert.equal((await (await req("GET","reports",owner)).json()).length,0);
});
test("follow, like and reply notify only recipient; forged authors and cross-origin rejected",async()=>{
 const {req,db}=fixture();
 assert.equal((await req("POST","posts",null,{kind:"post",title:"",body:"hi",options:[]})).status,401);
 assert.equal((await req("POST","posts",a,{kind:"post",title:"",body:"hi",options:[],author_id:b})).status,400);
 assert.equal((await req("PUT","profiles/"+a+"/follow",b,undefined,{Origin:"https://evil.test"})).status,403);
 assert.equal((await req("PUT","profiles/"+a+"/follow",b)).status,200);
 assert.equal((await req("PUT","profiles/"+a+"/follow",b)).status,200);
 assert.equal((await (await req("GET","feed?mode=following",b)).json()).posts.length,1);
 assert.equal((await req("PUT","posts/"+poll+"/like",b)).status,200);
 const reply=await req("POST","posts/"+poll+"/replies",b,{body:"hello"});assert.equal(reply.status,201);
 assert.equal((await req("POST","posts/"+poll+"/replies",b,{body:"again"})).status,429);
 const rid=(await reply.json()).id;
 assert.equal((await (await req("GET","posts/"+poll+"/replies")).json())[0].author.id,b);
 assert.equal((await req("DELETE","replies/"+rid,a)).status,403);
 assert.equal((await req("DELETE","replies/"+rid,owner)).status,200);
 assert.equal(db.prepare("SELECT count(*) AS n FROM community_notifications WHERE recipient_id=? AND kind='follow'").get(a).n,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM community_notifications WHERE recipient_id=? AND kind='reply'").get(a).n,0);
});
test("votes are bounded, immutable, and private; editors cannot edit someone else's post",async()=>{
 const {req}=fixture();
 assert.equal((await req("POST","posts/"+poll+"/vote",a,{choice:3})).status,400);
 assert.equal((await req("POST","posts/"+poll+"/vote",a,{choice:1})).status,200);
 assert.equal((await req("POST","posts/"+poll+"/vote",a,{choice:2})).status,409);
 assert.equal((await req("PATCH","posts/"+post,a,{title:"Other",body:"No"})).status,403);
 assert.equal((await req("PATCH","posts/"+poll,a,{title:"Other",body:"No"})).status,403);
 assert.equal((await req("PATCH","posts/"+post,b,{title:"Updated",body:"Yes"})).status,200);
 assert.equal((await req("DELETE","posts/"+post,owner)).status,200);
 assert.equal((await (await req("GET","feed?post="+poll,b)).json()).posts[0].my_vote,2);
});
test("profiles reject reserved names and duplicate usernames; post/article validation and throttle",async()=>{
 const {req}=fixture();
 assert.equal((await req("PUT","me/profile",owner,{username:"admin",bio:"",typing:""})).status,400);
 assert.equal((await req("PUT","me/profile",owner,{username:"moderator",bio:"Hello",typing:""})).status,200);
 assert.equal((await req("PUT","me/profile",b,{username:"alice",bio:"",typing:""})).status,409);
 assert.equal((await req("POST","posts",a,{kind:"poll",title:"Poll",body:"",options:["A","a"]})).status,400);
 const r=await req("POST","posts",a,{kind:"post",title:"",body:"new",options:[]});assert.equal(r.status,201);
 assert.equal((await req("POST","posts",a,{kind:"post",title:"",body:"too soon",options:[]})).status,429);
});
