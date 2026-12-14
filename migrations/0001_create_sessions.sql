-- Sign-in sessions (QA signs a test buyer in with a row in this exact
-- shape: id, token_hash = the shipsite_session cookie token's SHA-256 hex,
-- user_sub, user_email, expires_at as an ISO time). One active session per
-- account: a new sign-in replaces the older rows (the route deletes them
-- after insert). Expired sessions are purged after 30 days.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  user_sub TEXT,
  user_email TEXT,
  user_name TEXT,
  user_picture TEXT,
  created_at TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_token ON shipsite_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_sub ON shipsite_sessions (user_sub);
