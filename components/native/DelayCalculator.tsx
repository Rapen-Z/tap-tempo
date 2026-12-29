"use client";

// The delay-time calculator: one BPM in, the whole delay table out — whole
// note through 1/64, each in normal, dotted and triplet form, milliseconds
// plus the matching modulation Hz, every value click-to-copy (pressed
// feedback in place). The input is the spec's data-tool-input="dbpm" and
// follows this site's tapped BPM when a page carries both tools.
//
// This module also ships the standalone /bpm-to-ms-delay-calculator/ page
// (DelayCalculatorPage, registered in ./registry): the same tool with the
// results table stacked below the input under the site's standard page
// chrome, with the approved sections from
// content/bpm-to-ms-delay-calculator.json rendered beneath it.

import { useEffect, useMemo, useState } from "react";
import { formatMessage, uiStringsFor } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import { siteConfig as config } from "../../lib/site-config";
import type { PageContent } from "../../lib/content";
import pageContentJson from "../../content/bpm-to-ms-delay-calculator.json";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import PageBody, { InlineText } from "./PageBody";

function formatMs(v: number): string {
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(Math.round(v * 10) / 10);
}

function formatHz(v: number): string {
  if (v >= 10) return String(Math.round(v * 10) / 10);
  if (v >= 1) return String(Math.round(v * 100) / 100);
  return String(Math.round(v * 1000) / 1000);
}

export type DelayCalculatorProps = {
  t: UiStrings;
  /** A tapped BPM carried over from the page's tap tool (optional). */
  bpm?: number | null;
  /** Stack the results table below the input (standalone tool page) instead of beside it. */
  resultsBelow?: boolean;
  /** Anchor id of the tool section; defaults to the long-standing #delay-times. */
  sectionId?: string;
};

type Row = { label: string; normal: number; dotted: number; triplet: number; hz: number };

