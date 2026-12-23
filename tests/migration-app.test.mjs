import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../workers/migration-app/index.mjs";
import { createMigrationClient } from "../apps/web/src/migration-client.ts";
const b="11111111-1111-4111-8111-111111111111", draft="22222222-2222-4222-8222-222222222222";
const pic="33333333-3333-4333-8333-333333333333.png", unused="44444444-4444-4444-8444-444444444444.png";
const file="55555555-5555-4555-8555-555555555555.pdf",pub="66666666-6666-4666-8666-666666666666";
const origin="https://preview.test",old="https://ghendeqnxybayhzhsjgz.supabase.co/storage/v1/object/public/editorial-images/";
function fixture(){
  const db=new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE books(id TEXT,title TEXT,authors TEXT,translators TEXT,published_date TEXT,translation_date TEXT,edition TEXT,language TEXT,description TEXT,topics TEXT,schools TEXT,source_type TEXT,drive_id TEXT,resource_key TEXT,file_path TEXT,file_name TEXT,file_size INTEGER,cover_url TEXT,status TEXT,source_title TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE publications(id TEXT,title TEXT,kind TEXT,summary TEXT,topics TEXT,schools TEXT,author_name TEXT,published_at TEXT,status TEXT,source_url TEXT,created_at TEXT,html TEXT);
    CREATE TABLE book_readers(book_id TEXT,revision TEXT,metadata TEXT,toc TEXT,chapters TEXT,processing_status TEXT,format TEXT);
    CREATE TABLE book_chapters(book_id TEXT,id TEXT,title TEXT,"order" INTEGER,html TEXT,plain_text TEXT,text_length INTEGER,error INTEGER);
    CREATE TABLE profiles(id TEXT,display_name TEXT,avatar_url TEXT,avatar_path TEXT);
    CREATE TABLE comments(id TEXT,user_id TEXT,book_id TEXT,publication_id TEXT,body TEXT,created_at TEXT);
    CREATE TABLE reading_progress(user_id TEXT,book_id TEXT,progress REAL);
  `);
  for(const [id,state,image] of [[b,"published",pic],[draft,"draft",unused]]){
    db.prepare("INSERT INTO books(id,title,authors,translators,topics,schools,source_type,file_path,file_name,file_size,cover_url,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(id,state,"[]","[]","[]","[]","upload",id+"/"+file,file,4,old+image,state);
    db.prepare("INSERT INTO book_readers VALUES(?,?,?,?,?,?,?)").run(id,b,"{}","[]","[]","ready","markdown");
    db.prepare("INSERT INTO book_chapters VALUES(?,?,?,?,?,?,?,?)").run(id,"c1","Chapter",0,'<img src="'+old+image+'">',"text",4,0);
  }
  db.prepare("INSERT INTO publications(id,title,kind,summary,topics,schools,status,html) VALUES(?,?,?,?,?,?,?,?)")
    .run(pub,"Reading","base_text","summary","[]","[]","published",'<img src="'+old+pic+'">');
  const obj=new Map([["library-files/"+b+"/"+file,"abcd"],["library-files/"+draft+"/"+file,"wxyz"],["editorial-images/"+pic,"png1"],["editorial-images/"+unused,"png2"]]);
  const env={
    MIGRATION_READONLY:"true",DB:{prepare(sql){const statement=db.prepare(sql);const wrap=(args)=>({bind:(...v)=>wrap(v),first:async()=>statement.get(...args)??null,all:async()=>({results:statement.all(...args)})});return wrap([]);}},
    FILES:{head:async(k)=>obj.has(k)?{size:obj.get(k).length,httpEtag:'"etag"',etag:"etag"}:null,
      get:async(k,options)=>obj.has(k)?{body:options.range?obj.get(k).slice(options.range.offset,options.range.offset+options.range.length):obj.get(k)}:null}
  };
  return {env,req:(path,options={})=>worker.fetch(new Request(origin+"/v1/"+path,options),env)};
}
test("public catalogue excludes drafts and rewrites Supabase URLs",async()=>{
  const {req}=fixture();
  const books=await (await req("catalog/books")).json();
  assert.equal(books.length,1);assert.equal(books[0].id,b);
  assert.equal(books[0].cover_url,origin+"/v1/catalog/editorial-images/"+pic);
  assert.equal(books[0].file_provider,"r2");
  assert.equal((await req("catalog/books/"+draft+"/original")).status,404);
  assert.equal((await req("catalog/books/"+draft+"/reader")).status,200);
  assert.equal(await (await req("catalog/books/"+draft+"/reader")).json(),null);
  assert.equal((await req("catalog/books/"+draft+"/chapters/c1")).status,404);
  assert.equal((await req("catalog/editorial-images/"+unused)).status,404);
  assert.equal((await req("catalog/editorial-images/"+pic)).status,200);
});
test("publication HTML is fetched separately, R2 PDF range correct",async()=>{
  const {req}=fixture();
  const summaries=await (await req("catalog/publications")).json();
  assert.equal(summaries.length,1);assert.equal("html"in summaries[0],false);
  const detail=await (await req("catalog/publications/"+pub)).json();
  assert.match(detail.html,/preview\.test\/v1\/catalog\/editorial-images/);
  const r=await req("catalog/books/"+b+"/original",{headers:{Range:"bytes=1-2"}});
  assert.equal(r.status,206);assert.equal(r.headers.get("Content-Range"),"bytes 1-2/4");assert.equal(await r.text(),"bc");
  assert.equal((await req("catalog/books/"+b+"/original",{headers:{Range:"bytes=100-"}})).status,416);
});
test("no mutations or private account queries for anonymous requests",async()=>{
  const {req}=fixture(); assert.equal((await req("catalog/books",{method:"POST",body:"{}"})).status,405);
  assert.equal((await req("me")).status,401);
  assert.equal((await req("me/progress/"+b)).status,401);
  assert.equal((await req("catalog/private_member_roles")).status,404);
});
test("preview frontend adapter calls only explicit Worker routes and rejects writes",async()=>{
  const paths=[];
  const client=createMigrationClient("",origin,async(url)=>{
    paths.push(url);return Response.json([{id:b,title:"Example"}]);
  });
  const rows=await client.from("books").select("*").order("title");
  assert.equal(rows.data[0].id,b);assert.equal(paths[0],origin+"/v1/catalog/books");
  const bad=await client.from("books").update({title:"New"}).eq("id",b);
  assert(bad.error);assert.equal(paths.length,1);
  const privateRows=await client.from("private_member_roles").select("*");
  assert(privateRows.error);
  const pdf=await client.functions.invoke("book-storage",{body:{action:"read",bookId:b}});
  assert.equal(pdf.data.url,origin+"/v1/catalog/books/"+b+"/original");
  assert.equal((await client.storage.from("editorial-images").createSignedUrl(pic,3600)).data.signedUrl,origin+"/v1/catalog/editorial-images/"+pic+"?v=preview");
});
