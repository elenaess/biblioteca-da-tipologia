import { useEffect } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, List, Mail, FileText, ShieldCheck } from "lucide-react";
import { legalContent } from "../legal-content";
import { legalHomePath, legalSiteHref, type LegalKind } from "../legal-route";
import { useLocale } from "../i18n/LocaleContext";

export default function LegalPage({ kind }: { kind: LegalKind }) {
  const { t, locale, formatDate } = useLocale();
  const doc = legalContent[kind];
  const title = t(kind === "privacidade" ? "legal.privacy" : "legal.terms");
  const other = kind === "privacidade" ? "termos" : "privacidade";
  const OtherIcon = other === "termos" ? FileText : ShieldCheck;
  const base = legalHomePath(window.location.pathname).replace(/index\.html$/, "").replace(/\/?$/, "/");
  const otherHref = base + other + ".html";
  useEffect(() => {
    document.title = title + " | " + t("site.title");
    const anchor = window.location.hash.slice(1);
    if (/^(s\d+|contato)$/.test(anchor)) document.getElementById(anchor)?.scrollIntoView();
  }, [title, t]);
  return <article className="article-page legal-page">
    <a className="back-link" href={legalSiteHref(window.location.pathname, "/")}><ArrowLeft size={16} aria-hidden="true"/>{t("book.backLibrary")}</a>
    <header className="page-heading legal-heading">
      <div><div className="eyebrow">{t("legal.institutional")}</div><h1>{title}</h1>
        <p className="byline">{t("legal.updated")} <time dateTime="2026-12-17">{formatDate("2026-12-17T12:00:00Z",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})}</time></p></div>
    </header>
    <div className="legal-tools">
      <details className="legal-index">
        <summary className="button secondary"><List size={17} aria-hidden="true"/> {t("legal.index")} <ChevronDown size={15} className="legal-chevron" aria-hidden="true"/></summary>
        <nav aria-label={t("legal.index")}>
          {doc.sections.map(section => <a key={section.id} href={"#" + section.id} onClick={event => {
            // On hash-router entries, section anchors must not become routes.
            event.preventDefault();
            document.getElementById(section.id)?.scrollIntoView({block:"start"});
            event.currentTarget.closest("details")?.removeAttribute("open");
          }} lang="pt-BR">{section.title}</a>)}
        </nav>
      </details>
      <a className="button secondary legal-related" href={otherHref}><OtherIcon size={17} aria-hidden="true"/>{t(other === "termos" ? "legal.terms" : "legal.privacy")}<ArrowUpRight size={14} aria-hidden="true"/></a>
    </div>
    {locale !== "pt" && <p className="muted">{t("legal.originalLanguage")}</p>}
    <div className="legal-body" lang="pt-BR" data-no-i18n>
      {doc.sections.map((section,i) => <section key={section.id} id={section.id} className="legal-section">
        <h2>{section.id === "contato" ? section.title : (i+1) + ". " + section.title}</h2>
        <div dangerouslySetInnerHTML={{__html:section.html}}/>
      </section>)}
    </div>
    <a className="button primary legal-contact-action" href="mailto:ehrenren629@gmail.com"><Mail size={17} aria-hidden="true"/> {t("legal.contact")}</a>
  </article>;
}
