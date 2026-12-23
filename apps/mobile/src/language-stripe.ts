// Catalogue languages are independent of the three supported UI locales.
const aliases: Record<string, string> = {
  pt: "PT", por: "PT", portugues: "PT", portuguese: "PT", portuguesbr: "PT",
  es: "ES", spa: "ES", espanhol: "ES", espanol: "ES", spanish: "ES", castellano: "ES",
  en: "EN", eng: "EN", ingles: "EN", english: "EN",
  ru: "RU", rus: "RU", russo: "RU", russian: "RU", ruso: "RU", "русский": "RU", "русский язык": "RU",
  fr: "FR", fre: "FR", fra: "FR", frances: "FR", french: "FR", francais: "FR",
  de: "DE", deu: "DE", ger: "DE", alemao: "DE", aleman: "DE", german: "DE", deutsch: "DE",
  it: "IT", ita: "IT", italiano: "IT", italian: "IT",
  uk: "UK", ukr: "UK", ucraniano: "UK", ukrainian: "UK", "українська": "UK", "українська мова": "UK",
  pl: "PL", pol: "PL", polones: "PL", polaco: "PL", polish: "PL", polski: "PL",
  lt: "LT", lit: "LT", lituano: "LT", lithuanian: "LT", "lietuviu": "LT",
  nl: "NL", nld: "NL", dut: "NL", holandes: "NL", neerlandes: "NL", dutch: "NL", nederlands: "NL",
  ja: "JA", jpn: "JA", japones: "JA", japanese: "JA", "日本語": "JA",
  zh: "ZH", zho: "ZH", chi: "ZH", chines: "ZH", chino: "ZH", chinese: "ZH", mandarim: "ZH", mandarin: "ZH", "中文": "ZH",
  ko: "KO", kor: "KO", coreano: "KO", korean: "KO", "한국어": "KO",
  ar: "AR", ara: "AR", arabe: "AR", arabic: "AR", "العربية": "AR",
  tr: "TR", tur: "TR", turco: "TR", turkish: "TR", turkce: "TR",
  la: "LA", lat: "LA", latim: "LA", latin: "LA",
  cs: "CS", ces: "CS", cze: "CS", tcheco: "CS", checo: "CS", czech: "CS",
};
const colors: Record<string, string> = {
  PT: "#e0c45a", ES: "#648260", EN: "#a54f45", RU: "#8567a3",
  FR: "#49798e", DE: "#746246", IT: "#47756f", UK: "#557c98", PL: "#a36777",
  LT: "#8b794a", NL: "#b3754e", JA: "#90585c", ZH: "#a15b43", KO: "#607a8e",
  AR: "#536f60", TR: "#985955", LA: "#7d6977", CS: "#68768c",
};
export function languageStripeInfo(raw: string | null | undefined, missing = "N/D") {
  const language = (raw || "").trim();
  const normalized = language.normalize("NFD").replace(/([a-z])[\u0300-\u036f]+/gi, "$1").normalize("NFC").toLowerCase().replace(/_/g, "-");
  // Handle BCP-47 language tags without treating arbitrary prose as a locale.
  const base = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})+$/i.test(normalized) ? normalized.split("-")[0] : normalized;
  const lookup = (key: string) => Object.prototype.hasOwnProperty.call(aliases, key) ? aliases[key] : undefined;
  const name = normalized.replace(/\s*\([^)]*\)\s*$/, "");
  const known = lookup(normalized) || lookup(base) || lookup(name);
  const label = known || (language ? (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(normalized) ? base.toUpperCase() : language.toUpperCase()) : missing);
  return { label, color: Object.prototype.hasOwnProperty.call(colors, known || label) ? colors[known || label] : "#827768", textColor: label === "PT" ? "#372e23" : "#fffaf2" };
}
