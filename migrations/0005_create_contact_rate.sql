-- Contact rate limiting: 5 messages per visitor per UTC day (no more than a
-- counter and the coarse ip hash is kept; rows older than 30 days are purged
-- on write).
CREATE TABLE IF NOT EXISTS contact_rate (
  ip TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (ip, day)
);
