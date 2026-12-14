-- Per-visitor per-minute counters for routes whose contract names a
-- per-minute rate limit (GET /api/pay/plan: 60/min). The visitor key is
-- QA's x-shipsite-qa-visit header when it is present, else the coarse ip
-- hash. Rows older than 30 days are purged on write.
CREATE TABLE IF NOT EXISTS rate_minute (
  visitor TEXT NOT NULL,
  minute TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (visitor, minute)
);
