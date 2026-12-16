"use client";

// Per-tap flash colors (owner request: every tap shows a different one);
// they rotate through hues that sit with the green ground and amber accent.
const TAP_COLORS = ["#f5b942", "#5fd4a8", "#62b6e8", "#f08a7a", "#b48ae0"];

// The tap tempo pad — the site's main instrument, on /, /bpm-counter/ and
// /metronome/. Taps land here (pointer, Space); a rolling median of the last
// 16 intervals turns them into a BPM that settles by the fourth tap; the play
// control plays a synthesised click at the measured tempo. On /metronome/ the
// same component runs as metronome-verify with its fields open and marked
// (data-tool-input); on the other pages they fold under the page's own label
// (fieldsLabel), so no subpage carries the homepage's "Metronome options".
//
// Markup follows the approved comp: the pad, the readout (data-bpm, the
// stability marking, Play + Reset), and the folded options below. A "Save
// tempo" control joins the readout only once a reading exists — and when the
// free library is full, the limit card renders directly under it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ClickTrack } from "./click-track";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import { add as addTempo, plan, refreshSellLive, refreshPlan, type SaveOutcome } from "../../lib/tempo-store";
import { track } from "../../lib/shipsite-events";
import { LimitCard, type PaywallOffer } from "../Paywall";

const MAX_INTERVALS = 16;
const KEEP_TAPS = 17;
const SIGS = ["4/4", "3/4", "2/4", "6/8"] as const;
const SUBS = ["1/1", "1/2", "1/3", "1/4", "1/6", "1/8"] as const;
const SIG_BEATS: Record<string, number> = { "4/4": 4, "3/4": 3, "2/4": 2, "6/8": 2 };
const SUB_DIV: Record<string, number> = { "1/1": 1, "1/2": 2, "1/3": 3, "1/4": 4, "1/6": 6, "1/8": 8 };

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function markingFor(bpm: number, t: UiStrings): string {
  if (bpm < 60) return t.markingLargo;
  if (bpm < 76) return t.markingAdagio;
  if (bpm < 108) return t.markingAndante;
  if (bpm < 120) return t.markingModerato;
  if (bpm < 156) return t.markingAllegro;
  if (bpm < 168) return t.markingVivace;
  return t.markingPresto;
}

type Ripple = { id: number; x: number; y: number };

export type TapTempoPadProps = {
  t: UiStrings;
  /** The capability id the page's tool spec names: "tap-tempo-pad", or "metronome-verify" on /metronome/. */
  capability?: string;
  /** "details" folds the meter fields into options; "open" shows them as the tool's own inputs; "split" shows the meter and tempo as the tool's own inputs and folds the subdivision behind options. */
  fieldsMode?: "details" | "open" | "split";
  /** Publishes each settled reading on the page's "taptempo:bpm" bus so a delay table on the same page follows it. */
  publishBpm?: boolean;
  /** Offers "Save tempo" once a reading exists (the home page, where the library lives). */
  showSave?: boolean;
  /** Label on the folded options — the page's own wording, not the homepage's "Metronome options". */
  fieldsLabel?: string;
};

