import { useEffect, useMemo, useRef, useState } from "react";
import type { TranslationKey } from "../../../../packages/domain/src";
import { Elements } from "@stripe/react-stripe-js";
import { loadStripe, type StripeElementsOptions } from "@stripe/stripe-js";
import { ArrowUpRight, Coffee, LoaderCircle, CreditCard, QrCode } from "lucide-react";
import PixPayment from "../components/PixPayment";
import SupportPaymentForm from "../components/SupportPaymentForm";
import { Link } from "react-router-dom";
import { client, migrationPreview, useLibrary } from "../context";
import { useLocale } from "../i18n/LocaleContext";
import {
  SUPPORT_AMOUNTS,
  createSupportIntent,
  formatSupportAmount,
  isSupportAmount,
  stripePublishableKey,
  type SupportAmount,
} from "../support";

const KOFI_URL = "https://ko-fi.com/bibliotecadatipologia";
const stripeKey = stripePublishableKey();
const stripePromise = stripeKey ? loadStripe(stripeKey) : null;

function initialReturnState() {
  const params = new URLSearchParams(window.location.search);
  const amountCandidate = Number(params.get("support_amount"));
  return {
    amount: isSupportAmount(amountCandidate) ? amountCandidate : 500,
    clientSecret: params.get("payment_intent_client_secret") || "",
  } as { amount: SupportAmount; clientSecret: string };
}

export default function Support() {
  const {user} = useLibrary();
  if (migrationPreview && !user) return <section className="support-page">
    <div className="support-card"><h1>Pagamentos em teste</h1><p>Entre com uma conta migrada para testar. Não use dados reais de cartão.</p><Link className="button" to="/conta">Entrar na conta</Link></div>
  </section>;
  return <SupportCheckout key={migrationPreview ? user?.id : "public"}/>;
}

