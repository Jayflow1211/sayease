CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  os TEXT NOT NULL DEFAULT '',
  install_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS waitlist_created ON waitlist (created_at);
