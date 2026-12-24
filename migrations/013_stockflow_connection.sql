-- The shared CEB database may already have inventory_units from StockFlow.
-- Keep this migration safe to run after that earlier serial schema.
ALTER TABLE inventory_units ADD COLUMN IF NOT EXISTS scanner TEXT;

CREATE INDEX IF NOT EXISTS inventory_units_updated ON inventory_units (updated_at DESC, id DESC);
