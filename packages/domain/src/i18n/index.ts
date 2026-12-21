import { en, es, pt, type TranslationKey } from "./catalogs";
import { neo } from "./neo";
import { fr } from "./fr";
import { ru } from "./ru";
import { tok } from "./tok";
import type { LanguageOption, Locale, WebLocale, TranslationParams } from "./types";
export type { LanguageOption, Locale, WebLocale, TranslationParams, TranslationKey };

const catalogs: Record<WebLocale, Record<TranslationKey, string>> = { pt, en, es, neo, fr, ru, tok };

export function normalizeWebLocale(value: string | null | undefined): WebLocale | null {
  const tag = value?.trim().toLowerCase();
  const lang = tag?.replace("_", "-").split("-")[0];
  if (tag === "art-x-neo" || lang === "neo") return "neo";
  if (lang === "fr" || lang === "ru" || lang === "tok") return lang;
  return normalizeLocale(value);
}

export function detectWebLocaleFrom(values: readonly string[]): WebLocale {
  return normalizeWebLocale(values.find(value => value?.trim())) ?? "en";
}

export function webLanguageOptions(_locale: WebLocale): LanguageOption<WebLocale>[] {
  return [
    {locale:"pt",label:"Português",flag:"🇧🇷"},
    {locale:"en",label:"English",flag:"🇺🇸"},
    {locale:"es",label:"Español",flag:"🇲🇽"},
    {locale:"neo",label:"Neo",flag:"🌐"},
    {locale:"fr",label:"Français",flag:"🇫🇷"},
    {locale:"ru",label:"Русский",flag:"🇷🇺"},
    {locale:"tok",label:"toki pona",flag:"☀️"},
  ];
}

export function normalizeLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const lang = value.trim().toLowerCase().replace("_", "-").split("-")[0];
  return lang === "pt" || lang === "en" || lang === "es" ? lang : null;
}

export function detectSupportedLocale(values: readonly string[]): Locale {
  const primary = values.find((value) => value?.trim());

  if (!primary) return "en";

  const lang = primary.trim().toLowerCase().replace("_", "-").split("-")[0];

  if (lang === "pt") return "pt";
  if (lang === "es") return "es";

  return "en";
}

export function t(locale: WebLocale, key: TranslationKey, params: TranslationParams = {}): string {
  let value: string = catalogs[locale][key];
  return (value || key).replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : `{${name}}`,
  );
}

export function dateLocale(locale: WebLocale): "pt-BR" | "en-US" | "es-MX" | "fr-FR" | "ru-RU" {
  switch (locale) {
    case "en": return "en-US";
    case "es": return "es-MX";
    case "fr": return "fr-FR";
    case "ru": return "ru-RU";
    default: return "pt-BR";
  }
}

export function htmlLanguage(locale: WebLocale): string {
  return locale === "neo" ? "art-x-neo" : locale === "tok" ? "tok" : dateLocale(locale);
}

/** Neo has no Intl locale; use Gregorian numeric dates and Neo month labels. */
export function formatUiDate(locale: WebLocale, value: Date | string, options?: Intl.DateTimeFormatOptions): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return "—";
  if (locale !== "neo" && locale !== "tok") return date.toLocaleDateString(dateLocale(locale), options);
  const parts = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", ...(options?.timeZone ? { timeZone: options.timeZone } : {}) }).formatToParts(date);
  const part = (name: string) => parts.find(p => p.type === name)?.value || "";
  const day = part("day"), month = part("month"), year = part("year");
  if (options?.month === "short" || options?.month === "long") {
    return [options.day && day, t(locale, ("date.month" + Number(month)) as TranslationKey), options.year && year].filter(Boolean).join(" ");
  }
  return [day.padStart(2,"0"), month.padStart(2,"0"), year].join("/");
}

export type BookLanguageCode = Locale | "ru" | "fr" | "tok";
const languageAliases: Record<string, BookLanguageCode> = {
  pt: "pt", "pt-br": "pt", "pt-pt": "pt", portugues: "pt", português: "pt", portuguese: "pt", portugués: "pt",
  en: "en", "en-us": "en", "en-gb": "en", english: "en", ingles: "en", inglês: "en", inglés: "en",
  es: "es", "es-mx": "es", "es-es": "es", spanish: "es", espanhol: "es", español: "es", espanol: "es",
  fr: "fr", french: "fr", francês: "fr", francés: "fr", français: "fr",
  tok: "tok", "toki pona": "tok",
  ru: "ru", rus: "ru", russian: "ru", russo: "ru", ruso: "ru", русский: "ru", "русский язык": "ru",
};

function normalizeLanguageName(raw: string): string {
  return raw.trim().toLowerCase();
}

export function resolveBookLanguage(raw: string): BookLanguageCode | null {
  const normalized = normalizeLanguageName(raw).replace(/_/g, "-");
  return languageAliases[normalized] ?? (normalized.split("-")[0] === "ru" ? "ru" : normalized.split("-")[0] === "fr" ? "fr" : normalized.split("-")[0] === "tok" ? "tok" : normalizeLocale(normalized));
}

export function prioritizeBooksByLocale<T extends { language: string }>(
  books: readonly T[],
  locale: WebLocale,
): T[] {
  return [...books].sort((a, b) => {
    const preferred = locale === "neo" ? "pt" : locale;
    const aMatches = resolveBookLanguage(a.language) === preferred;
    const bMatches = resolveBookLanguage(b.language) === preferred;

    return Number(bMatches) - Number(aMatches);
  });
}

export function bookLanguageLabel(raw: string, locale: WebLocale): string {
  const resolved = resolveBookLanguage(raw);
  if (!resolved) return raw;
  if (resolved === "fr" || resolved === "tok") {
    const names:Record<WebLocale, [string,string]> = {
      pt:["Francês","Toki Pona"], en:["French","Toki Pona"], es:["Francés","Toki Pona"],
      neo:["Français","Toki Pona"], fr:["Français","Toki Pona"], ru:["Французский","Токи пона"], tok:["toki Kanse","toki pona"],
    };
    return names[locale][resolved === "fr" ? 0 : 1];
  }
  return t(locale, ("language." + resolved) as TranslationKey);
}

export function languageOptions(locale: Locale): LanguageOption[] {
  return [
    { locale: "pt", flag: "🇧🇷", label: bookLanguageLabel("pt", locale) },
    { locale: "en", flag: "🇺🇸", label: bookLanguageLabel("en", locale) },
    { locale: "es", flag: "🇲🇽", label: bookLanguageLabel("es", locale) },
  ];
}

export function topicLabelLocalized(id: string, locale: WebLocale): string {
  const labels: Record<string, Record<Locale, string>> = {
    mbti: { pt: "MBTI", en: "MBTI", es: "MBTI" },
    eneagrama: { pt: "Eneagrama", en: "Enneagram", es: "Eneagrama" },
    protoanalise: { pt: "Protoanálise", en: "Protoanalysis", es: "Protoanálisis" },
    socionics: { pt: "Socionics", en: "Socionics", es: "Socionics" },
    jung: { pt: "Psicologia Junguiana", en: "Jungian Psychology", es: "Psicología Junguiana" },
    neurotype: { pt: "Neurotype", en: "Neurotype", es: "Neurotype" },
    psicossofia: { pt: "Psicossofia", en: "Psychosophy", es: "Psicosofía" },
  };
  const key = ("topic." + id) as TranslationKey;
  if (key in pt) return t(locale, key);
  if (locale === "ru" && id === "socionics") return "Соционика";
  if (locale === "fr" && id === "socionics") return "Socionique";
  return labels[id]?.pt || id;
}