function SupportCheckout() {
  const { locale, t } = useLocale();
  const returned = useMemo(initialReturnState, []);
  const [amount, setAmount] = useState<SupportAmount>(returned.amount);
  const [method, setMethod] = useState<"stripe" | "pix">("stripe");
  const [clientSecret, setClientSecret] = useState(returned.clientSecret);
  const [returning, setReturning] = useState(Boolean(returned.clientSecret));
  const [paymentLocked, setPaymentLocked] = useState(Boolean(returned.clientSecret));
  const [error, setError] = useState<TranslationKey | null>(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef<string | null>(null);

  // Prepare the form automatically, but only after the selection settles.
  // An abandoned request must never replace the currently selected payment.
  useEffect(() => {
    if (method !== "stripe" || !stripePromise || clientSecret) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        let preview: {accessToken: string; requestId: string} | undefined;
        if (migrationPreview) {
          const session = await client?.auth.getSession();
          if (!session?.data.session?.access_token) throw new Error("payment_unavailable");
          preview = {accessToken: session.data.session.access_token, requestId: requestId.current ||= crypto.randomUUID()};
        }
        if (controller.signal.aborted) return;
        const secret = preview ? await createSupportIntent(amount, controller.signal, preview) : await createSupportIntent(amount, controller.signal);
        if (!controller.signal.aborted) setClientSecret(secret);
      } catch (error) {
        if (controller.signal.aborted) return;
        const code = error instanceof Error ? error.message : "";
        setError(code === "payment_mode_mismatch" || code === "payment_unavailable"
          ? "support.invalidConfig"
          : code === "payment_provider_rejected_request" || code === "payment_provider_unavailable"
            ? "support.providerError"
            : "support.errorGeneric");
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [method, amount, clientSecret, retry]);

  function chooseAmount(next: SupportAmount) {
    if (paymentLocked || next === amount) return;
    requestId.current=null;
    setAmount(next);
    setClientSecret("");
    setReturning(false);
    setError(null);
  }

  function chooseMethod(next: "stripe" | "pix") {
    if (paymentLocked || next === method || (migrationPreview && next === "pix")) return;
    setMethod(next);
    setClientSecret("");
    setReturning(false);
    setError(null);
  }

  const appearance: StripeElementsOptions["appearance"] = {
    theme: "stripe",
    variables: {
      colorPrimary: "#8f4632",
      colorBackground: "#fffaf2",
      colorText: "#352c25",
      colorDanger: "#9b3f35",
      colorTextSecondary: "#766b60",
      fontFamily: '"DM Sans", Arial, sans-serif',
      borderRadius: "6px",
      spacingUnit: "4px",
    },
    rules: {
      ".Input": {
        border: "1px solid #d9ccba",
        boxShadow: "none",
        backgroundColor: "#fffaf2",
      },
      ".Input:focus": {
        border: "1px solid #8f4632",
        boxShadow: "0 0 0 1px #8f4632",
      },
      ".Tab": {
        border: "1px solid #ded4c5",
        boxShadow: "none",
      },
      ".Tab--selected": {
        borderColor: "#8f4632",
        boxShadow: "0 0 0 1px #8f4632",
      },
    },
  };

  return (
    <section className="support-page">
      <div className="support-hero">
        <div>
          <div className="eyebrow">{t("support.eyebrow")}</div>
          <h1>{t("support.title")}</h1>
          <p>{t("support.description")}</p>
        </div>
      </div>

      {migrationPreview && <p className="support-card" role="status"><strong>Ambiente de teste Stripe.</strong> Não há cobrança real. Use apenas cartões de teste. Pix direto e Ko-fi estão desativados nesta prévia.</p>}
      <div className="support-layout">
        <div className="support-card support-main-card">
          <div className="support-card-heading">
            <div>
              <span className="support-step">01</span>
              <h2>{t("support.chooseAmount")}</h2>
            </div>
            <span className="support-currency">BRL</span>
          </div>

          <div className="support-amount-grid" role="group" aria-label={t("support.chooseAmount")}>
            {SUPPORT_AMOUNTS.map((option) => {
              const selected = option.amount === amount;
              return (
                <button
                  key={option.amount}
                  type="button"
                  className={`support-amount${selected ? " selected" : ""}`}
                  aria-pressed={selected}
                  disabled={paymentLocked}
                  onClick={() => chooseAmount(option.amount)}
                >
                  {formatSupportAmount(option.amount, locale)}
                </button>
              );
            })}
          </div>

          <div className="support-method-picker">
            <span id="support-method-label" className="support-method-label">{t("support.method")}</span>
            <div className="support-methods" data-method={method} role="group" aria-labelledby="support-method-label">
              <button type="button" aria-pressed={method === "stripe"} disabled={paymentLocked} onClick={() => chooseMethod("stripe")}>
                <CreditCard size={18} aria-hidden="true"/> {t("support.card")}
              </button>
              <button type="button" aria-pressed={method === "pix"} disabled={paymentLocked || migrationPreview} onClick={() => chooseMethod("pix")}>
                <QrCode size={18} aria-hidden="true"/> Pix
              </button>
            </div>
          </div>
          {!migrationPreview && method === "pix" && <PixPayment key={amount} amount={amount}/>}
          {method === "stripe" && !stripePromise && (
            <div className="support-continue-area">
              <p className="support-error" role="alert">{t("support.invalidConfig")}</p>
            </div>
          )}

          {method === "stripe" && !clientSecret && stripePromise && (
            <div className="support-payment-section support-auto-prepare" aria-busy={!error}>
              {error ? <>
                <p className="support-error" role="alert">{t(error)}</p>
                <button className="button support-secondary-button" type="button" onClick={() => { setError(null); setRetry(value => value + 1); }}>
                  {t("common.retry")}
                </button>
              </> : <div className="support-loading" role="status">
                <LoaderCircle className="support-spin" size={20} aria-hidden="true"/>{t("support.preparing")}
              </div>}
            </div>
          )}

          {method === "stripe" && clientSecret && stripePromise && (
            <div className="support-payment-section">
              <div className="support-card-heading support-payment-title">
                <div>
                  <span className="support-step">02</span>
                  <h2>{t("support.paymentTitle")}</h2>
                </div>
                <strong>{formatSupportAmount(amount, locale)}</strong>
              </div>
              <Elements
                key={`${clientSecret}-${locale}`}
                stripe={stripePromise}
                options={{
                  clientSecret,
                  appearance,
                  locale: locale === "neo" || locale === "tok" || locale === "pt" ? "pt-BR" : locale,
                  loader: "auto",
                }}
              >
                <SupportPaymentForm amount={amount} clientSecret={clientSecret} returning={returning} onPaymentLock={setPaymentLocked} />
              </Elements>
            </div>
          )}
        </div>

        {!migrationPreview && <aside className="support-card support-kofi-card">
          <Coffee size={24} />
          <div>
            <span className="support-step">{t("support.alternative")}</span>
            <h2>{t("support.kofiTitle")}</h2>
            <p>{t("support.kofiDescription")}</p>
          </div>
          <a className="button support-secondary-button" href={KOFI_URL} target="_blank" rel="noreferrer">
            {t("support.kofiAction")} <ArrowUpRight size={16} />
          </a>
        </aside>}
      </div>
    </section>
  );
}
