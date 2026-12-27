-- Pro Pass cloud beat sync (跨设备保存): one row per saved beat, scoped to
-- the signed-in account. id is globally unique (PRIMARY KEY); user_id is the
-- account key (the shipsite_sessions user_sub, or "buyer:<token>" for a
-- guest purchase until it is bound to an account). tempo is the beat's JSON
-- payload exactly as the client stores it locally; created_at/updated_at are
-- epoch milliseconds. Free tier stays browser-local (5 beats) and never
-- touches this table.
CREATE TABLE IF NOT EXISTS beats (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tempo TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_beats_user ON beats (user_id, updated_at);

-- The Pro per-account cap of 200 rows is enforced at query level, not by a
-- schema constraint (D1/SQLite has no per-account limit). Before inserting a
-- row, the caller keeps only the newest 200 for that account, then inserts:
--
--   DELETE FROM beats WHERE user_id = ? AND id NOT IN (
--     SELECT id FROM beats WHERE user_id = ?
--     ORDER BY updated_at DESC, created_at DESC LIMIT 200
--   );
--   INSERT INTO beats (id, user_id, tempo, created_at, updated_at)
--     VALUES (?, ?, ?, ?, ?)
--   ON CONFLICT (id) DO UPDATE SET tempo = excluded.tempo, updated_at = excluded.updated_at;
