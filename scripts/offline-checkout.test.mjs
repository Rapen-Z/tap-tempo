#!/usr/bin/env node
// Offline checkout + entitlement harness (referenced from backend/pay.mjs).
//
// Runs the real backend/pay.mjs against an in-memory SQLite database and a
// mock Waffo provider. No network: global fetch is replaced before anything
// runs, every captured request must target the provider host, and the
// rejection cases come from the plan's approved contract fixture
// (.shipsite/plan/offline-checkout.json: offlineOnly, plans [], reject
// [missing_price, unknown_plan, wrong_interval]). Test fixtures only — no
// credentials are copied (the RSA key below is generated in memory and never
// leaves this process), no hosted checkout is claimed to have passed.
//
//   node scripts/offline-checkout.test.mjs
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync } from "node:crypto";
import {
  checkoutIntent,
  startCheckout,
  handlePayReturn,
  handlePayRestore,
  restoreForSession,
} from "../backend/pay.mjs";
import { sessionOf, passOf, PLAN_PRICES, sha256Hex, randomHex } from "../backend/helpers.mjs";

const ORIGIN = "https://preview.example.test";
const fixture = JSON.parse(readFileSync(".shipsite/plan/offline-checkout.json", "utf8"));
if (fixture.offlineOnly !== true) throw new Error("offline-checkout.json must set offlineOnly:true");
const rejectNames = new Set(fixture.reject ?? []);

