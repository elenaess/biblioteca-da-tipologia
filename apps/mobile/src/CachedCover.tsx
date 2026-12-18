import {core} from "./native-core";
import React, { memo, useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import ReactNativeBlobUtil from "react-native-blob-util";
import AppIcon from "./AppIcon";
import { palette } from "./theme";
import { isRemoteImageUrl } from "./images-core";
import { projectConfig } from "../../../packages/domain/src/project-config";
import type { Book } from "../../../packages/domain/src";

const pending = new Map<string, Promise<string | null>>();
function cacheId(book: Book) {
  if (book.status !== "published" || !book.cover_url) return null;
  if(!/^https:\/\//i.test(book.cover_url))return null;
  const base=projectConfig.supabaseUrl.replace(/\/$/,"");
  return book.cover_url.startsWith(base+"/storage/v1/object/sign/editorial-images/")
    ? book.cover_url.split("?")[0] : book.cover_url;
}
async function cachePath(id: string) {
  if(!core?.coverCacheKey)return null;
  // Fixed-size SHA-256 names also handle signed URLs and non-ASCII paths.
  const key=await core.coverCacheKey(id);
  return ReactNativeBlobUtil.fs.dirs.CacheDir+"/bdt-cover-"+key;
}
export async function warmCover(book: Book): Promise<string | null> {
  const id = cacheId(book);
  if (!id) return null;
  const existing = pending.get(id);
  if (existing) return existing;
  const job = (async () => {
    let temp: string | null = null;
    try {
      const path = await cachePath(id);
      if (!path) return null;
      if (await ReactNativeBlobUtil.fs.exists(path)) return "file://" + path.replace(/%/g,"%25");
      temp = path + ".part";
      const response = await ReactNativeBlobUtil.config({path:temp,timeout:15000}).fetch("GET",book.cover_url!);
      if (response.info().status !== 200) return null;
      const stat = await ReactNativeBlobUtil.fs.stat(temp);
      if (Number(stat.size) <= 0 || Number(stat.size) > 8*1024*1024) return null;
      const headers = response.info().headers as Record<string,string>;
      const type = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] || "";
      if (type && !/^application\/octet-stream/i.test(type) && !/^image\/(jpeg|png|webp|gif|avif)(?:;|$)/i.test(type)) return null;
      await ReactNativeBlobUtil.fs.mv(temp,path);
      return "file://" + path.replace(/%/g,"%25");
    } catch { return null; }
    finally { if (temp) await ReactNativeBlobUtil.fs.unlink(temp).catch(()=>{}); }
  })();
  pending.set(id,job);
  try { return await job; } finally { pending.delete(id); }
}
export function coverIdentity(book: Book) { return cacheId(book) || book.cover_url || book.id; }

// Process visible covers once, off the UI thread. Never overwrite source art.
async function artwork(book:Book){
  const uri=await warmCover(book);
  if(!uri||!core?.extendCover)return null;
  return core.extendCover(uri).catch(()=>null);
}
const known = new Map<string,string|null>();
export default memo(function CachedCover({book}:{book:Book}) {
  const id=coverIdentity(book);
  const [result,setResult]=useState<{id:string;local:string|null}|null>(()=>known.has(id)?{id,local:known.get(id)||null}:null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    setFailed(false);
    if(known.has(id)){setResult({id,local:known.get(id)||null});return;}
    void artwork(book).catch(()=>null).then(local=>{
      if(known.size>500)known.clear();
      if(local)known.set(id,local);
      if(active)setResult({id,local});
    });
    return ()=>{active=false};
  },[id,book.cover_url]);
  const uri=result?.id===id?(result.local||(isRemoteImageUrl(book.cover_url)?book.cover_url:null)):null;
  return <View style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center",backgroundColor:palette.placeholder}]}>
    {uri&&!failed&&result?.local?<Image key={uri} source={{uri}} resizeMode="cover" resizeMethod="resize" fadeDuration={0}
      style={StyleSheet.absoluteFill} onError={()=>{if(result?.local){known.set(id,null);setResult({id,local:null});}else setFailed(true)}}/>
      :uri&&!failed?<RemoteArtwork key={uri} uri={uri} onError={()=>setFailed(true)}/>
      :(failed||result?.id===id)?<AppIcon name="book-outline" size={33} color={palette.muted}/>:null}
  </View>;
},(a,b)=>coverIdentity(a.book)===coverIdentity(b.book)&&a.book.cover_url===b.book.cover_url);

// When disk processing is unavailable, fill the frame with edge colors
// behind the intact artwork. The background never hides a title or credit.
function RemoteArtwork({uri,onError}:{uri:string;onError:()=>void}) {
  const source={uri};
  return <>
    <Image source={source} style={StyleSheet.absoluteFill} resizeMode="stretch" blurRadius={10}
      resizeMethod="resize" fadeDuration={0} accessible={false}/>
    <Image source={source} style={StyleSheet.absoluteFill} resizeMode="contain"
      resizeMethod="resize" fadeDuration={0} onError={onError}/>
  </>;
}
