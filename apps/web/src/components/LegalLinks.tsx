import { FileText, ShieldCheck } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";
export default function LegalLinks() {
  const { t } = useLocale();
  const labels = [t("legal.terms"), t("legal.privacy")];
  return <nav className="legal-links" aria-label={t("legal.info")}>
    <a href="./termos.html"><FileText size={15} aria-hidden="true"/>{labels[0]}</a>
    <a href="./privacidade.html"><ShieldCheck size={15} aria-hidden="true"/>{labels[1]}</a>
  </nav>;
}
