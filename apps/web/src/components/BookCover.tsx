import { useEffect, useState } from "react";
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
  const [failed, setFailed] = useState(false);
  const [skipCached, setSkipCached] = useState(false);
  useEffect(() => { setFailed(false); setSkipCached(false); }, [book.id, book.cover_url]);
  const cached = skipCached ? null : cachedCoverSource(book);
  const { locale, t } = useLocale();
  const language = resolveBookLanguage(book.language || "");
  const label = book.language?.trim() ? bookLanguageLabel(book.language, locale) : t("common.notProvidedMasc");
  const tone = tones[book.title.charCodeAt(0) % tones.length];
  const hasImage = Boolean(book.cover_url && !failed);
  return (
    <div className="book-cover-with-language">
    <div
      className={"book-cover" + (small ? " small" : "") + (hasImage ? " has-image" : "")}
      style={hasImage ? undefined : { backgroundColor: tone }}
    >
      {book.cover_url && !failed ? (
        <img
          src={cached || book.cover_url}
          alt={t("admin.coverAlt", { title: book.title })}
          loading="eager"
          decoding="async"
          onError={() => cached ? setSkipCached(true) : setFailed(true)}
        />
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
