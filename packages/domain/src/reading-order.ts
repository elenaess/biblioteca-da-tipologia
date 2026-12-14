import type { Book } from "./types";
import { resolveBookLanguage, type BookLanguageCode } from "./i18n";
type Slot = readonly RegExp[];
type ReadingBook = Pick<Book, "id" | "title" | "source_title" | "language" | "topics" | "status">;
export type ReadingStep<T> = { position: number; book: T };

const enneatype = (n: number, theme: string): Slot => [
  new RegExp("^(?:eneatipo|enneatipo|enneatype|ennea type|eneatype|eneagrama|enneagram|e|tipo|type)\\s*" + n + "(?:\\b|$)"),
  new RegExp("^(?:" + n + "\\s+)?(?:" + theme + ")(?:\\s|$)"),
];

// Each slot identifies a work rather than a specific edition.
export const READING_ORDER: Readonly<Record<string, readonly Slot[]>> = {
  eneagrama: [
    [/carater (?:e |and |y )?neurose/, /caracter (?:y )?neurosis/, /character (?:and )?neurosis/],
    [/27 (?:personajes|personagens|characters) (?:en busca|em busca|in search)/],
    [/sanar las mentes/, /curar (?:as )?mentes/, /healing (?:the )?mind/, /heal (?:the )?mind/],
    [/eneagrama (?:da|de la|de) sociedad[e]?/, /enneagram of society/, /societal enneagram/, /social enneagram/],
    enneatype(1, "ira|wrath|anger"),
    enneatype(2, "orgulho|orgullo|pride"),
    enneatype(3, "vaidade|vanidad|vanity"),
    enneatype(4, "inveja|envidia|envy"),
    enneatype(5, "avareza|avaricia|avarice|greed"),
    enneatype(6, "medo|miedo|fear|cobardia|cowardice"),
    enneatype(7, "gula|gluttony|golosos"),
    enneatype(8, "luxuria|lujuria|lust"),
    enneatype(9, "preguica|pereza|sloth"),
    [/(?:the )?complete enneagram/, /eneagrama complet[oa]/],
    [/(?:the )?enneagram guide/, /guia (?:do|del|de) eneagrama/],
  ],
  socionics: [
    [/(?:fundamentos|bases|foundations|fundamentals|basics|principles) (?:da |de la |of (?:the )?)?(?:teoria |theory of )?socionics/, /(?:foundations|fundamentals) of socionic theory/, /fundamentos (?:da |de la )?teoria socionica/, /основы соционики/],
    [/^(?:o |el |the )?socion(?:\b|$)/, /^социон(?: |$)/],
    [/dicotomias socionicas/, /socionic dichotomies/, /dichotomies (?:of |in )socionics/, /дихотомии соционики/],
    [/natureza dual do homem/, /naturaleza dual del hombre/, /dual nature of (?:man|human)/, /дуальная природа человека/],
  ],
  protoanalise: [
    [/eneagrama (?:das|de las) fixac(?:oes|iones)/, /enneagram of (?:the )?fixations/],
    [/eneagramas? (?:das|de las) formas divinas/, /enneagrams? of (?:the )?divine forms/],
    [/entrevistas? (?:com|con|de) oscar (?:i|o)chazo/, /interviews? (?:with|of|com|con) oscar (?:i|o)chazo/],
  ],
  psicossofia: [[/sintaxe do amor/, /sintaxis del amor/, /syntax of love/, /синтаксис любви/]],
  neurotype: [[/(?:as )?bases (?:do|del|de) neurotype/, /(?:basics|foundations|fundamentals) of neurotype/, /neurotype (?:basics|foundations)/]],
  jung: [
    [/tipos psicologicos/, /psychological types/, /психологические типы/],
    [/(?:exposicao|exposicion) (?:da|de la) psicologia de c ?g ?jung/, /exposition of (?:the )?psychology of c ?g ?jung/, /(?:an? )?introduction to (?:c ?g ?)?jung s psychology/],
    [/fundamentos (?:da|de la) psicologia complexa/, /(?:foundations|fundamentals) of complex psychology/, /grundlagen der komplexen psychologie/],
  ],
};

function normalizedTitle(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function getReadingOrder<T extends ReadingBook>(
  books: readonly T[], topic: string, language: BookLanguageCode,
): ReadingStep<T>[] {
  const eligible = books.filter(book => book.status === "published" && book.topics.includes(topic));
  const used = new Set<string>();
  return (READING_ORDER[topic] || []).flatMap((patterns, index) => {
    const candidates = eligible.filter(book => !used.has(book.id) &&
      [book.title, book.source_title || ""].some(title =>
        patterns.some(pattern => pattern.test(normalizedTitle(title))),
      ),
    );
    const chosen = candidates.find(book => resolveBookLanguage(book.language || "") === language)
      || candidates.find(book => resolveBookLanguage(book.language || "") !== null)
      || candidates[0];
    if (!chosen) return [];
    used.add(chosen.id);
    return [{ position: index + 1, book: chosen }];
  });
}
