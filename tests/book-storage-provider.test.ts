import test from "node:test";
import assert from "node:assert/strict";
import { Repository } from "../packages/data/src";
import type { Book } from "../packages/domain/src";

test("legacy and R2 originals use the correct storage providers", async () => {
  const calls: unknown[] = [];
  const repo = new Repository({
    storage: { from: (bucket: string) => ({
      createSignedUrl: async (path: string, expiry: number) => {
        calls.push([bucket, path, expiry]); return { data: { signedUrl: "legacy" }, error: null };
      },
    }) },
    functions: { invoke: async (name: string, opts: {body: unknown}) => {
      calls.push([name, opts.body]); return { data: {url: "r2"}, error: null };
    } },
  } as any);
  const old = { id: "a", source_type: "upload", file_path: "a/b.pdf" } as Book;
  assert.equal(await repo.pdfUrl(old), "legacy");
  assert.equal(await repo.pdfUrl({ ...old, file_provider: "supabase" }), "legacy");
  assert.equal(await repo.pdfUrl({ ...old, file_provider: "r2" }), "r2");
  assert.deepEqual(calls, [
    ["library-files", "a/b.pdf", 3600], ["library-files", "a/b.pdf", 3600],
    ["book-storage", {action: "read", bookId: "a"}],
  ]);
});

test("R2 activation fails closed until configuration exists", async () => {
  const repo = new Repository({ functions: { invoke: async () => ({data: null, error: new Error("not deployed")}) } } as any);
  assert.equal(await repo.r2Available(), false);
});