export default function TapTempoPad({ t, capability = "tap-tempo-pad", fieldsMode = "details", publishBpm = false, showSave = false, fieldsLabel }: TapTempoPadProps) {
  const tapsRef = useRef<number[]>([]);
  const [version, setVersion] = useState(0);
  const [sig, setSig] = useState<string>("4/4");
  const [sub, setSub] = useState<string>("1/1");
  const [dbpm, setDbpm] = useState("120");
  const [playing, setPlaying] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "ok" | "fail">("idle");
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const rippleId = useRef(0);
  const tapColorRef = useRef(0);
  const padRef = useRef<HTMLButtonElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const padTimerRef = useRef<number | null>(null);
  const trackRef = useRef<ClickTrack | null>(null);
  const reducedMotion = useRef(false);
  const [saveFlash, setSaveFlash] = useState(false);
  const [saveBlocked, setSaveBlocked] = useState<SaveOutcome | null>(null);
  const [sellLive, setSellLive] = useState(false);

  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    trackRef.current = new ClickTrack();
    void refreshPlan();
    void refreshSellLive().then(setSellLive);
    return () => {
      void trackRef.current?.stop();
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (padTimerRef.current !== null) window.clearTimeout(padTimerRef.current);
      document.body.classList.remove("tap-flash");
      padRef.current?.classList.remove("pad-hit");
    };
  }, []);

  const tap = useCallback(() => {
    const now = performance.now();
    const arr = tapsRef.current;
    if (arr.length > 0 && now - arr[arr.length - 1] < 60) return;
    if (arr.length === 0) {
      // The task begins with the visitor's first tap of a run (Reset clears it
      // for the next one). The pad is instant — it never sits in a working
      // state — so the site reports the task steps itself; the kit only sees
      // them on a working transition.
      track("task_start");
    }
    arr.push(now);
    if (arr.length > KEEP_TAPS) arr.shift();
    setVersion((v) => v + 1);
    setSaveFlash(false);
    // Visible feedback per tap (owner request): one full-page accent tint
    // pulse and a brief pad hit, debounced through ref timers so a fast run
    // of taps keeps one timer. Skipped for prefers-reduced-motion.
    if (!reducedMotion.current) {
      const body = document.body;
      // Each tap takes the next color in the cycle (owner request: 每点一次变
      // 不同颜色), so the page tint, pad hit and ripple read tap by tap.
      body.style.setProperty("--tap-flash-color", TAP_COLORS[tapColorRef.current]);
      tapColorRef.current = (tapColorRef.current + 1) % TAP_COLORS.length;
      body.classList.add("tap-flash");
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => {
        body.classList.remove("tap-flash");
        flashTimerRef.current = null;
      }, 180);
    }
    const pad = padRef.current;
    if (pad) {
      pad.classList.add("pad-hit");
      if (padTimerRef.current !== null) window.clearTimeout(padTimerRef.current);
      padTimerRef.current = window.setTimeout(() => {
        pad.classList.remove("pad-hit");
        padTimerRef.current = null;
      }, 150);
    }
    if (!reducedMotion.current) {
      const id = ++rippleId.current;
      const x = 50 + (Math.random() * 24 - 12);
      const y = 50 + (Math.random() * 24 - 12);
      setRipples((rs) => [...rs.slice(-5), { id, x, y }]);
      window.setTimeout(() => setRipples((rs) => rs.filter((r) => r.id !== id)), 500);
    }
  }, []);

  // Space taps, wherever focus sits (except inside a form field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      e.preventDefault();
      tap();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap]);

  const intervals = useMemo(() => {
    const arr = tapsRef.current;
    const out: number[] = [];
    for (let i = Math.max(1, arr.length - MAX_INTERVALS); i < arr.length; i++) out.push(arr[i] - arr[i - 1]);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const med = intervals.length > 0 ? median(intervals) : NaN;
  const rawBpm = Number.isFinite(med) && med > 0 ? 60000 / med : 0;
  const shownBpm = Math.round(rawBpm);
  const hasReading = rawBpm > 0; // two or more taps
  const steady = useMemo(() => {
    if (intervals.length < 3) return false;
    const last = intervals.slice(-3);
    const m = median(last);
    if (!(m > 0)) return false;
    return (Math.max(...last) - Math.min(...last)) / m <= 0.06;
  }, [intervals]);

  // Carry the settled reading out (to a delay table, the page's hand-off)
  // and into the click's BPM field.
  const readingRef = useRef(0);
  const countedRef = useRef(false);
  useEffect(() => {
    const value = hasReading ? shownBpm : null;
    if (value !== readingRef.current) {
      readingRef.current = value ?? 0;
      if (publishBpm) window.dispatchEvent(new CustomEvent<number | null>("taptempo:bpm", { detail: value }));
      if (value !== null) setDbpm(String(value));
      if (value !== null && !countedRef.current) {
        // One truthful usage-proof event per settled reading; Reset clears it.
        countedRef.current = true;
        track("tap_reading", { bpm: value });
        // The run's answer exists: the task is done (same once-per-run guard).
        track("task_complete", { bpm: value });
      }
    }
  }, [hasReading, shownBpm, publishBpm]);

  const clickBpm = useMemo(() => {
    const parsed = Number(dbpm);
    return Number.isFinite(parsed) && parsed >= 20 && parsed <= 300 ? Math.round(parsed) : null;
  }, [dbpm]);

  const beatsPerBar = SIG_BEATS[sig] ?? 4;
  const divisor = SUB_DIV[sub] ?? 1;

  const startClick = useCallback(async () => {
    const bpm = clickBpm ?? (hasReading ? shownBpm : null);
    const track = trackRef.current;
    if (!bpm || !track) return;
    await track.start({ bpm, beatsPerBar, divisor, onTick: undefined });
    setPlaying(true);
  }, [clickBpm, hasReading, shownBpm, beatsPerBar, divisor]);

  const stopClick = useCallback(async () => {
    await trackRef.current?.stop();
    setPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    if (playing) void stopClick();
    else void startClick();
  }, [playing, startClick, stopClick]);

  useEffect(() => {
    // A changed tempo mid-play restarts the click at the new speed.
    if (!playing) return;
    void startClick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clickBpm, beatsPerBar, divisor]);

  const reset = useCallback(() => {
    tapsRef.current = [];
    countedRef.current = false;
    setVersion((v) => v + 1);
    setSaveFlash(false);
    setSaveBlocked(null);
    if (playing) void stopClick();
  }, [playing, stopClick]);

  const useTapped = useCallback(() => {
    if (hasReading) setDbpm(String(shownBpm));
  }, [hasReading, shownBpm]);

  const save = useCallback(() => {
    if (!hasReading) return;
    const outcome = addTempo(shownBpm, sig, sub);
    if (outcome.ok) {
      setSaveBlocked(null);
      setSaveFlash(true);
      window.setTimeout(() => setSaveFlash(false), 1800);
    } else {
      setSaveBlocked(outcome);
    }
  }, [hasReading, shownBpm, sig, sub]);

  const chipText = !hasReading
    ? t.stabilityListening
    : steady
      ? t.stabilitySteady
      : t.stabilitySettling;
  // QA's terminal-state contract: the surface reaches data-state="result"
  // once the tool has answered (a settled reading, or the click playing) and
  // stays "empty" before that. The finer states ride on data-playing /
  // data-has-reading for styling.
  const state = playing || hasReading ? "result" : "empty";
  const canPlay = playing || (clickBpm !== null || hasReading);
  const playLabel = playing ? t.playAriaStop : t.playAriaStart;
  const offer: PaywallOffer = useMemo(
    () => ({
      id: "pro-pass",
      tierId: "pro-pass",
      button: t.pwButton,
      terms: (
        <>
          {t.pwTerms} {t.pwRefundNote} <a className="ss-textlink" href="/refund/">{t.planRefundLink}</a>
        </>
      ),
      href: "/api/pay/checkout?plan=pro-pass",
    }),
    [t],
  );

  const sigField = (
    <label className="ss-field">
      <span className="ss-field-label">{t.sigLabel}</span>
      <select
        id="pad-sig"
        data-tool-input="sig"
        value={sig}
        onChange={(e) => setSig(e.target.value)}
      >
        {SIGS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
  const subField = (
    <label className="ss-field">
      <span className="ss-field-label">{t.subLabel}</span>
      <select
        id="pad-sub"
        data-tool-input="sub"
        value={sub}
        onChange={(e) => setSub(e.target.value)}
      >
        {SUBS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
  const bpmField = (
    <label className="ss-field ss-field-bpm">
      <span className="ss-field-label">{t.dbpmLabel}</span>
      <input
        id="pad-bpm"
        data-tool-input="dbpm"
        type="number"
        inputMode="numeric"
        min={20}
        max={300}
        step={1}
        value={dbpm}
        onChange={(e) => setDbpm(e.target.value)}
      />
      <small className="ss-field-help">{t.dbpmHelp}</small>
      {dbpm.trim() !== "" && clickBpm === null ? <p className="ss-note-error">{t.metroInvalid}</p> : null}
    </label>
  );
  const useTappedButton = (
    <button type="button" className="ss-quiet" data-use-tapped onClick={useTapped}>
      {t.useTapped}
    </button>
  );
  const fields = (
    <div className="ss-fields">
      {sigField}
      {subField}
      {bpmField}
      {useTappedButton}
    </div>
  );
  const mainFields = (
    <div className="ss-fields">
      {sigField}
      {bpmField}
    </div>
  );

  return (
    <section
      className="ss-tool"
      data-operation={capability}
      data-capability={capability}
      data-state={state}
      data-playing={playing ? "true" : undefined}
      data-has-reading={hasReading ? "true" : undefined}
      aria-label={t.toolRegionLabel}
    >
      <div className="ss-tool-body">
        <div className="ss-tool-part">
          <button
            type="button"
            ref={padRef}
            className="ss-tap-pad"
            data-tap-pad
            data-tool-input="tap"
            aria-label={t.tapPadAria}
            onClick={tap}
          >
            {ripples.map((r) => (
              <span
                key={r.id}
                className="ss-ripple"
                aria-hidden="true"
                style={{ "--rx": `${r.x}%`, "--ry": `${r.y}%` } as CSSProperties}
              />
            ))}
            <span className="ss-tap-word">{t.tapPadWord}</span>
            <small className="ss-tap-key">{t.tapPadKey}</small>
          </button>
        </div>
        <div className="ss-tool-part ss-readout">
          <div className="ss-bpm" data-bpm data-tool-output={hasReading ? "bpm" : ""}>
            <span className="ss-bpm-value" data-bpm-value>
              {hasReading ? shownBpm : 0}
            </span>
            <span className="ss-bpm-unit">{t.bpmUnit}</span>
            <span className="ss-marking" data-stability>
              {chipText}
            </span>
            <span className="ss-marking-word">{hasReading ? markingFor(shownBpm, t) : ""}</span>
          </div>
          <div className="ss-tool-controls">
            <button
              type="button"
              className="ss-primary"
              data-play
              data-jtbd-action
              onClick={canPlay ? togglePlay : undefined}
              aria-disabled={canPlay ? undefined : "true"}
              aria-pressed={playing}
              aria-label={canPlay ? playLabel : undefined}
            >
              {playing ? t.playAriaStop : canPlay ? t.playClick : t.playNeedTaps}
            </button>
            <button type="button" className="ss-quiet" data-reset onClick={reset}>
              {t.resetTaps}
            </button>
            {showSave && hasReading ? (
              <button
                type="button"
                className="ss-quiet"
                data-save-tempo
                onClick={save}
                aria-label={t.saveTempoAria}
              >
                {saveFlash ? t.savedTempo : t.saveTempo}
              </button>
            ) : null}
          </div>
          {saveBlocked ? (
            sellLive ? (
              <LimitCard
                offer={offer}
                title={t.limitTitle}
                limit={{ free: plan().freeLimit, paid: plan().passLimit, unit: t.limitUnit }}
                freeLabel={t.planFreeLabel}
                paidLabel={t.planPassLabel}
                workaround={t.limitWorkaround}
              />
            ) : (
              <div className="ss-limit-note">
                <p className="ss-note-strong">{t.limitTitle}</p>
                <p className="ss-note-dim">{t.limitWorkaround}</p>
                <p className="ss-note-dim">{t.pwSoon}</p>
              </div>
            )
          ) : null}
        </div>
      </div>
      {fieldsMode === "details" ? (
        <details className="ss-tool-more">
          <summary>{fieldsLabel ?? t.metronomeOptions}</summary>
          {fields}
        </details>
      ) : fieldsMode === "split" ? (
        <>
          {mainFields}
          <details className="ss-tool-more">
            <summary>{fieldsLabel ?? t.metronomeOptions}</summary>
            <div className="ss-fields">
              {subField}
              {useTappedButton}
            </div>
          </details>
        </>
      ) : (
        <div className="ss-tool-more ss-tool-more-open">{fields}</div>
      )}
      <p className="ss-sr" aria-live="polite">
        {hasReading ? formatMessage(t.liveReading, { bpm: shownBpm, marking: markingFor(shownBpm, t) }) : ""}
      </p>
    </section>
  );
}
