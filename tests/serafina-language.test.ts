import test from "node:test";
import assert from "node:assert/strict";
import { serafinaLocale, serafinaSpeechLocale, serafinaName } from "../apps/web/src/serafina-language";
// @ts-expect-error Cloudflare endpoint is JavaScript.
import { onRequestPost } from "../functions/api/morgana.js";
// @ts-expect-error Cloudflare language helper is JavaScript.
import { serafinaLanguage, responseLanguageInstruction } from "../serafina-language.js";
// @ts-expect-error Cloudflare TTS is JavaScript.
import { synthesize } from "../serafinaVoiceServer.js";

test("Serafina language config uses an allowlist, supports constructed languages and falls back for old clients",()=>{
  for(const locale of ["pt","en","es","fr","ru","neo","tok"] as const){
    const selected=serafinaLocale(locale);
    assert.equal(serafinaLanguage(locale).code,selected);
    assert.equal(serafinaLanguage(locale).tag,serafinaSpeechLocale(locale));
    assert.equal(serafinaName(locale),serafinaLanguage(locale).assistant);
    assert.ok(responseLanguageInstruction(locale).includes(serafinaSpeechLocale(locale)));
  }
  assert.equal(serafinaLanguage(undefined).code,"pt");
  assert.equal(serafinaLanguage("constructor").code,"pt");
  assert.equal(serafinaLanguage("ru-RU").code,"ru");
  assert.equal(serafinaName("ru"),"Серафина");
});

test("backend passes selected locale to Groq, Gemini, Qwen and neural speech",async()=>{
  const old=globalThis.fetch;
  let prompt="",speech="",fish="";
  let failGroq=false,failGemini=false,failTts=false;
  globalThis.fetch=async (input,init)=>{
    const url=String(input);
    if(url.includes("/auth/v1/user"))return Response.json({id:"test-owner"});
    if(url.includes("/rest/v1/profiles"))return Response.json([]);
    const body=JSON.parse(String(init?.body || "{}"));
    if(url.includes("api.groq.com")){
      prompt=body.messages[0].content;
      return failGroq?Response.json({}, {status:503}):Response.json({choices:[{message:{content:"Test answer"}}]});
    }
    if(url.includes(":generateContent")){
      prompt=body.systemInstruction.parts[0].text;
      return failGemini?Response.json({}, {status:503}):Response.json({candidates:[{content:{parts:[{text:"Test answer"}]}}]});
    }
    if(url.includes("/interactions")){
      speech=body.input[0].content[0].annotations[0].style;
      return failTts?Response.json({}, {status:503}):Response.json({steps:[{type:"model_output",content:[{type:"audio",data:"UklGTEST"}]}]});
    }
    if(url.includes("api.fish.audio")){
      fish=body.language;
      return new Response(new Uint8Array([1,2,3]));
    }
    throw Error("Unexpected fetch: "+url);
  };
  try{
    const env={SUPABASE_PUBLISHABLE_KEY:"test",GROQ_API_KEY:"test",GEMINI_API_KEY:"test",FISH_API_KEY:"test",
      AI:{run:async (_model:string,body:{messages:{content:string}[]})=>{prompt=body.messages[0].content;return {response:"Test answer"}}}};
    async function send(locale:string,ip:string){
      return onRequestPost({env,request:new Request("https://example.test/api/morgana",{method:"POST",headers:{"content-type":"application/json",Authorization:"Bearer test","CF-Connecting-IP":ip},body:JSON.stringify({locale,speak:true,messages:[{role:"user",content:"Hello"}]})})});
    }
    for(const locale of ["en","es","fr","ru","neo","tok"]){
      const response=await send(locale,locale);
      assert.equal(response.status,200);
      assert.ok(prompt.includes(serafinaLanguage(locale).tag));
      assert.ok(speech.includes(serafinaLanguage(locale).tag));
      if(locale==="neo")assert.match(prompt,/NEO 3\.8 — language created/);
      if(locale==="tok")assert.match(prompt,/Core words.*semantic cues/);
      assert.equal((await response.json()).audioProvider,"gemini");
    }
    failGroq=true;
    assert.equal((await (await send("fr","gemini")).json()).model,"gemini");
    assert.match(prompt,/fr-FR/);
    failGemini=true;failTts=true;
    const qwen=await (await send("ru","qwen")).json();
    assert.equal(qwen.model,"qwen");
    assert.match(prompt,/ru-RU/);
    assert.equal(fish,"ru");
    assert.equal(qwen.audioProvider,"fish");
    fish="";
    for(const locale of ["neo","tok"]){
      const result=await (await send(locale,"qwen-"+locale)).json();
      assert.equal(result.model,"qwen");
      assert.ok(prompt.includes(serafinaLanguage(locale).tag));
      assert.ok(!result.audioProvider);
      assert.equal(fish,"");
    }
  }finally{globalThis.fetch=old;}
});

// @ts-expect-error Cloudflare knowledge module is JavaScript.
import { constructedLanguageContext } from "../functions/data/serafina/constructed-context.js";
test("retrieves actual Neo dictionary entries for inflected vocabulary; keeps Toki Pona separate",()=>{
  const neo=constructedLanguageContext("neo",[{role:"user",content:"keinona"}]);
  assert.match(neo,/keino = pedra/);
  assert.match(neo,/Esti Keinarana/);
  assert.match(neo,/genitive -na\/-ne/);
  assert.ok(!constructedLanguageContext("en"));
  assert.match(constructedLanguageContext("tok"),/Omit li only after a bare mi or sina/);
});
