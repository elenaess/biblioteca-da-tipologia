import React,{useEffect,useMemo,useRef,useState} from "react";
import { View, Pressable, Linking } from "react-native";
import { Text } from "./Typography";
import {WebView} from "react-native-webview";
import * as SecureStore from "expo-secure-store";
import {repository,client} from "./client";
import {ReaderRepository} from "../../../packages/data/src/reader";
import type {Book} from "../../../packages/domain/src";
import {driveUrl} from "../../../packages/domain/src";
import type {ReadingPosition} from "../../../packages/domain/src/reader";
import documentTemplate from "./generated/reader-document.json";
import UploadedPdf from "./UploadedPdf";
import OrbitLoader from "./OrbitLoader";
import AppIcon from "./AppIcon";
import {useLocale} from "./i18n/LocaleProvider";
export default function SemanticReader({book,onClose,originalOnly=false}:{book:Book;onClose:()=>void;originalOnly?:boolean}){const {t}=useLocale();const [ready,setReady]=useState<boolean|null>(originalOnly ? false : null),[error,setError]=useState(""),[loadingChapter,setLoadingChapter]=useState(false);const web=useRef<WebView>(null);const r=useMemo(()=>repository?new ReaderRepository(repository.client):null,[]);
const manifestCache=useRef(new Map<string,ReturnType<ReaderRepository["manifest"]>>());
const chapterCache=useRef(new Map<string,{
  expires:number,
  value:Awaited<ReturnType<ReaderRepository["chapter"]>>
}>());

async function getManifest(){
  if(!r)throw Error("Reader unavailable");
  const {data,error}=await client!.auth.getSession();
  if(error)throw error;
  const key=JSON.stringify([data.session?.user.id||"guest",book.id]);
  let pending=manifestCache.current.get(key);
  if(!pending){
    manifestCache.current.clear();
    pending=r.manifest(book.id).catch(error=>{
      manifestCache.current.delete(key);
      throw error;
    });
    manifestCache.current.set(key,pending);
  }
  return pending;
}

async function getChapter(id:string,owner:string){
  if(!r)throw Error("Reader unavailable");
  const manifest=await getManifest();
  const key=JSON.stringify([owner,book.id,manifest?.revision,id]);
  const cached=chapterCache.current.get(key);
  if(cached&&cached.expires>Date.now()){
    chapterCache.current.delete(key);
    chapterCache.current.set(key,cached);
    return cached.value;
  }
  const value=await r.chapter(book.id,id);
  chapterCache.current.set(key,{
    expires:Date.now()+1800000,
    value
  });
  while(chapterCache.current.size>8){
    const first=chapterCache.current.keys().next().value;
    if(first===undefined)break;
    chapterCache.current.delete(first);
  }
  return value;
}

useEffect(()=>{if(originalOnly){setReady(false);return;}let alive=true;void getManifest().then((m)=>{if(alive)setReady(m?.processing_status==="ready")}).catch(()=>{if(alive){setReady(false);setError(t("reader.failed"))}});return()=>{alive=false}},[book.id,r,t,originalOnly]);const original=async()=>{await Linking.openURL(book.source_type==="drive"?driveUrl(book):await repository!.pdfUrl(book))};const html=useMemo(()=>documentTemplate.replace("__READER_CONFIG__","window.__readerConfig="+JSON.stringify({id:book.id,title:book.title}).replace(/</g,"\\u003c")+";"),[book.id,book.title]);async function receive(raw:string){let id:number|undefined;let chapterRequest=false;try{const message=JSON.parse(raw);id=message.id;if(typeof id!=="number"||!r)return;chapterRequest=message.method==="chapter";if(chapterRequest)setLoadingChapter(true);let value:unknown=null;const {data:{session}}=await client!.auth.getSession(),uid=session?.user.id,key="reading."+(uid||"guest")+"."+book.id;switch(message.method){case"manifest":value=await getManifest();break;case"chapter":if(typeof message.value!=="string")throw Error();value=await getChapter(message.value,uid||"guest");break;case"position":{const local=JSON.parse((await SecureStore.getItemAsync(key))||"null") as ReadingPosition|null;const remote=uid?await r.position(book.id).catch(()=>null):null;value=remote&&(!local||remote.updatedAt>local.updatedAt)?remote:local;break}case"save":{const p=message.value as ReadingPosition;if(p.bookId!==book.id||!Number.isFinite(p.progress))throw Error();await SecureStore.setItemAsync(key,JSON.stringify(p));if(uid)await r.save(p);break}case"original":await original();break;case"close":onClose();break;default:throw Error()}web.current?.injectJavaScript("window.__readerReceive?.("+JSON.stringify({id,value}).replace(/</g,"\\u003c")+");true;")}catch{if(id!==undefined)web.current?.injectJavaScript("window.__readerReceive?.("+JSON.stringify({id,error:t("reader.tryAgain")})+");true;")}finally{if(chapterRequest)setLoadingChapter(false)}}const fallbackBack=!originalOnly?<Pressable accessibilityRole="button" accessibilityLabel={t("common.back")} onPress={onClose} style={{paddingHorizontal:20,height:48,flexDirection:"row",alignItems:"center",gap:12}}><AppIcon name="arrow-back" size={23} color="#352c25"/><Text numberOfLines={1} style={{flex:1,fontSize:14,fontWeight:"600",color:"#594a3b"}}>{book.title}</Text></Pressable>:null;if(ready===null)return <View style={{flex:1}}>{fallbackBack}<OrbitLoader label={t("reader.preparing")}/></View>;if(!ready)return <View style={{flex:1}}>{fallbackBack}{book.source_type==="upload"&&/\.pdf$/i.test(book.file_path||"")?<UploadedPdf book={book}/>:<View style={{flex:1}}><Pressable onPress={()=>void original()} style={{padding:16}}><View style={{flexDirection:"row",alignItems:"center",gap:5}}><Text style={{color:"#914732"}}>{originalOnly?t("book.openOriginal"):error||t("reader.unavailable")}</Text><AppIcon name="external-link" size={15} color="#914732" /></View></Pressable>{book.source_type==="drive"&&<WebView source={{uri:driveUrl(book,true)}} style={{flex:1}} originWhitelist={["https://*"]} onShouldStartLoadWithRequest={(req)=>/^https:\/\/(drive|docs|accounts)\.google\.com\//.test(req.url)||/^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(req.url)}/>}</View>}</View>;return <View style={{flex:1,backgroundColor:"#f5efe4"}}><WebView ref={web} source={{html,baseUrl:"https://reader.biblioteca.invalid/"}} style={{flex:1,backgroundColor:"#f5efe4"}} javaScriptEnabled domStorageEnabled originWhitelist={["https://reader.biblioteca.invalid","about:blank"]} allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} setSupportMultipleWindows={false} onMessage={(e)=>void receive(e.nativeEvent.data)} onShouldStartLoadWithRequest={(req)=>{if(req.url==="about:blank"||req.url.startsWith("https://reader.biblioteca.invalid/"))return true;if(/^https:\/\//.test(req.url))void Linking.openURL(req.url);return false}} onError={()=>setError(t("common.retry"))}/>{loadingChapter?<OrbitLoader overlay label={t("reader.turning")}/>:null}</View>}

