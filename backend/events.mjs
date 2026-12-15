// POST /api/_site/events — the measurement kit's event sink. The kit posts
// {name, path, props, sid} (sid empty in aggregate mode). Rows land in
// shipsite_events (id "evt_" + 16 lowercase hex, name, path, props JSON,
// occurred_at ISO, sid). The four payment-funnel names are written only by
// the Worker's own payment code ("evs_" ids) and are refused here with a
// 400, so a browser can never fake a payment.

import { json, randomHex } from "./helpers.mjs";

const WORKER_ONLY_NAMES = new Set(["checkout_started", "checkout_completed", "purchase", "refund"]);
const NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;

function sameOrigin(request) {
  const origin = String(request.headers.get("origin") ?? "");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export async function handleEvents(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  if (!env.DB) {
    // Accept and say so: the page must not log failed requests, but the
    // event is not kept until the site's D1 database is bound.
    return json({ ok: true, stored: false, reason: "storage_unavailable" }, 202);
  }
  if (!sameOrigin(request)) return json({ error: "cross_origin" }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const name = String(body?.name ?? "");
  if (!NAME_RE.test(name)) return json({ error: "bad_request", field: "name" }, 400);
  if (WORKER_ONLY_NAMES.has(name)) return json({ error: "refused", reason: "worker_only_event" }, 400);

  const props = body?.props;
  let propsJson = null;
  if (props !== undefined && props !== null) {
    if (typeof props !== "object" || Array.isArray(props)) return json({ error: "bad_request", field: "props" }, 400);
    propsJson = JSON.stringify(props);
    if (propsJson.length > 2048) return json({ error: "bad_request", field: "props", reason: "too_large" }, 400);
  }
  const path = typeof body?.path === "string" ? body.path.slice(0, 256) : null;
  // sid arrives only from a consented session (aggregate mode sends none);
  // store it only when it is a well-formed visit id.
  const sid = typeof body?.sid === "string" && /^[a-f0-9]{8,64}$/i.test(body.sid) ? body.sid : null;

  try {
    await env.DB
      .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind("evt_" + randomHex(8), name, path, propsJson, new Date().toISOString(), sid)
      .run();
    return json({ ok: true });
  } catch {
    return json({ error: "storage_error" }, 500);
  }
}

// GET /api/_site/stats — the truthful usage proof for the pricing page: the
// real count of completed tap readings in the last 7 days, aggregated from
// the site's own event store. Nothing else is reported: no users, no reviews,
// no invented numbers. When storage is missing the count is null, and the
// page omits the line entirely rather than guessing.
export async function handleStats(request, env) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
  if (!env.DB) return json({ ok: true, stored: false, readings7d: null });
  try {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const row = await env.DB
      .prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name = 'tap_reading' AND occurred_at >= ?")
      .bind(cutoff)
      .first();
    return json({ ok: true, stored: true, readings7d: row?.n ?? 0 });
  } catch {
    return json({ ok: true, stored: false, readings7d: null });
  }
}
