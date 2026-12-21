CREATE TABLE IF NOT EXISTS inventory_units (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  serial_number TEXT NOT NULL CHECK (length(trim(serial_number)) > 0),
  serial_key TEXT GENERATED ALWAYS AS (upper(trim(serial_number))) STORED UNIQUE,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('received', 'available', 'reserved', 'sold', 'returned', 'damaged', 'retired')),
  condition TEXT,
  warehouse TEXT,
  bin_location TEXT,
  supplier_reference TEXT,
  purchase_order_reference TEXT,
  sales_order_reference TEXT,
  cost_cents INTEGER CHECK (cost_cents >= 0),
  received_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS inventory_units_product_status ON inventory_units (product_id, status);

CREATE TABLE IF NOT EXISTS inventory_unit_events (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES inventory_units(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  actor_reference TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS inventory_unit_events_unit ON inventory_unit_events (unit_id, created_at);

ALTER TABLE inventory_units ENABLE ROW LEVEL SECURITY;

ALTER TABLE inventory_unit_events ENABLE ROW LEVEL SECURITY;
