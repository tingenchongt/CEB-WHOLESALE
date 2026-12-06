ALTER TABLE quote_request_items ADD COLUMN offered_quantity INTEGER;
ALTER TABLE quote_request_items ADD COLUMN unit_price_cents INTEGER;
ALTER TABLE quote_request_items ADD COLUMN customer_note TEXT;
ALTER TABLE quote_request_items ADD COLUMN excluded INTEGER NOT NULL DEFAULT 0;

UPDATE quote_request_items SET offered_quantity = quantity WHERE offered_quantity IS NULL;
UPDATE quote_requests SET status = 'quoted' WHERE status = 'replied';

ALTER TABLE quote_requests ADD COLUMN recipient_email TEXT;
ALTER TABLE quote_requests ADD COLUMN quote_subject TEXT;
ALTER TABLE quote_requests ADD COLUMN quote_greeting TEXT;
ALTER TABLE quote_requests ADD COLUMN quote_message TEXT;
ALTER TABLE quote_requests ADD COLUMN valid_until TEXT;
ALTER TABLE quote_requests ADD COLUMN shipping_cents INTEGER;
ALTER TABLE quote_requests ADD COLUMN tax_cents INTEGER;
ALTER TABLE quote_requests ADD COLUMN customer_terms TEXT;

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

CREATE UNIQUE INDEX quote_sends_idempotency_uidx ON quote_sends (idempotency_key);
CREATE INDEX quote_sends_request_idx ON quote_sends (request_id, revision);
