import { lazy, Suspense, useState, useEffect, useId, useRef, Fragment } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, ExternalLink, Pencil, Share2 } from "lucide-react";
import { useLibrary, repository } from "../context";
import { canManage, driveUrl, topicLabelLocalized, bookLanguageLabel } from "../../../../packages/domain/src";
import { ReaderRepository } from "../../../../packages/data/src/reader";
import { useLocale } from "../i18n/LocaleContext";
import BookCover from "../components/BookCover";
import Comments from "../components/Comments";
import TranslatorProfileCard from "../components/TranslatorProfileCard";
import { findKnownTranslator } from "../components/translator-profiles";
const PdfReader = lazy(() => import("../components/PdfReader"));
// Offer Discord reading only for the works covered by the two servers.
function discordReadingUrl(book: { title: string; source_title?: string | null; topics: readonly string[] }): string | null {
  const titles = [book.title, book.source_title || ""].map(title =>
    title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim(),
  );
  if (book.topics.includes("psicossofia") && titles.some(title =>
    /\b(?:sintaxe do amor|sintaxis del amor|syntax of love)\b/.test(title),
  )) return "https://discord.gg/4dkFrEbycZ";
  if (book.topics.includes("eneagrama") && titles.some(title =>
    /\bdramatis personae\b/.test(title) ||
    /^(?:eneatipo|enneatipo|enneatype|enneagram|eneagrama|e|tipo|type)\s*[1-9]\b/.test(title) ||
    /\bstandalone\b/.test(title),
  )) return "https://discord.gg/d64mpfpbd";
  return null;
}
export default function Book() {
  const { id } = useParams(); const { books, role, loading, user, notice } = useLibrary(); const { locale, t } = useLocale();
  const book = books.find((b)=>b.id===id); const [reader,setReader]=useState(false); const [compatible,setCompatible]=useState(false),[progress,setProgress]=useState(0);
  useEffect(()=>{let alive=true;setCompatible(false);setProgress(0);if(repository&&id){const r=new ReaderRepository(repository.client);void Promise.all([r.manifest(id),r.position(id).catch(()=>null)]).then(([m,p])=>{if(alive){setCompatible(m?.processing_status==="ready");let saved=p;try{const local=JSON.parse(localStorage.getItem(`reading:${user?.id||'guest'}:${id}`)||'null');if(local&&(!saved||local.updatedAt>saved.updatedAt))saved=local}catch{}setProgress(saved?.revision===m?.revision?saved?.progress||0:0)}}).catch(()=>{})}return()=>{alive=false}},[id,user?.id]);
  // Keep the profile closed on entry to each book. Retain its content during
  // the closing transition so the animation never reveals a different person.
  const [credit, setCredit] = useState<{bookId: string; name: string; open: boolean} | null>(null);
  const profilePanelId = useId();
  const profilePanel = useRef<HTMLDivElement>(null);
  const firstProfile = findKnownTranslator(book?.translators);
  const currentCredit = credit?.bookId === id ? credit : null;
  const expandedProfile = currentCredit?.open ? currentCredit.name : null;
  const displayedProfile = currentCredit?.name ?? firstProfile?.name;
  useEffect(() => { setCredit(null); }, [id]);
  useEffect(() => {
    if (!expandedProfile || reader) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      const panel = profilePanel.current;
      if (!panel) return;
      const bounds = panel.getBoundingClientRect();
      if (bounds.bottom > window.innerHeight - 96 || bounds.top < 0) {
        panel.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "nearest" });
      }
    }, reduced ? 0 : 290);
    return () => window.clearTimeout(timer);
  }, [id, expandedProfile, reader]);
  function toggleProfile(name: string) {
    if (!book) return;
    setCredit(previous => ({
      bookId: book.id,
      name,
      open: !(previous?.bookId === book.id && previous.name === name && previous.open),
    }));
  }
  if(loading)return <p>{t("common.loading")}</p>;
  if(!book)return <div className="empty"><h1>{t("book.notFound")}</h1><Link to="/">{t("book.backCollection")}</Link></div>;
  const shareLabel = locale === "en" ? "Share" : locale === "es" ? "Compartir" : "Compartilhar";
  async function shareBook() {
    if (!book || book.status !== "published") return;
    const url = new URL("livro/" + encodeURIComponent(book.id) + "/", window.location.href).href;
    if (navigator.share) {
      try { await navigator.share({ title: book.title, url }); return; }
      catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      notice(locale === "en" ? "Link copied!" : locale === "es" ? "¡Enlace copiado!" : "Link copiado!");
    } catch { window.prompt(shareLabel, url); }
  }
  const discordUrl = discordReadingUrl(book);
  const discordLabel = locale === "en" ? "Hard to read? Read on Discord" : locale === "es" ? "¿Difícil de leer? Lee en Discord" : "Difícil de ler? leia no Discord";
  if(reader)return <div className="reader"><div className="reader-toolbar"><button className="button secondary" onClick={()=>setReader(false)}><ArrowLeft size={18}/>{t("common.back")}</button><strong data-no-i18n>{book.title}</strong>{book.source_type==="drive"&&<a className="button secondary" href={driveUrl(book)} target="_blank" rel="noreferrer"><ExternalLink size={16}/><span>{t("book.openDrive")}</span></a>}</div>{book.source_type==="upload"?<Suspense fallback={<p>{t("common.loading")}</p>}><PdfReader book={book}/></Suspense>:<><p className="reader-note">{t("book.readerHint")}</p><iframe src={driveUrl(book,true)} title={book.title} allow="fullscreen" referrerPolicy="no-referrer" allowFullScreen/></>}</div>;
  return <><Link className="back-link" to="/"><ArrowLeft size={16}/>{t("book.backLibrary")}</Link><div className="book-detail"><BookCover book={book}/><div className="book-summary"><div className="pills">{book.topics.map((x)=><span key={x}>{topicLabelLocalized(x, locale)}</span>)}{book.schools.map((x)=><span key={x}>{x}</span>)}</div><h1 data-no-i18n>{book.title}</h1><p className="byline" data-no-i18n>{book.authors.join(", ")||t("common.authorPending")}</p><dl>
    <div><dt>{t("book.translation")}</dt><dd data-no-i18n>{book.translators.length ? book.translators.map((name, index) => {
      const profile = findKnownTranslator(name);
      return <Fragment key={index}>{index > 0 && ", "}{profile ? <button type="button" className="translator-credit-trigger" aria-expanded={expandedProfile === profile.name} aria-controls={profilePanelId} onClick={() => toggleProfile(profile.name)}>{profile.name}</button> : name}</Fragment>;
    }) : t("common.notProvided")}</dd></div><div><dt>{t("book.publication")}</dt><dd>{book.published_date||t("common.notProvided")}</dd></div><div><dt>{t("book.edition")}</dt><dd>{book.edition||t("common.notProvided")}</dd></div><div><dt>{t("book.language")}</dt><dd>{book.language?bookLanguageLabel(book.language,locale):t("common.notProvidedMasc")}</dd></div>{book.translation_date&&<div><dt>{t("book.translationDate")}</dt><dd>{book.translation_date}</dd></div>}
    </dl><div className="form-actions">{compatible&&<Link className="button primary" to={"/livro/"+book.id+"/ler"}><BookOpen size={19}/>{progress>0&&progress<.995?t("book.quickContinue",{progress:Math.round(progress*100)}):t("book.quickRead")}</Link>}<button className={"button "+(compatible?"secondary":"primary")} onClick={()=>{if(book.source_type==="upload"&&book.file_path&&!book.file_path.endsWith(".pdf")){void repository!.pdfUrl(book).then((url)=>window.open(url,"_blank","noopener"))}else setReader(true)}}><BookOpen size={19}/>{t("book.openOriginal")}</button>{book.status==="published"&&<button type="button" className="button secondary" onClick={()=>void shareBook()}><Share2 size={17}/>{shareLabel}</button>}{canManage(role)&&<Link className="button secondary" to={"/admin/livro/"+book.id}><Pencil size={17}/>{t("book.editRecord")}</Link>}</div><p className="source-note">{book.source_type==="upload"?t("book.uploadedSource"):t("book.driveSource")}{discordUrl && <span style={{display:"block",marginTop:8}}><a href={discordUrl} target="_blank" rel="noopener noreferrer" style={{display:"inline-flex",alignItems:"center",gap:6,color:"inherit",textDecoration:"underline",textUnderlineOffset:3}}><svg width="16" height="16" viewBox="0 0 24 24" fill="#5865F2" aria-hidden="true" focusable="false" style={{flexShrink:0}}><path d="M20.317 4.369a19.791 19.791 0 0 0-4.885-1.515c-.211.38-.47.89-.645 1.295a18.27 18.27 0 0 0-5.574 0 12.64 12.64 0 0 0-.652-1.295A19.736 19.736 0 0 0 3.67 4.373C.572 8.953-.267 13.42.152 17.827a19.9 19.9 0 0 0 5.993 3.026 14.7 14.7 0 0 0 1.284-2.08 12.9 12.9 0 0 1-2.018-.963c.17-.125.335-.255.495-.39a14.1 14.1 0 0 0 12.188 0c.162.135.327.265.495.39-.64.38-1.315.702-2.02.964.372.73.8 1.424 1.283 2.08a19.85 19.85 0 0 0 5.993-3.024c.5-5.108-.838-9.533-3.528-13.461ZM8.02 15.331c-1.183 0-2.155-1.083-2.155-2.412s.95-2.414 2.155-2.414 2.177 1.095 2.155 2.414c0 1.329-.95 2.412-2.155 2.412Zm7.96 0c-1.183 0-2.155-1.083-2.155-2.412s.95-2.414 2.155-2.414 2.177 1.095 2.155 2.414c0 1.329-.95 2.412-2.155 2.412Z"/></svg><span>{discordLabel}</span></a></span>}</p></div></div>{book.description&&<section className="synopsis"><h2>{t("book.about")}</h2><p data-no-i18n>{book.description}</p></section>}{firstProfile && displayedProfile && <div id={profilePanelId} ref={profilePanel} className={"translator-profile-reveal" + (expandedProfile ? " is-open" : "")} aria-hidden={!expandedProfile}><div className="translator-profile-reveal-inner"><TranslatorProfileCard translators={[displayedProfile]}/></div></div>}<Comments kind="book" id={book.id}/></>;
}
