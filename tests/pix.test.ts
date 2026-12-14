import test from "node:test";
import assert from "node:assert/strict";
import qrcode from "qrcode-generator";
import { pixPayload, pixCrc16 } from "../apps/web/src/pix";
import { SUPPORT_AMOUNTS } from "../apps/web/src/support";

function fields(input: string) {
  const result = new Map<string,string>();
  for (let i = 0; i < input.length;) {
    const id = input.slice(i, i + 2), length = Number(input.slice(i + 2, i + 4));
    assert.ok(Number.isInteger(length) && length > 0 && i + 4 + length <= input.length);
    result.set(id, input.slice(i + 4, i + 4 + length));
    i += 4 + length;
  }
  return result;
}
test("BR Code CRC matches the CRC-16/CCITT-FALSE reference", () => {
  assert.equal(pixCrc16("123456789"), "29B1");
});
test("all approved Pix amounts encode the receiving key and matching CRC and generate a QR", () => {
  const key = "12345678-1234-4234-8234-123456789abc";
  for (const {amount} of SUPPORT_AMOUNTS) {
    const payload = pixPayload(amount, key, "Test merchant", "Test city");
    const tlv = fields(payload);
    assert.equal(fields(tlv.get("26")!).get("01"), key);
    assert.equal(tlv.get("54"), (amount/100).toFixed(2));
    assert.equal(tlv.get("53"), "986");
    assert.equal(tlv.get("63"), pixCrc16(payload.slice(0,-4)));
    const qr = qrcode(0, "M");
    qr.addData(payload, "Byte"); qr.make();
    assert.ok(qr.getModuleCount() >= 21);
  }
  assert.throws(() => pixPayload(2000 as never));
  assert.throws(() => pixPayload(500, "invalid"));
});
