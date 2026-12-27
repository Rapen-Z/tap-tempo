// Sign-in for Pro Pass: Google OAuth and 6-digit email verification codes.
// While the owner has not saved the site's GOOGLE_CLIENT_ID /
// GOOGLE_CLIENT_SECRET (or the email-code keys, SHIPSITE_EMAIL_CODE_SECRET
// and RESEND_API_KEY), every auth route answers its honest not-connected
// state (probe-safe: anonymous readable, no session required, no rate
// limit):
// - GET  /api/auth/config            -> {"sign_in_ready": false, "google_auth_configured": false}
// - GET  /api/auth/google/start      -> browser 302 to /?sign_in=google_auth_not_configured, script 409
// - GET  /api/auth/google/callback   -> same degraded answers
// The pages show no sign-in at all in this state (free-first launch); the
// moment the keys land on the Worker, sign_in_ready flips and the AccountArea
// control appears by itself.

import {
  json,
  wantsHtml,
  looksLikeCrawler,
  safeReturnPath,
  sessionOf,
  passOf,
  sessionCookie,
  sessionHintCookie,
  stateCookie,
  returnCookie,
  clearCookie,
  randomHex,
  sha256Hex,
  visitorKey,
  parseCookies,
  PLAN_LIMITS,
} from "./helpers.mjs";
import { restoreForSession } from "./pay.mjs";

const SESSION_TTL_MS = 30 * 86400 * 1000;

export function googleConfigured(env) {
  return Boolean(String(env.GOOGLE_CLIENT_ID ?? "").trim() && String(env.GOOGLE_CLIENT_SECRET ?? "").trim());
}

// browser: 302 to the home page with the reason in the query; script: 409.
function notConfiguredAnswer(request) {
  if (wantsHtml(request)) {
    return new Response(null, { status: 302, headers: { location: "/?sign_in=google_auth_not_configured", "cache-control": "no-store" } });
  }
  return json({ error: "google_auth_not_configured" }, 409);
}

function authFailedAnswer(request) {
  if (wantsHtml(request)) {
    return new Response(null, { status: 302, headers: { location: "/?sign_in=google_auth_failed", "cache-control": "no-store" } });
  }
  return json({ error: "google_auth_failed" }, 401);
}

// Email-code sign-in is ready once the Worker holds both the ticket-signing
// secret and an email delivery key; until then its routes answer the same
// honest not-connected state as the Google ones.
export function emailCodeConfigured(env) {
  return Boolean(emailCodeSecret(env) && emailDeliveryKey(env));
}

export async function handleAuthConfig(env) {
  const google = googleConfigured(env);
  const email = emailCodeConfigured(env);
  return json({
    sign_in_ready: google || email,
    google_auth_configured: google,
    email_code_configured: email,
  });
}

export async function handleAuthStart(request, env, url) {
  if (looksLikeCrawler(request)) return json({ error: "forbidden" }, 403);
  if (!googleConfigured(env)) return notConfiguredAnswer(request);

  const returnTo = safeReturnPath(url.searchParams.get("returnTo"));
  const state = randomHex(16) + randomHex(16);
  const redirectUri = new URL("/api/auth/google/callback", url.origin).toString();
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", String(env.GOOGLE_CLIENT_ID));
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("prompt", "select_account");
  // Each cookie is its own set-cookie header: comma-joined values make
  // browsers store one malformed cookie (the state was lost, so the callback
  // failed and the page showed Sign in again).
  const headers = new Headers({ location: authorize.toString(), "cache-control": "no-store" });
  headers.append("set-cookie", stateCookie(state));
  headers.append("set-cookie", returnCookie(returnTo));
  return new Response(null, { status: 302, headers });
}

