import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { legalRoute, legalHomePath, legalSiteHref } from "../apps/web/src/legal-route";
import { legalContent } from "../apps/web/src/legal-content";
const read = (path: string) => readFileSync(new URL("../apps/web/" + path, import.meta.url), "utf8");

test("public legal pages contain full policy copy even without JavaScript and use the site theme", () => {
  for (const kind of ["privacidade","termos"] as const) {
    const html = read(kind+".html");
    assert.match(html, /class="site-header"/);
    assert.match(html, /brand-symbol\.png/);
    assert.match(html, /src\/styles\.css/);
    assert.match(html, /src="\/src\/main\.tsx"/);
    assert.match(html, /<details class="legal-index">/);
    assert.match(html, /mailto:/);
    assert.doesNotMatch(html, /class="section-heading"|class="contact-button"|←/);
    for (const section of legalContent[kind].sections) assert.ok(html.includes(section.html));
  }
  assert.match(read("privacidade.html"), /Login e dados do Google/);
  assert.match(read("privacidade.html"), /Exclusão de conta/);
});
test("direct legal routes stay separate from hash navigation, including GitHub project hosting", () => {
  for (const p of ["/privacidade","/privacidade.html","/privacidade/","/biblioteca-da-tipologia/privacidade.html"]) assert.equal(legalRoute(p),"privacidade");
  for (const p of ["/termos","/termos.html","/termos/"]) assert.equal(legalRoute(p),"termos");
  assert.equal(legalRoute("/"),null);
  assert.equal(legalRoute("/conta"),null);
  assert.equal(legalHomePath("/biblioteca-da-tipologia/privacidade.html"),"/biblioteca-da-tipologia/");
  assert.equal(legalSiteHref("/privacidade","/conta"),"/#/conta");
  assert.equal(legalSiteHref("/termos.html","/"),"/");
  assert.equal(legalSiteHref("/biblioteca-da-tipologia/termos.html","/artigos"),"/biblioteca-da-tipologia/#/artigos");
  const vite=read("vite.config.ts");
  assert.match(vite,/privacidade: fileURLToPath/);
  assert.match(vite,/termos: fileURLToPath/);
  const app=read("src/App.tsx");
  assert.match(app,/<MemoryRouter/);
  assert.doesNotMatch(app,/<LegalLinks\/>/);
  assert.doesNotMatch(read("src/pages/Library.tsx"), /href="\.\/privacidade\.html"/);
  assert.match(read("index.html"), /<footer[^>]*>[\s\S]*?href="\.\/privacidade\.html"/);
  assert.match(app, /<footer[^>]*>[\s\S]*?t\("footer.rights"\)[\s\S]*?className="privacy-reference footer-privacy-reference" href="\.\/privacidade\.html"/);
  assert.match(read("src/pages/Account.tsx"), /className="privacy-reference account-privacy-reference" href="\.\/privacidade\.html"/);
  assert.match(app,/<Layout legalDocument=/);
  assert.match(app,/<LegalPage kind="privacidade"/);
  assert.match(read("src/main.tsx"),/<App legalDocument=/);
});

test("Google ownership verification is served as an unchanged public asset", () => {
  assert.equal(read("public/google8abbab5149115e16.html"), "google-site-verification: google8abbab5149115e16.html");
  for (const kind of ["privacidade","termos"]) assert.doesNotMatch(read(kind+".html"), /<footer[^>]*>\s*<nav/);
});

test("privacy footer link is omitted on the guest login screen", () => {
  assert.match(read("src/App.tsx"), /!\(location\.pathname === "\/conta" && !user\) && <a className="privacy-reference footer-privacy-reference"/);
  assert.match(read("src/styles.css"), /\.library-footer \{[^}]*gap: 4px;/);
  assert.match(read("src/styles.css"), /\.library-footer \.footer-privacy-reference \{[^}]*text-decoration: underline;/);
});
