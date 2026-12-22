import { useEffect, useRef, useState } from "react";
import { extendCoverEdges, type CoverPlacement } from "../cover-extension";
import { cachedCoverSource, cachedAdjustedCoverSource, persistLoadedCover } from "../cover-cache";
import type { Book } from "../../../../packages/domain/src";
import { useLocale } from "../i18n/LocaleContext";
import { topicLabelLocalized, resolveBookLanguage, bookLanguageLabel } from "../../../../packages/domain/src";
const tones = [
  "#78513e",
  "#566049",
  "#9b6749",
  "#454b3b",
  "#875041",
  "#75674e",
];
export default function BookCover({
  book,
  small = false,
}: {
  book: Book;
  small?: boolean;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const extensionRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [skipCached, setSkipCached] = useState(false);
  const [skipCors, setSkipCors] = useState(false);
  const [adjustment, setAdjustment] = useState<{source: string; placement: CoverPlacement} | null>(null);
  useEffect(() => { setFailed(false); setSkipCached(false); setSkipCors(false); }, [book.id, book.cover_url]);
  const processed = skipCached ? null : cachedAdjustedCoverSource(book);
  const cached = skipCached ? null : cachedCoverSource(book);
  const { locale, t } = useLocale();
  const language = resolveBookLanguage(book.language || "");
  const label = book.language?.trim() ? bookLanguageLabel(book.language, locale) : t("common.notProvidedMasc");
  const tone = tones[book.title.charCodeAt(0) % tones.length];
  const hasImage = Boolean(book.cover_url && !failed);
  const source = processed || cached || book.cover_url;
  const [paintedSource, setPaintedSource] = useState<string | null>(null);
  // Signed storage URLs already support browser fetch for the cover cache.
  // If CORS is unavailable, retry normally and keep the full original.
  const readable = !processed && !skipCors && Boolean(source && (source.startsWith("blob:") || source.includes("/storage/v1/object/sign/editorial-images/")));
  const placement = adjustment?.source === source ? adjustment.placement : null;
  function paintExtension() {
    const image = imageRef.current;
    const canvas = extensionRef.current;
    if (image && source && image.complete && image.naturalWidth > 0) {
      if (processed || !canvas) { setPaintedSource(source); return; }
      const next = extendCoverEdges(canvas, image);
      setAdjustment(next ? {source, placement: next} : null);
      setPaintedSource(source);
      if (readable && !cached && !processed && source === book.cover_url) void persistLoadedCover(book, image);
    }
  }
  useEffect(() => {
    const canvas = extensionRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    paintExtension();
  }, [source, hasImage, readable, processed]);
  return (
    <div className="book-cover-with-language">
    <div
      className={"book-cover" + (small ? " small" : "") + (hasImage ? " has-image" : "")}
      style={hasImage ? undefined : { backgroundColor: tone }}
    >
      {book.cover_url && !failed ? (
        <>
          {!processed && <canvas ref={extensionRef} className="book-cover-extension" width={240} height={360} aria-hidden="true" />}
          <img
            ref={imageRef}
            crossOrigin={readable ? "anonymous" : undefined}
            src={source || undefined}
            className={placement ? "cover-matte-adjusted" : undefined}
            style={{...(processed ? {} : placement || {}), visibility: processed || paintedSource === source ? "visible" : "hidden"}}
            alt={t("admin.coverAlt", { title: book.title })}
            loading="lazy"
            decoding="async"
            onLoad={paintExtension}
            onError={() => readable ? setSkipCors(true) : (cached || processed) ? setSkipCached(true) : setFailed(true)}
          />
        </>
      ) : (
        <div className="type-cover">
          <span className="cover-topic">
            {book.topics.length ? topicLabelLocalized(book.topics[0], locale) : t("admin.collection")}
          </span>
          <div className="cover-rule" />
          <strong>{book.title}</strong>
          <span className="cover-author">
            {book.authors.join(" · ") || "Biblioteca da Tipologia"}
          </span>
          <span className="cover-caption">{t("admin.coverPending")}</span>
        </div>
      )}
    </div>
      <span className={"book-language-strip language-" + (language || "other")} title={t("book.language") + ": " + label}>{label}</span>
    </div>
  );
}
