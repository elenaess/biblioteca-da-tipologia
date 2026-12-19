export async function synthesize(text,env){
    const speech=text.replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/https?:\/\/\S+/g,"").replace(/[*_#`~>|]/g,"").trim();
    if(!speech)return null;
    const res=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{
      method:"POST",signal:AbortSignal.timeout(35000),
      headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},
      body:JSON.stringify({
        model:"gemini-3.8-flash-tts",store:false,
        input:[{type:"user_input",content:[{type:"text",text:speech,annotations:[{
          type:"speech_metadata",style:"Português brasileiro, voz feminina jovem adulta. Humor leve quando apropriado. Tom acolhedor, curioso e natural, com pausas curtas. Leia fielmente, sem acrescentar palavras."
        }]}]}],response_format:{type:"audio"},generation_config:{speech_config:[{voice:"Sulafat"}]}
      })
    });
    if(!res.ok){
      console.warn("Serafina TTS HTTP:", res.status);
      return null;
    }
    const data=await res.json();
    const audio=data.steps?.filter(s=>s.type==="model_output").flatMap(s=>s.content||[]).filter(p=>p.type==="audio").at(-1)?.data;
    if(!audio || audio.length>8000000)return null;
    if(!audio.startsWith("UklG")){
      console.warn("Serafina TTS: formato diferente de WAV");
      return null;
    }
    return audio;
}
