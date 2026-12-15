-- One row per Pro Pass checkout, created when the Worker opens the provider
-- checkout and updated by the webhook/return when the payment completes or
-- is refunded. provider_ref carries every provider id later events arrive
-- with (the Waffo order and payment ids, kept space-separated);
-- provider_session_id is the checkout session id /api/pay/return looks up.
CREATE TABLE IF NOT EXISTS pay_orders (
  id TEXT PRIMARY KEY,
  user_google_sub TEXT,
  user_email TEXT,
  plan_id TEXT NOT NULL DEFAULT 'pro-pass',
  amount_usd NUMERIC,
  status TEXT NOT NULL,
  provider_session_id TEXT,
  provider_ref TEXT,
  funnel TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_pay_orders_user ON pay_orders (user_google_sub, status);
CREATE INDEX IF NOT EXISTS idx_pay_orders_ref ON pay_orders (provider_ref);
CREATE INDEX IF NOT EXISTS idx_pay_orders_session ON pay_orders (provider_session_id);
