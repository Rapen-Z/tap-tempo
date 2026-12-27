"use client";

// The tempo library: what the tap pad saves into and what the library section
// reads. Free keeps 5 tempos in this browser, Pro Pass keeps 200 — the limit
// comes from /api/pay/plan (the server is the entitlement's truth, the browser
// only previews it) and is cached for the page load. Words stay in the
// components; this module is storage, limits and events only.
//
// Where the 200 tempos live: a visitor with a session AND a paid Pro Pass
// keeps them in their cloud account (the Worker's /api/beats routes on the
// site's D1 database), so the library follows them across devices. Everyone
// else — signed out, signed in but free — keeps this browser's localStorage
// with exactly the behavior this module has always had. loadTempos/saveTempo/
// deleteTempo/renameTempo dispatch on that mode; load/add/remove/rename stay
// local-only.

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

function isTempo(value: unknown): value is SavedTempo {
  const v = value as SavedTempo;
  return typeof v?.id === "string" && typeof v?.bpm === "number" && v.bpm > 0;
}

function read(): SavedTempo[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTempo);
  } catch {
    return [];
  }
}

function notify(): void {
  for (const fn of listeners) fn();
}

function persist(list: SavedTempo[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage full or blocked: the reading stays on screen either way */
  }
  notify();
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
    // The session read rides along (it decides cloud vs local mode below);
    // the plan answer stays this function's return value.
    const auth = readAuth();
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
    authCache = await auth;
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

export type SaveOutcome = {
  ok: boolean;
  limit: number;
  count: number;
  /** Why a cloud save refused: "limit" (the account's 200-row cap) or
   * "cloud_unavailable". Local saves never set it. */
  reason?: "limit" | "cloud_unavailable";
};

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

// ---- Cloud mode: a signed-in Pro Pass holder's tempos live in their cloud
// account (the Worker's /api/beats on the site's D1 database), everyone else
// stays on the localStorage above. The mode comes from the server's own
// answers — /api/auth/me for the session and the pass, /api/pay/plan for the
// limits — never from a client-side guess.

export type SyncMode = "local" | "cloud";

type AuthState = { signedIn: boolean; proPass: boolean };
const SIGNED_OUT: AuthState = { signedIn: false, proPass: false };

let authCache: AuthState | null = null;
let cloudCache: SavedTempo[] = [];

function hasSessionHint(): boolean {
  return (
    typeof document !== "undefined" &&
    document.cookie.split(";").some((part) => part.trim().startsWith("shipsite_session_hint="))
  );
}

async function readAuth(): Promise<AuthState> {
  // Only /api/auth/me is asked while the readable hint cookie says a session
  // is stored — a signed-out visit logs no 401 (the same rule the header's
  // account kit follows). The answer, not the cookie, is the truth.
  if (!hasSessionHint()) return SIGNED_OUT;
  try {
    const res = await fetch("/api/auth/me", { headers: { accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return SIGNED_OUT;
    const body = (await res.json()) as { signed_in?: boolean; signedIn?: boolean; pro_pass?: boolean; tier?: string };
    const signedIn = body.signed_in === true || body.signedIn === true;
    return { signedIn, proPass: signedIn && (body.pro_pass === true || body.tier === "pro-pass") };
  } catch {
    return SIGNED_OUT;
  }
}

/** Where tempos are kept right now: "cloud" only for a signed-in Pro Pass
 * holder, "local" (the browser storage, unchanged) for everyone else. */
export function syncMode(): SyncMode {
  return authCache !== null && authCache.signedIn && authCache.proPass ? "cloud" : "local";
}

/** Reads the session and plan again and returns the mode the store is in now
 * — call it after a sign-in or a sign-out (the header's account kit refreshes
 * itself; this refreshes the store's own view of the same facts). */
export async function refreshSyncState(): Promise<SyncMode> {
  planFetch = null;
  await refreshPlan();
  notify();
  return syncMode();
}

type BeatsAnswer = { ok?: boolean; tempos?: unknown; tempo?: unknown };

async function beatsFetch(
  method: "GET" | "POST" | "DELETE",
  body?: unknown,
  id?: string,
): Promise<{ status: number; answer: BeatsAnswer }> {
  try {
    const res = await fetch(id !== undefined ? `/api/beats/${encodeURIComponent(id)}` : "/api/beats", {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        accept: "application/json",
        "x-requested-with": "fetch",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const answer = (await res.json().catch(() => ({}))) as BeatsAnswer;
    return { status: res.status, answer };
  } catch {
    return { status: 0, answer: {} };
  }
}

/** The library as the store holds it now: the account's cloud rows in cloud
 * mode (oldest first — the same array shape the local list always had), the
 * browser's list otherwise. A failed cloud read falls back to the local list,
 * so a network hiccup never empties what the visitor sees. */
export async function loadTempos(): Promise<SavedTempo[]> {
  if (syncMode() !== "cloud") return load();
  const { status, answer } = await beatsFetch("GET");
  if (status === 200 && Array.isArray(answer.tempos)) {
    cloudCache = answer.tempos.filter(isTempo);
    return [...cloudCache];
  }
  return load();
}

/** Saves a tap reading wherever tempos are kept now. Same outcome shape as
 * add(); in cloud mode the server's 200-per-account cap is the truth
 * (reason "limit"), and a refused or unreachable cloud saves nothing rather
 * than quietly parking the tempo in one browser — the caller can say so. */
export async function saveTempo(bpm: number, sig: string, sub: string): Promise<SaveOutcome> {
  if (syncMode() !== "cloud") return add(bpm, sig, sub);
  if (!cloudCache.length) await loadTempos();
  const cap = plan().purchased ? plan().passLimit : DEFAULT_PLAN.passLimit;
  if (cloudCache.length >= cap) return { ok: false, limit: cap, count: cloudCache.length, reason: "limit" };
  let id: string;
  try {
    id = crypto.randomUUID();
  } catch {
    id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  const tempo: SavedTempo = { id, name: `Tempo ${cloudCache.length + 1}`, bpm: Math.round(bpm), sig, sub, at: Date.now() };
  const { status, answer } = await beatsFetch("POST", { tempo });
  if (status === 200 && answer.ok === true) {
    const saved = isTempo(answer.tempo) ? answer.tempo : tempo;
    cloudCache = [...cloudCache, saved];
    if (!firstPaidUseSent) {
      firstPaidUseSent = true;
      track("first_paid_use", { feature: "save" });
    }
    notify();
    return { ok: true, limit: cap, count: cloudCache.length };
  }
  if (status === 409) {
    // Another device filled the account to the cap: pull the real list in,
    // then answer the limit with the server's own count.
    await loadTempos();
    return { ok: false, limit: cap, count: cloudCache.length, reason: "limit" };
  }
  return { ok: false, limit: cap, count: cloudCache.length, reason: "cloud_unavailable" };
}

/** Deletes one tempo where it lives: the account's cloud row in cloud mode
 * (by id), the browser row otherwise. True when it is gone afterwards. */
export async function deleteTempo(id: string): Promise<boolean> {
  if (syncMode() !== "cloud") {
    remove(id);
    return true;
  }
  const { status } = await beatsFetch("DELETE", undefined, id);
  if (status !== 200) return false;
  cloudCache = cloudCache.filter((t) => t.id !== id);
  notify();
  return true;
}

/** Renames one tempo where it lives. In cloud mode this is an upsert of the
 * same id — the server treats a known id as an update, outside the cap. */
export async function renameTempo(id: string, name: string): Promise<boolean> {
  if (syncMode() !== "cloud") {
    rename(id, name);
    return true;
  }
  if (!cloudCache.some((t) => t.id === id)) await loadTempos();
  const tempo = cloudCache.find((t) => t.id === id);
  if (!tempo) return false;
  const clean = name.trim().slice(0, 120) || tempo.name;
  const { status, answer } = await beatsFetch("POST", { tempo: { ...tempo, name: clean } });
  if (status !== 200 || answer.ok !== true) return false;
  cloudCache = cloudCache.map((t) => (t.id === id ? { ...t, name: clean } : t));
  notify();
  return true;
}
