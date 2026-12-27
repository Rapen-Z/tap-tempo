"use client";

// The header's account area (Shipsite's starter; the site's engineer owns the file once it is in the tree).
// Owner, 2026-12-04 (bpmfinderonline.com): "Sign-in usually sits at the top right, isn't it? I signed in successfully
// and nothing changed." Render <AccountArea /> at the header's right end, after the nav links, and
// <AccountArea layout="list" /> in the phone menu. Its look is the site's: the CSS variables its globals.css defines
// (--accent, --on-accent, --surface, --text, --text-muted, --line, --radius, --radius-control); every word is a prop.
//
//   - Signed out and free-first: nothing at all — no Sign in control and not
//     even a disabled "Sign-in coming soon" one (nothing marked
//     data-shipsite-google-login). The moment GET /api/auth/config answers
//     sign_in_ready true (the owner saved the Google client), the Sign in
//     control appears by itself, linked to
//     /api/auth/google/start?returnTo=<this page>.
//   - Email-code sign-in (Pro Pass cross-device sync): a "Sign in with email"
//     control beside the Google one opens a small form — POST
//     /api/auth/email/start {email} sends a one-time code, then POST
//     /api/auth/email/verify {email, code} signs the visitor in (the Worker
//     sets its session and the shipsite_session_hint cookie). The control
//     shows when the config answers sign_in_ready or email_sign_in_ready.
//     After a verify or a sign-out the tempo store is refreshed too, so a
//     Pro Pass holder's library switches to the cloud (/api/beats on the
//     site's D1 database) and everyone else stays on this browser's
//     localStorage.
//   - Signed in: the avatar (the Google picture, else the initial) and the name or the email before the @
//     (data-shipsite-account), opening a menu: the plan, Manage subscription (/api/pay/portal) for a subscriber or
//     Upgrade (/pricing/) on the free plan, and Sign out (POST /api/auth/logout with X-Requested-With: fetch,
//     data-shipsite-sign-out — a button that fetches, never a bare link to the API).
//   - The state is read from GET /api/auth/me on every page load and on pageshow (a page restored by Back), so the page
//     the Google sign-in returns to shows the account at once, with no manual refresh. /api/auth/me is asked only
//     while the readable shipsite_session_hint cookie says a session is stored: a signed-out visit logs no 401.
//
// The Worker's side (read_plan("owner-accounts.md"), sign-in): GET /api/auth/me answers
// {"signedIn": true, "user": {"email", "name", "picture"}, "plan": "<tier id>"|"free", "subscription": true|false}
// for a session, 401 without one; POST /api/auth/logout ends it and clears both cookies — and answers 303 to the
// home page when the request is a browser navigation (a form post or link, an Accept for text/html, no fetch
// marker), so signing out never leaves a raw {"ok":true} page on screen; a fetch keeps the JSON answer.

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { refreshSyncState } from "../lib/tempo-store";

export type AccountUser = { email: string; name: string | null; picture: string | null };
export type Account =
  | { status: "loading" }
  | { status: "signed-out"; signInReady: boolean; emailReady: boolean }
  | { status: "signed-in"; user: AccountUser; plan: string; subscription: boolean };

const HINT_COOKIE = "shipsite_session_hint";

let current: Account = { status: "loading" };
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
const publish = (next: Account) => { current = next; listeners.forEach((listener) => listener()); };

function hasSessionHint(): boolean {
  return typeof document !== "undefined" && document.cookie.split(";").some((part) => part.trim().startsWith(`${HINT_COOKIE}=`));
}

function clearSessionHint(): void {
  try { document.cookie = `${HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`; } catch { /* no cookie access */ }
}

