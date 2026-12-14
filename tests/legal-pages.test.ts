import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path: string) => readFileSync(new URL("../apps/web/" + path, import.meta.url), "utf8");
test("legal documents are public static HTML with cross-links and Google data disclosure", () => {
  const privacy = read("privacidade.html");
  const terms = read("termos.html");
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

import { legalRoute } from "../apps/web/src/legal-route";
test("public legal documents are explicit build entries with an SPA fallback", () => {
  for (const path of ["/privacidade", "/privacidade.html", "/privacidade/", "/biblioteca-da-tipologia/privacidade.html"]) assert.equal(legalRoute(path), "privacidade");
  for (const path of ["/termos", "/termos.html", "/termos/"]) assert.equal(legalRoute(path), "termos");
  assert.equal(legalRoute("/"), null);
  assert.equal(legalRoute("/conta"), null);
  const vite = read("vite.config.ts");
  assert.match(vite, /privacidade: fileURLToPath/);
  assert.match(vite, /termos: fileURLToPath/);
  assert.match(read("src/main.tsx"), /showLegalDocument\(legal\)/);
});
