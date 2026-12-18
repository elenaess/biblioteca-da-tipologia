import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { communityMarkdown } from "../apps/web/src/community/markdown";

test("community articles keep useful markdown and strip active content and remote media", () => {
  const dom = new JSDOM();
  try {
    const html = communityMarkdown(`# Título
**Texto forte**
[Referência](https://example.com/article)
[Inseguro](http://example.com)
<a href="javascript:alert(1)" onclick="alert(1)">malicioso</a>
<img src="https://example.com/tracking" onerror="alert(1)">
<script>alert(1)</script>
<iframe src="https://example.com"></iframe>`, dom.window as unknown as Window);
    const body = JSDOM.fragment(html);
    assert.equal(body.querySelector("h1")?.textContent,"Título");
    assert.equal(body.querySelector("strong")?.textContent,"Texto forte");
    assert.equal(body.querySelector("a")?.getAttribute("href"),"https://example.com/article");
    assert.match(body.querySelector("a")?.getAttribute("rel") || "",/noopener/);
    assert.equal(body.querySelectorAll("a[href]").length,1);
    assert.equal(body.querySelectorAll("script,img,iframe,[onclick],[onerror]").length,0);
  } finally { dom.window.close(); }
});
