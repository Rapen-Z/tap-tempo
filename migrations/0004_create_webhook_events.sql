-- Webhook idempotency: the id of every applied provider event, so a
-- redelivered event (Waffo retries, two endpoints) grants nothing twice.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  applied_at INTEGER NOT NULL
);
