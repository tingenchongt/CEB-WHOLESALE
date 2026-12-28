ALTER TABLE quote_request_items ADD COLUMN IF NOT EXISTS offered_quantity INTEGER;
ALTER TABLE quote_request_items ADD COLUMN IF NOT EXISTS unit_price_cents INTEGER;
ALTER TABLE quote_request_items ADD COLUMN IF NOT EXISTS customer_note TEXT;
ALTER TABLE quote_request_items ADD COLUMN IF NOT EXISTS excluded INTEGER NOT NULL DEFAULT 0;

UPDATE quote_request_items SET offered_quantity = quantity WHERE offered_quantity IS NULL;
UPDATE quote_requests SET status = 'quoted' WHERE status = 'replied';

ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS recipient_email TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS quote_subject TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS quote_greeting TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS quote_message TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS valid_until TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS shipping_cents INTEGER;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS tax_cents INTEGER;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS customer_terms TEXT;

CREATE TABLE IF NOT EXISTS quote_sends (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  pdf_base64 TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  sender_admin_id TEXT,
  sender_email TEXT,
  status TEXT NOT NULL,
  provider_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  accepted_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS quote_sends_idempotency_uidx ON quote_sends (idempotency_key);
CREATE INDEX IF NOT EXISTS quote_sends_request_idx ON quote_sends (request_id, revision);
