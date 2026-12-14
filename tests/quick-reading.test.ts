import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isQuickReaderFormat } from "../packages/domain/src/reader";
import { ReaderRepository } from "../packages/data/src/reader";
test("quick reading only accepts plain text and Markdown",()=>{
  for (const format of ["markdown","txt"]) assert.equal(isQuickReaderFormat(format),true);
  for (const format of ["pdf","html","epub",null,undefined]) assert.equal(isQuickReaderFormat(format),false);
});
test("reader manifest is independent of the original and legacy conversions are hidden",async()=>{
  let format="markdown";
  const repo=new ReaderRepository({from:(table:string)=>{
    assert.equal(table,"book_readers");
    return {select:()=>({eq:()=>({maybeSingle:async()=>({data:{format,source_path:"old.pdf"},error:null})})})};
  }} as any);
  assert.equal((await repo.manifest("book"))?.format,"markdown");
  format="pdf";assert.equal(await repo.manifest("book"),null);
});
test("editor has independent original and text uploads",()=>{
  const editor=readFileSync("apps/web/src/pages/Admin.tsx","utf8");
  assert.match(editor,/onFile=\{file => void original\(file\)\}/);
  assert.match(editor,/accept="\.md,\.markdown,\.txt"/);
  assert.match(editor,/onFile=\{file => void quick\(file\)\}/);
  assert.match(editor,/else if \(removeQuick\) await readers.remove\(b.id\)/);
});
