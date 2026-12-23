import { dateLocale, type WebLocale } from "../../../packages/domain/src/i18n";
import { projectConfig } from "../../../packages/domain/src/project-config";

export const SUPPORT_AMOUNTS = [
  { amount: 250 },
  { amount: 500 },
  { amount: 1000 },
  { amount: 1500 },
] as const;

export type SupportAmount = (typeof SUPPORT_AMOUNTS)[number]["amount"];

export function isSupportAmount(value: unknown): value is SupportAmount {
  return typeof value === "number"
    && Number.isInteger(value)
    && SUPPORT_AMOUNTS.some((item) => item.amount === value);
}

export function formatSupportAmount(amount: SupportAmount, locale: WebLocale) {
  const language = locale === "es" ? "es-BR" : locale === "en" ? "en-BR" : dateLocale(locale);
  return new Intl.NumberFormat(language, {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(amount / 100);
}

export async function createSupportIntent(amount: SupportAmount, signal?: AbortSignal, preview?: {accessToken: string; requestId: string}): Promise<string> {
  if (!isSupportAmount(amount)) {
    throw new Error("invalid_support_amount");
  }

  if (import.meta.env.VITE_MIGRATION_READONLY === "1") {
    if (import.meta.env.VITE_MIGRATION_PAYMENTS !== "1" || !preview?.accessToken || !preview.requestId || !stripePublishableKey().startsWith("pk_test_")) {
      throw new Error("payment_unavailable");
    }
    const result = await fetch("/v1/payments/support", {
      method: "POST", signal, credentials: "omit",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + preview.accessToken },
      body: JSON.stringify({ amount, mode: "test", requestId: preview.requestId }),
    });
    const body = await result.json().catch(() => ({}));
    if (!result.ok || typeof body.clientSecret !== "string" || !body.clientSecret) throw new Error(body.error || "support_intent_failed");
    return body.clientSecret;
  }
  const url = import.meta.env.VITE_SUPABASE_URL?.trim() || projectConfig.supabaseUrl;
  const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || projectConfig.supabasePublishableKey;
  const publicKey = stripePublishableKey();
  const mode = publicKey.startsWith("pk_live_") ? "live" : publicKey.startsWith("pk_test_") ? "test" : undefined;
  const response = await fetch(`${url.replace(/\/$/, "")}/functions/v1/create-support-payment`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "apikey": apiKey,
    },
    body: JSON.stringify({ amount, mode }),
  });

  let body: { clientSecret?: unknown; error?: unknown } = {};
  try {
    body = await response.json();
  } catch {}

  if (!response.ok || typeof body.clientSecret !== "string" || !body.clientSecret) {
    throw new Error(typeof body.error === "string" ? body.error : "support_intent_failed");
  }

  return body.clientSecret;
}

export function stripePublishableKey(): string {
  const configured = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY?.trim();
  if (import.meta.env.VITE_MIGRATION_READONLY === "1") {
    return import.meta.env.VITE_MIGRATION_PAYMENTS === "1" && configured && /^pk_test_[a-zA-Z0-9]+$/.test(configured) ? configured : "";
  }
  if (configured) return /^pk_(test|live)_/.test(configured) ? configured : "";
  // Cloudflare Pages has an independent build environment from GitHub Actions.
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return origin === "https://bibliotecadatipologia.pages.dev" || origin === "https://elenaess.github.io"
    ? projectConfig.stripePublishableKey : "";
}