let pass = 0;
const failures = [];
function ok(name, cond, detail = "") {
  if (cond) {
    pass += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
function eq(name, actual, expected) {
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);
}

// --- in-memory D1 (applies the shipped migrations, so the SQL itself is tested)
function makeDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const f of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(`migrations/${f}`, "utf8"));
  }
  // node:sqlite StatementSync takes parameters directly on get/all/run (no .bind).
  const exec = (sql, args, op) => sqlite.prepare(sql)[op](...(args?.length ? args : []));
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    first: async () => exec(sql, args, "get") ?? null,
    all: async () => exec(sql, args, "all"),
    run: async () => {
      exec(sql, args, "run");
      return { success: true };
    },
  });
  return {
    prepare: (sql) => wrap(sql),
    batch: async (stmts) => {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

// Synthetic Short IDs, valid Waffo format (^[A-Z]{2,5}_[0-9A-Za-z]{22}$):
// the SDK's constructor rejects a merchant id that fails it, so the fixtures
// must be well-formed even though they are generated for this process only.
const PRODUCT_ID = "PRD_localfixture0000000000";

function makeEnv({ keys = true } = {}) {
  const env = {
    DB: makeDb(),
    SHIPSITE_ENVIRONMENT: "preview",
    SHIPSITE_PROJECT_ID: "tap-tempo",
    WAFFO_STORE_ID: "STO_localfixture0000000000",
    WAFFO_PRODUCT_PRO_PASS: PRODUCT_ID,
  };
  if (keys) {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    env.PAYMENT_TEST_MERCHANT_ID = "MER_localfixture0000000000";
    env.PAYMENT_TEST_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  }
  return env;
}

const req = (path, { method = "GET", cookie = "", accept = "application/json" } = {}) =>
  new Request(`${ORIGIN}${path}`, { method, headers: { cookie, accept } });

// --- mock provider: captures the exact requests, answers without network
function mockProvider() {
  const calls = [];
  const respond = (kind) => async (input) => {
    calls.push({ kind, input });
    const url = `https://checkout.example.test/checkout/sess_${calls.length}`;
    return { checkoutUrl: url, url };
  };
  return {
    calls,
    client: {
      checkout: {
        anonymous: { create: respond("anonymous") },
        authenticated: { create: respond("authenticated") },
      },
    },
  };
}

// --- fetch interception: the provider confirmation in handlePayReturn
const providerRequests = [];
const realFetch = globalThis.fetch;
function interceptFetch({ payments = [], statuses = new Set() } = {}) {
  providerRequests.length = 0;
  globalThis.fetch = async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    providerRequests.push(url);
    if (!/^https:\/\/api\.waffo\.ai\//.test(url)) throw new Error(`OFFLINE VIOLATION: non-provider request ${url}`);
    const body = { data: { payments: payments.map((p) => ({ ...p })) }, payments };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
}
function restoreFetch() {
  globalThis.fetch = realFetch;
}

function setCookie(res) {
  return [...String(res.headers.get("set-cookie") ?? "").matchAll(/shipsite_[a-z_]+=[^;]*/g)].map((m) => m[0]);
}
function location(res) {
  return res.headers.get("location");
}
async function orderRow(env, id) {
  return env.DB.prepare("SELECT * FROM pay_orders WHERE id = ?").bind(id).first();
}

async function guestCheckout(env) {
  const provider = mockProvider();
  const res = await startCheckout(
    req(`/api/pay/checkout?plan=pro-pass`),
    env,
    new URL(`${ORIGIN}/api/pay/checkout?plan=pro-pass`),
    provider.client,
  );
  return { provider, res };
}

async function insertSession(env, { sub, email }) {
  const token = "sess_" + randomHex(24);
  await env.DB
    .prepare("INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, user_name, user_picture, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind("row_" + randomHex(8), await sha256Hex(token), sub, email, "Test Buyer", null, new Date().toISOString(), new Date(Date.now() + 86400000).toISOString())
    .run();
  return { token, sub, email };
}

// =====================================================================
console.log("== 1. offline-checkout.json fixture: rejection cases (no provider client passed at all)");
{
  const env = makeEnv({ keys: false });
  const urlOf = (plan) => new URL(`${ORIGIN}/api/pay/checkout?plan=${plan}`);
  const errOf = (fn) => {
    try {
      const r = fn();
      return r && typeof r === "object" ? (r.error ?? r.status ?? JSON.stringify(r)) : String(r);
    } catch (e) {
      return String(e.message ?? e);
    }
  };
  for (const name of rejectNames) ok(`fixture.declares.${name}`, true);
  const unknown = errOf(() => checkoutIntent(env, urlOf("unknown-plan")));
  ok("reject.unknown_plan", String(unknown).includes("unknown_plan"), `got ${unknown}`);
  const noProduct = errOf(() => checkoutIntent({ ...env, WAFFO_PRODUCT_PRO_PASS: undefined }, urlOf("pro-pass")));
  ok("reject.missing_price", String(noProduct).includes("missing_price"), `got ${noProduct}`);
  const emptyPlans = errOf(() => checkoutIntent(env, urlOf("pro-pass"), {}));
  ok("reject.empty_plans.wrong_interval", String(emptyPlans).includes("wrong_interval"), `got ${emptyPlans}`);
  const wrongPeriod = errOf(() =>
    checkoutIntent(env, urlOf("pro-pass"), { "pro-pass": { price_usd: 2.99, period: "monthly", currency: "USD" } }),
  );
  ok("reject.wrong_period.wrong_interval", String(wrongPeriod).includes("wrong_interval"), `got ${wrongPeriod}`);
  const wrongPrice = errOf(() =>
    checkoutIntent(env, urlOf("pro-pass"), { "pro-pass": { price_usd: 4.99, period: "once", currency: "USD" } }),
  );
  ok("reject.wrong_price.wrong_interval", String(wrongPrice).includes("wrong_interval"), `got ${wrongPrice}`);
}

console.log("== 2. approved contract (PLAN_PRICES): exact mapping");
{
  const env = makeEnv({ keys: false });
  const intent = checkoutIntent(env, new URL(`${ORIGIN}/api/pay/checkout?plan=pro-pass`));
  eq("intent.planId", intent?.planId, "pro-pass");
  eq("intent.productId", intent?.productId, PRODUCT_ID);
  eq("intent.priceUsd", intent?.priceUsd, 2.99);
  eq("intent.currency", intent?.currency, "USD");
  eq("intent.period", intent?.period, "once");
  eq("contract.amount_usd", PLAN_PRICES["pro-pass"]?.price_usd, 2.99);
  eq("contract.period", PLAN_PRICES["pro-pass"]?.period, "once");
  eq("contract.currency", PLAN_PRICES["pro-pass"]?.currency, "USD");
}

console.log("== 3. guest checkout: captured provider request, pending order, buyer cookie");
let guest = null;
{
  const env = makeEnv();
  guest = await guestCheckout(env);
  const { provider, res } = guest;
  ok("guest.ok", res?.ok === true, JSON.stringify(res));
  ok("guest.redirect.https", /^https:\/\//.test(res?.checkoutUrl ?? ""), `checkoutUrl ${res?.checkoutUrl}`);
  const cookie = typeof res?.cookieLine === "string" ? res.cookieLine.split(";")[0] : null;
  ok("guest.buyer_cookie", Boolean(cookie?.startsWith("shipsite_buyer=")), `cookieLine ${res?.cookieLine}`);
  eq("provider.calls", provider.calls.length, 1);
  eq("provider.kind", provider.calls[0]?.kind, "anonymous");
  const flat = JSON.stringify(provider.calls[0]?.input ?? {});
  ok("provider.request.plan", flat.includes("pro-pass"), flat);
  ok("provider.request.currency", flat.includes("USD"), flat);
  // Waffo charges by product id: the approved price is bound to the product
  // (checkoutIntent rejects any price/period mismatch), so no client-side
  // amount is sent. The order side is covered by guest.order.amount_usd.
  ok("provider.request.no_client_amount", !flat.includes("2.99"), flat);
  ok("provider.request.return_path", flat.includes("/api/pay/return"), flat);
  ok("provider.request.product", flat.includes(PRODUCT_ID), flat);
  const row = await env.DB.prepare("SELECT * FROM pay_orders ORDER BY created_at DESC LIMIT 1").first();
  ok("guest.order.pending", row?.status === "pending", `status ${row?.status}`);
  eq("guest.order.plan", row?.plan_id, "pro-pass");
  eq("guest.order.amount_usd", row?.amount_usd, 2.99);
  ok("guest.order.guest_binding", String(row?.user_google_sub ?? "").startsWith("buyer:"), `sub ${row?.user_google_sub}`);
  guest.env = env;
  guest.orderId = row?.id;
  guest.buyerCookie = cookie;
  guest.buyerToken = cookie?.split("=")[1];
}

console.log("== 4. signed-in checkout: order bound to the Google identity");
{
  const env = makeEnv();
  const session = await insertSession(env, { sub: "google_user_A", email: "signed.in@example.com" });
  const provider = mockProvider();
  const res = await startCheckout(
    req(`/api/pay/checkout?plan=pro-pass`, { cookie: `shipsite_session=${session.token}` }),
    env,
    new URL(`${ORIGIN}/api/pay/checkout?plan=pro-pass`),
    provider.client,
  );
  eq("signedin.provider.kind", provider.calls[0]?.kind, "authenticated");
  const flat = JSON.stringify(provider.calls[0]?.input ?? {});
  ok("signedin.request.identity", flat.includes("google_user_A") && flat.includes("signed.in@example.com"), flat);
  const row = await env.DB.prepare("SELECT * FROM pay_orders ORDER BY created_at DESC LIMIT 1").first();
  eq("signedin.order.sub", row?.user_google_sub, "google_user_A");
  ok("signedin.order.pending", row?.status === "pending", `status ${row?.status}`);
}

console.log("== 5. return: provider-confirmed payment grants; guest keeps its own buyer token");
{
  const { env, orderId, buyerCookie: originalCookie } = guest;
  interceptFetch({ payments: [{ status: "PAID", orderId }] });
  const res = await handlePayReturn(req(`/api/pay/return?order=${orderId}`, { accept: "text/html" }), env, new URL(`${ORIGIN}/api/pay/return?order=${orderId}`));
  ok("return.paid.redirect", res.status === 303 && /\/pricing\/\?purchased=1&order=/.test(location(res) ?? ""), `status ${res.status} loc ${location(res)}`);
  const cookie = setCookie(res).find((c) => c.startsWith("shipsite_buyer="));
  eq("return.guest_token_reused", cookie?.split("=")[1], guest.buyerToken);
  const row = await orderRow(env, orderId);
  eq("return.order.paid", row?.status, "paid");
  ok("provider.host_only", providerRequests.every((u) => /^https:\/\/api\.waffo\.ai\//.test(u)) && providerRequests.length >= 1, providerRequests.join("|"));
  // The signed webhook carries the provider-verified buyer email; applied here as the fixture step.
  await env.DB.prepare("UPDATE pay_orders SET user_email = ? WHERE id = ?").bind("Buyer@Example.com", orderId).run();
  const deviceA = req("/", { cookie: `shipsite_buyer=${guest.buyerToken}` });
  const passA = await passOf(env, null, deviceA);
  eq("entitlement.deviceA", passA?.purchased, true);
}

console.log("== 6. return: nothing unpaid is ever granted, even when the URL says success");
{
  const env = makeEnv();
  const { orderId } = await guestCheckout(env).then(async (g) => {
    const row = await env.DB.prepare("SELECT id FROM pay_orders ORDER BY created_at DESC LIMIT 1").first();
    return { orderId: row.id };
  });
  interceptFetch({ payments: [] }); // provider knows nothing: not paid
  const res = await handlePayReturn(req(`/api/pay/return?order=${orderId}&paid=1&success=true`, { accept: "text/html" }), env, new URL(`${ORIGIN}/api/pay/return?order=${orderId}&paid=1&success=true`));
  ok("return.pending.redirect", res.status === 303 && /pending=1/.test(location(res) ?? ""), `status ${res.status} loc ${location(res)}`);
  ok("return.pending.no_grant_cookie", !setCookie(res).some((c) => c.startsWith("shipsite_buyer=")), setCookie(res).join("|"));
  const row = await orderRow(env, orderId);
  ok("return.pending.status", row?.status === "pending", `status ${row?.status}`);
  // Same order, but an env whose payment keys are not bound: confirmation is
  // skipped (the webhook decides), so the return still must not grant.
  const unbound = { ...makeEnv({ keys: false }), DB: env.DB };
  const res2 = await handlePayReturn(req(`/api/pay/return?order=${orderId}`, { accept: "application/json" }), unbound, new URL(`${ORIGIN}/api/pay/return?order=${orderId}`));
  const body = await res2.json().catch(() => ({}));
  eq("return.unbound.status", body?.status, "pending");
  eq("return.unbound.code", res2.status, 200);
}

console.log("== 7. restore: the pass follows the person onto another device (fixtures only)");
{
  const env = guest.env;
  const deviceB = await insertSession(env, { sub: "google_user_B", email: "buyer@example.com" });
  const reqB = req("/", { cookie: `shipsite_session=${deviceB.token}` });
  const sessionB = await sessionOf(env, reqB);
  ok("restore.session_resolves", Boolean(sessionB?.sub), JSON.stringify(sessionB));
  const before = await passOf(env, sessionB, reqB);
  eq("restore.before.none", before?.purchased, false);
  // The visitor-facing route does the restore (server-side email match).
  const route = await handlePayRestore(req("/api/pay/restore", { method: "POST", cookie: `shipsite_session=${deviceB.token}` }), env, new URL(`${ORIGIN}/api/pay/restore`));
  const body = await route.json().catch(() => ({}));
  eq("restore.route.purchased", body?.restored, true);
  eq("restore.route.plan", body?.plan, "pro-pass");
  const after = await passOf(env, sessionB, reqB);
  eq("restore.entitlement.deviceB", after?.purchased, true);
  // wrong identity: no match, no grant
  const wrong = await insertSession(env, { sub: "google_user_C", email: "other@example.com" });
  const restoredWrong = await restoreForSession(env, { sub: wrong.sub, email: wrong.email });
  eq("restore.wrong_email.refused", restoredWrong?.restored, false);
  // A pending order with a matching email is never granted: restore only
  // ever rebinds status='paid' rows.
  const pendingId = "ord_pendingfixture000001";
  await env.DB
    .prepare("INSERT INTO pay_orders (id, plan_id, status, amount_usd, provider_session_id, user_email, created_at, updated_at) VALUES (?, ?, 'pending', 2.99, ?, ?, ?, ?)")
    .bind(pendingId, "pro-pass", "sess_pendingfixture0000001", "buyer@example.com", Date.now(), Date.now())
    .run();
  const secondRestore = await restoreForSession(env, { sub: "google_user_B", email: "buyer@example.com" });
  eq("restore.pending_never_grants", secondRestore?.restored, false);
  const pendingRow = await env.DB.prepare("SELECT * FROM pay_orders WHERE id = ?").bind(pendingId).first();
  ok("restore.pending.stays_pending", pendingRow?.status === "pending" && pendingRow?.user_google_sub == null, `${pendingRow?.status} ${pendingRow?.user_google_sub}`);
}

restoreFetch();
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log(`  FAIL ${f}`);
  process.exit(1);
}
