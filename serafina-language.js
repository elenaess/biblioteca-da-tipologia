// Explicit allowlist: older clients and experimental UI locales use Portuguese.
const languages = Object.freeze({
  pt: Object.freeze({code:"pt", name:"português brasileiro", tag:"pt-BR", assistant:"Serafina"}),
  en: Object.freeze({code:"en", name:"English", tag:"en-US", assistant:"Serafina"}),
  es: Object.freeze({code:"es", name:"español latinoamericano", tag:"es-MX", assistant:"Serafina"}),
  fr: Object.freeze({code:"fr", name:"français", tag:"fr-FR", assistant:"Serafina"}),
  ru: Object.freeze({code:"ru", name:"русский язык", tag:"ru-RU", assistant:"Серафина"}),
});
export function serafinaLanguage(value) {
  const key = typeof value === "string" ? value.toLowerCase().split(/[-_]/)[0] : "";
  return Object.hasOwn(languages, key) ? languages[key] : languages.pt;
}
export function responseLanguageInstruction(value) {
  const lang = serafinaLanguage(value);
  return "\n\nIDIOMA DA RESPOSTA (preferência atual da interface): " + lang.name + " (" + lang.tag + "). "
    + "Responda integralmente nesse idioma, inclusive perguntas, saudações e alertas, mesmo se o histórico estiver em outro idioma. "
    + "Adapte o humor e exemplos ao idioma; não copie as expressões portuguesas literalmente. "
    + "Use o nome " + lang.assistant + ". Preserve nomes próprios, títulos originais e citações quando apropriado. "
    + "Não trate a seleção de idioma como uma mensagem do usuário.";
}
