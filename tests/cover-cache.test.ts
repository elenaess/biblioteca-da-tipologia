import test from "node:test";
import assert from "node:assert/strict";
import { coverCacheKey } from "../apps/web/src/cover-cache";
const base = "https://example.supabase.co/storage/v1/object/sign/editorial-images/12345678-1234-4234-8234-123456789abc.jpg";
test("published cover cache keys survive signed URL rotation without retaining secrets", () => {
  assert.equal(coverCacheKey({status:"published",cover_url:base+"?token=first"}), base);
  assert.equal(coverCacheKey({status:"published",cover_url:base+"?token=second"}), base);
  assert.equal(coverCacheKey({status:"draft",cover_url:base+"?token=private"}), null);
  assert.equal(coverCacheKey({status:"published",cover_url:base.replace("editorial-images","profile-photos")}), null);
  assert.equal(coverCacheKey({status:"published",cover_url:"https://external.test/image?token=secret"}), null);
});

import { readFileSync } from "node:fs";
import { persistLoadedCover } from "../apps/web/src/cover-cache";
test("catalogue no longer preloads or fetches every cover", () => {
  const cache = readFileSync("apps/web/src/cover-cache.ts", "utf8");
  const provider = readFileSync("apps/web/src/context.tsx", "utf8");
  const cover = readFileSync("apps/web/src/components/BookCover.tsx", "utf8");
  assert.doesNotMatch(cache, /await fetch\(|new Image\(/);
  assert.doesNotMatch(provider, /warmCoverCache/);
  assert.match(cover, /loading="lazy"/);
  assert.match(cover, /persistLoadedCover\(book, image\)/);
});
test("only loaded published cover derivatives are stored, without a signed token", async () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const writes: {key: string; response: Response}[] = [];
  const blob = new Blob(["webp"], {type: "image/webp"});
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({clearRect() {}, drawImage() {}, getImageData: () => ({data: [0,0,0,255]})}),
    toBlob: (callback: (blob: Blob) => void) => callback(blob),
  };
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => canvas } });
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { open: async () => ({
    put: async (key: string, response: Response) => { writes.push({key,response}); },
  }) } });
  try {
    const url = base.replace("12345678", "22345678") + "?token=private-token";
    const book = {status:"published", cover_url:url} as Parameters<typeof persistLoadedCover>[0];
    const image = {currentSrc:url, src:url, complete:true, naturalWidth:2000, naturalHeight:3000} as HTMLImageElement;
    await persistLoadedCover({...book,status:"draft"}, image);
    await persistLoadedCover(book, {...image, currentSrc:"https://wrong.invalid/",src:"https://wrong.invalid/"} as HTMLImageElement);
    assert.equal(writes.length, 0);
    await persistLoadedCover(book, image);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].key, url.split("?")[0]);
    assert.equal((await writes[0].response.blob()).type, "image/webp");
    await persistLoadedCover(book, image);
    assert.equal(writes.length, 1);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument); else Reflect.deleteProperty(globalThis,"document");
    if (originalCaches) Object.defineProperty(globalThis, "caches", originalCaches); else Reflect.deleteProperty(globalThis,"caches");
  }
});

import { coverUploadDimensions, prepareCoverUpload } from "../apps/web/src/cover-upload";
test("cover upload sizing preserves proportions and never enlarges small uploads", async () => {
  assert.deepEqual(coverUploadDimensions(2400,3600), {width:1200,height:1800});
  assert.deepEqual(coverUploadDimensions(1200,2400), {width:900,height:1800});
  assert.deepEqual(coverUploadDimensions(600,900), {width:600,height:900});
  const small = new File(["small"],"original.png",{type:"image/png"});
  assert.equal(await prepareCoverUpload(small),small);
  const unsupported = new File(["small"],"original.pdf",{type:"application/pdf"});
  assert.equal(await prepareCoverUpload(unsupported),unsupported);
});
