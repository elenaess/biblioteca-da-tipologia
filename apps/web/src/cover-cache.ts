import type { Book } from "../../../packages/domain/src";
import { extendCoverEdges } from "./cover-extension";

const CACHE_NAME = "bdt-published-covers-v1";
const ADJUSTED_CACHE = "bdt-adjusted-covers-v1";
const adjusted = new Map<string, string>();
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
    const legacy = /^\/storage\/v1\/object\/sign\/editorial-images\/[a-f0-9-]{36}\.(png|jpg|jpeg|webp)$/i.test(url.pathname);
    const isolated = import.meta.env?.VITE_MIGRATION_READONLY === "1" &&
      typeof window !== "undefined" && url.origin === window.location.origin &&
      /^\/v1\/catalog\/editorial-images\/[a-f0-9-]{36}\.(png|jpg|jpeg|webp)$/i.test(url.pathname);
    if (url.protocol !== "https:" || (!legacy && !isolated)) return null;
    url.search = "";
    url.hash = "";
    return url.href;
  } catch { return null; }
}

export function cachedCoverSource(book: Book): string | null {
  const key = coverCacheKey(book);
  return key ? memory.get(key) || null : null;
}
export function cachedAdjustedCoverSource(book: Book): string | null {
  const key = coverCacheKey(book);
  return key ? adjusted.get(key) || null : null;
}

function rememberAdjusted(key: string, blob: Blob) {
  if (!adjusted.has(key) && adjusted.size < LIMIT && blob.size > 0 && blob.size <= MAX_BYTES)
    adjusted.set(key, URL.createObjectURL(blob));
}

/** Render once, preserving the original upload; only the display derivative is cached. */
async function makeAdjusted(blob: Blob): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 1080;
    extendCoverEdges(canvas, image);
    // Reject failed/transparent canvas results instead of caching a blank cover.
    const ctx = canvas.getContext("2d");
    if (!ctx || ctx.getImageData(360,540,1,1).data[3] === 0) return null;
    return await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", .92));
  } catch { return null; }
  finally { URL.revokeObjectURL(url); }
}

async function ensureAdjusted(cache: Cache, key: string, original: Blob) {
  if (adjusted.has(key)) return;
  const hit = await cache.match(key);
  if (hit) { rememberAdjusted(key, await hit.blob()); return; }
  const blob = await makeAdjusted(original);
  if (!blob || blob.size > MAX_BYTES) return;
  rememberAdjusted(key, blob);
  await cache.put(key, new Response(blob, {headers: {"Content-Type": blob.type}}));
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
    const derivative = await caches.open(ADJUSTED_CACHE);
    const visible = new Set(candidates(books).map(book => coverCacheKey(book)!));
    await Promise.all([...visible].map(async key => {
      try {
        const [hit, ready] = await Promise.all([cache.match(key), derivative.match(key)]);
        if (hit && !memory.has(key)) remember(key, await hit.blob());
        if (ready && !adjusted.has(key)) rememberAdjusted(key, await ready.blob());
      } catch {}
    }));
    // Remove persisted covers no longer in the current published catalogue.
    for (const store of [cache, derivative]) {
      for (const request of await store.keys()) {
        if (!visible.has(request.url)) await store.delete(request);
      }
    }
    for (const map of [memory, adjusted]) for (const [key,url] of map) {
      if (!visible.has(key)) { URL.revokeObjectURL(url); map.delete(key); }
    }
  } catch { /* Storage unavailable; normal image loading still works. */ }
}

export async function warmCoverCache(books: Book[]) {
  // Start visible covers before the catalogue commits, without waiting for them.
  if (typeof Image !== "undefined") {
    for (const book of books.slice(0, 16)) {
      const src = cachedAdjustedCoverSource(book) || cachedCoverSource(book) || book.cover_url;
      if (src) { const image = new Image(); image.src = src; }
    }
  }
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const derivative = await caches.open(ADJUSTED_CACHE);
    const queue = candidates(books);
    let index = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (index < queue.length) {
        const book = queue[index++];
        const key = coverCacheKey(book)!;
        if (adjusted.has(key) || pending.has(key)) continue;
        pending.add(key);
        try {
          const hit = await cache.match(key);
          const response = hit || await fetch(book.cover_url!, { credentials: "omit", cache: "force-cache" });
          if (!response.ok) continue;
          const blob = await response.blob();
          if (!blob.size || blob.size > MAX_BYTES || !/^image\/(png|jpeg|webp)$/i.test(blob.type)) continue;
          remember(key, blob);
          if (!hit) await cache.put(key, new Response(blob, { headers: { "Content-Type": blob.type } }));
          await ensureAdjusted(derivative, key, blob);
        } catch { /* A blocked image or full cache cannot break the catalogue. */ }
        finally { pending.delete(key); }
      }
    }));
  } catch {}
}

