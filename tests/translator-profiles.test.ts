import test from "node:test";
import assert from "node:assert/strict";
import { findKnownTranslator } from "../apps/web/src/components/translator-profiles";

test("known translators display their approved profiles", () => {
  for (const [name, tag, project] of [
    ["Elena", "SP1 SLI", "ocarina"],
    ["Horus", "SP3 ESE", null],
    ["Victor", "SP7 ILE", "ocarina"],
    ["Luísa", "SP2 ESI", null],
  ] as const) {
    const profile = findKnownTranslator([name]);
    assert.equal(profile?.tag, tag);
    assert.equal(profile?.project, project);
    assert.equal(profile?.avatar, null);
  }
});
test("recognition handles case, accents and multiple credits", () => {
  assert.equal(findKnownTranslator(["Outro", "  LUISA  ", "Victor"])?.name, "Luísa");
  assert.equal(findKnownTranslator(" vICTOR ")?.name, "Victor");
});
test("unknown credits do not render a profile", () => {
  for (const names of [null, undefined, [], ["Outra pessoa"], ["Victor Hugo"], ["constructor"], ["__proto__"]]) {
    assert.equal(findKnownTranslator(names), null);
  }
});
