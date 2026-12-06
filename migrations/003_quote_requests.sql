CREATE TABLE IF NOT EXISTS quote_requests (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  company TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  inquiry_type TEXT NOT NULL,
  product_id TEXT,
  product_name TEXT,
  product_model TEXT,
  product_upc TEXT,
  quantity INTEGER,
  delivery_country TEXT NOT NULL,
  city_postal TEXT,
  message TEXT,
  created_at TEXT NOT NULL
);
