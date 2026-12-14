import { projectConfig } from "../../../packages/domain/src/project-config";
import { isSupportAmount, type SupportAmount } from "./support";

function tlv(id: string, value: string) {
  if (!/^[\x20-\x7E]+$/.test(value) || value.length > 99) throw new Error("invalid_pix_field");
  return id + String(value.length).padStart(2, "0") + value;
}

export function pixCrc16(value: string) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(value)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function merchantField(value: string, max: number) {
  const clean = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 .-]/g, "").trim().slice(0, max);
  if (!clean) throw new Error("invalid_pix_merchant");
  return clean;
}

/** Static BR Code: reusable, fixed amount, no claim of bank confirmation. */
export function pixPayload(amount: SupportAmount, key: string = projectConfig.pixKey,
  name: string = projectConfig.pixMerchantName, city: string = projectConfig.pixMerchantCity) {
  if (!isSupportAmount(amount)) throw new Error("invalid_support_amount");
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key))
    throw new Error("invalid_pix_key");
  const body = tlv("00", "01") + tlv("01", "11")
    + tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("01", key.toLowerCase()))
    + tlv("52", "0000") + tlv("53", "986")
    + tlv("54", (amount / 100).toFixed(2)) + tlv("58", "BR")
    + tlv("59", merchantField(name, 25)) + tlv("60", merchantField(city, 15))
    + tlv("62", tlv("05", "***")) + "6304";
  return body + pixCrc16(body);
}
