// Pro Pass ($2.99, one-time) on Waffo. While the site launches free-first
// (no Google client saved) no buy control is rendered anywhere and the
// checkout route dead-ends in the sign-in start route's not-set-up answer.
// When the owner connects sign-in and the payment keys, these routes carry
// the whole funnel: checkout -> provider hosted page -> webhook grant.
//
// Env vars and secrets this module reads:
//   SHIPSITE_PROJECT_ID    - the project tag (wrangler.toml [vars])
//   WAFFO_STORE_ID         - the site's one store (wrangler.toml per env)
//   WAFFO_PRODUCT_PRO_PASS - the Pro Pass product id (per env: test/live)
//   PAYMENT_TEST_MERCHANT_ID / PAYMENT_TEST_PRIVATE_KEY  (preview, test mode)
//   PAYMENT_MERCHANT_ID      / PAYMENT_PRIVATE_KEY        (production, live)
//   WAFFO_WEBHOOK_TEST_PUBLIC_KEY / WAFFO_WEBHOOK_PROD_PUBLIC_KEY (optional verify override)

import { WaffoPancake } from "@waffo/pancake-ts";
import { json, wantsHtml, looksLikeCrawler, sessionOf, passOf, visitorKey, randomHex, sha256B64Url } from "./helpers.mjs";

export const PRO_PASS = { tier: "pro-pass", priceUsd: 2.99, period: "once" };

const FUNNEL_MOMENTS = new Set(["wait", "limit", "result", "export", "return", "page"]);
const FUNNEL_RE = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const SFR_RE = /^[a-f0-9]{16}$/;

function privateKeyPem(value) {
  const raw = String(value ?? "");
  return raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
}

// The payment keys of the environment this Worker runs in: test on the
// preview, live on production, never by which key happens to be present.
export function paymentKeys(env) {
  if (env.SHIPSITE_ENVIRONMENT === "preview") {
    return {
      mode: "test",
      merchantId: env.PAYMENT_TEST_MERCHANT_ID ?? null,
      privateKey: privateKeyPem(env.PAYMENT_TEST_PRIVATE_KEY),
    };
  }
  return {
    mode: "live",
    merchantId: env.PAYMENT_MERCHANT_ID ?? null,
    privateKey: privateKeyPem(env.PAYMENT_PRIVATE_KEY),
  };
}

export function keysBound(env) {
  const keys = paymentKeys(env);
  return Boolean(keys.merchantId && keys.privateKey);
}

function waffoClient(env) {
  const keys = paymentKeys(env);
  if (!keys.merchantId || !keys.privateKey) return null;
  const webhookPublicKey = {};
  if (String(env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY ?? "").trim()) webhookPublicKey.test = privateKeyPem(env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY);
  if (String(env.WAFFO_WEBHOOK_PROD_PUBLIC_KEY ?? "").trim()) webhookPublicKey.prod = privateKeyPem(env.WAFFO_WEBHOOK_PROD_PUBLIC_KEY);
  return new WaffoPancake({
    merchantId: keys.merchantId,
    privateKey: keys.privateKey,
    ...(Object.keys(webhookPublicKey).length ? { webhookPublicKey } : {}),
  });
}

function writeEvent(env, name, props) {
  const occurredAt = new Date().toISOString();
  const row = ["evs_" + randomHex(8), name, "/", JSON.stringify(props ?? {}), occurredAt, null];
  const promise = env.DB?.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(...row)
    .run();
  return promise?.catch(() => {}) ?? Promise.resolve();
}

// Per-visitor per-minute counter (GET /api/pay/plan: 60/min). QA's
// x-shipsite-qa-visit header when present, never the address alone.
export async function underRateLimit(env, request, limit) {
  if (!env.DB) return true;
  const minute = new Date().toISOString().slice(0, 16);
  try {
    env.DB.prepare("DELETE FROM rate_minute WHERE minute < ?").bind(minute).run().catch(() => {});
    const row = await env.DB
      .prepare("INSERT INTO rate_minute (visitor, minute, count) VALUES (?, ?, 1) ON CONFLICT (visitor, minute) DO UPDATE SET count = count + 1 RETURNING count")
      .bind(visitorKey(request), minute)
      .first();
    return (row?.count ?? 1) <= limit;
  } catch {
    return true;
  }
}

