import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("book covers fit without cropping and preserve aligned frames", () => {
  const css = readFileSync(new URL("../apps/web/src/styles.css", import.meta.url), "utf8");
  const image = css.match(/\.book-cover > img\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(image, /object-fit:\s*contain\s*;/);
  assert.match(image, /object-position:\s*center\s*;/);
  assert.doesNotMatch(image, /object-fit:\s*cover/);
  const frame = css.match(/\.book-cover\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(frame, /aspect-ratio:\s*2\s*\/\s*3\s*;/);
  const component = readFileSync(new URL("../apps/web/src/components/BookCover.tsx", import.meta.url), "utf8");
  assert.match(component, /hasImage \? undefined : \{ backgroundColor: tone \}/);
  assert.match(component, /book-language-strip/);
});
