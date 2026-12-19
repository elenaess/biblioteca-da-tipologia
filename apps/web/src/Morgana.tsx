import { client, useLibrary } from "./context";
import { Link as SfLink } from "react-router-dom";
import {useSerafinaAudio} from "./useSerafinaAudio";
import { RotateCcw, ArrowLeft as SfBack, X as SfClose } from "lucide-react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import React, { useState, useEffect, useRef } from "react";
import { Mic, ArrowUp, Volume2, Sparkles } from "lucide-react";
import "./serafina.css";

type Message = {
  role: "user" | "assistant";
  content: string;
};

export default function Serafina() {
  useEffect(() => {
    try {
      localStorage.setItem("sf-visit-hidden", "1");
    } catch {}
  }, []);

  const { profile } = useLibrary();
  const displayName = profile?.display_name?.trim().slice(0, 80) || "";
  const [greetingIndex] = useState(() => Math.floor(Math.random() * 5));

  const greetings = [
    `Eae, ${displayName}! Tudo bem?`,
    `Hihihi! ${displayName} chegou ao Oráculo!`,
    `Ora, ora, ${displayName}!`,
    `Piririm, piririm! O Oráculo te espera, ${displayName}!`,
    `Que bom te ver, ${displayName}!`
  ];

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [voice, setVoice] = useState(false);

  const bottom = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  useEffect(()=>{
    const v=window.visualViewport;
    const root=document.documentElement;
    let frame=0;
    function sync(){
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(!v || v.scale!==1)return;
        const phone=window.innerWidth<=650;
        root.toggleAttribute("data-sf-keyboard",phone && window.innerHeight-v.height>125);
        root.style.setProperty("--sf-viewport",v.height+"px");
        root.style.setProperty("--sf-offset",v.offsetTop+"px");
      });
    }
    sync();
    v?.addEventListener("resize",sync);
    v?.addEventListener("scroll",sync);
    return ()=>{
      cancelAnimationFrame(frame);
      v?.removeEventListener("resize",sync);
      v?.removeEventListener("scroll",sync);
      root.removeAttribute("data-sf-keyboard");
      root.style.removeProperty("--sf-viewport");
      root.style.removeProperty("--sf-offset");
    };
  },[]);
  React.useLayoutEffect(()=>{
    const list=bottom.current?.parentElement;
    if(!list || !messages.length)return;
    const last=list.querySelectorAll<HTMLElement>(".sf-message");
    const item=last[last.length-1];
    if(!item)return;
    const before=item.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(messages.at(-1)?.role==="assistant" && before>list.clientHeight+64)return;
    list.scrollTop=Math.min(list.scrollHeight,Math.max(0,list.scrollTop+before-12));
  },[messages]);


  const historyOwner = useRef<string | null>(null);
  const historyEpoch = useRef(0);
  const [historyReady, setHistoryReady] = useState(false);

  useEffect(() => {
    if (!client) return;
    const db = client;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    const { data: { subscription } } =
      db.auth.onAuthStateChange((_event, session) => {
        const owner = session?.user.id ?? null;
        if (owner === historyOwner.current && owner) return;

        const epoch = ++historyEpoch.current;
        historyOwner.current = owner;

        setMessages([]);
        setInput("");
        setError("");
        setHistoryReady(false);

        clearTimeout(timer);

        if (!owner) return;

        timer = setTimeout(async () => {
          const { data, error } = await db
            .from("serafina_chats")
            .select("messages")
            .eq("user_id", owner)
            .maybeSingle();

          if (!active || epoch !== historyEpoch.current) return;

          if (error) {
            setError("Não consegui recuperar seu histórico.");
            return;
          }

          setMessages(Array.isArray(data?.messages)
            ? data.messages.slice(-100) : []);

          setHistoryReady(true);
        }, 0);
      });

    return () => {
      active = false;
      historyEpoch.current++;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  async function saveHistory(items: Message[], owner: string) {
    if (!client) throw new Error("Biblioteca indisponível.");
    const trimmed = items.slice(-100);

    while (
      trimmed.length &&
      new TextEncoder().encode(JSON.stringify(trimmed)).length > 140000
    ) {
      trimmed.shift();
    }

    const { error } = await client
      .from("serafina_chats")
      .upsert({
        user_id: owner,
        messages: trimmed,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" });

    if (error) throw error;
    return trimmed;
  }

  const narrator=useSerafinaAudio();
  async function send() {
    if (!client) {
      setError("Biblioteca indisponível.");
      return;
    }
    if (!input.trim() || busy || sending.current || wanted.current) return;
    if (!historyReady || !historyOwner.current) {
      setError("Entre na Biblioteca ou aguarde seu histórico carregar.");
      return;
    }

    const owner = historyOwner.current;
    const epoch = historyEpoch.current;
    sending.current=true;

    const next: Message[] = [
      ...messages,
      { role: "user", content: input.trim() }
    ];

    narrator.stop(); narrator.unlock(); setMessages(next);
    setInput("");
    setBusy(true);
    setError("");

    try {
      const { data: { session } } = await client.auth.getSession();

      if (!session?.access_token || session.user.id !== owner || epoch !== historyEpoch.current) {
        throw new Error("Hihihi! Entre na Biblioteca para conversar comigo.");
      }

      const response = await fetch("/api/morgana", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + session.access_token
        },
        body: JSON.stringify({ speak:narrator.enabled.current, messages: next.slice(-21) })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Falha na conexão.");
      }

      if (epoch !== historyEpoch.current) return;

      const completed: Message[] = [
        ...next,
        { role: "assistant", content: data.answer }
      ];

      setMessages(completed.slice(-100));

      try {
        const saved = await saveHistory(completed, owner);
        if (epoch !== historyEpoch.current) return;
        setMessages(saved);
      } catch {
        if (epoch !== historyEpoch.current) return;
        setError("Resposta recebida, mas o histórico não foi salvo.");
      }

      if (!wanted.current) void narrator.play(data.answer,data.audio);
    } catch (e) {
      if (epoch !== historyEpoch.current) return;
      setError(e instanceof Error ? e.message : "Erro de conexão.");
      setMessages(messages);
      setInput(draft => [next[next.length - 1].content, draft].filter(Boolean).join("\n"));
    } finally {
      sending.current=false; setBusy(false);
    }
  }

  const [listening,setListening]=useState(false);
  const [partial,setPartial]=useState("");
  const activeMic=useRef<any>(null);
  const wanted=useRef(false);
  const pendingSpeech=useRef("");
  const restart=useRef<number|undefined>(undefined);
  function appendSpeech(words:string){
    if(words.trim())setInput(old=>[old.trimEnd(),words.trim()].filter(Boolean).join(" ").slice(0,12000));
  }
  function stopMic(save=true){
    wanted.current=false;
    window.clearTimeout(restart.current);
    const r=activeMic.current;
    activeMic.current=null;
    if(r)try{r.abort()}catch{}
    if(save)appendSpeech(pendingSpeech.current);
    pendingSpeech.current="";
    setPartial("");
    setListening(false);
  }
  useEffect(()=>{
    function suspend(){if(document.hidden && wanted.current)stopMic()}
    document.addEventListener("visibilitychange",suspend);
    return ()=>{
      document.removeEventListener("visibilitychange",suspend);
      wanted.current=false;
      window.clearTimeout(restart.current);
      const r=activeMic.current;
      activeMic.current=null;
      try{r?.abort()}catch{}
      window.speechSynthesis?.cancel();
    };
  },[]);
  function listen(){
    if(wanted.current){stopMic();return}
    const w=window as any;
    const Recognition=w.SpeechRecognition || w.webkitSpeechRecognition;
    if(!Recognition){setError("O ditado não está disponível neste navegador.");return}
    window.speechSynthesis?.cancel();
    narrator.stop(); wanted.current=true;
    setError("");
    setListening(true);
    let failures=0;
    function begin(){
      if(!wanted.current)return;
      try{
        const r=new Recognition();
        activeMic.current=r;
        r.lang="pt-BR";
        r.continuous=true;
        r.interimResults=true;
        const done=new Set<number>();
        let retry=false;
        r.onresult=(event:any)=>{
          if(activeMic.current!==r)return;
          failures=0;
          let draft="";
          for(let i=0;i<event.results.length;i++){
            const result=event.results[i];
            if(result.isFinal){
              if(!done.has(i)){done.add(i);appendSpeech(result[0].transcript)}
            }else draft+=result[0].transcript;
          }
          pendingSpeech.current=draft;
          setPartial(draft);
        };
        r.onerror=(event:any)=>{
          if(activeMic.current!==r || event.error==="no-speech")return;
          if(event.error==="network" && ++failures<=3){retry=true;return}
          stopMic();
          setError(event.error==="not-allowed"?"Permita o microfone no navegador para ditar.":"Ditado interrompido. Confira a conexão e o microfone.");
        };
        r.onend=()=>{
          if(activeMic.current!==r || !wanted.current)return;
          activeMic.current=null;
          appendSpeech(pendingSpeech.current);
          pendingSpeech.current="";
          setPartial("");
          restart.current=window.setTimeout(begin,retry?1000*failures:400);
        };
        r.start();
      }catch{stopMic();setError("Não consegui iniciar o microfone.")}
    }
    begin();
  }

  return (
    <section aria-label="Serafina" className="serafina" data-mode={busy ? "thinking" : input.trim() ? "reading" : "idle"}>
      <div className="sf-background" aria-hidden="true">
        <MagicCircle className="sf-circle-one"/>
        <MagicCircle className="sf-circle-two"/>
        <MagicCircle className="sf-circle-three"/>
      </div>

      <div className="sf-controls">
        <div className="sf-tools">
          <SfLink to="/"><SfBack size={16}/> Voltar à biblioteca</SfLink>
          <button className="sf-reset"
          title="Resetar chat"
          aria-label="Resetar chat"
          disabled={busy || !historyReady}
          onClick={async () => {
            const owner = historyOwner.current;
            const epoch = historyEpoch.current;
            if (!owner || sending.current) return;
            if (!window.confirm("Apagar toda a conversa com Serafina?")) return;

            sending.current = true;
            setBusy(true);

            try {
              await saveHistory([], owner);
            } catch {
              if (epoch === historyEpoch.current)
                setError("Não consegui apagar seu histórico.");
              return;
            } finally {
              sending.current = false;
              setBusy(false);
            }

            if (epoch !== historyEpoch.current) return;
            narrator.stop(); stopMic(false); setMessages([]);
            setInput("");
            setError("");
            window.speechSynthesis?.cancel();
          }}>
          <RotateCcw size={15}/> Resetar chat
        </button>
        </div>
      </div>

      <div className="sf-chat">
        {messages.length === 0 && (
          <div className="sf-welcome">
            <Mascot/>
            <span className="sf-eyebrow">
              <Sparkles size={13}/> ROBOZINHA AJUDANTE
            </span>
            <h2>{displayName ? greetings[greetingIndex] : "Oi, sou a Serafina."}</h2>
            <p>Há muito a descobrir sobre quem somos.
            Que tal começarmos por você?</p>
            <div className="sf-topics">
              {[
                "Quero descobrir meu eneatipo",
                "Quero entender a Psicossofia",
                "Quero conversar sobre mim"
              ].map(topic => (
                <button key={topic}
                  onClick={() => setInput(topic)}>
                  {topic}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, i) => (
          <div key={i}
            className={"sf-message " + message.role}>
            {message.role === "assistant" && <Mascot small/>}
            <div className="sf-message-body">
              <span className="sf-author">
                {message.role === "user" ? "Você" : "Serafina"}
              </span>
              <div className="sf-bubble">
                {message.role === "assistant" ? (
      <div className="sf-markdown"
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(
            marked.parse(message.content, { async: false, breaks: true })
          )
        }}
      />
    ) : message.content}
              </div>
            </div>
          </div>
        ))}

        {busy && (
          <div className="sf-message assistant">
            <Mascot small thinking/>
            <div className="sf-thinking">
              <span/><span/><span/>
            </div>
          </div>
        )}

        {error && (
          <div className="sf-error" role="alert">
            {error === "Failed to fetch"
              ? "A conexão se perdeu. Tente enviar novamente."
              : error}
          </div>
        )}
        <div ref={bottom}/>
      </div>

      <footer className="sf-footer">
        <form className="sf-composer"
          onSubmit={e => {
            e.preventDefault();
            send();
          }}>
          <textarea
            value={input}
            maxLength={12000}
            onChange={e => setInput(e.target.value)}
            placeholder="O que passa pela sua mente?"
            rows={2}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey
                && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          {listening && <div className="sf-transcript">{partial || "Ouvindo… toque em Parar para encerrar."}</div>}
          {narrator.label && <div className="sf-transcript" role="status">{narrator.label}</div>}
          <div className="sf-actions">
            <button type="button" disabled={busy} className={"sf-icon sf-live-dictation"+(listening?" recording":"")}
              aria-label={listening?"Parar ditado":"Iniciar ditado"} aria-pressed={listening} onClick={listen}>
              <Mic size={20}/>{listening && <span>Parar</span>}
            </button>
            <button type="button"
              className={"sf-icon " + (voice ? "active" : "")}
              aria-label="Leitura em voz alta"
              aria-pressed={voice}
              onClick={() => {
                narrator.toggle(!voice);
                setVoice(!voice);
              }}>
              <Volume2 size={19}/>
            </button>
            <span className="sf-spacer"/>
            <button type="submit"
              className="sf-send"
              aria-label="Enviar mensagem"
              disabled={busy || listening || !input.trim()}>
              <ArrowUp size={22}/>
            </button>
          </div>
        </form>
        
        <details className="sf-privacy">
          <summary>Não compartilhe informações íntimas ou vulneráveis</summary>
          <p>Com a leitura ligada, a resposta também é enviada ao Google para gerar a voz. As mensagens podem ser processadas pelo Google ou pela Cloudflare. Evite compartilhar dados pessoais sensíveis.</p>
        </details>
      </footer>
    </section>
  );
}

function Mascot({ small = false, thinking = false }) {
  const id = React.useId().replace(/:/g,"");
  return <div aria-hidden="true" className={"sf-mascot"+(small?" small":"")+(thinking?" thinking":"")}>
    <svg viewBox="0 0 200 190" fill="none">
      <defs>
        <radialGradient id={id+"o"} cx=".34" cy=".25" r=".8">
          <stop stopColor="#fff"/><stop offset=".72" stopColor="#fff4de"/><stop offset="1" stopColor="#d5b599"/>
        </radialGradient>
        <linearGradient id={id+"h"} x2=".9" y2=".7">
          <stop stopColor="#ad78d8"/><stop offset=".58" stopColor="#73449a"/><stop offset="1" stopColor="#44275f"/>
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="179" rx="40" ry="5" fill="#754c3430"/>
      <g className="sf-orbit">
        <circle cx="100" cy="115" r="54" fill={"url(#"+id+"o)"} stroke="#b99374" strokeWidth="2"/>
        <rect x="57" y="98" width="86" height="43" rx="21" fill="#30233d" stroke="#dcba88" strokeWidth="2"/>
        <g className="sf-gaze">
          {[83,117].map(x=><rect key={x} className="sf-eye" x={x-4} y="108" width="8" height="16" rx="4" fill="#ffdf98"/>)}
          <path d="M94 126Q100 133 106 126" stroke="#ffefce" strokeWidth="2.6" strokeLinecap="round"/>
          <path d="M70 127h5m50 0h5" stroke="#fda9aa" strokeWidth="3" strokeLinecap="round"/>
        </g>
        <g className="sf-hat" stroke="#432757" strokeWidth="2.3" strokeLinejoin="round">
          <path d="M54 77Q61 47 119 13C139 2 142 33 165 34Q154 45 134 39Q130 47 137 55L146 79Z" fill={"url(#"+id+"h)"}/>
          <path d="M24 81Q35 68 96 70T176 83C175 100 121 97 80 90Q44 84 24 86Z" fill={"url(#"+id+"h)"}/>
          <path d="M56 61Q99 74 140 62L146 76Q100 88 51 74Z" fill="#f4bb58" stroke="#a46a39"/>
          <path d="M101 59L105 68L114 71L105 75L101 84L97 75L88 71L97 68Z" fill="#fff4b7" stroke="#bd823f"/>
          <path d="M71 48Q94 28 122 14" stroke="#d6a1ee" strokeLinecap="round"/>
        </g>
        <path className="sf-star" d="M30 103l3 9 8 3-8 3-3 9-3-9-8-3 8-3ZM166 49l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#d79b42"/>
      </g>
    </svg>
  </div>
}

function MagicCircle({ className }: { className: string }) {
  return (
    <svg className={"sf-magic-circle " + className}
      viewBox="0 0 400 400">
      {[190, 178, 150, 130, 70].map(r => (
        <circle key={r} cx="200" cy="200" r={r}
          fill="none" stroke="currentColor" strokeWidth="1"/>
      ))}
      <path d="M200 50 L330 275 L70 275 Z
        M200 350 L70 125 L330 125 Z"
        fill="none" stroke="currentColor"/>
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={"rotate(" + i * 30 + " 200 200)"}>
          <path d="M200 16 l5 7 -5 7 -5 -7 Z"
            fill="none" stroke="currentColor"/>
          <path d="M200 48 V68"
            stroke="currentColor"/>
        </g>
      ))}
    </svg>
  );
}

