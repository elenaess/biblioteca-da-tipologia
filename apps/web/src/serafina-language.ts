import { htmlLanguage, type WebLocale } from "../../../packages/domain/src";

export function serafinaLocale(locale: WebLocale): WebLocale {
  return locale;
}
export function serafinaSpeechLocale(locale: WebLocale) {
  return htmlLanguage(locale);
}
export function serafinaName(locale: WebLocale) {
  return locale === "ru" ? "Серафина" : "Serafina";
}
