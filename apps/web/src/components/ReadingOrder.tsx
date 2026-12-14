import { useMemo } from "react";
import { Link } from "react-router-dom";
import { TOPICS, topicLabelLocalized } from "../../../../packages/domain/src";
import { getReadingOrder } from "../../../../packages/domain/src/reading-order";
import { useLibrary } from "../context";
import { useLocale } from "../i18n/LocaleContext";
import BookCover from "./BookCover";

const copy = {
  pt: { title: "Ordem de leitura", intro: "Livros sugeridos na sequência recomendada, com prioridade para o seu idioma." },
  en: { title: "Reading order", intro: "Suggested books in the recommended sequence, prioritizing your language." },
  es: { title: "Orden de lectura", intro: "Libros sugeridos en la secuencia recomendada, priorizando tu idioma." },
};

export default function ReadingOrder({ topic }: { topic: string }) {
  const { books, loading, error } = useLibrary();
  const { locale } = useLocale();
  const labels = copy[locale];
  const groups = useMemo(() => (topic ? [topic] : TOPICS.map(item => item.id))
    .map(id => ({ id, steps: getReadingOrder(books, id, locale) }))
    .filter(group => group.steps.length > 0), [books, topic, locale]);
  if (loading || error || !groups.length) return null;
  return (
    <section className="reading-order" aria-labelledby="reading-order-title">
      <h2 id="reading-order-title">{labels.title}</h2>
      <p>{labels.intro}</p>
      {groups.map(group => (
        <div className="reading-order-group" key={group.id}>
          {!topic && <h3>{topicLabelLocalized(group.id, locale)}</h3>}
          <ol className="reading-order-rail" aria-label={labels.title + " — " + topicLabelLocalized(group.id, locale)}>
            {group.steps.map(({ position, book }) => (
              <li key={book.id} value={position}>
                <Link className="book-card" to={"/livro/" + book.id}>
                  <span className="reading-order-number">{String(position).padStart(2, "0")}</span>
                  <BookCover book={book}/>
                  <span className="reading-order-title" data-no-i18n>{book.title}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}
