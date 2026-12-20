import { legalRoute } from "../legal-route";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  dateLocale,
  formatUiDate,
  detectSupportedLocale,
  webLanguageOptions,
  normalizeWebLocale,
  t as translate,
  type WebLocale,
  type TranslationKey,
  type TranslationParams,
} from "../../../../packages/domain/src";

const STORAGE_KEY = "bdt.locale.v1";

type LocaleContextValue = {
  locale: WebLocale;
  setLocale: (locale: WebLocale) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  dateLocale: ReturnType<typeof dateLocale>;
  formatDate: (date: Date | string, options?: Intl.DateTimeFormatOptions) => string;
  options: ReturnType<typeof webLanguageOptions>;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function detectWebLocale(): WebLocale {
  try {
    const stored = normalizeWebLocale(localStorage.getItem(STORAGE_KEY));
    if (stored) return stored;
  } catch {}
  const values = typeof navigator !== "undefined"
    ? [...(navigator.languages || []), navigator.language].filter(Boolean)
    : [];
  return normalizeWebLocale(values[0]) === "neo" ? "neo" : detectSupportedLocale(values);
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, updateLocale] = useState<WebLocale>(() => detectWebLocale());
  const setLocale = useCallback((next: WebLocale) => {
    updateLocale(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale === "neo" ? "art-x-neo" : dateLocale(locale);
    if (!legalRoute(window.location.pathname)) document.title = translate(locale, "site.title");
  }, [locale]);
  const value = useMemo<LocaleContextValue>(() => ({
    locale,
    setLocale,
    t: (key, params) => translate(locale, key, params),
    dateLocale: dateLocale(locale),
    formatDate: (date, options) => formatUiDate(locale, date, options),
    options: webLanguageOptions(locale),
  }), [locale, setLocale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error("useLocale precisa estar dentro de LocaleProvider");
  return value;
}
