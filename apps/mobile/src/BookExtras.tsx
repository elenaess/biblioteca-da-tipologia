import React from "react";
import { View } from "react-native";
import { Text } from "./Typography";
import { languageStripeInfo } from "./language-stripe";
import { useLocale } from "./i18n/LocaleProvider";
export function LanguageStripe({ language }: { language?: string | null }) {
  const { locale } = useLocale();
  const { label, color, textColor } = languageStripeInfo(language, locale === "en" ? "N/A" : "N/D");
  return (
    <View accessibilityLabel={language?.trim() || (locale === "pt" ? "Idioma não informado" : locale === "es" ? "Idioma no indicado" : "Language not specified")}
      style={{ backgroundColor: color, alignItems: "center", justifyContent: "center",
        height: 21, paddingHorizontal: 5, overflow: "hidden" }}>
      <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: "700", color: textColor, letterSpacing: 1 }}>{label}</Text>
    </View>
  );
}
