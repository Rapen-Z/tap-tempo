// Shared helpers for the site's own /api routes (worker.mjs + backend/*).
// Shapes fixed by the plan's backend contract and owner-accounts.md:
// - shipsite_sessions is looked up by the SHA-256 hex of the shipsite_session
//   cookie's token (QA signs test buyers in with a row in that table).
// - a paid Pro Pass is one pay_orders row with status 'paid'; the visitor's
//   account key is their Google sub, or "buyer:<token>" for the shipsite_buyer
//   cookie a completed checkout sets.
// - rate limits key on QA's x-shipsite-qa-visit header when present, never on
//   the address alone (QA's browsers share one address).

export const PLAN_LIMITS = {
  free: { saved_tempos: 5 },
  "pro-pass": { saved_tempos: 200 },
};

export const PLAN_PRICES = {
  "pro-pass": { price_usd: 2.99, period: "once", currency: "USD" },
};

export const PLAN_IDS = Object.keys(PLAN_LIMITS);

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

// A browser navigation (a link click, an address bar visit) — these get
// redirects to pages; script callers (fetch) get JSON answers.
export function wantsHtml(request) {
  const accept = String(request.headers.get("accept") ?? "");
  const mode = String(request.headers.get("sec-fetch-mode") ?? "");
  return accept.includes("text/html") || mode === "navigate";
}

export function looksLikeCrawler(request) {
  const ua = String(request.headers.get("user-agent") ?? "").toLowerCase();
  return /(?:bot|crawl|spider|slurp|bingpreview|facebookexternalhit|linkedinbot|twitterbot|whatsapp|telegrambot|duckduckbot|baiduspider|yandex|ahrefs|semrush|mj12bot|petalbot|applebot)/.test(ua);
}

// Only a path on this site: "/..." (never "//", never a scheme, never a
// backslash). Anything else falls back.
export function safeReturnPath(value, fallback = "/") {
  if (typeof value !== "string") return fallback;
  let decoded = value;
  try { decoded = decodeURIComponent(value); } catch { return fallback; }
  if (!decoded.startsWith("/") || decoded.startsWith("//") || decoded.includes("\\")) return fallback;
  if (/^[a-z][a-z0-9+.-]*:/i.test(decoded)) return fallback;
  return decoded.length > 512 ? fallback : decoded;
}

export function visitorIp(request) {
  const forwarded = String(request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "");
  return forwarded.split(",")[0].trim().slice(0, 64) || "unknown";
}

// The rate-limit key: QA's visit header when present ("qa:..."), else the
// coarse address ("ip:...").
export function visitorKey(request) {
  const visit = String(request.headers.get("x-shipsite-qa-visit") ?? "").trim();
  if (/^[a-zA-Z0-9_-]{1,64}$/.test(visit)) return "qa:" + visit;
  return "ip:" + visitorIp(request);
}

export function randomHex(nBytes = 8) {
  const bytes = new Uint8Array(nBytes);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Unpadded base64url of a SHA-256 digest — the checkout funnel's order_id
// derived from the provider's opaque checkout id.
export async function sha256B64Url(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let binary = "";
  for (const b of new Uint8Array(digest)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const SESSION_COOKIE = "shipsite_session";
const SESSION_TTL_SECONDS = 30 * 86400;

export function parseCookies(request) {
  const jar = {};
  for (const part of String(request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    jar[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return jar;
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

// A readable hint that a session exists, so the page kit can render the
// signed-in header before GET /api/auth/me answers. No HttpOnly: the page
// reads it. Never trust it server-side — /api/auth/me is the truth.
export function sessionHintCookie() {
  return `shipsite_session_hint=1; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function buyerCookie(token) {
  return `shipsite_buyer=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearCookie(name) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function stateCookie(value) {
  return `shipsite_oauth_state=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

export function returnCookie(value) {
  return `shipsite_oauth_return=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

// The visitor's session from the shipsite_session cookie: its SHA-256 hex is
// shipsite_sessions.token_hash. An expired row answers as no session (and is
// cleaned up).
export async function sessionOf(env, request) {
  if (!env.DB) return null;
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return null;
  try {
    const tokenHash = await sha256Hex(token);
    const row = await env.DB
      .prepare("SELECT id, user_sub, user_email, user_name, user_picture, expires_at FROM shipsite_sessions WHERE token_hash = ?")
      .bind(tokenHash)
      .first();
    if (!row) return null;
    const expires = Date.parse(String(row.expires_at ?? ""));
    if (!Number.isFinite(expires) || expires <= Date.now()) {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(row.id).run().catch(() => {});
      return null;
    }
    return { id: row.id, sub: row.user_sub, email: row.user_email, name: row.user_name, picture: row.user_picture, expiresAt: String(row.expires_at) };
  } catch {
    return null;
  }
}

// This visitor's Pro Pass: a paid (or once-paid) order for their account key.
export async function passOf(env, session, request) {
  if (!env.DB) return { purchased: false };
  const accountKeys = [];
  if (session?.sub) accountKeys.push(session.sub);
  const buyer = parseCookies(request)["shipsite_buyer"];
  if (buyer && /^[A-Za-z0-9_-]{8,64}$/.test(buyer)) accountKeys.push("buyer:" + buyer);
  if (!accountKeys.length) return { purchased: false };
  try {
    const placeholders = accountKeys.map(() => "?").join(", ");
    const row = await env.DB
      .prepare(
        `SELECT id, plan_id, status, created_at, updated_at FROM pay_orders
         WHERE user_google_sub IN (${placeholders}) AND status IN ('paid','refunded')
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(...accountKeys)
      .first();
    if (!row) return { purchased: false };
    return {
      purchased: row.status === "paid",
      orderId: row.id,
      planId: row.plan_id,
      status: row.status,
      purchaseDate: row.updated_at ?? row.created_at,
    };
  } catch {
    return { purchased: false };
  }
}

// One row in shipsite_events. The Worker's payment routes write the four
// funnel names with "evs_" ids; the page kit's posts use "evt_".
export async function writeEvent(env, { name, path, props, sid }) {
  if (!env.DB) return;
  const row = {
    id: randomHex(8),
    name: String(name).slice(0, 64),
    path: typeof path === "string" ? path.slice(0, 256) : null,
    props: props && typeof props === "object" ? JSON.stringify(props) : null,
    occurred_at: new Date().toISOString(),
    sid: typeof sid === "string" && sid ? sid.slice(0, 64) : null,
  };
  await env.DB
    .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(row.id, row.name, row.path, row.props, row.occurred_at, row.sid)
    .run()
    .catch(() => {});
}
