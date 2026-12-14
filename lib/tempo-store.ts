"use client";

// The tempo library: what the tap pad saves into and what the library section
// reads. Free keeps 5 tempos in this browser, Pro Pass keeps 200 — the limit
// comes from /api/pay/plan (the server is the entitlement's truth, the browser
// only previews it) and is cached for the page load. Words stay in the
// components; this module is storage, limits and events only.

import { track } from "./shipsite-events";

export type SavedTempo = {
  id: string;
  name: string;
  bpm: number;
  sig: string;
  sub: string;
  at: number;
};

export type TempoPlan = {
  purchased: boolean;
  freeLimit: number;
  passLimit: number;
};

const KEY = "taptempo.tempos.v1";
const DEFAULT_PLAN: TempoPlan = { purchased: false, freeLimit: 5, passLimit: 200 };

let planCache: TempoPlan | null = null;
let planFetch: Promise<TempoPlan> | null = null;
let firstPaidUseSent = false;
const listeners = new Set<() => void>();

function read(): SavedTempo[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t): t is SavedTempo => {
      const v = t as SavedTempo;
      return typeof v?.id === "string" && typeof v?.bpm === "number" && v.bpm > 0;
    });
  } catch {
    return [];
  }
}

function persist(list: SavedTempo[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage full or blocked: the reading stays on screen either way */
  }
  for (const fn of listeners) fn();
}

export function load(): SavedTempo[] {
  return typeof window === "undefined" ? [] : read();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The plan as last fetched this page load (contract defaults before it lands). */
export function plan(): TempoPlan {
  return planCache ?? DEFAULT_PLAN;
}

/** The save limit the visitor has right now: 5 free, 200 with Pro Pass. */
export function limit(): number {
  const p = plan();
  return p.purchased ? p.passLimit : p.freeLimit;
}

export async function refreshPlan(): Promise<TempoPlan> {
  planFetch ??= (async () => {
    try {
      const res = await fetch("/api/pay/plan", { headers: { accept: "application/json" } });
      if (res.ok) {
        // /api/pay/plan's contract body: { tier, saved_tempos, purchased } —
        // saved_tempos is this visitor's own cap (200 once purchased).
        const body = (await res.json()) as { tier?: string; saved_tempos?: number; purchased?: boolean };
        const saved = Number.isFinite(body.saved_tempos) && (body.saved_tempos ?? 0) > 0 ? Number(body.saved_tempos) : null;
        planCache = {
          purchased: body.purchased === true,
          freeLimit: body.purchased ? DEFAULT_PLAN.freeLimit : saved ?? DEFAULT_PLAN.freeLimit,
          passLimit: body.purchased ? saved ?? DEFAULT_PLAN.passLimit : DEFAULT_PLAN.passLimit,
        };
      }
    } catch {
      /* offline or not served: contract defaults stand */
    }
    return planCache ?? DEFAULT_PLAN;
  })();
  return planFetch;
}

let sellLiveCache: boolean | null = null;

/** Whether buy controls may render at all: sign-in ready AND checkout
 * connected. The site launches free-first (plan owner-accounts: no link into
 * /api/auth or /api/pay anywhere until the owner connects Google sign-in and
 * the payment keys), so the paid moments show the not-connected note instead.
 * The moment /api/auth/config says sign_in_ready and /api/pay/status says
 * keysBound, the LimitCard and OfferCard checkout buttons appear by
 * themselves — no code change needed. */
export async function refreshSellLive(): Promise<boolean> {
  if (sellLiveCache !== null) return sellLiveCache;
  try {
    const cfg = await fetch("/api/auth/config", { headers: { accept: "application/json" } });
    const signInReady = cfg.ok
      ? ((await cfg.json()) as { sign_in_ready?: boolean }).sign_in_ready === true
      : false;
    if (!signInReady) {
      sellLiveCache = false;
      return sellLiveCache;
    }
    const res = await fetch("/api/pay/status", { headers: { accept: "application/json" } });
    sellLiveCache = res.ok ? ((await res.json()) as { keysBound?: boolean }).keysBound === true : false;
  } catch {
    sellLiveCache = false;
  }
  return sellLiveCache;
}

export type SaveOutcome = { ok: boolean; limit: number; count: number };

export function add(bpm: number, sig: string, sub: string): SaveOutcome {
  const list = read();
  const cap = limit();
  if (list.length >= cap) return { ok: false, limit: cap, count: list.length };
  let id: string;
  try {
    id = crypto.randomUUID();
  } catch {
    id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  persist([...list, { id, name: `Tempo ${list.length + 1}`, bpm: Math.round(bpm), sig, sub, at: Date.now() }]);
  if (cap > plan().freeLimit && !firstPaidUseSent) {
    firstPaidUseSent = true;
    track("first_paid_use", { feature: "save" });
  }
  return { ok: true, limit: cap, count: list.length + 1 };
}

export function remove(id: string): void {
  persist(read().filter((t) => t.id !== id));
}

export function rename(id: string, name: string): void {
  persist(read().map((t) => (t.id === id ? { ...t, name } : t)));
}

/** CSV of the library (and setlists once they exist): one row per tempo. */
export function exportCsv(list: SavedTempo[]): string {
  const escape = (value: string): string =>
    /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const head = "name,bpm,time_signature,subdivision,saved_at";
  const rows = list.map((t) =>
    [escape(t.name), String(t.bpm), escape(t.sig), escape(t.sub), new Date(t.at).toISOString()].join(","),
  );
  return [head, ...rows].join("\n") + "\n";
}
