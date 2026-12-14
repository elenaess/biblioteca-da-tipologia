import { FileText, ShieldCheck } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";
export default function LegalLinks() {
  const { locale } = useLocale();
  const labels = locale === "en" ? ["Terms of Service", "Privacy Policy"] : locale === "es" ? ["Términos del servicio", "Política de privacidad"] : ["Termos de Serviço", "Política de Privacidade"];
  return <nav className="legal-links" aria-label={locale === "en" ? "Legal information" : locale === "es" ? "Información legal" : "Informações legais"}>
    <a href="./termos.html"><FileText size={15} aria-hidden="true"/>{labels[0]}</a>
    <a href="./privacidade.html"><ShieldCheck size={15} aria-hidden="true"/>{labels[1]}</a>
  </nav>;
}
