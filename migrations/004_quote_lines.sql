ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'new';
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS internal_note TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS download_token TEXT;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS updated_at TEXT;

UPDATE quote_requests SET status = 'new' WHERE status IS NULL;
UPDATE quote_requests SET updated_at = created_at WHERE updated_at IS NULL;
UPDATE quote_requests SET reference = 'QR-LEGACY-' || replace(id, '-', '') WHERE reference IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS quote_requests_reference_uidx ON quote_requests (reference);
CREATE UNIQUE INDEX IF NOT EXISTS quote_requests_idempotency_uidx ON quote_requests (idempotency_key);

CREATE TABLE IF NOT EXISTS quote_request_items (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  product_id TEXT,
  product_name TEXT NOT NULL,
  product_brand TEXT,
  product_model TEXT,
  product_sku TEXT,
  product_upc TEXT,
  product_image TEXT,
  quantity INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);

INSERT INTO quote_request_items (
  id, request_id, product_id, product_name, product_brand, product_model, product_sku, product_upc, product_image, quantity, sort_order
)
SELECT
  id || '-item',
  id,
  product_id,
  COALESCE(NULLIF(product_name, ''), 'Catalog item'),
  NULL,
  product_model,
  NULL,
  product_upc,
  NULL,
  COALESCE(quantity, 1),
  0
FROM quote_requests
WHERE (product_id IS NOT NULL OR (product_name IS NOT NULL AND product_name <> ''))
  AND NOT EXISTS (
    SELECT 1 FROM quote_request_items WHERE quote_request_items.request_id = quote_requests.id
  );
