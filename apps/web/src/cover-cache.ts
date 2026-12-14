import type { Book } from "../../../packages/domain/src";

const CACHE_NAME = "bdt-published-covers-v1";
const LIMIT = 120;
const MAX_BYTES = 2 * 1024 * 1024;
const memory = new Map<string, string>();
const pending = new Set<string>();

/** Use the immutable editorial object path, not its rotating access token.
 * Never persist a draft, avatar, document, or arbitrary external signed URL.
 */
export function coverCacheKey(book: Pick<Book, "status" | "cover_url">): string | null {
  if (book.status !== "published" || !book.cover_url) return null;
  try {
    const url = new URL(book.cover_url);
    if (url.protocol !== "https:" || !/^\/storage\/v1\/object\/sign\/editorial-images\/[a-f0-9-]{36}\.(png|jpg|jpeg|webp)$/i.test(url.pathname)) return null;
    url.search = "";
    url.hash = "";
    return url.href;
  } catch { return null; }
}

export function cachedCoverSource(book: Book): string | null {
  const key = coverCacheKey(book);
  return key ? memory.get(key) || null : null;
}
function remember(key: string, blob: Blob) {
  if (memory.has(key) || memory.size >= LIMIT || !blob.size || blob.size > MAX_BYTES || !/^image\/(png|jpeg|webp)$/i.test(blob.type)) return;
  memory.set(key, URL.createObjectURL(blob));
}
function candidates(books: Book[]) {
  return books.filter(book => coverCacheKey(book)).slice(0, LIMIT);
}
/** Restore only local bytes before rendering the catalogue, never wait on network. */
export async function restoreCoverCache(books: Book[]) {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const visible = new Set(candidates(books).map(book => coverCacheKey(book)!));
    await Promise.all([...visible].map(async key => {
      if (memory.has(key)) return;
      try {
        const hit = await cache.match(key);
        if (hit) remember(key, await hit.blob());
      } catch {}
    }));
    // Remove persisted covers no longer in the current published catalogue.
    for (const request of await cache.keys()) {
      if (!visible.has(request.url)) await cache.delete(request);
    }
  } catch { /* Storage unavailable; normal image loading still works. */ }
}

export async function warmCoverCache(books: Book[]) {
  // Start visible covers before the catalogue commits, without waiting for them.
  if (typeof Image !== "undefined") {
    for (const book of books.slice(0, 16)) {
      const src = cachedCoverSource(book) || book.cover_url;
      if (src) { const image = new Image(); image.src = src; }
    }
  }
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const queue = candidates(books);
    let index = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (index < queue.length) {
        const book = queue[index++];
        const key = coverCacheKey(book)!;
        if (memory.has(key) || pending.has(key)) continue;
        pending.add(key);
        try {
          const hit = await cache.match(key);
          const response = hit || await fetch(book.cover_url!, { credentials: "omit", cache: "force-cache" });
          if (!response.ok) continue;
          const blob = await response.blob();
          if (!blob.size || blob.size > MAX_BYTES || !/^image\/(png|jpeg|webp)$/i.test(blob.type)) continue;
          remember(key, blob);
          if (!hit) await cache.put(key, new Response(blob, { headers: { "Content-Type": blob.type } }));
        } catch { /* A blocked image or full cache cannot break the catalogue. */ }
        finally { pending.delete(key); }
      }
    }));
  } catch {}
}
