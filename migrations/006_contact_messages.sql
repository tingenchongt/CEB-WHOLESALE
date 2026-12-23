CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  topic TEXT NOT NULL,
  order_reference TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS contact_messages_idempotency_uidx ON contact_messages (idempotency_key);