function withCookies(response, cookies) {
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

const sessionCookies = (token) => [
  sessionCookie(token),
  sessionHintCookie(),
  clearCookie("shipsite_oauth_state"),
  clearCookie("shipsite_oauth_return"),
];

// The shared session issue for both sign-in methods: a token plus its one
// shipsite_sessions row (the Google callback and the email-code flow both
// come here, so both share the same cookie names, TTL and logout path).
// One active session per account: insert the new row, then remove the
// account's older rows. The cookie holds the token; the row its SHA-256.
async function createSessionToken(env, account) {
  const token = randomHex(24) + randomHex(24);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const id = "sess_" + randomHex(12);
  await env.DB.batch([
    env.DB
      .prepare("INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, user_name, user_picture, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, tokenHash, String(account.sub), account.email ?? null, account.name ?? null, account.picture ?? null, new Date().toISOString(), expiresAt),
    env.DB.prepare("DELETE FROM shipsite_sessions WHERE user_sub = ? AND id != ?").bind(String(account.sub), id),
  ]);
  return token;
}

function decodeIdTokenPayload(idToken) {
  const parts = String(idToken).split(".");
  if (parts.length !== 3) throw new Error("malformed_id_token");
  let payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  while (payload.length % 4) payload += "=";
  return JSON.parse(atob(payload));
}

export async function handleAuthCallback(request, env, url) {
  if (looksLikeCrawler(request)) return json({ error: "forbidden" }, 403);
  if (!googleConfigured(env)) return notConfiguredAnswer(request);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const jar = parseCookies(request);
  const expectedState = jar["shipsite_oauth_state"] ?? "";
  if (!code || !state || !expectedState || state !== expectedState) return authFailedAnswer(request);
  const returnTo = safeReturnPath(jar["shipsite_oauth_return"] ? decodeURIComponent(jar["shipsite_oauth_return"]) : "");

  let profile;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: String(env.GOOGLE_CLIENT_ID),
        client_secret: String(env.GOOGLE_CLIENT_SECRET),
        redirect_uri: new URL("/api/auth/google/callback", url.origin).toString(),
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return authFailedAnswer(request);
    const tokens = await tokenResponse.json();
    profile = decodeIdTokenPayload(tokens.id_token);
    if (String(profile.aud ?? "") !== String(env.GOOGLE_CLIENT_ID)) return authFailedAnswer(request);
    if (!profile.sub) return authFailedAnswer(request);
  } catch {
    return authFailedAnswer(request);
  }

  let token;
  try {
    token = await createSessionToken(env, {
      sub: String(profile.sub),
      email: profile.email ?? null,
      name: profile.name ?? null,
      picture: profile.picture ?? null,
    });
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }

  // The pass follows the person: a guest purchase made under this verified
  // email (possibly on another device) is bound to this account here,
  // server-side — never from a payment return URL. Best-effort; the
  // Restore purchase action re-runs the same server-side match.
  if (profile.email) {
    try {
      await restoreForSession(env, { sub: String(profile.sub), email: String(profile.email) });
    } catch { /* best-effort; the Restore purchase action retries */ }
  }

  if (wantsHtml(request)) {
    return withCookies(new Response(null, { status: 303, headers: { location: returnTo, "cache-control": "no-store" } }), sessionCookies(token));
  }
  return withCookies(json({ ok: true, return_to: returnTo }), sessionCookies(token));
}

// Anonymous callers get a 200 with signed_in false (the contract's sample);
// a session answers the visitor with their plan. 503 only when the database
// is not reachable at all.
export async function handleAuthMe(request, env) {
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const session = await sessionOf(env, request);
  if (!session) {
    return json({ signed_in: false, signedIn: false, email: null, pro_pass: false, tier: "free", saved_tempos: PLAN_LIMITS.free.saved_tempos });
  }
  const pass = await passOf(env, session, request);
  return json({
    signed_in: true,
    signedIn: true,
    email: session.email ?? null,
    name: session.name ?? null,
    picture: session.picture ?? null,
    pro_pass: pass.purchased === true,
    tier: pass.purchased ? "pro-pass" : "free",
    saved_tempos: pass.purchased ? PLAN_LIMITS["pro-pass"].saved_tempos : PLAN_LIMITS.free.saved_tempos,
  });
}

export async function handleAuthLogout(request, env, url) {
  const jar = parseCookies(request);
  const token = jar["shipsite_session"];
  if (env.DB && token && /^[A-Za-z0-9_-]{16,128}$/.test(token)) {
    try {
      const tokenHash = await sha256Hex(token);
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash).run();
    } catch { /* the cookie is cleared regardless */ }
  }
  const cookies = [clearCookie("shipsite_session"), clearCookie("shipsite_session_hint")];
  if (wantsHtml(request)) {
    const returnTo = safeReturnPath(url.searchParams.get("returnTo"), "/");
    return withCookies(new Response(null, { status: 303, headers: { location: returnTo, "cache-control": "no-store" } }), cookies);
  }
  return withCookies(json({ ok: true }), cookies);
}

