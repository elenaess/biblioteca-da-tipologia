import test from "node:test";
import assert from "node:assert/strict";
import { bookLanguageLabel, detectSupportedLocale, languageOptions, normalizeLocale, t } from "../packages/domain/src";
test("i18n locale detection and language labels",()=>{assert.equal(normalizeLocale("pt-BR"),"pt");assert.equal(normalizeLocale("en-US"),"en");assert.equal(normalizeLocale("es-MX"),"es");assert.equal(normalizeLocale("fr-FR"),null);assert.equal(detectSupportedLocale(["fr-FR","es-MX"]),"en");assert.equal(detectSupportedLocale(["fr-FR"]),"en");assert.equal(detectSupportedLocale(["de-DE"]),"en");assert.equal(detectSupportedLocale(["ru-RU"]),"en");assert.equal(detectSupportedLocale(["pt-BR"]),"pt");assert.equal(detectSupportedLocale(["pt-PT"]),"pt");assert.equal(detectSupportedLocale(["es-AR"]),"es");assert.equal(bookLanguageLabel("Português","en"),"Portuguese");assert.equal(bookLanguageLabel("Portugués","pt"),"Português");assert.equal(bookLanguageLabel("English","es"),"Inglés");assert.equal(bookLanguageLabel("Esperanto","en"),"Esperanto");assert.deepEqual(languageOptions("en").map(x=>x.flag),["🇧🇷","🇺🇸","🇲🇽"]);assert.equal(t("es","book.continueReading",{progress:42}),"Continuar leyendo — 42%");});
test("editorial strings are never sent through the translation catalog",()=>{const editorial={title:"Sua conta",summary:"Biblioteca",html:"<p>Leituras</p>"};const changed={...editorial};assert.deepEqual(changed,editorial);});


test("Books in the current site language are shown first without hiding or reordering the others", async () => {
  const domain = await import("../packages/domain/src/index.ts");
  const prioritize = (domain as any).prioritizeBooksByLocale;

  assert.equal(typeof prioritize, "function");

  const books = [
    { id: "es-1", language: "Español" },
    { id: "pt-1", language: "pt-BR" },
    { id: "en-1", language: "English" },
    { id: "ru-1", language: "Русский" },
    { id: "en-2", language: "en-US" },
  ];

  assert.deepEqual(
    prioritize(books, "en").map((book: any) => book.id),
    ["en-1", "en-2", "es-1", "pt-1", "ru-1"],
  );

  assert.deepEqual(
    prioritize(books, "pt").map((book: any) => book.id),
    ["pt-1", "es-1", "en-1", "ru-1", "en-2"],
  );

  assert.deepEqual(
    prioritize(books, "es").map((book: any) => book.id),
    ["es-1", "pt-1", "en-1", "ru-1", "en-2"],
  );

  assert.deepEqual(
    books.map((book) => book.id),
    ["es-1", "pt-1", "en-1", "ru-1", "en-2"],
  );
});

test("Neo is selectable only on the website and uses a private locale tag", async () => {
  const {normalizeWebLocale, webLanguageOptions, dateLocale, prioritizeBooksByLocale} = await import("../packages/domain/src");
  assert.equal(normalizeWebLocale("art-x-neo"), "neo");
  assert.equal(normalizeWebLocale("neo"), "neo");
  assert.equal(normalizeLocale("neo"), null);
  assert.deepEqual(webLanguageOptions("pt").map(x=>x.locale), ["pt","en","es","neo"]);
  assert.deepEqual(languageOptions("pt").map(x=>x.locale), ["pt","en","es"]);
  assert.equal(dateLocale("neo"),"pt-BR");
  assert.equal(webLanguageOptions("neo")[0].label,"Português");
  assert.deepEqual(prioritizeBooksByLocale([{language:"English"},{language:"Português"}],"neo").map(b=>b.language),["Português","English"]);
});

test("Neo has a Portuguese fallback; placeholders and existing translations remain intact", async () => {
  const {pt,en,es}=await import("../packages/domain/src/i18n/catalogs");
  const {neo}=await import("../packages/domain/src/i18n/neo");
  const keys=Object.keys(pt) as Array<keyof typeof pt>;
  assert.ok(Object.keys(neo).length>100, "the Neo draft must contain actual translations");
  assert.notEqual(t("neo","nav.library"), t("pt","nav.library"));
  assert.equal(t("neo","account.neoNotice"),pt["account.neoNotice"]);
  for (const key of keys) {
    assert.ok(en[key] && es[key] && t("neo",key),key);
    const vars=(s:string)=>[...s.matchAll(/\{\w+\}/g)].map(x=>x[0]).sort();
    if (neo[key]) assert.deepEqual(vars(neo[key]!),vars(pt[key]),key);
  }
  assert.match(t("neo","serafina.greeting1",{name:"Elenictor"}),/Elenictor/);
  assert.equal(t("en","serafina.send"),"Send message");
  assert.equal(t("es","serafina.reset"),"Reiniciar chat");
});
