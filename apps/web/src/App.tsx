import { Sparkles as SerafinaIcon } from "lucide-react";
import { SerafinaVisit } from "./Morgana";
import Serafina from "./Morgana";
import { serafinaName } from "./serafina-language";
import { lazy, Suspense, useEffect, type CSSProperties } from "react";
import {
  HashRouter,
  MemoryRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
  matchPath,
  Navigate,
} from "react-router-dom";
import {
  BookOpen,
  LibraryBig,
  UsersRound,
  UserRound,
  ArrowUpRight,
  ShieldCheck,
Heart,
} from "lucide-react";
import { LibraryProvider, useLibrary, migrationPreview, migrationMemberWrites, migrationCommunity, migrationAdmin, migrationSerafina, migrationPayments } from "./context";
import { canManage } from "../../../packages/domain/src";
import { useLocale } from "./i18n/LocaleContext";

import Library from "./pages/Library";
import Book from "./pages/Book";
import { Publications, PublicationDetail } from "./pages/Publications";
import Account from "./pages/Account";
import LegalPage from "./pages/LegalPage";
import { legalSiteHref, type LegalKind } from "./legal-route";
import type { ReactNode } from "react";
const Community = lazy(() => import("./community/Community"));
const Support = lazy(() => import("./pages/Support")); // BDT_SUPPORT_PAYMENTS_V1
const SemanticReader = lazy(() => import("./reader/WebReader"));
const Admin = lazy(() =>
  import("./pages/Admin").then((m) => ({ default: m.Admin })),
);
const BookEditor = lazy(() =>
  import("./pages/Admin").then((m) => ({ default: m.BookEditor })),
);
const PublicationEditor = lazy(() =>
  import("./pages/Admin").then((m) => ({ default: m.PublicationEditor })),
);
function ShellLink({ direct, to, children, className, label, nav = false, end = false }: {
  direct: boolean; to: string; children: ReactNode; className?: string; label?: string; nav?: boolean; end?: boolean;
}) {
  if (direct) return <a href={legalSiteHref(window.location.pathname, to)} className={className} aria-label={label}>{children}</a>;
  return nav ? <NavLink to={to} end={end} className={className} aria-label={label}>{children}</NavLink>
    : <Link to={to} className={className} aria-label={label}>{children}</Link>;
}

