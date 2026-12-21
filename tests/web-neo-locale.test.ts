import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { LocaleProvider, useLocale } from "../apps/web/src/i18n/LocaleContext";
import LocaleFlags from "../apps/web/src/i18n/LocaleFlags";

test("web picker changes locale and persists Neo without altering the existing languages", async () => {
  const dom = new JSDOM("<div id='root'></div>",{url:"https://example.test/"});
  const globals = {window:dom.window, document:dom.window.document, localStorage:dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT:true};
  const previous = Object.fromEntries(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for (const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{configurable:true,value,writable:true});
  const root = createRoot(dom.window.document.getElementById("root")!);
  function Probe(){
    const {t}=useLocale();
    return React.createElement(React.Fragment,null,React.createElement(LocaleFlags),React.createElement("p",{id:"send"},t("serafina.send")));
  }
  try {
    dom.window.localStorage.setItem("bdt.locale.v1","pt");
    await act(async()=>root.render(React.createElement(LocaleProvider,{children:React.createElement(Probe)})));
    const neo=dom.window.document.querySelector<HTMLButtonElement>('[aria-label="Neo"]')!;
    assert.ok(neo);
    await act(async()=>neo.click());
    assert.equal(dom.window.localStorage.getItem("bdt.locale.v1"),"neo");
    assert.equal(dom.window.document.documentElement.lang,"art-x-neo");
    assert.equal(neo.getAttribute("aria-pressed"),"true");
    await act(async()=>dom.window.document.querySelector<HTMLButtonElement>('[aria-label="English"]')!.click());
    assert.equal(dom.window.document.querySelector("#send")!.textContent,"Send message");
    assert.equal(dom.window.localStorage.getItem("bdt.locale.v1"),"en");
    assert.equal(dom.window.document.documentElement.lang,"en-US");
    for(const [label,locale,lang,send] of [
      ["Français","fr","fr-FR","Envoyer un message"],
      ["Русский","ru","ru-RU","Отправить сообщение"],
      ["toki pona","tok","tok","o pana e toki"],
    ]) {
      const flag=dom.window.document.querySelector<HTMLButtonElement>('[aria-label="'+label+'"]')!;
      assert.ok(flag.querySelector("svg"));
      await act(async()=>flag.click());
      assert.equal(dom.window.localStorage.getItem("bdt.locale.v1"),locale);
      assert.equal(dom.window.document.documentElement.lang,lang);
      assert.equal(dom.window.document.querySelector("#send")!.textContent,send);
      assert.equal(flag.getAttribute("aria-pressed"),"true");
    }

  } finally {
    await act(async()=>root.unmount());
    for (const [key,descriptor] of Object.entries(previous)) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
    dom.window.close();
  }
});
