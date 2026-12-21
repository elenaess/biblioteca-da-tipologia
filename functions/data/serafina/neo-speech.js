// Neo 3.8 numeral roots, frozen from elenaess/neo strict dictionary.
// The written answer is never modified by this speech-only adapter.
import { pronounce, pronunciationGuide } from "./neo-phonology.js";
const units=["nou","eno","teiren","daren","peira","lon","suni","meira","teno","orai"];
const tens=["","enor","tela","halen","koru","moren","han","ser","turen","nodera"];
const aspects={V:"somal",L:"akein",F:"tidei",E:"rena"};
const instincts={SP:"ralese",SO:"eloralen",SX:"hidalen"};

export function neoNumber(n){
  if(!Number.isInteger(n)||n<0||n>9999)throw new RangeError("Neo cardinal outside 0–9999");
  if(n<10)return units[n];
  if(n<100){const u=n%10;return (u?units[u]+"-":"")+tens[Math.floor(n/10)];}
  const base=n<1000?100:1000;
  const head=Math.floor(n/base),rest=n%base;
  return (head===1?"":units[head]+"-")+(base===100?"ami":"mon")+(rest?"-"+neoNumber(rest):"");
}
function readDigits(s){
  return s.length<=4 && !(s.length>1&&s.startsWith("0"))
    ? neoNumber(Number(s)) : [...s].map(c=>units[Number(c)]).join(" ");
}
export function neoSpeechText(text){
  return String(text)
    .replace(/\b(SP|SO|SX)\s*([1-9])\b/gi,(_,kind,n)=>"kei "+units[Number(n)]+", koleu "+instincts[kind.toUpperCase()])
    .replace(/\b([1-9])\s*(SP|SO|SX)\b/gi,(_,n,kind)=>"kei "+units[Number(n)]+", koleu "+instincts[kind.toUpperCase()])
    // Resolve a run of PY function labels together before interpreting E2/E4
    // alone as an Enneagram label. This keeps V1 L2 E4 F3 and 1V–2L–3F–4E intact.
    .replace(/\b(?:[VLEF][1-4]|[1-4][VLEF])(?:[\s,;–—-]+(?:[VLEF][1-4]|[1-4][VLEF])){1,3}\b/g,code=>
      [...code.matchAll(/([VLEF])([1-4])|([1-4])([VLEF])/g)]
        .map(([,a,b,c,d])=>aspects[a||d]+" "+units[Number(b||c)]).join(", "))
    .replace(/\bE([1-9])\b/g,(_,n)=>"kei "+units[Number(n)])
    .replace(/\b([VLEF])\s*([1-4])\b|\b([1-4])\s*([VLEF])\b/g,(_,a,b,c,d)=>aspects[a||d]+" "+units[Number(b||c)])
    .replace(/\b[VLEF]{4}\b/g,code=>new Set(code).size===4?[...code].map((a,i)=>aspects[a]+" "+units[i+1]).join(", "):code)
    .replace(/(\d+)([.,])(\d+)/g,(_,a,sep,b)=>readDigits(a)+" "+(sep==="."?"mesogife":"tasimeso")+" "+[...b].map(c=>units[Number(c)]).join(" "))
    .replace(/\d+/g,readDigits);
}
export function neoSpeechGuide(text){
  const speech=neoSpeechText(text);
  const unique=[...new Set(speech.toLowerCase().match(/[a-z]+(?:-[a-z]+)*/g)||[])];
  const entries=unique.slice(0,180).map(word=>{
    if(["enneagram","protoanalysis","psychosophy"].includes(word))return null;
    const ipa=pronounce(word,true),stress=pronunciationGuide(word,true);
    return ipa?word+" "+ipa+" ("+stress+")":null;
  }).filter(Boolean);
  return {speech,guide:entries.join("; ")};
}
