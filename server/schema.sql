CREATE TABLE IF NOT EXISTS installs (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  used_seconds REAL NOT NULL DEFAULT 0,
  plan TEXT NOT NULL DEFAULT 'free',
  pro_until INTEGER,
  license_key TEXT,
  license_instance TEXT,
  subscription_id TEXT,
  paddle_price_id TEXT,
  paddle_transaction_id TEXT,
  paddle_customer_id TEXT,
  email TEXT,
  user_id TEXT
);

CREATE INDEX IF NOT EXISTS installs_subscription ON installs (subscription_id);
CREATE INDEX IF NOT EXISTS installs_user ON installs (user_id);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  used_seconds REAL NOT NULL DEFAULT 0,
  plan TEXT NOT NULL DEFAULT 'free',
  pro_until INTEGER,
  subscription_id TEXT,
  paddle_price_id TEXT,
  paddle_transaction_id TEXT,
  paddle_customer_id TEXT
);

CREATE INDEX IF NOT EXISTS users_email ON users (email);

CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  install_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_install ON sessions (install_id);

CREATE TABLE IF NOT EXISTS daily_usage (
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  seconds REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (key, day)
);

CREATE TABLE IF NOT EXISTS checkout_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  install_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  transaction_id TEXT,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS checkout_events_install ON checkout_events (install_id);
CREATE INDEX IF NOT EXISTS checkout_events_created ON checkout_events (created_at);

CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  os TEXT NOT NULL DEFAULT '',
  install_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS waitlist_created ON waitlist (created_at);
