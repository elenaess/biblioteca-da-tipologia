import { t, type WebLocale, type TranslationKey } from "../../../../packages/domain/src";
const messages: Record<string, TranslationKey> = {
  "Envie o arquivo antes de salvar.": "admin.fileRequired",
  "Use PNG, JPEG ou WebP de até 5 MB.": "admin.imageLimit",
  "Não foi possível ler a imagem.": "admin.imageReadFailed",
  "Processando estrutura…": "admin.parserStructure",
  "Use um arquivo de até 25 MB.": "admin.fileLimit",
  "Use EPUB, PDF, HTML, Markdown ou TXT.": "admin.fileFormats",
  "O arquivo não é um PDF válido.": "admin.invalidPdf",
  "Este arquivo não contém texto compatível.": "admin.noText",
  "Não encontramos conteúdo de leitura neste arquivo.": "admin.noContent",
  "Este PDF é extenso. Use o visualizador original.": "admin.largePdf",
  "PDF detectado como documento digitalizado ou sem camada de texto suficiente. Continue pelo visualizador de PDF.": "admin.scanPdf",
  "Este PDF usa diagramação complexa em muitas páginas. Continue pelo visualizador original para preservar a ordem visual.": "admin.complexPdf",
  "Não foi possível montar uma leitura por texto confiável. Continue pelo visualizador de PDF.": "admin.unreliablePdf",
  "Não foi possível ler a estrutura do EPUB.": "admin.epubStructure",
  "Este EPUB é grande demais para importar.": "admin.epubLarge",
  "Seção ausente no EPUB.": "admin.epubSection",
  "EPUB sem manifesto.": "admin.epubManifest",
  "Este EPUB não possui capítulos legíveis.": "admin.epubChapters",
  "Formato incompatível.": "admin.invalidFormat",
  "Ficha inválida.": "admin.invalidRecord"
};
export function localizeEditorMessage(locale: WebLocale, message: string, fallback?: TranslationKey): string {
  const match = messages[message];
  if (match) return t(locale, match);
  const page = /^Lendo página (\d+) de (\d+)…$/.exec(message);
  const chapter = /^Preparando capítulo (\d+) de (\d+)…$/.exec(message);
  if (page || chapter) {
    const parts = (page || chapter)!;
    return t(locale, page ? "admin.parserPage" : "admin.parserChapter", { current: parts[1], total: parts[2] });
  }
  if (locale === "neo" && fallback) return t(locale, fallback);
  return fallback && locale !== "pt" ? t(locale, fallback) + " (" + message + ")" : message;
}