/** The signed-in user in an account answer, whatever its envelope ({data: …}, signedIn or authenticated). */
export function accountOf(body: unknown): { user: AccountUser; plan: string; subscription: boolean } | null {
  const outer = body && typeof body === "object" ? body as Record<string, unknown> : null;
  const data = outer && outer.data && typeof outer.data === "object" ? outer.data as Record<string, unknown> : outer;
  if (!data || data.signedIn === false || data.authenticated === false) return null;
  const raw = data.user && typeof data.user === "object" ? data.user as Record<string, unknown> : null;
  const email = String(raw?.email ?? data.email ?? "").trim();
  if (!email && !raw?.name) return null;
  const plan = String(data.plan ?? raw?.plan ?? "free").trim() || "free";
  return {
    user: { email, name: raw?.name ? String(raw.name) : null, picture: typeof raw?.picture === "string" && /^https:\/\//.test(raw.picture) ? raw.picture : null },
    plan,
    subscription: data.subscription === true || (data.subscription === undefined && plan !== "free"),
  };
}

async function readAccount(): Promise<void> {
  const readiness = fetch("/api/auth/config", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" })
    .then((response) => response.ok ? response.json() : null)
    .then((body) => ({ signIn: Boolean(body?.sign_in_ready), email: Boolean(body?.email_sign_in_ready ?? body?.sign_in_ready) }))
    .catch(() => ({ signIn: false, email: false }));
  if (hasSessionHint()) {
    try {
      const response = await fetch("/api/auth/me", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" });
      const signedIn = response.ok ? accountOf(await response.json().catch(() => null)) : null;
      if (signedIn) { publish({ status: "signed-in", ...signedIn }); return; }
      if (response.status === 401) clearSessionHint();
    } catch { /* read as signed out */ }
  }
  const ready = await readiness;
  publish({ status: "signed-out", signInReady: ready.signIn, emailReady: ready.email });
}

/** The account as last read (loading until the first read ends). */
export function accountNow(): Account {
  return current;
}

/** Reads the account again (after a sign-in or sign-out elsewhere on the page). */
export function refreshAccount(): Promise<void> {
  pending ??= readAccount().finally(() => { pending = null; });
  return pending;
}

/** Ends the session: the Worker clears its cookies, the header shows Sign in again at once. The fetch marker keeps the JSON answer — this is a button that fetches, never a bare link to the API. */
export async function signOut(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", headers: { "x-requested-with": "fetch" } }).then((response) => response.body?.cancel()).catch(() => undefined);
  clearSessionHint();
  publish({ status: "signed-out", signInReady: true, emailReady: true });
  // Back to local-only: the store re-reads the session (now gone) and the
  // library falls back to this browser's localStorage.
  void refreshSyncState();
}

/** The visitor's account, read once per page load and shared by every caller (the header, the phone menu, a paywall). */
export function useAccount(): Account {
  const account = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
    () => ({ status: "loading" }) as Account,
  );
  useEffect(() => {
    if (current.status === "loading") void refreshAccount();
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void refreshAccount(); };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  return account;
}

export type AccountAreaLabels = {
  signIn: string;
  comingSoon: string;
  signOut: string;
  manage: string;
  upgrade: string;
  /** The menu button's accessible name, e.g. "Account". */
  account: string;
  /** The plan line, e.g. (plan) => `Plan: ${plan}`; the plan id is mapped to its name by planName. */
  restore: string;
  restoring: string;
  plan: (planName: string) => string;
  /** The email-code sign-in control and its small form. */
  signInEmail: string;
  emailLabel: string;
  emailPlaceholder: string;
  emailInvalid: string;
  codeLabel: string;
  codePlaceholder: string;
  codeHint: string;
  sendCode: string;
  sending: string;
  codeSent: string;
  resend: string;
  useOtherEmail: string;
  verify: string;
  verifying: string;
  startErr: string;
  codeErr: string;
};

const ENGLISH: AccountAreaLabels = {
  signIn: "Sign in", comingSoon: "Sign-in coming soon", signOut: "Sign out", manage: "Manage subscription", upgrade: "Upgrade",
  account: "Account", restore: "Restore purchase", restoring: "Checking…", plan: (name) => `Plan: ${name}`,
  signInEmail: "Sign in with email",
  emailLabel: "Email",
  emailPlaceholder: "you@example.com",
  emailInvalid: "Enter a valid email address.",
  codeLabel: "Verification code",
  codePlaceholder: "The code from the email",
  codeHint: "One-time code, no password — it arrives by email and works on any device.",
  sendCode: "Email me the code",
  sending: "Sending…",
  codeSent: "Code sent — check your inbox (and the spam folder).",
  resend: "Send it again",
  useOtherEmail: "Use another address",
  verify: "Verify and sign in",
  verifying: "Checking…",
  startErr: "That did not go through. Please try again in a moment.",
  codeErr: "That code didn't match. Check it and try again.",
};

export type AccountAreaProps = {
  /** "menu" (the header: a button opening a small menu) or "list" (the phone menu: every item in a column). */
  layout?: "menu" | "list";
  labels?: Partial<AccountAreaLabels>;
  /** The plan's name for its id (the pricing contract's tier names); "free" → "Free" when absent. */
  planName?: (planId: string) => string;
  pricingHref?: string;
  portalHref?: string;
  className?: string;
};

const look: Record<string, CSSProperties> = {
  area: { position: "relative", display: "inline-flex", alignItems: "center", marginInlineStart: "auto" },
  list: { display: "grid", gap: "8px", width: "100%" },
  signIn: { display: "inline-flex", alignItems: "center", minHeight: "40px", padding: "8px 16px", border: "1px solid var(--accent, currentColor)", borderRadius: "var(--radius-control, 10px)", background: "var(--accent, transparent)", color: "var(--on-accent, inherit)", font: "inherit", fontWeight: 600, textDecoration: "none", whiteSpace: "nowrap", cursor: "pointer" },
  disabled: { opacity: 0.6, cursor: "not-allowed" },
  trigger: { display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "40px", padding: "4px 10px 4px 4px", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "999px", background: "transparent", color: "var(--text, inherit)", font: "inherit", cursor: "pointer", maxWidth: "220px" },
  avatar: { flex: "0 0 auto", display: "inline-grid", placeItems: "center", width: "32px", height: "32px", borderRadius: "999px", overflow: "hidden", background: "var(--accent, CanvasText)", color: "var(--on-accent, Canvas)", fontWeight: 700, fontSize: "0.875rem" },
  name: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  menu: { position: "absolute", insetInlineEnd: 0, top: "calc(100% + 8px)", zIndex: 50, display: "grid", gap: "2px", minWidth: "220px", padding: "8px", background: "var(--surface, Canvas)", color: "var(--text, CanvasText)", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "var(--radius, 12px)", boxShadow: "0 12px 32px rgba(0, 0, 0, 0.16)" },
  meta: { margin: 0, padding: "6px 10px", fontSize: "0.875rem", color: "var(--text-muted, inherit)", overflowWrap: "anywhere" },
  item: { display: "block", width: "100%", padding: "10px", border: "none", borderRadius: "var(--radius-control, 8px)", background: "transparent", color: "var(--text, inherit)", font: "inherit", textAlign: "start", textDecoration: "none", cursor: "pointer" },
  notice: { margin: 0, padding: "6px 10px", fontSize: "0.875rem", color: "var(--text, inherit)", background: "var(--surface, Canvas)", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "var(--radius-control, 8px)", maxWidth: "min(320px, 70vw)", boxSizing: "border-box" },
  panel: { position: "absolute", insetInlineEnd: 0, top: "calc(100% + 8px)", zIndex: 50, display: "grid", gap: "8px", minWidth: "260px", padding: "12px", background: "var(--surface, Canvas)", color: "var(--text, CanvasText)", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "var(--radius, 12px)", boxShadow: "0 12px 32px rgba(0, 0, 0, 0.16)", textAlign: "start" },
  fieldLabel: { fontSize: "0.875rem", fontWeight: 600, color: "var(--text-muted, inherit)" },
  input: { boxSizing: "border-box", width: "100%", minHeight: "40px", padding: "8px 10px", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "var(--radius-control, 8px)", background: "var(--surface-alt, Canvas)", color: "var(--text, CanvasText)", font: "inherit", fontSize: "0.9375rem" },
  submit: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "100%", minHeight: "40px", padding: "8px 16px", border: "none", borderRadius: "var(--radius-control, 10px)", background: "var(--accent, CanvasText)", color: "var(--on-accent, Canvas)", font: "inherit", fontWeight: 600, cursor: "pointer" },
  hint: { margin: 0, fontSize: "0.8125rem", color: "var(--text-muted, inherit)" },
  error: { margin: 0, fontSize: "0.8125rem", color: "var(--ss-error, #ffb09e)", overflowWrap: "anywhere" },
};

/** A Google sign-in that failed on its way back to this page (?sign_in=…), so the failure is said, not silent. */
function useSignInNotice(): string | null {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("sign_in");
    if (reason !== "google_auth_failed" && reason !== "google_auth_not_configured") return;
    setNotice(reason === "google_auth_not_configured"
      ? "Sign-in isn't available on this site yet. Your tempos stay saved in this browser."
      : "Google sign-in didn't finish. Please try again.");
    // The notice was shown: take the reason off the address so a reload does not repeat it.
    const clean = window.location.pathname + window.location.hash;
    window.history.replaceState(window.history.state, "", clean);
  }, []);
  return notice;
}

