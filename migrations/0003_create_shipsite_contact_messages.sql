-- The contact form's messages, read by the owner through the Studio inbox.
-- Shape fixed by owner-accounts.md: rows in another shape never reach the
-- inbox. id is "msg_" plus 16 lowercase hex characters, path is the page the
-- message was sent from, payload the JSON object with name/email/message and
-- any other field the form has, created_at an ISO time.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