// 6-digit email verification-code sign-in — the second Pro sign-in method,
// alongside the Google flow above. Same shape: honest not-connected answers
// until the owner's keys land on the Worker, then full sign-in. Sessions are
// created with the same createSessionToken (same shipsite_sessions rows,
// same cookies), so GET /api/auth/logout already invalidates them and
// /api/auth/me answers for them unchanged.
//
// No new table: the requested code travels as a short-lived signed ticket
// the requester holds (an HttpOnly cookie, echoed in the JSON for script
// clients). The ticket carries the normalized email, an HMAC-SHA256 of the
// code keyed with SHIPSITE_EMAIL_CODE_SECRET (so a ticket holder cannot
// test guesses offline) and the expiry. Verification re-derives the HMAC,
// checks the TTL, burns a one-use marker, and issues the session; the
// account sub is "email:<address>", stable for the address on every device.
// Rate limits reuse the site's own counters: rate_minute for per-minute
// windows (the same table GET /api/pay/plan limits) and contact_rate's
// key/day columns for the per-email daily cap and the one-use marker. The
// "emailcode-*" keys cannot collide with the contact form's "ip:"/"qa:"
// keys: the QA visit header cannot contain a colon. No pay/order route or
// wording is touched.
//
// Router wiring (the /api router owns its switch; this module only exports):
//   case "/api/auth/email/code":   return handleAuthEmailCode(request, env, url);
//   case "/api/auth/email/verify": return handleAuthEmailVerify(request, env, url);

const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const EMAIL_ADDRESS_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_CODE_SEND_PER_MINUTE = 1;
const EMAIL_CODE_SEND_PER_VISITOR_MINUTE = 5;
const EMAIL_CODE_SEND_PER_DAY = 5;
const EMAIL_CODE_VERIFY_PER_MINUTE = 10;
const EMAIL_CODE_VERIFY_PER_VISITOR_MINUTE = 20;

function emailCodeSecret(env) {
  const secret = String(env.SHIPSITE_EMAIL_CODE_SECRET ?? "").trim();
  return secret.length >= 16 ? secret : "";
}

// The Worker's one email path: Resend's HTTP API through plain fetch (no
// SDK). With no RESEND_API_KEY nothing sends and the routes answer their
// honest email_code_not_configured state instead of pretending.
function emailDeliveryKey(env) {
  return String(env.RESEND_API_KEY ?? "").trim();
}

