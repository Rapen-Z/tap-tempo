// Google sign-in for Pro Pass. While the owner has not saved the site's
// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, every auth route answers its
// honest not-connected state (probe-safe: anonymous readable, no session
// required, no rate limit):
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

export async function handleAuthConfig(env) {
  const ready = googleConfigured(env);
  return json({ sign_in_ready: ready, google_auth_configured: ready });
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

  // One active session per account: insert the new row, then remove the
  // account's older rows. The cookie holds the token; the row its SHA-256.
  const token = randomHex(24) + randomHex(24);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const id = "sess_" + randomHex(12);
  try {
    await env.DB.batch([
      env.DB
        .prepare("INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, user_name, user_picture, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, tokenHash, String(profile.sub), profile.email ?? null, profile.name ?? null, profile.picture ?? null, new Date().toISOString(), expiresAt),
      env.DB.prepare("DELETE FROM shipsite_sessions WHERE user_sub = ? AND id != ?").bind(String(profile.sub), id),
    ]);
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