export async function handlePayStatus(env) {
  return json({
    keysBound: keysBound(env),
    mode: keysBound(env) ? paymentKeys(env).mode : null,
    project: env.SHIPSITE_PROJECT_ID ?? null,
    store: env.WAFFO_STORE_ID ?? null,
    products: { "pro-pass": env.WAFFO_PRODUCT_PRO_PASS ?? null },
  });
}

function planBody(purchased) {
  const tier = purchased ? PRO_PASS.tier : "free";
  const savedTempos = purchased ? 200 : 5;
  return {
    tier,
    plan: tier,
    saved_tempos: savedTempos,
    purchased,
    paid: purchased,
    limits: { saved_tempos: savedTempos },
    used: {},
    price: purchased ? PRO_PASS : { tier: "free", price_usd: 0, period: "free" },
    plans: {
      free: { tier: "free", price_usd: 0, period: "free", limits: { saved_tempos: 5 } },
      "pro-pass": { tier: "pro-pass", price_usd: PRO_PASS.priceUsd, period: PRO_PASS.period, limits: { saved_tempos: 200 } },
    },
  };
}

export async function handlePayPlan(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
  // An anonymous caller's plan is computable without storage; a caller who
  // presents an account or buyer cookie needs the DB to answer for it.
  const cookieHeader = String(request.headers.get("cookie") ?? "");
  const hasAccountCookies = /(?:^|;\s*)(?:shipsite_session|shipsite_buyer)=/.test(cookieHeader);
  if (!env.DB && !hasAccountCookies) return json(planBody(false));
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  if (!(await underRateLimit(env, request, 60))) return json({ error: "rate_limited", retry_after: "minute" }, 429);

  // ?session_id=<provider checkout session id> or ?order=ord_… : poll a
  // checkout's state after the provider redirects back.
  const sessionId = url.searchParams.get("session_id");
  const orderId = url.searchParams.get("order");
  if (sessionId || orderId) {
    try {
      const row = await env.DB
        .prepare("SELECT id, plan_id, status, updated_at FROM pay_orders WHERE provider_session_id = ? OR id = ? ORDER BY created_at DESC LIMIT 1")
        .bind(String(sessionId ?? ""), String(orderId ?? ""))
        .first();
      if (!row) return json({ error: "order_not_found" }, 404);
      return json({ order_id: row.id, status: row.status, plan: row.plan_id, paid: row.status === "paid" });
    } catch {
      return json({ error: "storage_error" }, 500);
    }
  }

  const session = await sessionOf(env, request);
  const pass = await passOf(env, session, request);
  return json(planBody(pass.purchased === true));
}

function funnelParams(url) {
  const pick = (name, re) => {
    const value = url.searchParams.get(name);
    return value && re.test(value) ? value : null;
  };
  const moment = url.searchParams.get("moment");
  return {
    ref: pick("sfr", SFR_RE),
    offer: pick("offer", FUNNEL_RE),
    variant: pick("variant", FUNNEL_RE),
    moment: moment && FUNNEL_MOMENTS.has(moment) ? moment : null,
    sid: pick("shipsite_sid", SFR_RE),
    landing: typeof url.searchParams.get("shipsite_landing") === "string" ? url.searchParams.get("shipsite_landing").slice(0, 256) : null,
  };
}

// A browser navigation must land on human ground, never on raw JSON: every
// payment GET that cannot proceed answers a redirect to the pricing page,
// which states the situation in words. Scripts keep their JSON errors.
function browserNav(url, reason) {
  const target = new URL("/pricing/", url.origin);
  target.searchParams.set("payment", reason);
  return new Response(null, { status: 303, headers: { location: target.toString(), "cache-control": "no-store" } });
}

