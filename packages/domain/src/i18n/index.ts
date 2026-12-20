import { en, es, pt, type TranslationKey } from "./catalogs";
import { neo } from "./neo";
import type { LanguageOption, Locale, WebLocale, TranslationParams } from "./types";
export type { LanguageOption, Locale, WebLocale, TranslationParams, TranslationKey };

const catalogs: Record<WebLocale, Record<TranslationKey, string>> = { pt, en, es, neo };

export function normalizeWebLocale(value: string | null | undefined): WebLocale | null {
  const tag = value?.trim().toLowerCase();
  return tag === "neo" || tag === "art-x-neo" ? "neo" : normalizeLocale(value);
}

export function webLanguageOptions(locale: WebLocale): LanguageOption<WebLocale>[] {
  return [...(locale === "neo" ? [{locale:"pt", label:"Português", flag:"🇧🇷"}, {locale:"en", label:"English", flag:"🇺🇸"}, {locale:"es", label:"Español", flag:"🇲🇽"}] as LanguageOption[] : languageOptions(locale)), {locale: "neo", flag: "🌐", label: "Neo"}];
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

export function dateLocale(locale: WebLocale): "pt-BR" | "en-US" | "es-MX" {
  return locale === "en" ? "en-US" : locale === "es" ? "es-MX" : "pt-BR";
}

/** Neo has no Intl locale; use Gregorian numeric dates and Neo month labels. */
export function formatUiDate(locale: WebLocale, value: Date | string, options?: Intl.DateTimeFormatOptions): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return "—";
  if (locale !== "neo") return date.toLocaleDateString(dateLocale(locale), options);
  const parts = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", ...(options?.timeZone ? { timeZone: options.timeZone } : {}) }).formatToParts(date);
  const part = (name: string) => parts.find(p => p.type === name)?.value || "";
  const day = part("day"), month = part("month"), year = part("year");
  if (options?.month === "short" || options?.month === "long") {
    return [options.day && day, t("neo", ("date.month" + Number(month)) as TranslationKey), options.year && year].filter(Boolean).join(" ");
  }
  return [day.padStart(2,"0"), month.padStart(2,"0"), year].join("/");
}

export type BookLanguageCode = Locale | "ru";
const languageAliases: Record<string, BookLanguageCode> = {
  pt: "pt", "pt-br": "pt", "pt-pt": "pt", portugues: "pt", português: "pt", portuguese: "pt", portugués: "pt",
  en: "en", "en-us": "en", "en-gb": "en", english: "en", ingles: "en", inglês: "en", inglés: "en",
  es: "es", "es-mx": "es", "es-es": "es", spanish: "es", espanhol: "es", español: "es", espanol: "es",
  ru: "ru", rus: "ru", russian: "ru", russo: "ru", ruso: "ru", русский: "ru", "русский язык": "ru",
};

function normalizeLanguageName(raw: string): string {
  return raw.trim().toLowerCase();
}

export function resolveBookLanguage(raw: string): BookLanguageCode | null {
  const normalized = normalizeLanguageName(raw).replace(/_/g, "-");
  return languageAliases[normalized] ?? (normalized.split("-")[0] === "ru" ? "ru" : normalizeLocale(normalized));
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
  const labels: Record<Locale, Record<BookLanguageCode, string>> = {
    pt: { pt: "Português", en: "Inglês", es: "Espanhol", ru: "Russo" },
    en: { pt: "Portuguese", en: "English", es: "Spanish", ru: "Russian" },
    es: { pt: "Portugués", en: "Inglés", es: "Español", ru: "Ruso" },
  };
  return locale === "neo" ? t(locale, ("language." + resolved) as TranslationKey) : labels[locale][resolved];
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
  if (locale === "neo") {
    const key = ("topic." + id) as TranslationKey;
    return key in pt ? t(locale, key) : labels[id]?.pt || id;
  }
  return labels[id]?.[locale] || id;
}
