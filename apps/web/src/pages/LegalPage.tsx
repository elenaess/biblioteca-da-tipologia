import { useEffect } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, List, Mail, FileText, ShieldCheck } from "lucide-react";
import { legalContent } from "../legal-content";
import { legalHomePath, legalSiteHref, type LegalKind } from "../legal-route";
import { useLocale } from "../i18n/LocaleContext";

export default function LegalPage({ kind }: { kind: LegalKind }) {
  const { t } = useLocale();
  const doc = legalContent[kind];
  const other = kind === "privacidade" ? "termos" : "privacidade";
  const OtherIcon = other === "termos" ? FileText : ShieldCheck;
  const base = legalHomePath(window.location.pathname).replace(/index\.html$/, "").replace(/\/?$/, "/");
  const otherHref = base + other + ".html";
  useEffect(() => {
    document.title = doc.title + " | Biblioteca da Tipologia";
    const anchor = window.location.hash.slice(1);
    if (/^(s\d+|contato)$/.test(anchor)) document.getElementById(anchor)?.scrollIntoView();
  }, [doc.title]);
  return <article className="article-page legal-page" lang="pt-BR" data-no-i18n>
    <a className="back-link" href={legalSiteHref(window.location.pathname, "/")}><ArrowLeft size={16} aria-hidden="true"/>{t("book.backLibrary")}</a>
    <header className="page-heading legal-heading">
      <div><div className="eyebrow">Institucional</div><h1>{doc.title}</h1>
        <p className="byline">Atualizado em <time dateTime="2026-12-17">17 de dezembro de 2026</time></p></div>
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
          }}>{section.title}</a>)}
        </nav>
      </details>
      <a className="button secondary legal-related" href={otherHref}><OtherIcon size={17} aria-hidden="true"/>{legalContent[other].title}<ArrowUpRight size={14} aria-hidden="true"/></a>
    </div>
    <div className="legal-body">
      {doc.sections.map((section,i) => <section key={section.id} id={section.id} className="legal-section">
        <h2>{section.id === "contato" ? section.title : (i+1) + ". " + section.title}</h2>
        <div dangerouslySetInnerHTML={{__html:section.html}}/>
      </section>)}
    </div>
    <a className="button primary legal-contact-action" href="mailto:ehrenren629@gmail.com"><Mail size={17} aria-hidden="true"/> {t("legal.contact")}</a>
  </article>;
}
