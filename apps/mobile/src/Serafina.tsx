import React,{useState,useRef,useEffect} from "react";
import {Animated,AppState,Keyboard,PermissionsAndroid,Pressable,ScrollView,Text,TextInput,View,StyleSheet,Easing} from "react-native";
import {requireOptionalNativeModule} from "expo";
import Svg,{Circle,Ellipse,Path,Defs,RadialGradient,Stop,Rect} from "react-native-svg";
import {Feather} from "@expo/vector-icons";
import {useReducedMotion} from "./Motion";
import {client,backendOrigin} from "./client";
import {Alert} from "react-native";

const voice=requireOptionalNativeModule<any>("SerafinaVoice");
type Msg={role:"user"|"assistant";content:string};
const brown="#854531";
export function Orb(){
 const spin=useRef(new Animated.Value(0)).current, reduced=useReducedMotion();
 useEffect(()=>{
   if(reduced)return;
   const a=Animated.loop(Animated.timing(spin,{toValue:1,duration:8500,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));
   a.start();return ()=>a.stop()
 },[spin,reduced]);
 return <Animated.View style={{transform:[{rotate:spin.interpolate({inputRange:[0,1],outputRange:["0deg","360deg"]})}]}}>
 <Svg width={44} height={44} viewBox="0 0 44 44"><Defs><RadialGradient id="amber" cx="30%" cy="23%" r="82%"><Stop offset="0" stopColor="#fff1d5"/><Stop offset=".54" stopColor="#b78052"/><Stop offset="1" stopColor="#71432a"/></RadialGradient></Defs>
 <Circle cx="22" cy="22" r="21" fill="url(#amber)"/>{[35,-35].map(n=><Ellipse key={n} cx="22" cy="22" rx="11" ry="15" rotation={n} origin="22,22" fill="none" stroke="#ffedc7" strokeWidth={1.3}/>)}</Svg></Animated.View>
}
function Witch(){
 const t=useRef(new Animated.Value(0)).current,reduced=useReducedMotion();
 useEffect(()=>{if(reduced)return;const a=Animated.loop(Animated.timing(t,{toValue:1,duration:4200,useNativeDriver:true,isInteraction:false}));a.start();return ()=>a.stop()},[t,reduced]);
 return <Animated.View style={{transform:[{translateY:t.interpolate({inputRange:[0,.5,1],outputRange:[0,-7,0]})}]}}>
 <Svg width={140} height={133} viewBox="0 0 200 190">
 <Ellipse cx={100} cy={178} rx={38} ry={5} fill="#e4d8c8"/>
 <Circle cx={100} cy={115} r={54} fill="#fff3dc" stroke="#be9c7b" strokeWidth={2}/>
 <Rect x={57} y={98} width={86} height={43} rx={21} fill="#30233d"/>
 <Path d="M94 126 Q100 133 106 126" stroke="#ffefce" fill="none" strokeWidth={3}/>
 <Path d="M54 77Q61 47 119 13C139 2 142 33 165 34Q154 45 134 39Q130 47 137 55L146 79Z" fill="#79479c" stroke="#452959" strokeWidth={2}/>
 <Path d="M24 81Q35 68 96 70T176 83C175 100 121 97 80 90Q44 84 24 86Z" fill="#593274"/>
 <Path d="M56 61Q99 74 140 62L146 76Q100 88 51 74Z" fill="#ecb253"/>
 <Path d="M101 59L105 68L114 71L105 75L101 84L97 75L88 71L97 68Z" fill="#fff5bd"/>
 </Svg>
 <Animated.View style={{position:"absolute",top:76,left:55,width:30,flexDirection:"row",justifyContent:"space-between",transform:[{scaleY:t.interpolate({inputRange:[0,.56,.59,.62,1],outputRange:[1,1,.1,1,1]})}]}}>{[1,2].map(i=><View key={i} style={{width:6,height:11,borderRadius:5,backgroundColor:"#ffdf98"}}/>)}</Animated.View>
 </Animated.View>
}
export default function Serafina({active,back}:{active:boolean;back:()=>void}){
 const [items,setItems]=useState<Msg[]>([]),[draft,setDraft]=useState(""),[partial,setPartial]=useState(""),[busy,setBusy]=useState(false),[reading,setReading]=useState(false),[mic,setMic]=useState(false),[err,setErr]=useState("");
 const list=useRef<ScrollView>(null),running=useRef<AbortController|null>(null),open=useRef(active),speaking=useRef(false),listening=useRef(false),pending=useRef("");
 open.current=active;
 const owner=useRef<string|null>(null), epoch=useRef(0), readyRef=useRef(false), audioFallback=useRef(""), revision=useRef<string|null>(null);
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  if(!active||!client)return;
  let alive=true; let timer:ReturnType<typeof setTimeout>;
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
   const uid=session?.user.id??null;
   if(event!=="INITIAL_SESSION"&&uid===owner.current)return;
   const generation=++epoch.current;
   owner.current=uid;revision.current=null;readyRef.current=false;setReady(false);
   running.current?.abort();voice?.stop();audioFallback.current="";
   setItems([]);setDraft("");setErr("");stop(false);clearTimeout(timer);
   if(!uid){setErr("Entre na Biblioteca para conversar comigo.");return;}
   timer=setTimeout(async()=>{
    try{
     const {data,error}=await client!.from("serafina_chats").select("messages,updated_at").eq("user_id",uid).maybeSingle();
     if(error)throw error;
     if(!alive||epoch.current!==generation)return;
     revision.current=data?.updated_at??null;
     setItems(Array.isArray(data?.messages)?data.messages.filter((m:any)=>m&&(m.role==="user"||m.role==="assistant")&&typeof m.content==="string").slice(-100):[]);
     readyRef.current=true;setReady(true);
    }catch{if(alive&&epoch.current===generation)setErr("Não consegui recuperar seu histórico. Reabra a Serafina.");}
   },0);
  });
  return ()=>{alive=false;clearTimeout(timer);subscription.unsubscribe();epoch.current++;owner.current=null;readyRef.current=false;running.current?.abort();audioFallback.current="";};
 },[active]);
 async function saveHistory(messages:Msg[],uid:string){
  const trimmed=messages.slice(-100);
  while(trimmed.length&&encodeURIComponent(JSON.stringify(trimmed)).replace(/%[0-9A-F]{2}/gi,"x").length>140000)trimmed.shift();
  const previous=revision.current,generation=epoch.current;
  const stamp=new Date(Math.max(Date.now(),previous?Date.parse(previous)+1:0)).toISOString();
  const query=previous===null
   ? client!.from("serafina_chats").insert({user_id:uid,messages:trimmed,updated_at:stamp})
   : client!.from("serafina_chats").update({messages:trimmed,updated_at:stamp}).eq("user_id",uid).eq("updated_at",previous);
  const {data,error}=await query.select("updated_at").maybeSingle();
  if(error||!data)throw Error("Histórico alterado ou indisponível");
  if(epoch.current===generation)revision.current=data.updated_at;
  return trimmed;
 }
 async function resetHistory(){
  const uid=owner.current,generation=epoch.current;
  if(!uid||!readyRef.current||running.current)return;
  const task=new AbortController();running.current=task;setBusy(true);
  try{await saveHistory([],uid);if(epoch.current===generation){stop(false);setItems([]);setDraft("");setErr("");}}
  catch{if(epoch.current===generation)setErr("Não consegui apagar seu histórico. Reabra a Serafina para sincronizar antes de tentar novamente.");}
  finally{if(running.current===task){running.current=null;setBusy(false);}}
 }
 function stop(keep=true){
  listening.current=false;voice?.stop();setMic(false);
  const p=pending.current;
  if(keep&&p)setDraft(d=>(d+" "+p).trim().slice(0,12000));
  setPartial("");pending.current="";
 }
 useEffect(()=>{
  if(!active)return;
  const sub=voice?.addListener("speech",({kind,text}:{kind:string;text:string})=>{
   if(kind==="audioError"){
    const text=audioFallback.current;audioFallback.current="";
    if(text&&speaking.current&&open.current){try{voice.speakLocal(text);return}catch{}}
    setErr("Áudio indisponível.");return
   }
   if(!listening.current)return;
   if(kind==="partial"){pending.current=text;setPartial(text)}
   if(kind==="final"){const v=text||pending.current;setDraft(d=>(d+" "+v).trim().slice(0,12000));pending.current="";setPartial("")}
   if(kind==="error"){stop();setErr("Confira o serviço de voz e a conexão.")}
  });
  const state=AppState.addEventListener("change",s=>{if(s!=="active")stop()});
  return ()=>{sub?.remove();state.remove();stop()}
 },[active]);
 useEffect(()=>()=>running.current?.abort(),[]);
 useEffect(()=>{if(items.length&&active){const frame=requestAnimationFrame(()=>list.current?.scrollToEnd({animated:false}));return ()=>cancelAnimationFrame(frame)}},[items,active]);
 async function dictate(){
  if(mic){stop();return}
  if(!voice){setErr("Ditado indisponível.");return}
  const ok=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if(!open.current||running.current)return;
  if(ok!=="granted"){setErr("Permita o microfone para ditar.");return}
  Keyboard.dismiss();setErr("");listening.current=true;setMic(true);voice.listen()
 }
 async function send(){
  if(!draft.trim()||running.current||listening.current||!readyRef.current||!owner.current||!client)return;
  const uid=owner.current,generation=epoch.current;
  audioFallback.current="";
  const next:Msg[]=[...items,{role:"user",content:draft.trim()}];
  const task=new AbortController();running.current=task;
  const timer=setTimeout(()=>task.abort(),180000);
  voice?.stop();setBusy(true);setErr("");setDraft("");setItems(next);
  try{
   const {data:{session}}=await client.auth.getSession();
   if(!session?.access_token||session.user.id!==uid||epoch.current!==generation)throw Error();
   const res=await fetch(backendOrigin+"/api/morgana",{method:"POST",headers:{Origin:backendOrigin,"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},body:JSON.stringify({messages:next.slice(-21),speak:speaking.current}),signal:task.signal});
   if(!res.ok)throw Error();
   const data=await res.json();
   if(!data.answer||typeof data.answer!=="string")throw Error();
   if(epoch.current!==generation)return;
   const completed:Msg[]=[...next,{role:"assistant",content:data.answer}];
   setItems(completed.slice(-100));
   try{const saved=await saveHistory(completed,uid);if(epoch.current!==generation)return;setItems(saved);}
   catch{if(epoch.current!==generation)return;setErr("Resposta recebida, mas o histórico não foi salvo. Copie a resposta se desejar e reabra a Serafina para sincronizar.");}
   if(reading&&speaking.current&&open.current&&AppState.currentState==="active"){
     try {
       if(data.audio&&typeof data.audio==="string"&&voice?.play){
        audioFallback.current=data.answer;
        try{await voice.play(data.audio);return;}catch{audioFallback.current="";}
     }
     if(!voice?.speakLocal)throw Error();
       voice.speakLocal(data.answer);
     }catch{
       setErr("Não consegui iniciar a voz neural.");
     }
   }
  }catch{if(epoch.current!==generation)return;setItems(items);setDraft(d=>[draft,d].filter(Boolean).join(" "));setErr("Não consegui responder. Confira a conexão e tente de novo.")}
  finally{clearTimeout(timer);if(running.current===task){running.current=null;setBusy(false)}}
 }
 return <View style={{flex:1,backgroundColor:"#f4eee4"}}>
 <View style={s.row}><Pressable onPress={back} style={s.action}><Feather name="arrow-left" size={16} color={brown}/><Text style={s.link}>Voltar à biblioteca</Text></Pressable>
 <Pressable disabled={busy||!ready} style={s.action} onPress={()=>Alert.alert("Resetar chat","Apagar toda a conversa com Serafina?",[{text:"Cancelar",style:"cancel"},{text:"Apagar",style:"destructive",onPress:()=>void resetHistory()}])}><Feather name="rotate-ccw" color={brown} size={15}/><Text style={s.link}>Resetar chat</Text></Pressable></View>
 <ScrollView ref={list} onLayout={()=>{if(active)list.current?.scrollToEnd({animated:false})}} onContentSizeChange={()=>{if(active)list.current?.scrollToEnd({animated:false})}} keyboardShouldPersistTaps="handled" style={{flex:1}} contentContainerStyle={{padding:16,flexGrow:1}}>
 {!items.length&&<View style={{flex:1,justifyContent:"center",alignItems:"center",gap:9}}><Witch/><Text style={{fontSize:11,letterSpacing:2,color:brown}}>ROBOZINHA AJUDANTE</Text><Text style={{fontSize:27,fontFamily:"serif",color:"#654532"}}>Oi, sou a Serafina.</Text>
 {["Quero descobrir meu eneatipo","Quero entender a Psicossofia","Quero conversar sobre mim"].map(x=><Pressable key={x} onPress={()=>setDraft(x)} style={s.chip}><Text style={s.link}>{x}</Text></Pressable>)}</View>}
 {items.map((m,i)=><View key={i} style={[s.bubble,m.role==="user"&&{alignSelf:"flex-end",backgroundColor:"#e9d9c3"}]}><Text selectable style={s.text}>{m.content.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((v,j)=>v.startsWith("**")?<Text key={j} style={{fontWeight:"bold"}}>{v.slice(2,-2)}</Text>:v.startsWith("*")?<Text key={j} style={{fontStyle:"italic"}}>{v.slice(1,-1)}</Text>:v)}</Text></View>)}
 {busy&&<Text style={s.link}>Serafina está pensando…</Text>}
 </ScrollView>
 {!!(err||mic)&&<Text numberOfLines={2} style={[s.link,{marginHorizontal:16}]}>{err||partial||"Ouvindo… toque novamente para parar"}</Text>}
 <View style={s.input}>
 <TextInput placeholder="O que passa pela sua mente?" placeholderTextColor="#887563" multiline maxLength={12000} value={draft} onChangeText={setDraft} style={[s.text,{maxHeight:106,minHeight:40,paddingHorizontal:12}]}/>
 <View style={s.row}>
 <Pressable disabled={busy} accessibilityLabel={mic?"Parar ditado":"Ditar"} onPress={dictate} style={s.action}><Feather name={mic?"square":"mic"} size={21} color={brown}/></Pressable>
 <Pressable accessibilityLabel="Ler em voz alta" accessibilityState={{selected:reading}} disabled={mic} onPress={()=>{if(reading){audioFallback.current="";voice?.stop();}speaking.current=!reading;setReading(!reading)}} style={[s.action,{marginRight:"auto",marginLeft:18}]}><Feather name={reading?"volume-2":"volume-x"} size={23} color={brown}/></Pressable>
 <Pressable accessibilityLabel="Enviar" disabled={busy||mic||!ready||!draft.trim()} onPress={send} style={{padding:10,borderRadius:24,backgroundColor:busy||mic||!ready||!draft.trim()?"#c8b8a5":brown}}><Feather name="arrow-up" size={21} color="white"/></Pressable></View></View>
 <Pressable onPress={()=>{setErr("Conversas salvas na sua conta. Mensagens processadas por serviços de IA; leitura por serviços de voz, com alternativa offline. Ditado pelo Android.")}}><Text style={{textAlign:"center",color:"#735e50",fontSize:11,padding:6}}>Não compartilhe informações íntimas ou vulneráveis</Text></Pressable></View>
}
const s=StyleSheet.create({
 row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:15,paddingVertical:4},
 action:{minHeight:44,minWidth:38,justifyContent:"center",alignItems:"center",gap:6,flexDirection:"row"},
 link:{fontSize:13,color:"#765a43"},text:{fontSize:16,lineHeight:23,color:"#47342b"},
 bubble:{alignSelf:"flex-start",padding:14,maxWidth:"92%",borderRadius:18,backgroundColor:"#fffaf2",marginBottom:12},
 chip:{paddingVertical:9,paddingHorizontal:15,borderRadius:20,borderColor:"#dac7ad",borderWidth:1,backgroundColor:"#fffaf2"},
 input:{marginHorizontal:12,paddingTop:6,backgroundColor:"#fffbf4",borderRadius:22,borderWidth:1,borderColor:"#d7c5ae"}
});
