import { requireOptionalNativeModule } from "expo";
import { useEffect, useMemo, useState } from "react";
import { filterBooks, type Book, type Publication } from "../../../packages/domain/src";

type Catalogue = { books: Book[]; publications: Omit<Publication, "html">[] };
type Core = {
  search(raw: string, query: string, topic: string, school: string): Promise<string | null>;
  readCatalogue(): Promise<string>;
  writeCatalogue(raw: string): Promise<void>;
  localPdf(key: string): Promise<string | null>;
  downloadPdf(key: string, url: string): Promise<string>;
  removePdf(key: string): Promise<boolean>;
};
export const core = requireOptionalNativeModule<Core>("BibliotecaCore");
export async function readCatalogue(): Promise<Catalogue | null> {
  if (!core) return null;
  try {
    const data: Catalogue = JSON.parse(await core.readCatalogue());
    return {
      books: data.books.filter(b => b.status === "published"),
      publications: data.publications.filter(p => p.status === "published"),
    };
  } catch { return null; }
}
export async function writeCatalogue(books: Book[], publications: Catalogue["publications"]) {
  if (!core) return;
  await core.writeCatalogue(JSON.stringify({
    books: books.filter(b => b.status === "published"),
    publications: publications.filter(p => p.status === "published"),
  }));
}
export function pdfKey(book: Book): string | null {
  return book.status === "published" && book.source_type === "upload" && /\.pdf$/i.test(book.file_path || "")
    ? JSON.stringify([book.id, book.file_provider || "supabase", book.file_path, book.file_size])
    : null;
}
export function useCatalogueSearch(books: Book[], query: string, topic: string, school: string) {
  const raw = useMemo(() => JSON.stringify(books.map(({ id, title, authors, translators, topics, schools }) =>
    ({ id, title, authors, translators, topics, schools }))), [books]);
  const [result, setResult] = useState<{ raw: string; query: string; topic: string; school: string; ids: Set<string> | null }>();
  const native = !!core && !!query.trim();
  useEffect(() => {
    if (!core || !native) return;
    let active = true;
    const timer = setTimeout(() => {
      const finish = (ids: Set<string> | null) => {
        if (active) setResult({ raw, query, topic, school, ids });
      };
      void core!.search(raw, query, topic, school).then(value => {
        finish(value === null ? null : new Set<string>(JSON.parse(value)));
      }).catch(() => finish(null));
    }, 70);
    return () => { active = false; clearTimeout(timer); };
  }, [raw, query, topic, school, native]);
  return useMemo(() => {
    if (!native) return { books: filterBooks(books, query, topic, school), searching: false };
    const current = result?.raw === raw && result.topic === topic && result.school === school;
    if (current && result.query === query) {
      return { books: result.ids ? books.filter(b => result.ids!.has(b.id)) : filterBooks(books, query, topic, school), searching: false };
    }
    // Keep the previous query's results only while the new search runs; never
    // keep results from a different catalogue, category or school.
    return { books: current && result.ids ? books.filter(b => result.ids!.has(b.id)) : [], searching: true };
  }, [books, raw, query, topic, school, result, native]);
}
