import React from "react";
import { Text, View } from "react-native";
import { resolveBookLanguage } from "../../../packages/domain/src";
export function discordReadingUrl(book: { title: string; source_title?: string | null; topics: readonly string[] }): string | null {
  const titles = [book.title, book.source_title || ""].map(title =>
    title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim(),
  );
  if (book.topics.includes("psicossofia") && titles.some(title =>
    /\b(?:sintaxe do amor|sintaxis del amor|syntax of love)\b/.test(title),
  )) return "https://discord.gg/4dkFrEbycZ";
  if (book.topics.includes("eneagrama") && titles.some(title =>
    /\bdramatis personae\b/.test(title) ||
    /^(?:eneatipo|enneatipo|enneatype|enneagram|eneagrama|e|tipo|type)\s*[1-9]\b/.test(title) ||
    /\bstandalone\b/.test(title),
  )) return "https://discord.gg/d64mpfpbd";
  return null;
}

export function LanguageStripe({language}:{language:string}) {
  const code=resolveBookLanguage(language);
  if (!code) return null;
  const colors={pt:"#e0c45a",es:"#648260",en:"#a54f45",ru:"#8567a3"};
  return <View style={{backgroundColor:colors[code],alignItems:"center",paddingVertical:3,borderBottomLeftRadius:3,borderBottomRightRadius:3}}>
    <Text style={{fontSize:10,fontWeight:"700",color:code==="pt"?"#372e23":"#fff",letterSpacing:1.2}}>{code.toUpperCase()}</Text>
  </View>;
}
