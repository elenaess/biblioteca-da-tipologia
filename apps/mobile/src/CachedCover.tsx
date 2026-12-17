import React, { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import ReactNativeBlobUtil from "react-native-blob-util";
import ResilientRemoteImage from "./ResilientImage";
import { projectConfig } from "../../../packages/domain/src/project-config";
import type { Book } from "../../../packages/domain/src";

const pending = new Map<string, Promise<string | null>>();
function cacheId(book: Book) {
  if (book.status !== "published" || !book.cover_url) return null;
  try {
    const url = new URL(book.cover_url);
    if (url.protocol !== "https:") return null;
    // Signing tokens change, but a Supabase object path is stable across reloads.
    // External servers may use the query string to choose different images.
    const stable = url.origin === new URL(projectConfig.supabaseUrl).origin &&
      url.pathname.includes("/storage/v1/object/sign/editorial-images/")
      ? url.origin + url.pathname : url.href;
    return stable;
  } catch { return null; }
}
async function cachePath(id: string) {
  // Encode the entire key so no untrusted URL creates filesystem path segments.
  const safe = encodeURIComponent(id);
  // Filesystem names are bounded. Only cache short keys; otherwise native Image caching is used.
  if (safe.length > 215) return null;
  return ReactNativeBlobUtil.fs.dirs.CacheDir + "/bdt-cover-" + safe;
}
async function lookup(book: Book): Promise<string | null> {
  const id = cacheId(book);
  if (!id) return null;
  const path = await cachePath(id);
  return path && await ReactNativeBlobUtil.fs.exists(path) ? "file://" + path.replace(/%/g,"%25") : null;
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
      if (!/^image\/(jpeg|png|webp|gif|avif)(?:;|$)/i.test(type)) return null;
      await ReactNativeBlobUtil.fs.mv(temp,path);
      return "file://" + path.replace(/%/g,"%25");
    } catch { return null; }
    finally { if (temp) await ReactNativeBlobUtil.fs.unlink(temp).catch(()=>{}); }
  })();
  pending.set(id,job);
  try { return await job; } finally { pending.delete(id); }
}
export function coverIdentity(book: Book) { return cacheId(book) || book.cover_url || book.id; }

export default function CachedCover({book,onDimensions}:{book:Book;onDimensions?:(width:number,height:number)=>void}) {
  const [local,setLocal] = useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    setLocal(null);
    void lookup(book).then(uri=>{if(active&&uri)setLocal(uri);}).catch(()=>{});
    return ()=>{active=false;};
  },[book.id,book.cover_url,book.status]);
  return local ? <View style={StyleSheet.absoluteFill}><Image source={{uri:local}} style={StyleSheet.absoluteFill} resizeMode="contain" onLoad={({nativeEvent})=>onDimensions?.(nativeEvent.source.width,nativeEvent.source.height)} onError={()=>setLocal(null)}/></View>
    : <ResilientRemoteImage uri={book.cover_url} style={StyleSheet.absoluteFill} resizeMode="contain" onDimensions={onDimensions}/>;
}
