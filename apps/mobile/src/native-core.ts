import { requireOptionalNativeModule } from "expo";
import { useEffect, useMemo, useState } from "react";
import { filterBooks, type Book, type Publication } from "../../../packages/domain/src";

type Catalogue = { books: Book[]; publications: Omit<Publication, "html">[] };
type Core = {
  coverCacheKey(id:string):Promise<string>;
  extendCover(uri:string):Promise<string|null>;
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
/** Small catalogues should not wait for a bridge call. Rust remains available
 * for expensive searches as the catalogue grows; results never blank while waiting. */
export function useCatalogueSearch(books: Book[], query: string, topic: string, school: string) {
  const immediate=useMemo(()=>filterBooks(books,query,topic,school),[books,query,topic,school]);
  const native=!!core&&books.length>=1200&&!!query.trim();
  const raw=useMemo(()=>native?JSON.stringify(books.map(({id,title,authors,translators,topics,schools})=>({id,title,authors,translators,topics,schools}))):"",[books,native]);
  const [result,setResult]=useState<{raw:string;query:string;topic:string;school:string;ids:Set<string>}>();
  useEffect(()=>{
    if(!native||!core)return;
    let alive=true;
    void core.search(raw,query,topic,school).then(data=>{
      if(alive&&data!==null)setResult({raw,query,topic,school,ids:new Set<string>(JSON.parse(data))});
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[raw,query,topic,school,native]);
  return useMemo(()=>{
    if(native&&result?.raw===raw&&result.query===query&&result.topic===topic&&result.school===school){
      return {books:books.filter(b=>result.ids.has(b.id)),searching:false};
    }
    return {books:immediate,searching:false};
  },[native,result,raw,query,topic,school,books,immediate]);
}
