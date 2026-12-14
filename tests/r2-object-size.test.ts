import test from "node:test";
import assert from "node:assert/strict";
import { listedObjectSize } from "../supabase/functions/_shared/r2-object-size";

test("R2 verification uses exact stored size from ListObjectsV2", () => {
  const key = "books/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.md";
  const xml = "<ListBucketResult><Contents><Key>" + key + ".other</Key><Size>123</Size></Contents><Contents><Key>" + key + "</Key><Size>3192985</Size></Contents></ListBucketResult>";
  assert.equal(listedObjectSize(xml, key), 3192985);
  assert.equal(listedObjectSize(xml, "missing"), null);
  assert.equal(listedObjectSize("<Contents><Key>" + key + "</Key><Size>invalid</Size></Contents>", key), null);
  assert.equal(listedObjectSize("<Contents><Key>" + key + "</Key><Size>0</Size></Contents>", key), 0);
});
