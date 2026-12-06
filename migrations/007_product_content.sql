CREATE TABLE IF NOT EXISTS product_content (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  description TEXT,
  specs TEXT NOT NULL DEFAULT '[]',
  gallery TEXT NOT NULL DEFAULT '[]',
  included_items TEXT NOT NULL DEFAULT '[]',
  source_url TEXT,
  source_sku TEXT,
  source_model TEXT,
  source_upc TEXT,
  match_status TEXT NOT NULL DEFAULT 'unmatched',
  verified_at TEXT,
  publish_status TEXT NOT NULL DEFAULT 'draft',
  updated_at TEXT NOT NULL
);