export default function DelayCalculator({ t, bpm, resultsBelow = false, sectionId = "delay-times" }: DelayCalculatorProps) {
  const [value, setValue] = useState("120");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [live, setLive] = useState("");

  // Deep link: /bpm-to-ms-delay-calculator/?bpm=96 pre-fills the field once,
  // on mount only — and only when the param parses to a usable tempo. A
  // missing, empty or non-numeric ?bpm= leaves the 120 default untouched, so
  // an unknown tempo can never be dressed up as a derived delay time.
  // (Read from window.location, not useSearchParams: safe under
  // output: "export" with no Suspense boundary required.)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("bpm");
    if (raw === null) return;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) setValue(String(n));
  }, []);

  useEffect(() => {
    if (typeof bpm === "number" && bpm > 0) setValue(String(bpm));
  }, [bpm]);

  // The page's bpm bus: a tap pad on the same page publishes its settled
  // reading and the table follows it.
  useEffect(() => {
    const onBpm = (e: Event) => {
      const detail = (e as CustomEvent<number | null>).detail;
      if (typeof detail === "number" && detail > 0) setValue(String(detail));
    };
    window.addEventListener("taptempo:bpm", onBpm);
    return () => window.removeEventListener("taptempo:bpm", onBpm);
  }, []);

  const parsed = Number(value);
  const valid = Number.isFinite(parsed) && parsed > 0;

  const rows = useMemo<Row[]>(() => {
    if (!valid) return [];
    const beatMs = 60000 / parsed;
    return [
      { label: t.delayWhole, beats: 4 },
      { label: t.delayHalf, beats: 2 },
      { label: t.delayQuarter, beats: 1 },
      { label: t.delayEighth, beats: 0.5 },
      { label: t.delaySixteenth, beats: 0.25 },
      { label: t.delayThirtySecond, beats: 0.125 },
      { label: t.delaySixtyFourth, beats: 0.0625 },
    ].map((row) => {
      const normal = row.beats * beatMs;
      return {
        label: row.label,
        normal,
        dotted: normal * 1.5,
        triplet: (normal * 2) / 3,
        hz: 1000 / normal,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, valid, t]);

  const copyCell = (key: string, text: string) => {
    const finish = (ok: boolean) => {
      if (!ok) {
        setLive(t.copyFail);
        setCopiedKey(null);
        return;
      }
      setCopiedKey(key);
      setLive(`${t.copied}: ${text}`);
      window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => finish(true),
        () => finish(false),
      );
    } else {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        finish(ok);
      } catch {
        finish(false);
      }
    }
  };

  const inputBlock = (
    <div className="ss-prose">
      <h2>{t.delayTitle}</h2>
      <p>{t.delayHint}</p>
      {resultsBelow ? (
        <p className="ss-note-dim">
          Formula: delay time (ms) = 60000 ÷ BPM for one quarter note — dotted ×1.5, triplet ×2÷3. Checked: 60000 ÷ 120 = 500 ms.
        </p>
      ) : null}
      <label className="ss-field ss-field-inline">
        <span className="ss-field-label">{t.dbpmLabel}</span>
        <input
          id="delay-bpm"
          data-tool-input="dbpm"
          type="number"
          inputMode="decimal"
          min={1}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={valid ? undefined : "true"}
        />
      </label>
      {!valid ? <p className="ss-note-error">{t.delayInvalid}</p> : null}
    </div>
  );

  const tableBlock = (
    <div className="ss-aside">
      <table className="ss-table" data-tool-output aria-label={t.delayTitle}>
        <thead>
          <tr>
            <th scope="col">{t.delayHeadNote}</th>
            <th scope="col">{t.delayHeadNormal}</th>
            <th scope="col">{t.delayHeadDotted}</th>
            <th scope="col">{t.delayHeadTriplet}</th>
            <th scope="col">{t.delayHeadHz}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {(
                [
                  ["normal", row.normal, formatMs(row.normal)],
                  ["dotted", row.dotted, formatMs(row.dotted)],
                  ["triplet", row.triplet, formatMs(row.triplet)],
                  ["hz", row.hz, formatHz(row.hz)],
                ] as const
              ).map(([col, , text], j) => {
                const key = `${i}-${col}`;
                return (
                  <td key={col}>
                    <button
                      type="button"
                      className="ss-cell"
                      data-copy={col}
                      data-copied={copiedKey === key ? "true" : undefined}
                      onClick={() => copyCell(key, text)}
                      aria-label={`${row.label} ${col}: ${text}`}
                    >
                      {copiedKey === key ? t.copied : text}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ss-sr" aria-live="polite">
        {live}
      </p>
    </div>
  );

  return (
    <section
      className="ss-section ss-container"
      id={sectionId}
      data-capability="delay-calculator"
      data-operation="delay-calculator"
      data-state={valid ? "result" : "empty"}
      aria-label={t.delayTitle}
    >
      {resultsBelow ? (
        <>
          {inputBlock}
          {tableBlock}
        </>
      ) : (
        <div className="ss-cols">
          {inputBlock}
          {tableBlock}
        </div>
      )}
    </section>
  );
}

// /bpm-to-ms-delay-calculator/ — the standalone delay-time tool page: hero
// with the approved h1 and lede, the calculator with its results stacked
// below the input (anchored #tool for the page's CTAs), then the approved
// sections and FAQ from content/bpm-to-ms-delay-calculator.json — same
// chrome and type as the other tool pages, with sibling links to the BPM
// counter, metronome and the /bpm-reference/ hub carried by the content.
export function DelayCalculatorPage() {
  const t = uiStringsFor(config.language);
  const content = pageContentJson as PageContent;
  return (
    <>
      <SiteHeader config={config} path="/bpm-to-ms-delay-calculator/" />
      <main id="main">
        <section className="ss-hero ss-hero-sub ss-container">
          <h1>{content.h1}</h1>
          <p className="ss-hero-lede"><InlineText text={content.heroText} /></p>
          {content.dateModified ? (
            <p className="ss-note-dim">
              {t.lastUpdated}{" "}
              <time dateTime={content.dateModified}>{content.dateModified}</time>
            </p>
          ) : null}
        </section>
        <DelayCalculator t={t} resultsBelow sectionId="tool" />
        <PageBody content={content} t={t} toolAnchor="tool" />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
