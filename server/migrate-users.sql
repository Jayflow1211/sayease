ALTER TABLE installs ADD COLUMN user_id TEXT;
CREATE INDEX IF NOT EXISTS installs_user ON installs (user_id);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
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

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  install_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_install ON sessions (install_id);