export async function handlePayCheckout(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
  // A crawler following a buy link must never open a checkout.
  if (looksLikeCrawler(request)) return json({ error: "forbidden" }, 403);
  if (!env.DB) {
    if (wantsHtml(request)) return browserNav(url, "not_connected");
    return json({ error: "storage_unavailable" }, 503);
  }

  const planId = url.searchParams.get("plan") ?? "pro-pass";
  if (planId !== PRO_PASS.tier || !env.WAFFO_PRODUCT_PRO_PASS) {
    if (wantsHtml(request)) return browserNav(url, "not_connected");
    return json({ error: "invalid_plan" }, 400);
  }

  const session = await sessionOf(env, request);
  // Unsigned visitors are guided to sign-in first, then back to the checkout.
  if (!session) {
    if (wantsHtml(request)) {
      const start = new URL("/api/auth/google/start", url.origin);
      start.searchParams.set("returnTo", url.pathname + url.search);
      return new Response(null, { status: 302, headers: { location: start.toString(), "cache-control": "no-store" } });
    }
    return json({ error: "sign_in_required" }, 401);
  }
  if (!keysBound(env)) {
    if (wantsHtml(request)) return browserNav(url, "not_connected");
    return json({ error: "payment_not_connected" }, 503);
  }

  const funnel = funnelParams(url);
  const orderId = "ord_" + randomHex(8);
  const client = waffoClient(env);
  try {
    const result = await client.checkout.authenticated.create({
      productId: String(env.WAFFO_PRODUCT_PRO_PASS),
      currency: "USD",
      buyerIdentity: session.sub,
      ...(session.email ? { buyerEmail: session.email } : {}),
      orderMerchantExternalId: orderId,
      metadata: {
        shipsite_plan: PRO_PASS.tier,
        shipsite_offer: funnel.offer ?? "",
        shipsite_variant: funnel.variant ?? "",
        shipsite_moment: funnel.moment ?? "",
        shipsite_ref: funnel.ref ?? "",
        shipsite_sid: funnel.sid ?? "",
        ...(funnel.landing ? { shipsite_landing: funnel.landing } : {}),
      },
    });
    const checkoutUrl = String(result?.checkoutUrl ?? "");
    if (!/^https:\/\//.test(checkoutUrl)) throw new Error("no_checkout_url");
    const sessionMatch = checkoutUrl.match(/\/checkout\/([A-Za-z0-9_-]+)/);
    const providerSessionId = sessionMatch ? sessionMatch[1] : null;

    await env.DB
      .prepare(
        "INSERT INTO pay_orders (id, user_google_sub, user_email, plan_id, amount_usd, status, provider_session_id, provider_ref, funnel, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)"
      )
      .bind(
        orderId,
        session.sub,
        session.email ?? null,
        PRO_PASS.tier,
        PRO_PASS.priceUsd,
        providerSessionId,
        providerSessionId ?? "",
        JSON.stringify(funnel),
        Date.now(),
        Date.now()
      )
      .run();

    await writeEvent(env, "checkout_started", {
      plan_id: PRO_PASS.tier,
      offer_id: funnel.offer,
      variant: funnel.variant,
      moment: funnel.moment,
      ref: funnel.ref,
      order_id: providerSessionId ? await sha256B64Url(providerSessionId) : orderId,
      provider: "waffo",
      ...(paymentKeys(env).mode === "test" ? { test: true } : {}),
      ...(request.headers.get("x-shipsite-probe") ? { probe: 1 } : {}),
    });

    return new Response(null, { status: 302, headers: { location: checkoutUrl, "cache-control": "no-store" } });
  } catch (error) {
    await writeEvent(env, "checkout_error", {
      reason: /timeout|network|fetch/i.test(String(error?.message ?? error)) ? "timeout_or_network" : "other",
      ...(paymentKeys(env).mode === "test" ? { test: true } : {}),
      ...(request.headers.get("x-shipsite-probe") ? { probe: 1 } : {}),
    });
    if (wantsHtml(request)) return browserNav(url, "unavailable");
    return json({ error: "checkout_failed" }, 502);
  }
}

// The provider redirects the buyer back here (?order=…&session_id=…). The
// order is looked up, its state confirmed with the provider, the buyer
// cookie set, and the visitor sent on to the pricing page.
export async function handlePayReturn(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
  if (!env.DB) {
    if (wantsHtml(request)) return browserNav(url, "not_connected");
    return json({ error: "storage_unavailable" }, 503);
  }

  const sessionId = url.searchParams.get("session_id");
  const orderId = url.searchParams.get("order");
  if (!sessionId && !orderId) {
    if (wantsHtml(request)) return browserNav(url, "order_missing");
    return json({ error: "order_not_found" }, 404);
  }
  let row;
  try {
    row = await env.DB
      .prepare("SELECT id, plan_id, status, amount_usd, provider_session_id, provider_ref, user_email FROM pay_orders WHERE provider_session_id = ? OR id = ? ORDER BY created_at DESC LIMIT 1")
      .bind(String(sessionId ?? ""), String(orderId ?? ""))
      .first();
  } catch {
    return json({ error: "storage_error" }, 500);
  }
  if (!row) {
    if (wantsHtml(request)) return browserNav(url, "order_missing");
    return json({ error: "order_not_found" }, 404);
  }

  if (row.status === "pending" && keysBound(env)) {
    // Confirm with the provider once; the webhook remains the source of truth.
    try {
      const client = waffoClient(env);
      const payload = await client.graphql.request(
        `query($ref: String!) { payments(filter: { orderMerchantExternalId: { eq: $ref } }) { id orderId status orderMerchantExternalId } }`,
        { ref: row.id }
      );
      const payments = payload?.data?.payments ?? payload?.payments ?? [];
      const paid = payments.some((payment) => /paid|succeed|complet/i.test(String(payment?.status ?? "")));
      if (paid) {
        await env.DB.prepare("UPDATE pay_orders SET status = 'paid', updated_at = ? WHERE id = ?").bind(Date.now(), row.id).run();
        row = { ...row, status: "paid" };
      }
    } catch { /* keep pending: the webhook decides */ }
  }

  const headers = new Headers({ "cache-control": "no-store" });
  if (row.status === "paid") {
    const buyerToken = "buy_" + randomHex(12);
    headers.set("set-cookie", `shipsite_buyer=${buyerToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
    await env.DB.prepare("UPDATE pay_orders SET provider_ref = COALESCE(NULLIF(provider_ref, '') || ' ', '') || ? WHERE id = ?")
      .bind(buyerToken, row.id)
      .run()
      .catch(() => {});
  }
  const target = new URL("/pricing/", url.origin);
  target.searchParams.set(row.status === "paid" ? "purchased" : "pending", "1");
  target.searchParams.set("order", row.id);
  if (wantsHtml(request)) {
    headers.set("location", target.toString());
    return new Response(null, { status: 303, headers });
  }
  return json({ order_id: row.id, status: row.status, plan: row.plan_id }, 200, Object.fromEntries(headers));
}

export async function handlePayPortal(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
  if (!env.DB) {
    if (wantsHtml(request)) return browserNav(url, "not_connected");
    return json({ error: "storage_unavailable" }, 503);
  }
  const session = await sessionOf(env, request);
  if (!session) {
    if (wantsHtml(request)) {
      const start = new URL("/api/auth/google/start", url.origin);
      start.searchParams.set("returnTo", "/api/pay/portal");
      return new Response(null, { status: 302, headers: { location: start.toString(), "cache-control": "no-store" } });
    }
    return json({ error: "sign_in_required" }, 401);
  }
  if (!keysBound(env)) {
    if (wantsHtml(request)) return browserNav(url, "not_connected");
    return json({ error: "payment_not_connected" }, 503);
  }
  const pass = await passOf(env, session, request);
  return json({
    purchased: pass.purchased === true,
    purchase_date: pass.purchaseDate ? new Date(Number(pass.purchaseDate)).toISOString() : null,
    subscription: false,
  });
}

// Webhook events: once per provider event id (webhook_events), grants and
// refunds written here, never by page code. The signature is verified with
// the SDK's embedded per-environment public keys (or the owner's overrides).
export async function handlePayWebhook(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const client = waffoClient(env);
  if (!client) return json({ error: "payment_not_connected" }, 503);

  let raw;
  try {
    raw = await request.text();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const signature = request.headers.get("x-waffo-signature") ?? "";
  let event;
  try {
    event = client.webhooks.verify(raw, signature, { environment: paymentKeys(env).mode === "test" ? "test" : "prod" });
  } catch {
    return json({ error: "invalid_signature" }, 401);
  }
  const eventType = String(event?.eventType ?? event?.type ?? "");
  const data = event?.data ?? {};
  const eventId = String(event?.id ?? event?.eventId ?? "");
  if (!eventType) return json({ error: "bad_request", field: "eventType" }, 400);

  if (eventId) {
    try {
      const applied = await env.DB.prepare("INSERT INTO webhook_events (id, applied_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING RETURNING id")
        .bind(eventId, Date.now())
        .first();
      if (!applied) return json({ ok: true, duplicate: true });
    } catch { /* a verification replay error must not drop the event */ }
  }

  const orderRef = String(data.orderMerchantExternalId ?? "");
  const paidLike = /order\.completed|checkout\.completed|payment\.(paid|succeeded)|subscription\.activated/i.test(eventType);
  const refundLike = /refund\.(succeeded|completed)|chargeback\./i.test(eventType);

  if (paidLike || refundLike) {
    let order = null;
    if (orderRef) {
      order = await env.DB.prepare("SELECT id, plan_id, status, amount_usd, user_email, funnel FROM pay_orders WHERE id = ?").bind(orderRef).first().catch(() => null);
    }
    if (!order) {
      const sessionRef = String(data.sessionId ?? data.orderId ?? "");
      if (sessionRef) {
        order = await env.DB.prepare("SELECT id, plan_id, status, amount_usd, user_email, funnel FROM pay_orders WHERE provider_session_id = ? OR provider_ref = ? ORDER BY created_at DESC LIMIT 1")
          .bind(sessionRef, sessionRef)
          .first()
          .catch(() => null);
      }
    }
    if (order) {
      const metadata = typeof data.orderMetadata === "object" && data.orderMetadata ? data.orderMetadata : {};
      const funnel = (() => {
        try { return JSON.parse(order.funnel ?? "{}"); } catch { return {}; }
      })();
      const amount = Number(data.amountUsd ?? data.amount_usd ?? data.totalUsd ?? order.amount_usd ?? PRO_PASS.priceUsd);
      if (paidLike && order.status !== "paid") {
        await env.DB.prepare("UPDATE pay_orders SET status = 'paid', provider_ref = COALESCE(NULLIF(provider_ref, '') || ' ', '') || ?, updated_at = ? WHERE id = ?")
          .bind(String(data.paymentId ?? data.orderId ?? eventId).slice(0, 120), Date.now(), order.id)
          .run()
          .catch(() => {});
        await writeEvent(env, "checkout_completed", {
          plan: order.plan_id,
          amount_usd: amount,
          ...(paymentKeys(env).mode === "test" ? { test: true } : {}),
        });
        await writeEvent(env, "purchase", {
          plan: order.plan_id,
          amount_usd: amount,
          ...(funnel.offer || metadata.shipsite_offer ? { offer: funnel.offer ?? metadata.shipsite_offer } : {}),
          ...(funnel.sid || metadata.shipsite_sid ? { sid: funnel.sid ?? metadata.shipsite_sid } : {}),
          ...(funnel.landing || metadata.shipsite_landing ? { landing: funnel.landing ?? metadata.shipsite_landing } : {}),
          ...(paymentKeys(env).mode === "test" ? { test: true } : {}),
        });
      }
      if (refundLike && order.status !== "refunded") {
        await env.DB.prepare("UPDATE pay_orders SET status = 'refunded', updated_at = ? WHERE id = ?").bind(Date.now(), order.id).run().catch(() => {});
        await writeEvent(env, "refund", {
          plan: order.plan_id,
          amount_usd: Number(data.refundAmountUsd ?? amount),
          ...(paymentKeys(env).mode === "test" ? { test: true } : {}),
        });
      }
    }
  }
  return json({ ok: true });
}
