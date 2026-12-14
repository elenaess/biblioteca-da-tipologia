import { useEffect, useRef, useState } from "react";
import { extendCoverEdges } from "../cover-extension";
import { cachedCoverSource } from "../cover-cache";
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
  useEffect(() => { setFailed(false); setSkipCached(false); }, [book.id, book.cover_url]);
  const cached = skipCached ? null : cachedCoverSource(book);
  const { locale, t } = useLocale();
  const language = resolveBookLanguage(book.language || "");
  const label = book.language?.trim() ? bookLanguageLabel(book.language, locale) : t("common.notProvidedMasc");
  const tone = tones[book.title.charCodeAt(0) % tones.length];
  const hasImage = Boolean(book.cover_url && !failed);
  const source = cached || book.cover_url;
  function paintExtension() {
    const image = imageRef.current;
    const canvas = extensionRef.current;
    if (image && canvas && image.complete && image.naturalWidth > 0) extendCoverEdges(canvas, image);
  }
  useEffect(() => {
    const canvas = extensionRef.current;
    if (!canvas) return;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    paintExtension();
  }, [source, hasImage]);
  return (
    <div className="book-cover-with-language">
    <div
      className={"book-cover" + (small ? " small" : "") + (hasImage ? " has-image" : "")}
      style={hasImage ? undefined : { backgroundColor: tone }}
    >
      {book.cover_url && !failed ? (
        <>
          <canvas ref={extensionRef} className="book-cover-extension" width={240} height={360} aria-hidden="true" />
          <img
            ref={imageRef}
            src={source || undefined}
            alt={t("admin.coverAlt", { title: book.title })}
            loading="eager"
            decoding="async"
            onLoad={paintExtension}
            onError={() => cached ? setSkipCached(true) : setFailed(true)}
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