function MigrationUnavailable() {
  return <div className="empty"><h1>Prévia de migração</h1><p>Esta área será habilitada depois que a API de escrita e as permissões forem validadas.</p><Link to="/">Voltar à biblioteca</Link></div>;
}
function Layout({ legalDocument }: { legalDocument?: LegalKind }) {
  const direct = Boolean(legalDocument);
  const { user, profile, role, preview } = useLibrary();
  const { locale, t } = useLocale();
  const location = useLocation();
  const isReading = Boolean(matchPath("/livro/:id/ler", location.pathname));
  const navPaths = ["/", "/textos-base", "/serafina", "/comunidade", "/conta"];
  const activeNav = navPaths.findIndex(path => path === "/" ? location.pathname === "/" : location.pathname === path || location.pathname.startsWith(path + "/"));
  const navStyle = {"--nav-count": navPaths.length, "--nav-index": Math.max(0, activeNav)} as CSSProperties;
  const wordmark = "./brand-wordmark-" + locale + ".png";
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  return (
    <div className={isReading ? "app-shell is-reading" : "app-shell"}>
      <aside className="sidebar desktop-sidebar">
        <ShellLink direct={direct} className="header-brand desktop-wordmark-link" to="/" label={t("nav.library")}>
          <img className="desktop-wordmark-image locale-wordmark-image" src={wordmark} alt={t("site.title")} />
        </ShellLink>
        <div className="sidebar-divider" />
        <nav className="sidebar-nav" aria-label={t("nav.library")}>
          <ShellLink direct={direct} nav end to="/"><LibraryBig size={20} /><span>{t("nav.library")}</span></ShellLink>
          <ShellLink direct={direct} nav to="/textos-base"><BookOpen size={20} /><span>{t("nav.readings")}</span></ShellLink>
          <ShellLink direct={direct} nav to="/comunidade"><UsersRound size={20} /><span>{t("nav.community")}</span></ShellLink>
          <ShellLink direct={direct} nav to="/serafina"><SerafinaIcon size={20}/><span>{serafinaName(locale)}</span></ShellLink>
          <ShellLink direct={direct} nav to="/conta"><UserRound size={20} /><span>{t("nav.account")}</span></ShellLink>
          {(!migrationPreview || migrationAdmin) && canManage(role) && <ShellLink direct={direct} nav to="/admin"><ShieldCheck size={20} /><span>{t("nav.admin")}</span></ShellLink>}
          <ShellLink direct={direct} nav to="/apoiar"><Heart size={20} /><span>{t("nav.support")}</span></ShellLink>
        </nav>
      </aside>
      {(!migrationPreview || migrationSerafina) && !legalDocument && location.pathname === "/" && <SerafinaVisit/>}
      <div className="main-shell">
        <header className="site-header">
          <ShellLink direct={direct} className="header-brand" to="/" label={t("nav.library")}>
            <img className="header-symbol" src="./brand-symbol.png" alt="" />
            <span className="header-wordmark" aria-hidden="true">
              <span className="wordmark-title">{locale === "pt" ? <><span className="wordmark-initial">B</span>IBLIOTECA</> : t("nav.library").toUpperCase()}</span>
              <span className="wordmark-subtitle">{(locale === "pt" ? "DA TIPOLOGIA" : t("site.brandSubtitle").toUpperCase()).split("").map((letter, i) => <span key={i}>{letter === " " ? "\u00a0" : letter}</span>)}</span>
            </span>
          </ShellLink>
          <nav className="header-nav" aria-label={t("nav.library")} data-active={activeNav >= 0} style={navStyle}>
            <ShellLink direct={direct} nav end to="/"><LibraryBig size={20} /><span>{t("nav.library")}</span></ShellLink>
            <ShellLink direct={direct} nav to="/textos-base"><BookOpen size={20} /><span>{t("nav.readings")}</span></ShellLink>
            <ShellLink direct={direct} nav to="/serafina" className="sf-nav-chat sf-orb-link" label={t("serafina.chat")}><span className="sf-nav-orb" aria-hidden="true"/></ShellLink>
            <ShellLink direct={direct} nav to="/comunidade"><UsersRound size={20} /><span>{t("nav.community")}</span></ShellLink>
            <ShellLink direct={direct} nav to="/conta"><UserRound size={20} /><span>{t("nav.account")}</span></ShellLink>

          </nav>
          <ShellLink direct={direct} className="account-link" to="/conta" label={t("nav.account")}>
            <span>{(profile?.display_name || user?.user_metadata.full_name)?.split(" ")[0] || t("account.continueGoogle")}</span>
            <div className="avatar">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" referrerPolicy="no-referrer" /> : <UserRound size={18} />}</div>
          </ShellLink>
        </header>
        {migrationPreview && !legalDocument && <div className="preview-banner" role="status"><strong>{migrationAdmin ? "Prévia de migração — Administração habilitada" : migrationCommunity ? "Prévia de migração — Comunidade habilitada" : migrationMemberWrites ? "Prévia de migração — conta e progresso habilitados" : "Prévia de migração — somente leitura"}</strong><span>R2 · D1 · Firebase. Não é o site oficial.</span></div>}
        {preview && !legalDocument && location.pathname!=="/serafina" && (
          <div className="preview-banner">
            <span>{t("mobile.preview")}</span>
            <span>{t("library.subtitle")}</span>
            <Link to="/editor">{t("common.edit")} <ArrowUpRight size={14} /></Link>
          </div>
        )}
        <main id="main" tabIndex={-1} key={location.pathname} className="route-content">
          <Suspense fallback={<div className="empty">{t("common.loading")}</div>}>
            <Routes>
              <Route path="/serafina" element={migrationPreview && !migrationSerafina ? <MigrationUnavailable/> : <Serafina/>} />
              <Route path="/" element={<Library />} />
              <Route path="/privacidade" element={<LegalPage kind="privacidade"/>} />
              <Route path="/termos" element={<LegalPage kind="termos"/>} />
              <Route path="/livro/:id" element={<Book />} />
              <Route path="/livro/:id/ler" element={<SemanticReader />} />
              <Route path="/textos-base" element={<Publications base />} />
              <Route path="/comunidade/*" element={migrationPreview && !migrationCommunity ? <MigrationUnavailable/> : <Community />} />
              <Route path="/artigos" element={<Navigate replace to="/comunidade" />} />
              <Route path="/texto/:id" element={<PublicationDetail />} />
              <Route path="/conta" element={<Account />} />
              <Route path="/apoiar" element={migrationPreview && !migrationPayments ? <MigrationUnavailable/> : <Support />} />
              <Route path="/admin" element={migrationPreview && !migrationAdmin ? <MigrationUnavailable/> : <Admin />} />
              <Route path="/admin/livro/:id" element={migrationPreview && !migrationAdmin ? <MigrationUnavailable/> : <BookEditor />} />
              <Route path="/admin/texto/:id" element={migrationPreview && !migrationAdmin ? <MigrationUnavailable/> : <PublicationEditor />} />
              {preview && <Route path="/editor" element={<PublicationEditor demo />} />}
              <Route path="*" element={<div className="empty"><h1>404</h1><Link to="/">{t("book.backLibrary")}</Link></div>} />
            </Routes>
          </Suspense>
        </main>
        <footer className="library-footer"><span>{t("site.title")} <span className="cc-symbol" aria-label="Creative Commons">cc</span> - 2026 | {t("footer.rights")}</span>{!(location.pathname === "/conta" && !user) && <a className="privacy-reference footer-privacy-reference" href="./privacidade.html"><ShieldCheck size={14} aria-hidden="true"/>{t("legal.privacy")}</a>}</footer>
      </div>
    </div>
  );
}
export default function App({ legalDocument }: { legalDocument?: LegalKind }) {
  const { t } = useLocale();
  const content = <>
    <a className="skip-link" href="#main" onClick={e => { e.preventDefault(); document.getElementById("main")?.focus(); document.getElementById("main")?.scrollIntoView(); }}>{t("book.backLibrary")}</a>
    <Layout legalDocument={legalDocument}/>

  </>;
  return <LibraryProvider>{legalDocument
    ? <MemoryRouter initialEntries={["/" + legalDocument]}>{content}</MemoryRouter>
    : <HashRouter>{content}</HashRouter>}
  </LibraryProvider>;
}
