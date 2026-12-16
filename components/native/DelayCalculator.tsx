"use client";

// The delay-time calculator: one BPM in, the whole delay table out — whole
// note through 1/64, each in normal, dotted and triplet form, milliseconds
// plus the matching modulation Hz, every value click-to-copy (pressed
// feedback in place). The input is the spec's data-tool-input="dbpm" and
// follows this site's tapped BPM when a page carries both tools.

import { useEffect, useMemo, useState } from "react";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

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
};

type Row = { label: string; normal: number; dotted: number; triplet: number; hz: number };

export default function DelayCalculator({ t, bpm }: DelayCalculatorProps) {
  const [value, setValue] = useState("120");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [live, setLive] = useState("");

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

  return (
    <section
      className="ss-section ss-container"
      id="delay-times"
      data-capability="delay-calculator"
      data-operation="delay-calculator"
      data-state={valid ? "result" : "empty"}
      aria-label={t.delayTitle}
    >
      <div className="ss-cols">
        <div className="ss-prose">
          <h2>{t.delayTitle}</h2>
          <p>{t.delayHint}</p>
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
      </div>
    </section>
  );
}
