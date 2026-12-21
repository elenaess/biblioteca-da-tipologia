
import type { TranslationKey } from "../../../packages/domain/src";
import {useEffect,useRef,useState} from "react";
export function useSerafinaAudio(){
  const [label,setLabel]=useState<TranslationKey | "">("");
  const enabled=useRef(false);
  const ctx=useRef<AudioContext|null>(null);
  const source=useRef<AudioBufferSourceNode|null>(null);
  const job=useRef<AbortController|null>(null);
  function stop(){
    job.current?.abort();job.current=null;
    try{source.current?.stop()}catch{}
    source.current=null;
    window.speechSynthesis?.cancel();
    setLabel("");
  }
  function unlock(){
    if(!enabled.current)return;
    try{
      const ac=ctx.current??(ctx.current=new AudioContext());
      if(ac.state==="suspended")void ac.resume().catch(()=>{});
    }catch{}
  }
  function toggle(value:boolean){
    enabled.current=value;
    if(value)unlock();else stop();
  }
  useEffect(()=>()=>{enabled.current=false;stop();void ctx.current?.close()},[]);
  async function play(text:string,inlineAudio:string|null,language:string="pt-BR"){
    if(!enabled.current||document.hidden)return;
    stop();
    const task=new AbortController();
    job.current=task;
    const current=()=>enabled.current && task===job.current && !document.hidden;
    try{
      const ac=ctx.current;
      if(!ac || ac.state!=="running" || !inlineAudio)throw Error();
      const raw=atob(inlineAudio);
      const bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      const buffer=await ac.decodeAudioData(bytes.buffer);
      if(!current())return;
      const node=ac.createBufferSource();
      source.current=node;node.buffer=buffer;node.connect(ac.destination);
      node.onended=()=>{if(task===job.current)setLabel("")};
      node.start();setLabel("serafina.voiceSpeaking");
    }catch{
      if(!current())return;
      setLabel("serafina.voiceFallback");
      if(!window.speechSynthesis){setLabel("serafina.audioUnavailable");return}
      const msg=new SpeechSynthesisUtterance(text.replace(/[*_#`]/g,""));
      msg.lang=language;
      const voices=window.speechSynthesis.getVoices();
      const voice=voices.find(v=>v.lang.toLowerCase()===language.toLowerCase()) ?? voices.find(v=>v.lang.split("-")[0]===language.split("-")[0]);
      if((language==="art-x-neo" || language==="tok") && !voice){setLabel("serafina.audioUnavailable");return;}
      if(voice)msg.voice=voice;
      msg.onend=()=>{if(task===job.current)setLabel("")};
      msg.onerror=()=>{if(task===job.current)setLabel("serafina.audioUnavailable")};
      window.speechSynthesis.speak(msg);
    }
  }
  return {label,enabled,stop,unlock,toggle,play};
}