const invitations = [
  "Fala, bom, quer descobrir seu tipo?",
  "Vamos entender melhor a tipologia!",
  "Me conta um pouco sobre você?"
];
const hideKey = "sf-visit-hidden";
export function SerafinaVisit(){
  const [show,setShow]=useState(false);
  const [mood,setMood]=useState(0);
  const [dx,setDx]=useState(0);
  const [leaving,setLeaving]=useState(false);
  const start=useRef<number|null>(null);
  const moved=useRef(false);
  useEffect(()=>{
    const screen=matchMedia("(max-width: 650px)");
    function sync(){
      let hidden=false;
      try { hidden=localStorage.getItem(hideKey)==="1" } catch {}
      setShow(screen.matches && !hidden);
    }
    sync();
    screen.addEventListener("change",sync);
    return ()=>screen.removeEventListener("change",sync);
  },[]);
  useEffect(()=>{
    if(!show || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const tick=window.setInterval(()=>{
      if(start.current===null && !document.hidden)setMood(i=>(i+1)%invitations.length);
    },5500);
    return ()=>window.clearInterval(tick);
  },[show]);
  useEffect(()=>{
    if(!leaving)return;
    const t=window.setTimeout(()=>setShow(false),260);
    return ()=>window.clearTimeout(t);
  },[leaving]);
  function hide(left=false){
    try {localStorage.setItem(hideKey,"1")}catch{}
    setLeaving(true);
    setDx((left?-1:1)*window.innerWidth);
  }
  if(!show)return null;
  return <div className="sf-visit" data-face={mood}
    style={{transform:"translateX("+dx+"px)",opacity:leaving?0:1,
      transition:!leaving && dx!==0?"none":undefined}}>
    <SfLink to="/serafina" aria-label="Conversar com Serafina" draggable={false}
      onPointerDown={e=>{
        if(!e.isPrimary || e.button!==0)return;
        start.current=e.clientX; moved.current=false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        if(start.current===null || !e.isPrimary)return;
        const d=e.clientX-start.current;
        if(Math.abs(d)>8)moved.current=true;
        if(moved.current)setDx(d);
      }}
      onPointerCancel={()=>{start.current=null;setDx(0)}}
      onPointerUp={e=>{
        if(start.current===null || !e.isPrimary)return;
        const d=e.clientX-start.current;
        start.current=null;
        if(Math.abs(d)>=62){moved.current=true;hide(d<0)}else setDx(0);
      }}
      onClick={e=>{if(leaving || (e.detail && moved.current))e.preventDefault()}}>
      <span className="sf-say"><b>Serafina</b><span key={mood}>{invitations[mood]}</span></span>
      <Mascot/>
    </SfLink>
    <button type="button" aria-label="Dispensar Serafina" onClick={()=>hide()}><SfClose size={15}/></button>
  </div>;
}
