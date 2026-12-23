import { useEffect, useState } from "react";
import LocalizedFileInput from "../components/LocalizedFileInput";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, ArrowLeft, Save, Upload, ShieldCheck, Trash2 } from "lucide-react";
import { useLibrary, repository, migrationPreview } from "../context";
import { useLocale } from "../i18n/LocaleContext";
import { localizeEditorMessage } from "../i18n/editor-messages";
import {
  canManage,
  topicLabelLocalized,
  TOPICS,
  SCHOOLS,
  parseDriveReference,
  driveUrl,
  type Book,
  type Publication,
  type Profile,
  type Role,
} from "../../../../packages/domain/src";
import { ReaderRepository } from "../../../../packages/data/src/reader";
import { isQuickReaderFormat, type NormalizedBook, type ReaderManifest, type QuickReaderFormat } from "../../../../packages/domain/src/reader";
import { bookFormat, parseBook } from "../book-parser";
import { usePublication } from "../usePublication";
import RichEditor from "../components/RichEditor";
import { sanitizeHtml } from "../rich-content";
export function AdminGate({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const { user, role, loading, preview } = useLibrary();
  if (loading) return <p>{t("common.loading")}</p>;
  if (!user || !canManage(role))
    return (
      <div className="empty">
        <ShieldCheck size={36} />
        <h1>{t("admin.area")}</h1>
        <p>{t("admin.gate")}</p>
        <Link className="button primary" to="/conta">
          {t("admin.myAccount")}
        </Link>
      </div>
    );
  return <>{children}</>;
}
export function Admin() {
  const { t, locale } = useLocale();
  const { books, publications, role, notice, reload } = useLibrary();
  const [migration, setMigration] = useState("");
  const [migrating, setMigrating] = useState(false);
  async function migrateStorage() {
    if (!repository || migrating || role !== "owner") return;
    if (!confirm("Copiar imagens e originais para o R2? Nenhum original será excluído.")) return;
    setMigrating(true);
    try {
      await repository.migrateEditorialToR2((done,total)=>setMigration("Imagens: "+done+"/"+total));
      const pending=books.filter(b=>b.source_type==="upload" && b.file_path && b.file_provider==="supabase");
      for(let i=0;i<pending.length;i++) {
        setMigration("Livros: "+(i+1)+"/"+pending.length);
        await repository.migrateBookToR2(pending[i].id);
      }
      setMigration("Migração concluída. Originais preservados.");
      await reload();
    } catch(e) { setMigration(e instanceof Error?e.message:"Migração interrompida."); }
    finally { setMigrating(false); }
  }
  const [members, setMembers] = useState<(Profile & { role: Role })[]>([]);
  useEffect(() => {
    if (role === "owner")
      repository
        ?.members()
        .then(setMembers)
        .catch(() => notice(t("admin.accountsFailed")));
  }, [role, t]);
  async function change(id: string, next: "member" | "admin") {
    if (
      !confirm(
        next === "admin"
          ? t("admin.grantConfirm")
          : t("admin.revokeConfirm"),
      )
    )
      return;
    try {
      await repository!.setRole(id, next);
      setMembers(await repository!.members());
      notice(t("admin.roleUpdated"));
    } catch (e) {
      notice(locale === "pt" && e instanceof Error ? e.message : t("admin.roleFailed"));
    }
  }
  return (
    <AdminGate>
      <header className="page-heading">
        <div>
          <div className="eyebrow">{t("admin.curation")}</div>
          <h1>{t("nav.admin")}</h1>
          <p>{t("admin.subtitle")}</p>
        </div>
      </header>
      <div className="admin-actions">
        <Link className="button primary" to="/admin/livro/novo">
          <Plus size={17} />
          {t("admin.addBook")}
        </Link>
        <Link className="button secondary" to="/admin/texto/novo">
          <Plus size={17} />
          {t("admin.newPublication")}
        </Link>
      </div>
      {!migrationPreview && role === "owner" && <section className="admin-section">
        <button className="button secondary" disabled={migrating} onClick={() => void migrateStorage()}>Migrar armazenamento para R2</button>
        {migration && <p role="status">{migration}</p>}
      </section>}
      <section className="admin-section">
        <h2>
          {t("admin.books")} <span>{books.length}</span>
        </h2>
        <div className="admin-list">
          {books.map((b) => (
            <Link to={"/admin/livro/" + b.id} key={b.id}>
              <strong>{b.title}</strong>
              <span className="badge">
                {b.status === "published" ? t("admin.published") : t("common.draft")}
              </span>
              <span>{t("common.edit")} →</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="admin-section">
        <h2>{t("admin.publications")}</h2>
        <div className="admin-list">
          {publications.map((p) => (
            <Link to={"/admin/texto/" + p.id} key={p.id}>
              <strong>{p.title}</strong>
              <span className="badge">
                {p.status === "published" ? t("admin.published") : t("common.draft")}
              </span>
              <span>{t("common.edit")} →</span>
            </Link>
          ))}
        </div>
      </section>
      {role === "owner" && (
        <section className="admin-section">
          <h2>{t("admin.admins")}</h2>
          <p>
            {t("admin.accountsHint")}
          </p>
          {members.map((m) => (
            <div className="member" key={m.id}>
              <div>
                <strong>{m.display_name}</strong>
                <small>{m.id}</small>
              </div>
              <span>
                {m.role === "owner"
                  ? t("account.owner")
                  : m.role === "admin"
                    ? t("account.admin")
                    : t("account.member")}
              </span>
              {m.role !== "owner" && (
                <button
                  className="button secondary"
                  onClick={() =>
                    change(m.id, m.role === "admin" ? "member" : "admin")
                  }
                >
                  {m.role === "admin"
                    ? t("admin.revoke")
                    : t("admin.grant")}
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </AdminGate>
  );
}
function TopicFields({
  topics,
  schools,
  onTopics,
  onSchools,
}: {
  topics: string[];
  schools: string[];
  onTopics: (v: string[]) => void;
  onSchools: (v: string[]) => void;
}) {
  const { locale, t } = useLocale();
  return (
    <>
      <fieldset>
        <legend>{t("admin.topics")}</legend>
        <div className="check-grid">
          {TOPICS.map((topic) => (
            <label key={topic.id}>
              <input
                type="checkbox"
                checked={topics.includes(topic.id)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...topics, topic.id]
                    : topics.filter((x) => x !== topic.id);
                  onTopics(next);
                  if (!next.includes("socionics")) onSchools([]);
                }}
              />
              {topicLabelLocalized(topic.id, locale)}
            </label>
          ))}
        </div>
      </fieldset>
      {topics.includes("socionics") && (
        <fieldset>
          <legend>{t("admin.schools")}</legend>
          <div className="check-grid">
            {SCHOOLS.map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={schools.includes(s)}
                  onChange={(e) =>
                    onSchools(
                      e.target.checked
                        ? [...schools, s]
                        : schools.filter((x) => x !== s),
                    )
                  }
                />
                {s}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
const emptyBook: Book = {
  id: "",
  title: "",
  authors: [],
  translators: [],
  published_date: "",
  translation_date: "",
  edition: "",
  language: "",
  description: "",
  topics: [],
  schools: [],
  source_type: "drive",
  drive_id: null,
  resource_key: null,
  file_path: null,
  file_name: null,
  file_size: null,
  cover_url: null,
  status: "draft",
  source_title: "",
};
export function BookEditor() {
  const { t } = useLocale();
  const { loading, books } = useLibrary();
  const { id } = useParams();
  if (loading) return <p>{t("admin.loadingBook")}</p>;
  if (id !== "novo" && !books.some((b) => b.id === id))
    return <p>{t("admin.missingBook")}</p>;
  return <BookEditorForm key={id} />;
}
function BookEditorForm() {
  const { id } = useParams();
  const { t, locale } = useLocale();
  const { books, reload, notice, role } = useLibrary();
  const nav = useNavigate();
  const [b, setB] = useState<Book>(
    () =>
      books.find((x) => x.id === id) || {
        ...emptyBook,
        id: crypto.randomUUID(),
      },
  );
  const [prepared, setPrepared] = useState<{
    book: NormalizedBook;
    revision: string;
    format: QuickReaderFormat;
    name: string;
  } | null>(null);
  const [existingQuick, setExistingQuick] = useState<ReaderManifest | null>(null);
  const [removeQuick, setRemoveQuick] = useState(false);
  const [quickProcessing, setQuickProcessing] = useState("");
  const [processing, setProcessing] = useState("");
  useEffect(() => {
    if (!repository || !id || id === "novo") return;
    let active = true;
    void new ReaderRepository(repository.client).manifest(id).then(manifest => {
      if (active && manifest?.processing_status === "ready") setExistingQuick(manifest);
    }).catch(() => { if (active) setQuickProcessing(t("admin.quickLookupFailed")); });
    return () => { active = false; };
  }, [id]);
  const [drive, setDrive] = useState(b.drive_id ? driveUrl(b) : "");
  const [authors, setAuthors] = useState(b.authors.join("; "));
  const [translators, setTranslators] = useState(b.translators.join("; "));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [r2Enabled, setR2Enabled] = useState(false);
  useEffect(() => {
    let active = true;
    void repository?.r2Available().then(value => { if (active) setR2Enabled(value); });
    return () => { active = false; };
  }, []);
  const saved = books.find(book => book.id === id);
  const set = (key: keyof Book, value: any) =>
    setB((x) => ({ ...x, [key]: value }));
  function duplicateDriveMessage(title?: string) {
    return t("admin.duplicateDrive", {title: title ? "“" + title + "”" : ""});
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (uploading || busy) return;
    setBusy(true);
    try {
      const source =
        b.source_type === "drive"
          ? {
              drive_id: parseDriveReference(drive).id,
              resource_key: parseDriveReference(drive).resourceKey,
              file_path: null,
              file_name: null,
              file_size: null,
              ...(b.file_provider !== undefined ? { file_provider: "supabase" as const } : {}),
            }
          : { drive_id: null, resource_key: null };
      if (source.drive_id) {
        const duplicate = books.find(book => book.id !== b.id && book.drive_id === source.drive_id);
        if (duplicate) { notice(duplicateDriveMessage(duplicate.title)); return; }
      }
      if (b.source_type === "upload" && !b.file_path)
        throw Error(t("admin.fileRequired"));
      await repository!.saveBook({
        ...b,
        ...source,
        title: b.title.trim(),
        authors: authors
          .split(";")
          .map((x) => x.trim())
          .filter(Boolean),
        translators: translators
          .split(";")
          .map((x) => x.trim())
          .filter(Boolean),
      });
      const readers = new ReaderRepository(repository!.client);
      if (prepared && !removeQuick)
        await readers.publish(
          b.id,
          b.source_type === "upload" ? b.file_path : null,
          prepared.revision,
          prepared.book,
          prepared.format,
          "",
          prepared.name,
        );
      else if (removeQuick) await readers.remove(b.id);
      await reload();
      notice(t("admin.bookSaved"));
      nav("/admin");
    } catch (e) {
      const dbError = e as { code?: string; message?: string } | null;
      if (dbError?.code === "23505" && dbError.message?.includes("books_drive_id_key")) {
        notice(duplicateDriveMessage());
      } else {
        notice(locale === "pt" && e instanceof Error ? e.message : t("admin.saveFailed"));
      }
    } finally {
      setBusy(false);
    }
  }
  async function removeBook() {
    if (!repository || id === "novo" || busy || uploading) return;
    if (!confirm(t("admin.deleteBookConfirm"))) return;
    setBusy(true);
    try {
      const warning = await repository.deleteBook(b.id);
      await reload();
      notice(warning || t("admin.bookDeleted"));
      nav("/admin");
    } catch (e) {
      notice(locale === "pt" && e instanceof Error ? e.message : t("admin.bookDeleteFailed"));
    } finally {
      setBusy(false);
    }
  }
  async function migrateOriginal() {
    if (!repository || !saved || busy || uploading || !r2Enabled) return;
    if (!confirm(t("admin.copyConfirm"))) return;
    setUploading(true);
    setProcessing(t("admin.copying"));
    try {
      await repository.migrateBookToR2(saved.id);
      setB(current => ({ ...current, file_provider: "r2" }));
      await reload();
      notice(t("admin.copied"));
    } catch (e) {
      notice(locale === "pt" && e instanceof Error ? e.message : t("admin.copyFailed"));
    } finally {
      setProcessing("");
      setUploading(false);
    }
  }
  async function original(file?: File) {
    if (!file || uploading || busy) return;
    setUploading(true);
    try {
      const format = bookFormat(file.name);
      if (format === "pdf" && new TextDecoder().decode(await file.slice(0,5).arrayBuffer()) !== "%PDF-")
        throw Error(t("admin.invalidPdf"));
      setProcessing(t("admin.uploading"));
      const uploaded = await repository!.uploadBook(file, b.id, format, r2Enabled ? "r2" : "supabase");
      setB(x => ({
        ...x, ...uploaded,
        file_provider: "file_provider" in uploaded ? uploaded.file_provider : x.file_provider !== undefined ? "supabase" : undefined,
        source_type: "upload", title: x.title || file.name.replace(/\.[^.]+$/, ""),
      }));
      setProcessing(t("admin.originalOnlyReady"));
    } catch (e) {
      const message = e instanceof Error ? localizeEditorMessage(locale, e.message, "admin.uploadFailed") : t("admin.uploadFailed");
      setProcessing(message);
      notice(message);
    } finally { setUploading(false); }
  }

  async function quick(file?: File) {
    if (!file || uploading || busy) return;
    setUploading(true);
    setQuickProcessing(t("admin.processing"));
    try {
      const format = bookFormat(file.name);
      if (!isQuickReaderFormat(format)) throw Error(t("admin.quickFormats"));
      const revision = crypto.randomUUID();
      const result = await parseBook(file,
        async () => { throw Error(t("admin.quickFormats")); },
        value => setQuickProcessing(localizeEditorMessage(locale, value)));
      if (!result.chapters.length || result.chapters.length > 2000 ||
          result.chapters.some(chapter => new TextEncoder().encode(chapter.html).length > 2000000))
        throw Error(t("admin.quickTooLarge"));
      setPrepared({ book: result, revision, format, name: file.name });
      setRemoveQuick(false);
      setQuickProcessing(t("admin.chaptersReady", { count: result.chapters.length }));
    } catch (e) {
      const message = e instanceof Error ? localizeEditorMessage(locale, e.message, "admin.prepareFailed") : t("admin.prepareFailed");
      setQuickProcessing(message);
      notice(message);
    } finally { setUploading(false); }
  }
  async function cover(file?: File) {
    if (!file || uploading) return;
    setUploading(true);
    try {
      set("cover_url", await repository!.uploadImage(file));
      notice(t("admin.coverUploaded"));
    } catch (e) {
      notice(e instanceof Error ? localizeEditorMessage(locale, e.message, "admin.coverFailed") : t("admin.coverFailed"));
    } finally {
      setUploading(false);
    }
  }
  return (
    <AdminGate>
      <Link className="back-link" to="/admin">
        <ArrowLeft size={16} />
        {t("nav.admin")}
      </Link>
      <h1>{id === "novo" ? t("admin.addBook") : t("admin.editBook")}</h1>
      <form className="editor-form" onSubmit={save}>
        <label>
          {t("admin.title")}
          <input
            value={b.title}
            onChange={(e) => set("title", e.target.value)}
            maxLength={250}
            required
          />
        </label>
        <div className="fields-two">
          <label>
            {t("admin.authors")}
            <input
              value={authors}
              onChange={(e) => setAuthors(e.target.value)}
            />
          </label>
          <label>
            {t("admin.translators")}
            <input
              value={translators}
              onChange={(e) => setTranslators(e.target.value)}
            />
          </label>
          <label>
            {t("admin.originalPublication")}
            <input
              placeholder={t("admin.dateHint")}
              value={b.published_date}
              onChange={(e) => set("published_date", e.target.value)}
            />
          </label>
          <label>
            {t("book.translationDate")}
            <input
              placeholder={t("admin.dateHint")}
              value={b.translation_date}
              onChange={(e) => set("translation_date", e.target.value)}
            />
          </label>
          <label>
            {t("book.edition")}
            <input
              value={b.edition}
              onChange={(e) => set("edition", e.target.value)}
            />
          </label>
          <label>
            {t("book.language")}
            <input
              value={b.language}
              onChange={(e) => set("language", e.target.value)}
            />
          </label>
        </div>
        <label>
          {t("admin.description")}
          <textarea
            value={b.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </label>
        <fieldset>
          <legend>{t("admin.originalFile")}</legend>
          <p>
            {t("admin.originalHint")}
          </p>
          <label>
            {t("admin.source")}
            <select
              value={b.source_type}
              disabled={uploading}
              onChange={(e) => set("source_type", e.target.value)}
            >
              <option value="upload">{t("admin.device")}</option>
              <option value="drive">{t("admin.driveLink")}</option>
            </select>
          </label>
          {b.source_type === "drive" ? (
            <label>
              {t("admin.pdfLink")}
              <input
                type="url"
                value={drive}
                onChange={(e) => setDrive(e.target.value)}
                required
                placeholder="https://drive.google.com/file/d/…/view"
              />
            </label>
          ) : (
            <label className="upload-field">
              <Upload size={18} />
              {b.file_name ? t("admin.replaceFile") : t("admin.uploadFile")}
              <LocalizedFileInput
                disabled={uploading || busy}
                accept=".pdf,.epub,.html,.htm,.md,.markdown,.txt"
                onFile={file => void original(file)}
              />
              <small>
                {t("admin.originalFormats")}
              </small>
              {b.file_name && (
                <strong>
                  {b.file_name} ·{" "}
                  {((b.file_size || 0) / 1024 / 1024).toFixed(1)} MB
                </strong>
              )}
            </label>
          )}
          {role === "owner" && b.source_type === "upload" && r2Enabled && saved?.source_type === "upload" && saved.file_provider === "supabase" && saved.file_path === b.file_path && b.file_provider !== "r2" && (
            <button type="button" className="button secondary" disabled={busy || uploading} onClick={() => void migrateOriginal()}>
              <Upload size={17}/> {t("admin.copyOriginal")}
            </button>
          )}
          {processing && <p role="status">{processing}</p>}
        </fieldset>
        <fieldset>
          <legend>{t("admin.quickFile")}</legend>
          <p>{t("admin.quickHint")}</p>
          <label className="upload-field">
            <Upload size={18}/>
            {prepared || (existingQuick && !removeQuick) ? t("admin.replaceFile") : t("admin.uploadFile")}
            <LocalizedFileInput accept=".md,.markdown,.txt" disabled={uploading || busy} onFile={file => void quick(file)}/>
            <small>{t("admin.quickFormats")}</small>
            {!removeQuick && (prepared || existingQuick) && <strong>{prepared?.name || existingQuick?.metadata?.sourceName || t("admin.quickExisting")} · {(prepared?.format || existingQuick?.format) === "markdown" ? "MD" : "TXT"}</strong>}
          </label>
          {!removeQuick && (prepared || existingQuick) && <button type="button" className="button secondary" disabled={uploading || busy} onClick={() => {
            setPrepared(null); setRemoveQuick(true); setQuickProcessing(t("admin.quickRemovePending"));
          }}><Trash2 size={16}/>{t("admin.quickRemove")}</button>}
          {removeQuick && <button type="button" className="button secondary" disabled={uploading || busy} onClick={() => { setRemoveQuick(false); setQuickProcessing(""); }}>{t("common.back")}</button>}
          {quickProcessing && <p role="status">{quickProcessing}</p>}
        </fieldset>
        <label className="upload-field">
          <Upload size={18} />
          {t("admin.cover")}
          <LocalizedFileInput
            accept="image/png,image/jpeg,image/webp"
            disabled={uploading || busy}
            onFile={file => void cover(file)}
          />
          {b.cover_url && (
            <img
              className="cover-preview"
              src={b.cover_url}
              alt={t("admin.selectedCover")}
            />
          )}
        </label>
        <TopicFields
          topics={b.topics}
          schools={b.schools}
          onTopics={(v) => set("topics", v)}
          onSchools={(v) => set("schools", v)}
        />
        <label>
          {t("admin.visibility")}
          <select
            value={b.status}
            onChange={(e) => set("status", e.target.value)}
          >
            <option value="draft">{t("admin.draftOnly")}</option>
            <option value="published">{t("admin.publicBook")}</option>
          </select>
        </label>
        <div className="editor-save-actions">
          <button className="button primary" disabled={busy || uploading}>
            <Save size={17} />
            {busy ? t("admin.processing") : t("admin.saveRecord")}
          </button>
          {id !== "novo" && <button type="button" className="button editorial-delete" disabled={busy || uploading} onClick={() => void removeBook()}>
            <Trash2 size={17} /> {t("admin.deleteBook")}
          </button>}
        </div>
      </form>
    </AdminGate>
  );
}
const starter =
  '<h2>Um novo olhar sobre a personalidade</h2><p>Comece a escrever aqui. Selecione um trecho para aplicar <strong>negrito</strong>, <em>itálico</em> ou mudar o alinhamento.</p><p style="text-align:center">Uma ideia também pode ocupar o centro.</p><p style="text-align:justify">Use o botão de imagem para inserir uma foto entre os parágrafos. Você também pode colar imagens diretamente no editor.</p>';
export function PublicationEditor({ demo = false }: { demo?: boolean }) {
  const { t } = useLocale();
  const { loading } = useLibrary();
  const { id } = useParams();
  const { item, pending, failed, retry } = usePublication(demo || id === "novo" ? undefined : id);
  if (loading || pending) return <p>{t("admin.loadingText")}</p>;
  if (failed) return <button onClick={retry}>{t("admin.retryText")}</button>;
  if (!demo && id !== "novo" && !item)
    return <p>{t("admin.missingPublication")}</p>;
  return <PublicationEditorForm key={id || "demo"} demo={demo} initial={item} />;
}
function PublicationEditorForm({ demo = false, initial }: { demo?: boolean; initial?: Publication }) {
  const { id } = useParams();
  const { t, locale } = useLocale();
  const { reload, notice } = useLibrary();
  const nav = useNavigate();
  const [p, setP] = useState<Publication>(
    () =>
      initial || {
        id: crypto.randomUUID(),
        title: demo ? t("admin.writingSpace") : "",
        kind: "article",
        summary: "",
        html: demo ? (locale === "pt" ? starter : "<h2>" + t("admin.demoTitle") + "</h2><p>" + t("admin.demoBody") + "</p>") : "<p></p>",
        topics: [],
        schools: [],
        author_name: "",
        published_at: null,
        status: "draft",
        source_url: null,
      },
  );
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const set = (key: keyof Publication, value: any) =>
    setP((x) => ({ ...x, [key]: value }));
  async function upload(file: File) {
    if (repository && !demo) return repository.uploadImage(file);
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    )
      throw Error(t("admin.imageLimit"));
    return new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(Error(t("admin.imageReadFailed")));
      r.readAsDataURL(file);
    });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const data = {
        ...p,
        html: sanitizeHtml(p.html),
        published_at:
          p.status === "published"
            ? p.published_at || new Date().toISOString()
            : null,
      };
      if (demo) {
        const blob = new Blob([data.html], { type: "text/html" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "rascunho.html";
        a.click();
        URL.revokeObjectURL(a.href);
        notice(t("admin.exported"));
      } else {
        await repository!.savePublication(data);
        await reload();
        notice(t("admin.publicationSaved"));
        nav("/admin");
      }
    } catch (e) {
      notice(locale === "pt" && e instanceof Error ? e.message : t("admin.saveFailed"));
    } finally {
      setBusy(false);
    }
  }
  async function removePublication() {
    if (!repository || demo || !initial || busy || imageUploading) return;
    if (!confirm(t("admin.deletePublicationConfirm"))) return;
    setBusy(true);
    try {
      await repository.deletePublication(initial.id);
      await reload();
      notice(t("admin.publicationDeleted"));
      nav("/admin");
    } catch (e) {
      notice(locale === "pt" && e instanceof Error ? e.message : t("admin.publicationDeleteFailed"));
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      <Link className="back-link" to={demo ? "/artigos" : "/admin"}>
        <ArrowLeft size={16} />
        {demo ? t("admin.backArticles") : t("nav.admin")}
      </Link>
      <div className="editor-heading">
        <div>
          <div className="eyebrow">
            {demo ? t("admin.try") : t("admin.editorial")}
          </div>
          <h1>
            {demo
              ? t("admin.ideas")
              : id === "novo"
                ? t("admin.newPublication")
                : t("admin.editPublication")}
          </h1>
        </div>
        <button className="button secondary" onClick={() => setView(!view)}>
          {view ? t("admin.backEditing") : t("admin.preview")}
        </button>
      </div>
      {demo && (
        <p className="inline-note">
          {t("admin.demoHint")}
        </p>
      )}
      <form className="editor-form" onSubmit={save}>
        <label>
          {t("admin.title")}
          <input
            value={p.title}
            maxLength={250}
            required
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
        <div className="fields-two">
          <label>
            {t("admin.kind")}
            <select
              value={p.kind}
              onChange={(e) => set("kind", e.target.value)}
            >
              <option value="article">{t("admin.article")}</option>
              <option value="base_text">{t("admin.reading")}</option>
              <option value="post">{t("admin.post")}</option>
            </select>
          </label>
          <label>
            {t("admin.author")}
            <input
              value={p.author_name}
              onChange={(e) => set("author_name", e.target.value)}
            />
          </label>
        </div>
        <label>
          {t("admin.summary")}
          <textarea
            value={p.summary}
            onChange={(e) => set("summary", e.target.value)}
          />
        </label>
        {view ? (
          <div
            className="rich-content preview-document"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(p.html) }}
          />
        ) : (
          <RichEditor
            value={p.html}
            onChange={(v) => set("html", v)}
            upload={upload}
            onBusyChange={setImageUploading}
          />
        )}
        <TopicFields
          topics={p.topics}
          schools={p.schools}
          onTopics={(v) => set("topics", v)}
          onSchools={(v) => set("schools", v)}
        />
        <label>
          {t("admin.originalSource")}
          <input
            type="url"
            value={p.source_url || ""}
            onChange={(e) => set("source_url", e.target.value || null)}
          />
        </label>
        {!demo && (
          <label>
            {t("admin.visibility")}
            <select
              value={p.status}
              onChange={(e) => set("status", e.target.value)}
            >
              <option value="draft">{t("admin.draftOnly")}</option>
              <option value="published">
                {t("admin.publicPublication")}
              </option>
            </select>
          </label>
        )}
        <div className="editor-save-actions">
          <button className="button primary" disabled={busy || imageUploading}>
            <Save size={17} />
            {busy ? t("admin.processing") : demo ? t("admin.exportDraft") : t("admin.savePublication")}
          </button>
          {!demo && initial && <button type="button" className="button editorial-delete" disabled={busy || imageUploading} onClick={() => void removePublication()}>
            <Trash2 size={17} /> {initial.kind === "base_text" ? t("admin.deleteReading") : initial.kind === "article" ? t("admin.deleteArticle") : t("admin.deletePublication")}
          </button>}
        </div>
      </form>
    </>
  );
  return demo ? content : <AdminGate>{content}</AdminGate>;
}