async function hmacSha256Hex(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function base64UrlEncode(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(text) {
  let payload = String(text).replace(/-/g, "+").replace(/_/g, "/");
  while (payload.length % 4) payload += "=";
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// Comparing the HMAC outputs byte by byte keeps timing side channels out.
function hexEquals(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

// Uniform rejection sampling: a plain modulo of one Uint32 draw would bias
// the lowest 6-digit codes slightly.
function sixDigitCode() {
  let value = crypto.getRandomValues(new Uint32Array(1))[0];
  while (value >= 4294000000) value = crypto.getRandomValues(new Uint32Array(1))[0];
  return String(value % 1000000).padStart(6, "0");
}

async function signEmailTicket(env, payload) {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  return `${encoded}.${await hmacSha256Hex(emailCodeSecret(env), encoded)}`;
}

// Returns the ticket's payload only when the signature and the shapes check
// out; anything else answers null (the caller refuses uniformly).
async function readEmailTicket(env, ticket) {
  const match = /^([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/.exec(String(ticket ?? ""));
  if (!match) return null;
  const expected = await hmacSha256Hex(emailCodeSecret(env), match[1]);
  if (!hexEquals(match[2], expected)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(match[1]));
    if (typeof payload?.e !== "string" || typeof payload?.h !== "string" || !Number.isFinite(payload?.x)) return null;
    return payload;
  } catch {
    return null;
  }
}

// Per-minute counter in rate_minute, keyed exactly like the payment routes
// key theirs (QA's visit header is honored through visitorKey; old minutes
// are swept on write). Best-effort: when the counter itself fails the
// request passes — every other guard still applies, and a database hiccup
// must not lock everyone out.
async function underMinuteLimit(env, key, limit) {
  const minute = new Date().toISOString().slice(0, 16);
  try {
    env.DB.prepare("DELETE FROM rate_minute WHERE minute < ?").bind(minute).run().catch(() => {});
    const row = await env.DB
      .prepare("INSERT INTO rate_minute (visitor, minute, count) VALUES (?, ?, 1) ON CONFLICT (visitor, minute) DO UPDATE SET count = count + 1 RETURNING count")
      .bind(key, minute)
      .first();
    return (row?.count ?? 1) <= limit;
  } catch {
    return true;
  }
}

// Per-day counter in contact_rate (the contact form's table; the form keys
// its rows "ip:…"/"qa:…", so the "emailcode-*" namespace never meets them).
async function underDayLimit(env, key, limit) {
  const day = new Date().toISOString().slice(0, 10);
  try {
    const row = await env.DB
      .prepare("INSERT INTO contact_rate (ip, day, count) VALUES (?, ?, 1) ON CONFLICT (ip, day) DO UPDATE SET count = count + 1 RETURNING count")
      .bind(key, day)
      .first();
    return (row?.count ?? 1) <= limit;
  } catch {
    return true;
  }
}

// One verify per ticket: the marker row can only be inserted once (the same
// ON CONFLICT DO NOTHING RETURNING idiom the webhook dedupe uses). Its day
// column carries the ticket's expiry ISO, so the sweep below can tell a
// live marker from a spent one.
async function consumeEmailTicket(env, ticket, expiresAtIso) {
  const key = "emailcode-used:" + (await sha256Hex(ticket)).slice(0, 48);
  const row = await env.DB
    .prepare("INSERT INTO contact_rate (ip, day, count) VALUES (?, ?, 0) ON CONFLICT (ip, day) DO NOTHING RETURNING ip")
    .bind(key, expiresAtIso)
    .first();
  return Boolean(row);
}

async function sendEmailCode(env, to, code) {
  const from = String(env.EMAIL_FROM ?? "Tap Tempo <onboarding@resend.dev>").trim();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${emailDeliveryKey(env)}`, "content-type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `${code} is your Tap Tempo sign-in code`,
      text: `Your Tap Tempo sign-in code is ${code}. It expires in 10 minutes and can be used once. If you did not request it, you can ignore this email.`,
    }),
  });
  return response.ok;
}

// JSON and form bodies both parse (a browser form post without script still
// works), mirroring the contact route's reader.
async function readAuthBody(request) {
  const type = String(request.headers.get("content-type") ?? "");
  try {
    if (type.includes("application/x-www-form-urlencoded")) {
      return Object.fromEntries(new URLSearchParams(await request.text()));
    }
    return await request.json();
  } catch {
    return null;
  }
}

function emailNotConfiguredAnswer(request) {
  if (wantsHtml(request)) {
    return new Response(null, { status: 302, headers: { location: "/?sign_in=email_code_not_configured", "cache-control": "no-store" } });
  }
  return json({ error: "email_code_not_configured" }, 409);
}

function emailTicketCookie(ticket) {
  return `shipsite_email_ticket=${ticket}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.ceil(EMAIL_CODE_TTL_MS / 1000)}`;
}

// POST {email} -> a 6-digit code lands in the inbox, a signed ticket (HttpOnly
// cookie + body) ties this requester to it. Rate limited per email per minute
// and per day, and per visitor per minute; the code expires in 10 minutes.
export async function handleAuthEmailCode(request, env, url) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  if (looksLikeCrawler(request)) return json({ error: "forbidden" }, 403);
  if (!emailCodeConfigured(env)) return emailNotConfiguredAnswer(request);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);

  const body = await readAuthBody(request);
  const email = normalizeEmail(body?.email);
  if (!EMAIL_ADDRESS_RE.test(email)) return json({ error: "bad_request", field: "email" }, 400);

  if (!(await underMinuteLimit(env, "emailcode-send:" + email, EMAIL_CODE_SEND_PER_MINUTE))) {
    return json({ error: "rate_limited", retry_after: "minute" }, 429);
  }
  if (!(await underMinuteLimit(env, "emailcode-send-visitor:" + visitorKey(request), EMAIL_CODE_SEND_PER_VISITOR_MINUTE))) {
    return json({ error: "rate_limited", retry_after: "minute" }, 429);
  }
  if (!(await underDayLimit(env, "emailcode-day:" + email, EMAIL_CODE_SEND_PER_DAY))) {
    return json({ error: "rate_limited", retry_after: "day" }, 429, { "retry-after": "86400" });
  }

  // Sweep spent markers (and the minute sweep above keeps rate_minute small)
  // so the reused tables stay tidy without a cron.
  await env.DB.prepare("DELETE FROM contact_rate WHERE ip LIKE 'emailcode-used:%' AND day < ?").bind(new Date().toISOString()).run().catch(() => {});

  const code = sixDigitCode();
  const expiresAtMs = Date.now() + EMAIL_CODE_TTL_MS;
  const ticket = await signEmailTicket(env, {
    e: email,
    h: await hmacSha256Hex(emailCodeSecret(env), `${email}:${code}`),
    x: expiresAtMs,
  });

  let sent = false;
  try {
    sent = await sendEmailCode(env, email, code);
  } catch {
    sent = false;
  }
  if (!sent) return json({ error: "email_send_failed" }, 502);

  return withCookies(json({ ok: true, sent: true, expires_at: new Date(expiresAtMs).toISOString(), ticket }), [emailTicketCookie(ticket)]);
}

// POST {email, code} (+ ticket from the cookie or the body) -> a
// shipsite_sessions row and the usual session cookies. Expired, tampered,
// spent and wrong codes all refuse; logout already invalidates the session
// they create.
export async function handleAuthEmailVerify(request, env, url) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  if (looksLikeCrawler(request)) return json({ error: "forbidden" }, 403);
  if (!emailCodeConfigured(env)) return emailNotConfiguredAnswer(request);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);

  const body = await readAuthBody(request);
  const email = normalizeEmail(body?.email);
  const code = String(body?.code ?? "").trim();
  const ticket = String(body?.ticket ?? parseCookies(request)["shipsite_email_ticket"] ?? "");
  if (!EMAIL_ADDRESS_RE.test(email)) return json({ error: "bad_request", field: "email" }, 400);
  if (!/^\d{6}$/.test(code)) return json({ error: "bad_request", field: "code" }, 400);
  if (!ticket) return json({ error: "bad_request", field: "ticket" }, 400);

  // Ticket shape, binding and TTL are free to check before the counters (a
  // garbage-ticket flood must not lock the address out); the guessable part
  // — the code itself — sits behind the per-minute limits below.
  const payload = await readEmailTicket(env, ticket);
  if (!payload || payload.e !== email) return json({ error: "invalid_code" }, 401);
  if (payload.x <= Date.now()) return json({ error: "code_expired" }, 401);

  // Ten code tries per email per minute keep a 6-digit code safe for its
  // whole 10-minute life (at most ~100 tries against 1,000,000 codes).
  if (!(await underMinuteLimit(env, "emailcode-verify:" + email, EMAIL_CODE_VERIFY_PER_MINUTE))) {
    return json({ error: "rate_limited", retry_after: "minute" }, 429);
  }
  if (!(await underMinuteLimit(env, "emailcode-verify-visitor:" + visitorKey(request), EMAIL_CODE_VERIFY_PER_VISITOR_MINUTE))) {
    return json({ error: "rate_limited", retry_after: "minute" }, 429);
  }

  if (!hexEquals(payload.h, await hmacSha256Hex(emailCodeSecret(env), `${email}:${code}`))) return json({ error: "invalid_code" }, 401);

  let unused;
  try {
    unused = await consumeEmailTicket(env, ticket, new Date(payload.x).toISOString());
  } catch {
    return json({ error: "storage_error" }, 500);
  }
  if (!unused) return json({ error: "code_used" }, 401);

  // The same session issue the Google callback runs: one active
  // shipsite_sessions row per account, then the pass follows the verified
  // email (a guest Pro Pass bought on another device binds server-side).
  // The account sub is "email:<address>" — stable for the address on every
  // device, which is what the cloud beat sync keys on.
  let token;
  try {
    token = await createSessionToken(env, { sub: "email:" + email, email, name: null, picture: null });
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }
  try {
    await restoreForSession(env, { sub: "email:" + email, email });
  } catch { /* best-effort; the Restore purchase action retries */ }

  const returnTo = safeReturnPath(typeof body?.returnTo === "string" && body.returnTo ? body.returnTo : url.searchParams.get("returnTo") ?? "", "/");
  const cookies = [...sessionCookies(token), clearCookie("shipsite_email_ticket")];
  if (wantsHtml(request)) {
    return withCookies(new Response(null, { status: 303, headers: { location: returnTo, "cache-control": "no-store" } }), cookies);
  }
  return withCookies(json({ ok: true, return_to: returnTo }), cookies);
}
