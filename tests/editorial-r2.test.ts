import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Repository} from "../packages/data/src";
const path="12345678-1234-4234-8234-123456789abc.png";
const canonical="https://example.supabase.co/storage/v1/object/public/editorial-images/"+path;
const signed="https://example.r2.cloudflarestorage.com/bucket/editorial-images/"+path+"?signature=test";
test("R2 preferred for authorized images and saved catalogue retains stable canonical URL",async()=>{
  let saved:any;
  const client:any={
    functions:{invoke:async()=>({data:{items:[{path,signedUrl:signed,error:null}]},error:null})},
    storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:canonical.slice(0,-path.length)}})})},
    from:()=>({select:()=>({order:async()=>({data:[{id:"book",cover_url:canonical}],error:null})}),upsert:async(v:any)=>{saved=v;return {error:null}}}),
  };
  const repo=new Repository(client);
  const books=await repo.books();
  assert.equal(books[0].cover_url,signed);
  await repo.saveBook({id:"book",cover_url:signed});
  assert.equal(saved.cover_url,canonical);
});
test("edge migration is owner-only, read uses RLS signatures and verifies without deletion",()=>{
  const s=readFileSync("supabase/functions/editorial-storage/index.ts","utf8");
  assert.match(s,/createSignedUrls\(paths,3600\)/);
  assert.match(s,/role!=="owner"/);
  assert.match(s,/If-None-Match/);
  assert.match(s,/sha\(await check.arrayBuffer\(\)\)!==digest/);
  assert.doesNotMatch(s,/method:"DELETE"|\.remove\(/);
});
