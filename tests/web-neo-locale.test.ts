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
    const select=dom.window.document.querySelector<HTMLButtonElement>(".locale-select")!;
    assert.ok(select);
    assert.equal(select.getAttribute("aria-expanded"),"false");
    assert.equal(dom.window.document.querySelectorAll(".locale-flag").length,1);
    assert.equal(select.parentElement?.className,"locale-options");
    for(const pointerType of ["touch","mouse"]){
      const press = new dom.window.Event("pointerdown",{bubbles:true,cancelable:true});
      Object.defineProperty(press,"pointerType",{value:pointerType});
      await act(async()=>select.dispatchEvent(press));
      assert.equal(press.defaultPrevented,pointerType==="touch");
    }
    for(const [locale,lang,send] of [
      ["neo","art-x-neo",null],
      ["en","en-US","Send message"],
      ["es","es-MX","Enviar mensaje"],
      ["fr","fr-FR","Envoyer un message"],
      ["ru","ru-RU","Отправить сообщение"],
      ["tok","tok","o pana e toki"],
    ]) {
      await act(async()=>select.click());
      assert.equal(select.getAttribute("aria-expanded"),"true");
      const choices=Array.from(dom.window.document.querySelectorAll<HTMLButtonElement>(".locale-menu-option"));
      assert.deepEqual(choices.map(o=>o.dataset.locale),["pt","en","es","neo","fr","ru","tok"]);
      await act(async()=>choices.find(o=>o.dataset.locale===locale)!.click());
      assert.equal(dom.window.localStorage.getItem("bdt.locale.v1"),locale);
      assert.equal(dom.window.document.documentElement.lang,lang);
      if(send)assert.equal(dom.window.document.querySelector("#send")!.textContent,send);
      assert.equal(select.getAttribute("aria-expanded"),"false");
      assert.ok(dom.window.document.querySelector(".locale-flag svg"));
    }
    await act(async()=>select.click());
    assert.ok(dom.window.document.querySelector("dialog.locale-dialog[open]"));
    await act(async()=>dom.window.document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true})));
    assert.equal((dom.window.document.activeElement as HTMLElement).dataset.locale,"pt");
    await act(async()=>dom.window.document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:"Escape",bubbles:true})));
    assert.equal(select.getAttribute("aria-expanded"),"false");
    assert.equal(dom.window.document.activeElement,select);

  } finally {
    await act(async()=>root.unmount());
    for (const [key,descriptor] of Object.entries(previous)) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
    dom.window.close();
  }
});