/** Their name, else their email before the @. */
export function displayName(user: AccountUser): string {
  return (user.name?.trim() || user.email.split("@")[0] || user.email).slice(0, 40);
}

function Avatar({ user }: { user: AccountUser }) {
  const [broken, setBroken] = useState(false);
  return (
    <span aria-hidden="true" style={look.avatar}>
      {user.picture && !broken
        ? <img src={user.picture} alt="" width={32} height={32} referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : displayName(user).charAt(0).toUpperCase()}
    </span>
  );
}

/** The email-code sign-in: request a one-time code, then verify it. The
 * Worker's /api/auth/email routes own the sending and the session cookies;
 * this form only speaks to them and says what happened. */
function EmailCodeSignIn({ formId, words, listLayout, onSignedIn }: { formId: string; words: AccountAreaLabels; listLayout: boolean; onSignedIn: () => void }) {
  const [stage, setStage] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"start" | "verify" | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const start = async (): Promise<void> => {
    if (busy) return;
    if (!emailOk) { setError(words.emailInvalid); return; }
    setBusy("start");
    setError(null);
    try {
      const response = await fetch("/api/auth/email/start", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-requested-with": "fetch" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (response.ok) { setStage("code"); setSent(true); }
      else setError(words.startErr);
    } catch {
      setError(words.startErr);
    } finally {
      setBusy(null);
    }
  };

  const verify = async (): Promise<void> => {
    if (busy || !code.trim()) return;
    setBusy("verify");
    setError(null);
    try {
      const response = await fetch("/api/auth/email/verify", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-requested-with": "fetch" },
        body: JSON.stringify({ email: email.trim(), code: code.trim() }),
      });
      if (response.ok) { onSignedIn(); return; }
      setError(words.codeErr);
    } catch {
      setError(words.codeErr);
    } finally {
      setBusy(null);
    }
  };

  const panelStyle: CSSProperties = listLayout
    ? { ...look.panel, position: "static", boxShadow: "none", minWidth: "0" }
    : look.panel;

  return (
    <form
      id={formId}
      data-shipsite-email-sign-in-form="true"
      onSubmit={(event) => { event.preventDefault(); void (stage === "email" ? start() : verify()); }}
      style={panelStyle}
    >
      <label style={{ display: "grid", gap: "4px" }}>
        <span style={look.fieldLabel}>{stage === "email" ? words.emailLabel : words.codeLabel}</span>
        {stage === "email" ? (
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={words.emailPlaceholder}
            style={look.input}
          />
        ) : (
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder={words.codePlaceholder}
            style={look.input}
          />
        )}
      </label>
      {stage === "code" ? (
        <button
          type="button"
          onClick={() => { setStage("email"); setCode(""); setSent(false); setError(null); }}
          style={look.item}
        >{words.useOtherEmail}</button>
      ) : null}
      {sent ? <p role="status" data-shipsite-email-code-sent="true" style={look.hint}>{words.codeSent}</p> : null}
      {error ? <p role="alert" style={look.error}>{error}</p> : null}
      <button
        type="submit"
        disabled={busy !== null || (stage === "email" && !emailOk) || (stage === "code" && !code.trim())}
        style={{ ...look.submit, ...(busy !== null ? look.disabled : null) }}
      >
        {stage === "email" ? (busy === "start" ? words.sending : words.sendCode) : busy === "verify" ? words.verifying : words.verify}
      </button>
      {stage === "code" ? (
        <button type="button" onClick={() => void start()} disabled={busy !== null} style={look.item}>
          {busy === "start" ? words.sending : words.resend}
        </button>
      ) : null}
      <p style={look.hint}>{words.codeHint}</p>
    </form>
  );
}

