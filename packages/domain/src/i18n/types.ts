export type Locale = "pt" | "en" | "es";
export type WebLocale = Locale | "neo" | "fr" | "ru" | "tok";
export type TranslationParams = Record<string, string | number>;
export interface LanguageOption<L extends WebLocale = Locale> {
  locale: L;
  label: string;
  flag: "🇧🇷" | "🇺🇸" | "🇲🇽" | "🌐" | "🇫🇷" | "🇷🇺" | "☀️";
}
