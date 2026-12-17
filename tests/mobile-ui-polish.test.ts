import test from "node:test";
import assert from "node:assert/strict";
import { languageStripeInfo } from "../apps/mobile/src/language-stripe.ts";
import { fitCover } from "../apps/mobile/src/cover-geometry.ts";

test("language strip covers catalogue languages independently of UI locales", () => {
  for (const [input, label] of [
    ["Português (Brasil)", "PT"], ["pt_BR", "PT"], ["en-US", "EN"], ["Español", "ES"],
    ["русский язык", "RU"], ["Français", "FR"], ["Deutsch", "DE"], ["Українська", "UK"],
    ["Japanese", "JA"], ["zh-Hans", "ZH"], ["Swedish", "SWEDISH"], ["sv-SE", "SV"],
    ["Português / inglês", "PORTUGUÊS / INGLÊS"], ["", "N/D"], ["constructor", "CONSTRUCTOR"],
  ]) {
    const stripe = languageStripeInfo(input);
    assert.equal(stripe.label, label, input);
    assert.match(stripe.color, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(languageStripeInfo(null, "N/A").label, "N/A");
});

test("cover fits without cropping or stretching; narrow covers and ribbons match width", () => {
  assert.deepEqual(fitCover(160, 2 / 3), { width: 160, height: 240 });
  assert.deepEqual(fitCover(160, 0.5), { width: 120, height: 240 });
  assert.deepEqual(fitCover(160, 0.8), { width: 160, height: 200 });
  assert.deepEqual(fitCover(160, 1), { width: 160, height: 160 });
  assert.deepEqual(fitCover(160, NaN), { width: 160, height: 240 });
  assert.equal(fitCover(0, 0.5), null);
});