/** The header's account area: Sign in, then the avatar and the account menu, from the visitor's account. */
export function AccountArea(props: AccountAreaProps) {
  return <AccountAreaView {...props} account={useAccount()} />;
}

/** The account area for a given account (what AccountArea renders; a page that already holds the account may use it). */
export function AccountAreaView({ account, layout = "menu", labels, planName, pricingHref = "/pricing/", portalHref = "/api/pay/portal", className }: AccountAreaProps & { account: Account }) {
  const words = { ...ENGLISH, ...labels };
  const [open, setOpen] = useState(false);
  const [here, setHere] = useState("/");
  const menuId = useId();
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => { setHere(`${window.location.pathname}${window.location.search}`); }, []);
  const [emailOpen, setEmailOpen] = useState(false);
  const emailFormId = useId();
  useEffect(() => {
    if (!open && !emailOpen) return;
    const shut = () => { setOpen(false); setEmailOpen(false); };
    const away = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) shut(); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") shut(); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", escape); };
  }, [open, emailOpen]);
  const leave = useCallback(() => { setOpen(false); void signOut(); }, []);
  const emailSignedIn = useCallback(() => {
    setEmailOpen(false);
    void refreshAccount();
    // The store re-reads the session and the plan: a Pro Pass holder's
    // library switches to the cloud, everyone else stays on this browser.
    void refreshSyncState();
  }, []);
  const [restoring, setRestoring] = useState(false);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);
  const notice = useSignInNotice();
  const restore = useCallback(() => {
    if (restoring) return;
    setRestoring(true);
    fetch("/api/pay/restore", { method: "POST", credentials: "same-origin", headers: { "X-Requested-With": "fetch" } })
      .then(async (response) => {
        const body = response.ok ? await response.json().catch(() => null) : null;
        if (body?.restored) {
          const name = body.plan ? (planName?.(String(body.plan)) ?? String(body.plan)) : "";
          setRestoreNotice(name ? `Purchase restored — Plan: ${name}` : "Purchase restored.");
          return refreshAccount();
        }
        setRestoreNotice("No purchase found for this account.");
      })
      .catch(() => setRestoreNotice("No purchase found for this account."))
      .finally(() => setRestoring(false));
  }, [restoring, planName]);

  const noticeLine = notice ? <p role="status" data-shipsite-sign-in-notice="true" style={look.notice}>{notice}</p> : null;
  const restoreNoticeLine = restoreNotice ? <p role="status" data-shipsite-restore-notice="true" style={look.notice}>{restoreNotice}</p> : null;

  if (account.status !== "signed-in") {
    // Free-first launch: while sign-in is not connected the area renders
    // nothing (no disabled control, nothing marked data-shipsite-google-login).
    if (account.status !== "signed-out") return noticeLine;
    if (!account.signInReady && !account.emailReady) return noticeLine;
    return (
      <div ref={root} className={className} data-shipsite-account="signed-out" style={layout === "list" ? look.list : look.area}>
        {noticeLine}
        {account.signInReady ? (
          <>
            <a href={`/api/auth/google/start?returnTo=${encodeURIComponent(here)}`} data-shipsite-google-login="true" style={look.signIn}>{words.signIn}</a>
            <a href={`/api/auth/google/start?returnTo=${encodeURIComponent(here)}&restore=1`} data-shipsite-restore-purchase="true" style={{ marginLeft: "12px", fontSize: "0.875rem", textDecoration: "underline", whiteSpace: "nowrap" }}>{words.restore}</a>
          </>
        ) : null}
        <button
          type="button"
          data-shipsite-email-sign-in="true"
          aria-expanded={emailOpen}
          aria-controls={emailFormId}
          onClick={() => setEmailOpen((was) => !was)}
          style={layout === "menu" && account.signInReady ? { ...look.signIn, marginInlineStart: "12px" } : look.signIn}
        >{words.signInEmail}</button>
        {emailOpen ? <EmailCodeSignIn formId={emailFormId} words={words} listLayout={layout === "list"} onSignedIn={emailSignedIn} /> : null}
      </div>
    );
  }

  const { user, plan, subscription } = account;
  const shownPlan = planName?.(plan) ?? (plan === "free" ? "Free" : plan.charAt(0).toUpperCase() + plan.slice(1));
  const items = (
    <>
      <p style={look.meta}>{user.email}<br />{words.plan(shownPlan)}</p>
      {subscription
        ? <a href={portalHref} data-shipsite-billing-portal="true" style={look.item}>{words.manage}</a>
        : plan === "free" ? <a href={pricingHref} style={look.item}>{words.upgrade}</a> : null}
      {plan === "free" ? (
        <button type="button" data-shipsite-restore-purchase="true" onClick={restore} disabled={restoring} style={look.item}>{restoring ? words.restoring : words.restore}</button>
      ) : null}
      <button type="button" data-shipsite-sign-out="true" onClick={leave} style={look.item}>{words.signOut}</button>
    </>
  );
  if (layout === "list") {
    return (
      <div ref={root} className={className} data-shipsite-account="signed-in" style={look.list}>
        {noticeLine}
        {restoreNoticeLine}
        <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}><Avatar user={user} /><span style={look.name}>{displayName(user)}</span></span>
        {items}
      </div>
    );
  }
  return (
    <div ref={root} className={className} data-shipsite-account="signed-in" style={look.area}>
      {noticeLine}
      {restoreNoticeLine}
      <button type="button" aria-expanded={open} aria-controls={menuId} aria-label={`${words.account}: ${displayName(user)}`} onClick={() => setOpen((was) => !was)} style={look.trigger}>
        <Avatar user={user} />
        <span style={look.name}>{displayName(user)}</span>
      </button>
      {open ? <div id={menuId} style={look.menu}>{items}</div> : null}
    </div>
  );
}
