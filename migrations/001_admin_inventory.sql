CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  success INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_rows (
  id TEXT PRIMARY KEY,
  source_title TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  category TEXT NOT NULL,
  model TEXT,
  sku TEXT,
  upc TEXT,
  raw_identifier TEXT,
  item TEXT,
  stock INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  image TEXT NOT NULL,
  source_card_page INTEGER,
  source_stock_page INTEGER,
  snapshot_date TEXT NOT NULL,
  review_flags TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  group_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  category TEXT NOT NULL,
  model TEXT,
  sku TEXT,
  upc TEXT,
  raw_identifier TEXT,
  item TEXT,
  source_title TEXT NOT NULL,
  image TEXT NOT NULL,
  price_cents INTEGER,
  stock_qty INTEGER,
  snapshot_date TEXT,
  inventory_updated_at TEXT,
  visibility TEXT NOT NULL DEFAULT 'visible',
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_sources (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES source_rows(id),
  PRIMARY KEY (product_id, source_id)
);

CREATE TABLE IF NOT EXISTS inventory_audit (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  admin_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  field TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS login_attempts_created_at ON login_attempts (created_at);
CREATE INDEX IF NOT EXISTS inventory_audit_product ON inventory_audit (product_id, created_at);
