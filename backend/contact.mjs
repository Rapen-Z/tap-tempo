// POST /api/_site/contact — the contact form's storage. Rows land in
// shipsite_contact_messages in the Studio inbox's exact shape (id "msg_" +
// 16 lowercase hex, path, payload JSON, created_at ISO time): rows in another
// shape never reach the inbox. Five messages per visitor per day, the
// visitor keyed on QA's x-shipsite-qa-visit header when present.

import { json, visitorKey, randomHex, wantsHtml } from "./helpers.mjs";

const DAILY_LIMIT = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sameOrigin(request) {
  const origin = String(request.headers.get("origin") ?? "");
  if (!origin) return true; // a same-origin form post without Origin
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

async function readPayload(request) {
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

export async function handleContact(request, env) {
  if (request.method !== "POST") {
    // A visitor who opens the endpoint by hand lands on the contact page,
    // never on raw JSON.
    if (request.method === "GET" && wantsHtml(request)) {
      return new Response(null, { status: 303, headers: { location: "/contact/", "cache-control": "no-store" } });
    }
    return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  }
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "cross_origin" }, 403);

  const body = await readPayload(request);
  const message = String(body?.message ?? "").trim();
  const email = String(body?.email ?? "").trim();
  const name = String(body?.name ?? "").trim();
  if (!message) return json({ error: "bad_request", field: "message" }, 400);
  if (message.length > 8000) return json({ error: "bad_request", field: "message", reason: "too_long" }, 400);
  if (email && !EMAIL_RE.test(email)) return json({ error: "bad_request", field: "email" }, 400);

  try {
    const day = new Date().toISOString().slice(0, 10);
    const rate = await env.DB
      .prepare("INSERT INTO contact_rate (ip, day, count) VALUES (?, ?, 1) ON CONFLICT (ip, day) DO UPDATE SET count = count + 1 RETURNING count")
      .bind(visitorKey(request), day)
      .first();
    if ((rate?.count ?? 1) > DAILY_LIMIT) {
      return json({ error: "rate_limited" }, 429, { "retry-after": "86400" });
    }

    // The page the message was sent from: the form's own path field, else the
    // referer's path. Never a full URL with query (tokens), only a path.
    let path = String(body?.path ?? "").trim();
    if (!path) {
      try {
        const referer = new URL(String(request.headers.get("referer") ?? ""));
        path = referer.host === new URL(request.url).host ? referer.pathname : "/";
      } catch {
        path = "/";
      }
    }
    path = safePath(path);

    const payload = JSON.stringify({ ...(name ? { name } : {}), email, message });
    await env.DB
      .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
      .bind("msg_" + randomHex(8), path, payload, new Date().toISOString())
      .run();
    return json({ ok: true });
  } catch {
    return json({ error: "storage_error" }, 500);
  }
}

function safePath(value) {
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return "/";
  return value.slice(0, 256);
}
