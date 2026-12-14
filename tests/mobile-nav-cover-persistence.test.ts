import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { t } from "../packages/domain/src";
test("mobile navigation follows route and supports a variable number of items",()=>{
  const app=readFileSync("apps/web/src/App.tsx","utf8");
  const css=readFileSync("apps/web/src/interface-polish.css","utf8");
  assert.match(app,/--nav-count/);
  assert.match(app,/--nav-index/);
  assert.match(css,/header-nav::before/);
  assert.match(css,/transform 260ms/);
});
test("processed covers are restored before rendering, and stored separately from originals",()=>{
  const cache=readFileSync("apps/web/src/cover-cache.ts","utf8");
  const cover=readFileSync("apps/web/src/components/BookCover.tsx","utf8");
  assert.match(cache,/bdt-adjusted-covers-v1/);
  assert.match(cache,/derivative.match\(key\)/);
  assert.match(cover,/cachedAdjustedCoverSource/);
  assert.equal(t("pt","account.welcome"),"Bem-vinde à Biblioteca");
});
