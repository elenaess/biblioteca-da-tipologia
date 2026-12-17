import React from "react";
import { Text, View } from "react-native";
import { languageStripeInfo } from "./language-stripe";
import { useLocale } from "./i18n/LocaleProvider";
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

export function LanguageStripe({ language }: { language?: string | null }) {
  const { locale } = useLocale();
  const { label, color, textColor } = languageStripeInfo(language, locale === "en" ? "N/A" : "N/D");
  return (
    <View accessibilityLabel={language?.trim() || (locale === "pt" ? "Idioma não informado" : locale === "es" ? "Idioma no indicado" : "Language not specified")}
      style={{ backgroundColor: color, alignItems: "center", justifyContent: "center",
        height: 20, paddingHorizontal: 5, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, overflow: "hidden" }}>
      <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: "700", color: textColor, letterSpacing: 1 }}>{label}</Text>
    </View>
  );
}
