// The approved copy, rendered: sections in content order (prose, items,
// steps, tables, the FAQ), then the closing band with the page's own CTA
// links. Approved copy is never paraphrased here — sections and FAQ come
// straight from content/<page>.json, links and all.

import type { ReactNode } from "react";
import type { PageContent } from "../../lib/content";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

type Section = PageContent["sections"][number];
type FaqEntry = NonNullable<PageContent["faq"]>[number];
type Cta = NonNullable<PageContent["ctas"]>[number];

/** Renders **bold** and [label](href) in approved copy; external links open in a new tab. */
export function InlineText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let key = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      const href = m[2];
      const external = /^https?:\/\//i.test(href);
      parts.push(
        external ? (
          <a key={key++} href={href} target="_blank" rel="noopener noreferrer">
            {m[1]}
          </a>
        ) : (
          <a key={key++} href={href}>
            {m[1]}
          </a>
        ),
      );
    } else if (m[3] !== undefined) {
      parts.push(<strong key={key++}>{m[3]}</strong>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function FaqList({ items, t }: { items: readonly FaqEntry[]; t: UiStrings }) {
  return (
    <div className="ss-faq">
      {/* open by default: every approved answer is visible text on load (and
          machine-readable); the visitor can still collapse any item */}
      {items.map((item) => (
        <details key={item.question} className="ss-faq-item" open>
          <summary>{item.question}</summary>
          <div className="ss-faq-answer">
            <InlineText text={item.answer} />
          </div>
        </details>
      ))}
      <span className="ss-sr">{t.faqTitle}</span>
    </div>
  );
}

function TableBlock({ table, t }: { table: NonNullable<Section["table"]>; t: UiStrings }) {
  const source = table.rows.find((row) => row.sourceUrl)?.sourceUrl;
  return (
    <figure className="ss-table-fig">
      <div className="ss-table-wrap">
        <table className="ss-table">
          <thead>
            <tr>
              {table.columns.map((col, i) => (
                <th key={i} scope="col">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.cells.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={j}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt || source ? (
        <figcaption className="ss-table-note">
          {table.lastCheckedAt ? (
            <>
              {formatMessage(t.tableChecked, { date: table.lastCheckedAt })}{" "}
              <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
            </>
          ) : null}
          {source ? (
            <>
              {" · "}
              <a href={source} target="_blank" rel="noopener noreferrer">
                {t.tableSource}
              </a>
            </>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

export function Closing({
  title,
  ctas,
  toolAnchor,
}: {
  title: string;
  ctas: readonly Cta[];
  toolAnchor?: string;
}) {
  const actions = ctas
    .filter((cta) => cta.action !== "checkout")
    .map((cta, i) => (
      <a key={i} className={cta.primary ? "ss-primary" : "ss-quiet"} href={cta.href ?? "#" + (toolAnchor ?? "")}>
        {cta.label}
      </a>
    ));
  if (actions.length === 0 && !toolAnchor) return null;
  return (
    <section className="ss-closing" aria-label={title}>
      <div className="ss-closing-inner">
        <h2>{title}</h2>
        <div className="ss-closing-action">
          {actions.length > 0 ? (
            actions
          ) : (
            <a className="ss-quiet" href={`#${toolAnchor}`}>
              {title}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

function faqItems(section: Section, content: PageContent): readonly FaqEntry[] {
  if (content.faq && content.faq.length > 0) return content.faq;
  const items = section.items ?? [];
  return items.map((item) => ({ question: item.title, answer: item.body }));
}

export default function PageBody({
  content,
  t,
  toolAnchor,
  media,
  sectionAnchors,
  closing = true,
}: {
  content: PageContent;
  t: UiStrings;
  toolAnchor?: string;
  /** Code-drawn diagrams or artwork per section id, rendered after the section's items. */
  media?: Readonly<Record<string, ReactNode>>;
  /** Extra in-page anchor ids rendered at the top of the matching section. */
  sectionAnchors?: Readonly<Record<string, readonly string[]>>;
  /** Render the closing band; off when a page splits its sections across calls. */
  closing?: boolean;
}) {
  return (
    <>
      {content.sections.map((section) => {
        // A section may carry both steps (the ordered how-to) and items (the
        // notes under it): approved copy renders both, never one instead of the other.
        const items = [...(section.steps ?? []), ...(section.items ?? [])];
        if (section.id === "faq") {
          return (
            <section className="ss-section ss-container" id="faq" key={section.id}>
              <h2>{section.title || t.faqTitle}</h2>
              {section.body ? <p className="ss-section-lede"><InlineText text={section.body} /></p> : null}
              <FaqList items={faqItems(section, content)} t={t} />
            </section>
          );
        }
        return (
          <section className="ss-section ss-container" id={section.id} key={section.id}>
            {(sectionAnchors?.[section.id] ?? []).map((anchor) => (
              <span key={anchor} id={anchor} aria-hidden="true" />
            ))}
            <h2>{section.title}</h2>
            {section.body ? (
              <div className="ss-prose">
                <InlineText text={section.body} />
              </div>
            ) : null}
            {items.length > 0 ? (
              <ul className="ss-items">
                {items.map((item, i) => (
                  <li className="ss-item" key={i}>
                    <h3>{item.title}</h3>
                    <InlineText text={item.body} />
                  </li>
                ))}
              </ul>
            ) : null}
            {media?.[section.id] ? <figure className="ss-media">{media[section.id]}</figure> : null}
            {section.table ? <TableBlock table={section.table} t={t} /> : null}
          </section>
        );
      })}
      {closing ? (
        <Closing title={t.closingTitle} ctas={content.ctas ?? []} toolAnchor={toolAnchor} />
      ) : null}
    </>
  );
}
