import { dateLocale, type WebLocale } from "../../../packages/domain/src";

export function serafinaLocale(locale: WebLocale): "pt" | "en" | "es" | "fr" | "ru" {
  return locale === "neo" || locale === "tok" ? "pt" : locale;
}
export function serafinaSpeechLocale(locale: WebLocale) {
  return dateLocale(serafinaLocale(locale));
}
export function serafinaName(locale: WebLocale) {
  return locale === "ru" ? "Серафина" : "Serafina";
}
