import test from "node:test";
import assert from "node:assert/strict";
import { resolveBookLanguage, bookLanguageLabel } from "../packages/domain/src";
import { getReadingOrder } from "../packages/domain/src/reading-order";
const b = (id: string, title: string, language: string, topic = "eneagrama", status: "published" | "draft" = "published", source_title = "") =>
  ({id, title, language, topics: [topic], status, source_title});

test("language metadata includes Russian and recognizes locale aliases", () => {
  assert.equal(resolveBookLanguage("PT_BR"), "pt");
  assert.equal(resolveBookLanguage("Español"), "es");
  assert.equal(resolveBookLanguage("English"), "en");
  assert.equal(resolveBookLanguage("Русский"), "ru");
  assert.equal(resolveBookLanguage("ru-RU"), "ru");
  assert.equal(resolveBookLanguage(""), null);
  assert.equal(bookLanguageLabel("ru", "pt"), "Russo");
});

test("reading order selects localized editions without reordering works or exposing drafts", () => {
  const books = [
    b("guide", "The Enneagram Guide", "en"),
    b("es", "Carácter y Neurosis", "es"),
    b("pt", "Caráter & Neurose", "pt"),
    b("draft", "27 personagens em busca do ser", "pt", "eneagrama", "draft"),
    b("27", "27 personajes en busca del ser", "es"),
    b("2", "꒰ 𝐄𝟐 𝐎𝐫𝐠𝐮𝐥𝐡𝐨", "pt"),
    b("7", "Eneatipo 7 - Golosos", "es"),
    b("7pt", "Eneatipo 7 - Gulosos", "pt"),
    b("other", "Caráter & Neurose", "pt", "jung"),
  ];
  assert.deepEqual(getReadingOrder(books, "eneagrama", "pt").map(s => [s.position, s.book.id]),
    [[1, "pt"], [2, "27"], [6, "2"], [11, "7pt"], [15, "guide"]]);
  assert.deepEqual(getReadingOrder(books, "eneagrama", "es").map(s => s.book.id),
    ["es", "27", "2", "7", "guide"]);
  assert.deepEqual(getReadingOrder(books, "mbti", "pt"), []);
});

test("topic-specific sequences and translated titles", () => {
  const books = [
    b("divine", "The Enneagrams of the Divine Forms", "en", "protoanalise"),
    b("fix", "The Enneagram Of Fixations", "en", "protoanalise"),
    b("fixpt", "Eneagrama das Fixações", "pt", "protoanalise"),
    b("love", "The Syntax of Love", "en", "psicossofia"),
    b("jung", "Tipos Psicológicos", "pt", "jung"),
    b("socion", "O Socion", "pt", "socionics"),
  ];
  assert.deepEqual(getReadingOrder(books, "protoanalise", "pt").map(s => s.book.id), ["fixpt", "divine"]);
  assert.deepEqual(getReadingOrder(books, "psicossofia", "pt").map(s => s.book.id), ["love"]);
  assert.deepEqual(getReadingOrder(books, "jung", "pt").map(s => s.book.id), ["jung"]);
  assert.deepEqual(getReadingOrder(books, "socionics", "pt").map(s => s.book.id), ["socion"]);
});
