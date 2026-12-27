// Cloud beat sync for Pro Pass (跨设备保存): the signed-in Pro account's
// tempos, one row per tempo in the beats table (migrations/0008_create_beats.sql)
// of the site's one D1 database (the DB binding in wrangler.toml — the same
// database that holds the event log; no second database exists).
//
//   GET    /api/beats        list the account's tempos, oldest first, max 200
//   POST   /api/beats        save one tempo (update when the id already
//                            exists) — the account's 200-row cap refuses with
//                            409 limit_reached, it never evicts silently
//   DELETE /api/beats/<id>   remove one tempo by id
//
// Every route demands a session (401 without one) and a paid Pro Pass (403
// without one): logged-out and free visitors never touch the cloud, so their
// tempos stay in the browser's localStorage exactly as before. The account
// key is the session's sub — the Google sub or "email:<address>" from the
// code sign-in — the same key the Pro Pass itself rides on.

import { json, randomHex, sessionOf, passOf } from "./helpers.mjs";

const BEAT_CAP = 200;
const BEAT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function sameOrigin(request) {
  const origin = String(request.headers.get("origin") ?? "");
  if (!origin) return true; // a same-origin form post without Origin
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

// JSON and form bodies both parse, mirroring the contact route's reader.
async function readJsonBody(request) {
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

// The routes' one gate: storage, then session, then the paid pass — each
// refusal keeps its own name so scripts can tell them apart.
async function proSession(env, request) {
  if (!env.DB) return { error: json({ error: "storage_unavailable" }, 503) };
  const session = await sessionOf(env, request);
  if (!session) return { error: json({ error: "sign_in_required" }, 401) };
  const pass = await passOf(env, session, request);
  if (pass.purchased !== true) return { error: json({ error: "pro_required" }, 403) };
  return { session };
}

// The stored JSON payload back into the client's tempo shape.
function tempoOf(row) {
  let payload;
  try {
    payload = JSON.parse(String(row?.tempo ?? ""));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  const bpm = Number(payload.bpm);
  if (!Number.isFinite(bpm) || bpm <= 0) return null;
  const created = Number(row?.created_at) || 0;
  const at = Number(payload.at);
  return {
    id: typeof payload.id === "string" && payload.id ? payload.id : String(row.id),
    name: typeof payload.name === "string" && payload.name.trim() ? payload.name.trim().slice(0, 120) : "Tempo",
    bpm: Math.round(bpm),
    sig: typeof payload.sig === "string" && payload.sig ? payload.sig.slice(0, 16) : "4/4",
    sub: typeof payload.sub === "string" && payload.sub ? payload.sub.slice(0, 16) : "quarter",
    at: Number.isFinite(at) && at > 0 ? Math.round(at) : created,
  };
}

// GET /api/beats — this account's tempos, the newest 200 the table keeps,
// answered oldest first (the client keeps the same array shape as its local
// list: index 0 the oldest, new saves appended at the end).
async function listBeats(env, request) {
  const gate = await proSession(env, request);
  if (gate.error) return gate.error;
  try {
    const { results } = await env.DB
      .prepare("SELECT id, tempo, created_at, updated_at FROM beats WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC LIMIT 200")
      .bind(String(gate.session.sub))
      .all();
    const tempos = (results ?? []).map(tempoOf).filter(Boolean).reverse();
    return json({ ok: true, tempos, count: tempos.length, limit: BEAT_CAP });
  } catch {
    return json({ error: "storage_error" }, 500);
  }
}

// POST /api/beats — persist one tempo, stored as the JSON payload exactly as
// the client keeps it locally. A known id updates its row (outside the cap);
// an unknown id inserts and must fit under the account's 200 rows, else the
// save is refused with limit_reached — nothing is ever evicted to make room.
async function saveBeat(request, env) {
  if (!sameOrigin(request)) return json({ error: "cross_origin" }, 403);
  const gate = await proSession(env, request);
  if (gate.error) return gate.error;
  const userId = String(gate.session.sub);

  const body = await readJsonBody(request);
  const input = body && typeof body === "object" && body.tempo && typeof body.tempo === "object" ? body.tempo : body;
  const bpm = Number(input?.bpm);
  if (!Number.isFinite(bpm) || bpm <= 0) return json({ error: "bad_request", field: "bpm" }, 400);
  const id = typeof input?.id === "string" && BEAT_ID_RE.test(input.id) ? input.id : "bt_" + randomHex(8);
  const atValue = Number(input?.at);
  const tempo = {
    id,
    name: String(input?.name ?? "").trim().slice(0, 120) || "Tempo",
    bpm: Math.round(bpm),
    sig: String(input?.sig ?? "").trim().slice(0, 16) || "4/4",
    sub: String(input?.sub ?? "").trim().slice(0, 16) || "quarter",
    at: Number.isFinite(atValue) && atValue > 0 ? Math.round(atValue) : Date.now(),
  };
  const tempoJson = JSON.stringify(tempo);
  if (tempoJson.length > 2048) return json({ error: "bad_request", field: "tempo", reason: "too_large" }, 400);

  try {
    const counted = await env.DB.prepare("SELECT COUNT(*) AS n FROM beats WHERE user_id = ?").bind(userId).first();
    const countBefore = Number(counted?.n ?? 0);
    const existing = await env.DB.prepare("SELECT id FROM beats WHERE user_id = ? AND id = ?").bind(userId, id).first();
    if (!existing && countBefore >= BEAT_CAP) {
      return json({ error: "limit_reached", limit: BEAT_CAP, count: countBefore }, 409);
    }
    const now = Date.now();
    await env.DB
      .prepare(
        "INSERT INTO beats (id, user_id, tempo, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET tempo = excluded.tempo, updated_at = excluded.updated_at"
      )
      .bind(id, userId, tempoJson, now, now)
      .run();
    return json({ ok: true, tempo, count: existing ? countBefore : countBefore + 1, limit: BEAT_CAP });
  } catch {
    return json({ error: "storage_error" }, 500);
  }
}

// DELETE /api/beats/<id> — remove one tempo of this account. An id that is
// already gone still answers ok (a repeated delete stays a success).
async function deleteBeat(request, env, rawId) {
  if (!sameOrigin(request)) return json({ error: "cross_origin" }, 403);
  const gate = await proSession(env, request);
  if (gate.error) return gate.error;
  let id = String(rawId ?? "");
  try {
    id = decodeURIComponent(id);
  } catch {
    /* keep the raw segment */
  }
  if (!BEAT_ID_RE.test(id)) return json({ error: "bad_request", field: "id" }, 400);
  try {
    await env.DB.prepare("DELETE FROM beats WHERE user_id = ? AND id = ?").bind(String(gate.session.sub), id).run();
    return json({ ok: true });
  } catch {
    return json({ error: "storage_error" }, 500);
  }
}

export async function handleBeats(request, env) {
  if (request.method === "GET") return listBeats(env, request);
  if (request.method === "POST") return saveBeat(request, env);
  return json({ error: "method_not_allowed" }, 405, { allow: "GET, POST" });
}

export async function handleBeatsItem(request, env, id) {
  if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405, { allow: "DELETE" });
  return deleteBeat(request, env, id);
}
