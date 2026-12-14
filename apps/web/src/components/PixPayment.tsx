import { useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { Copy, Check, QrCode } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";
import { pixPayload } from "../pix";
import { formatSupportAmount, type SupportAmount } from "../support";

export default function PixPayment({ amount }: { amount: SupportAmount }) {
  const { t, locale } = useLocale();
  const payload = useMemo(() => pixPayload(amount), [amount]);
  const qr = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(payload, "Byte");
    code.make();
    const size = code.getModuleCount();
    const path: string[] = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (code.isDark(row, col)) path.push("M" + (col + 4) + " " + (row + 4) + "h1v1h-1z");
      }
    }
    return { size: size + 8, path: path.join("") };
  }, [payload]);
  const input = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState("");
  const [copyFailed, setCopyFailed] = useState("");
  async function copy() {
    setCopyFailed("");
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(payload);
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopyFailed(payload);
    }
  }
  return <div className="support-payment-section pix-payment">
    <div className="support-card-heading support-payment-title">
      <div><span className="support-step">02</span><h2>{t("support.pixTitle")}</h2></div>
      <strong>{formatSupportAmount(amount, locale)}</strong>
    </div>
    <div className="pix-qr-wrap">
      <svg className="pix-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={t("support.pixQrAlt")} shapeRendering="crispEdges">
        <rect width={qr.size} height={qr.size} fill="#fff"/>
        <path d={qr.path} fill="#000"/>
      </svg>
    </div>
    <p className="pix-instructions">{t("support.pixInstructions")}</p>
    <label className="pix-code-label" htmlFor="pix-copy-code"><QrCode size={16}/>{t("support.pixCopyCode")}</label>
    <textarea ref={input} id="pix-copy-code" className="pix-code" readOnly value={payload} rows={3} spellCheck={false} onFocus={e => e.target.select()} />
    <button type="button" className="button support-primary-button" onClick={() => void copy()}>
      {copied === payload ? <Check size={17}/> : <Copy size={17}/>}
      {copied === payload ? t("support.pixCopied") : t("support.pixCopy")}
    </button>
    {copyFailed === payload && <p className="support-error" role="status">{t("support.pixCopyFailed")}</p>}
    <p className="pix-note">{t("support.pixNote")}</p>
  </div>;
}
