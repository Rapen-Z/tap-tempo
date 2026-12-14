-- The site's event log: the page kit's /api/_site/events posts and the
-- Worker's payment routes write checkout_started / purchase / refund rows
-- ("evs_" ids). Aggregate events (no sid) keep no identifier at all.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_time ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name);
