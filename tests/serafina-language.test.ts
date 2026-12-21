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

// @ts-expect-error Cloudflare speech adapter is JavaScript.
import { neoNumber, neoSpeechText, neoSpeechGuide } from "../functions/data/serafina/neo-speech.js";
// @ts-expect-error Cloudflare language helpers are JavaScript.
import { neoForeignTerms, neoReviewInstruction, repairNeoForeignTerms } from "../functions/data/serafina/constructed-context.js";

test("Neo speech spells cardinal numbers, subtype labels and PY positions natively",()=>{
  assert.deepEqual([0,1,2,3,4,5,6,7,8,9].map(neoNumber),
    ["nou","eno","teiren","daren","peira","lon","suni","meira","teno","orai"]);
  assert.equal(neoNumber(24),"peira-tela");
  assert.equal(neoNumber(102),"ami-teiren");
  assert.equal(neoSpeechText("4, 3, 2, 1"),"peira, daren, teiren, eno");
  assert.equal(neoSpeechText("SO2 u SP2"),"kei teiren, koleu eloralen u kei teiren, koleu ralese");
  assert.equal(neoSpeechText("V1 L2 E4 F3"),"somal eno, akein teiren, rena peira, tidei daren");
  assert.equal(neoSpeechText("1V–2L–3F–4E"),"somal eno, akein teiren, tidei daren, rena peira");
  assert.equal(neoSpeechText("E2 VLFE"),"kei teiren somal eno, akein teiren, tidei daren, rena peira");
  assert.doesNotMatch(neoSpeechText("12.5 12345 0002"),/\d/);
  const {speech,guide}=neoSpeechGuide("kanor 4");
  assert.equal(speech,"kanor peira");
  assert.match(guide,/kanor \/ˈka\.noɾ\//);
  assert.match(guide,/peira \/ˈpei̯\.ɾa\//);
});

test("Neo review detects actual mixed-language regression and inadequately short comparisons",()=>{
  const messages=[{role:"user",content:"Teike SO2 u SP2 fope kume u dogo?"}];
  const draft="Li hypothesis naite SO2 leira li evidence kanor u reima li counter‑evidence SP2 leira li focus midi u safiri leira li hypothesis SO2 weaken.";
  assert.deepEqual(neoForeignTerms(draft),["hypothesis","evidence","counter-evidence","focus","weaken"]);
  assert.match(neoReviewInstruction(draft,messages),/comparison is incomplete/);
  assert.match(neoReviewInstruction(draft,messages),/hypothesis → naite/);
  assert.doesNotMatch(repairNeoForeignTerms(draft),/hypothesis|evidence|focus|weaken/);
  assert.equal(neoReviewInstruction("Eike noikihe oma.",[{role:"user",content:"Heila!"}]),"");
  assert.match(neoReviewInstruction("Eike zzzx plvzzz fakeword oma.",[{role:"user",content:"Heila!"}]),/possibly ungrounded forms/);
  const context=constructedLanguageContext("neo",messages);
  for(const word of ["naite = hipótese","dakema = evidência","pafumi = ambição","tepila = enfraquecer","tekeu = segurança"])assert.ok(context.includes(word),word);
  assert.match(context,/li ONLY for plural nouns/);
  assert.match(context,/5–9 full sentences/);
});

test("Neo endpoint asks the provider to revise a leaking draft and sends normalized speech",async()=>{
  const old=globalThis.fetch;
  let calls=0,tts="",style="";
  globalThis.fetch=async(input,init)=>{
    const url=String(input);
    if(url.includes("/auth/v1/user"))return Response.json({id:"neo-owner"});
    if(url.includes("/rest/v1/profiles"))return Response.json([]);
    const body=JSON.parse(String(init?.body||"{}"));
    if(url.includes("api.groq.com")){
      calls++;
      if(calls===2)assert.match(body.messages[0].content,/NEO REVISION REQUIRED/);
      return Response.json({choices:[{message:{content:calls===1?"SO2 hypothesis, evidence.":"SO2 naite a. Dakema sifa a. Eike 4 kesen dulo."}}]});
    }
    if(url.includes("/interactions")){
      tts=body.input[0].content[0].text;
      style=body.input[0].content[0].annotations[0].style;
      return Response.json({steps:[{type:"model_output",content:[{type:"audio",data:"UklGTEST"}]}]});
    }
    throw Error("Unexpected fetch: "+url);
  };
  try{
    const env={SUPABASE_PUBLISHABLE_KEY:"test",GROQ_API_KEY:"test",GEMINI_API_KEY:"test"};
    const res=await onRequestPost({env,request:new Request("https://example.test/api/morgana",{method:"POST",headers:{"content-type":"application/json",Authorization:"Bearer test","CF-Connecting-IP":"neo-review"},body:JSON.stringify({locale:"neo",speak:true,messages:[{role:"user",content:"Teike SO2 u SP2 fope kume?"}]})})});
    assert.equal(res.status,200);
    const result=await res.json();
    assert.equal(calls,2);
    assert.match(result.answer,/SO2 naite/);
    assert.match(result.answer,/4 kesen/);
    assert.match(tts,/kei teiren, koleu eloralen/);
    assert.match(tts,/peira kesen/);
    assert.doesNotMatch(tts,/\d/);
    assert.match(style,/ˈpei̯\.ɾa/);
  }finally{globalThis.fetch=old;}
});
