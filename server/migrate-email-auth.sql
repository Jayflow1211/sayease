CREATE TABLE IF NOT EXISTS users_email_auth (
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

INSERT OR IGNORE INTO users_email_auth (
  id, google_sub, email, name, created_at, used_seconds, plan, pro_until,
  subscription_id, paddle_price_id, paddle_transaction_id, paddle_customer_id
)
SELECT
  id, google_sub, email, name, created_at, used_seconds, plan, pro_until,
  subscription_id, paddle_price_id, paddle_transaction_id, paddle_customer_id
FROM users;

DROP TABLE users;
ALTER TABLE users_email_auth RENAME TO users;
CREATE INDEX IF NOT EXISTS users_email ON users (email);

CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
