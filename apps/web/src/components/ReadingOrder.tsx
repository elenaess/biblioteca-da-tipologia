import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { TOPICS, topicLabelLocalized, type Book } from "../../../../packages/domain/src";
import { getReadingOrder, type ReadingStep } from "../../../../packages/domain/src/reading-order";
import { useLibrary } from "../context";
import { useLocale } from "../i18n/LocaleContext";
import BookCover from "./BookCover";

const copy = {
  pt: { title: "Ordem de leitura", intro: "Livros sugeridos na sequência recomendada, com prioridade para o seu idioma.", previous: "Livros anteriores", next: "Próximos livros" },
  en: { title: "Reading order", intro: "Suggested books in the recommended sequence, prioritizing your language.", previous: "Previous books", next: "Next books" },
  es: { title: "Orden de lectura", intro: "Libros sugeridos en la secuencia recomendada, priorizando tu idioma.", previous: "Libros anteriores", next: "Siguientes libros" },
};

type Labels = (typeof copy)[keyof typeof copy];

function ReadingRail({ steps, heading, label, labels }: {
  steps: ReadingStep<Book>[];
  heading?: string;
  label: string;
  labels: Labels;
}) {
  const rail = useRef<HTMLOListElement>(null);
  const railId = useId();
  const [edges, setEdges] = useState({ previous: false, next: false });

  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const sync = () => {
      const previous = el.scrollLeft > 2;
      const next = el.scrollLeft < el.scrollWidth - el.clientWidth - 2;
      setEdges(old => old.previous === previous && old.next === next ? old : { previous, next });
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(el);
    window.addEventListener("resize", sync);
    return () => {
      el.removeEventListener("scroll", sync);
      observer?.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [steps]);

  function move(direction: -1 | 1) {
    const el = rail.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const stride = first.offsetWidth + gap;
    if (!stride) return;
    const count = Math.max(1, Math.floor((el.clientWidth + gap) / stride));
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * count * stride, behavior: reduceMotion ? "auto" : "smooth" });
  }

  return (
    <div className="reading-order-group">
      {heading && <h3>{heading}</h3>}
      <ol ref={rail} id={railId} className="reading-order-rail" aria-label={label}>
        {steps.map(({ position, book }) => (
          <li key={book.id} value={position}>
            <Link className="book-card" to={"/livro/" + book.id}>
              <span className="reading-order-number">{String(position).padStart(2, "0")}</span>
              <BookCover book={book}/>
              <span className="reading-order-title" title={book.title} data-no-i18n>{book.title}</span>
            </Link>
          </li>
        ))}
      </ol>
      {(edges.previous || edges.next) && (
        <div className="reading-order-controls">
          <button type="button" aria-label={labels.previous} aria-controls={railId} title={labels.previous} disabled={!edges.previous} onClick={() => move(-1)}>
            <ChevronLeft size={19} aria-hidden="true"/>
          </button>
          <button type="button" aria-label={labels.next} aria-controls={railId} title={labels.next} disabled={!edges.next} onClick={() => move(1)}>
            <ChevronRight size={19} aria-hidden="true"/>
          </button>
        </div>
      )}
    </div>
  );
}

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
        <ReadingRail
          key={group.id}
          steps={group.steps}
          heading={topic ? undefined : topicLabelLocalized(group.id, locale)}
          label={labels.title + " — " + topicLabelLocalized(group.id, locale)}
          labels={labels}
        />
      ))}
    </section>
  );
}
