ALTER TABLE inventory_units ADD COLUMN IF NOT EXISTS stockflow_counted_item TEXT;

UPDATE inventory_units SET stockflow_counted_item = 'existing' WHERE stockflow_counted_item IS NULL AND (product_id IS NOT NULL OR COALESCE(BTRIM(entered_model), '') <> '' OR COALESCE(BTRIM(entered_sku), '') <> '' OR COALESCE(BTRIM(entered_upc), '') <> '');
