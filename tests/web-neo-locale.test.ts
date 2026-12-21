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
    const select=dom.window.document.querySelector<HTMLSelectElement>(".locale-select")!;
    assert.ok(select);
    assert.deepEqual(Array.from(select.options).map(o=>o.value),["pt","en","es","neo","fr","ru","tok"]);
    assert.equal(dom.window.document.querySelectorAll(".locale-flag").length,1);
    for(const [locale,lang,send] of [
      ["neo","art-x-neo",null],
      ["en","en-US","Send message"],
      ["es","es-MX","Enviar mensaje"],
      ["fr","fr-FR","Envoyer un message"],
      ["ru","ru-RU","Отправить сообщение"],
      ["tok","tok","o pana e toki"],
    ]) {
      await act(async()=>{
        select.value=locale!;
        select.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
      });
      assert.equal(dom.window.localStorage.getItem("bdt.locale.v1"),locale);
      assert.equal(dom.window.document.documentElement.lang,lang);
      if(send)assert.equal(dom.window.document.querySelector("#send")!.textContent,send);
      assert.equal(select.value,locale);
      assert.ok(dom.window.document.querySelector(".locale-flag svg"));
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
