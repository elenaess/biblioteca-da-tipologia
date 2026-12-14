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
