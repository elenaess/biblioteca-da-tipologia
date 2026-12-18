import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("main web page headings use one consistent typography rule at desktop and mobile sizes", () => {
  const css = readFileSync("apps/web/src/styles.css", "utf8");
  const social = readFileSync("apps/web/src/community/community.css", "utf8");
  const shared = css.slice(css.indexOf("BDT_PAGE_TITLE_TYPE_V1"));
  for (const selector of [".page-heading h1", ".account-page-appstyle > h1", ".community-heading h1", ".support-hero h1"]) {
    assert.ok(shared.includes(selector), selector);
  }
  assert.match(shared, /font-family: system-ui, -apple-system, "Segoe UI", sans-serif/);
  assert.match(shared, /font-weight: 400/);
  assert.match(shared, /font-size: clamp\(1\.9rem, 3vw, 2\.65rem\)/);
  assert.match(shared, /@media \(max-width: 650px\)[\s\S]*font-size: 29px/);
  assert.doesNotMatch(social, /\.community-heading h1\s*\{[^}]*font-(size|family|weight)/);
  assert.doesNotMatch(social, /\.community h1\s*[,\{]/);
});
