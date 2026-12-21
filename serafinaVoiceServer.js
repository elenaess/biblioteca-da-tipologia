import { serafinaLanguage } from "./serafina-language.js";
export async function synthesize(text,env,locale="pt"){
    const language=serafinaLanguage(locale);
    const pronunciation=language.code==="neo"? "Read the actual Neo orthography as written, five stable vowels, r tapped, g hard, penultimate stress, no Portuguese translation." : language.code==="tok"? "Read the actual toki pona words as written, five stable vowels, j as y, w as w, first-syllable stress, no translation." : "";
    const speech=text.replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/https?:\/\/\S+/g,"").replace(/[*_#`~>|]/g,"").trim();
    if(!speech)return null;
    const res=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{
      method:"POST",signal:AbortSignal.timeout(35000),
      headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},
      body:JSON.stringify({
        model:"gemini-3.8-flash-tts",store:false,
        input:[{type:"user_input",content:[{type:"text",text:speech,annotations:[{
          type:"speech_metadata",style:`Speak in ${language.name} (${language.tag}), with a natural accent. Young adult feminine voice, warm, curious, natural, gentle humor when appropriate, short pauses. Read the supplied text faithfully without adding words. ${pronunciation}`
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
