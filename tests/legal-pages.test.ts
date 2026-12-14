import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path: string) => readFileSync(new URL("../apps/web/" + path, import.meta.url), "utf8");
test("legal documents are public static HTML with cross-links and Google data disclosure", () => {
  const privacy = read("public/privacidade.html");
  const terms = read("public/termos.html");
  for (const html of [privacy, terms]) {
    assert.match(html, /<h1>/);
    assert.match(html, /mailto:/);
    assert.match(html, /href="\.\/legal\.css"/);
    assert.doesNotMatch(html, /<script/);
  }
  assert.match(privacy, /Login e dados do Google/);
  assert.match(privacy, /Exclusão de conta/);
  assert.match(terms, /privacidade\.html/);
  assert.match(privacy, /termos\.html/);
  assert.match(read("src/App.tsx"), /<LegalLinks\/>/);
});
