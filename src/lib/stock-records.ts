import { randomUUID } from "node:crypto";
import { sql, withTransaction } from "./db.ts";

export const UNIT_STATUSES = ["received", "available", "reserved", "sold", "returned", "damaged", "retired"] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export type ListingMatch = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  item: string | null;
  image: string;
  stockQty: number | null;
  visibility: "visible" | "archived";
  recordedUnits: number;
  availableUnits: number;
};

export type StockRecord = {
  id: string;
  productId: string;
  serialNumber: string;
  status: UnitStatus;
  condition: string | null;
  warehouse: string | null;
  binLocation: string | null;
  supplierReference: string | null;
  purchaseOrderReference: string | null;
  salesOrderReference: string | null;
  receivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  name: string;
  brand: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  listingStock: number | null;
  visibility: "visible" | "archived";
};

export type StockEvent = {
  id: string;
  eventType: string;
  previousStatus: string | null;
  newStatus: string | null;
  actorReference: string;
  notes: string | null;
  createdAt: string;
};

type AdminActor = { id: string; email: string };

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function stamp(): string {
  return new Date().toISOString();
}

function isStatus(value: string): value is UnitStatus {
  return (UNIT_STATUSES as readonly string[]).includes(value);
}

function listingStock(confirmed: number | null, sourceStocks: Array<number | string> | null): number | null {
  if (confirmed != null) return Number(confirmed);
  const values = [...new Set((sourceStocks ?? []).map((value) => Number(value)).filter((value) => Number.isFinite(value)))];
  return values.length === 1 ? values[0] ?? null : null;
}

export async function recordedCounts(): Promise<Map<string, { recorded: number; available: number }>> {
  const rows = await sql<{ product_id: string; recorded: number | string; available: number | string }>(
    `SELECT product_id,
            COUNT(*) AS recorded,
            COUNT(*) FILTER (WHERE status = 'available') AS available
     FROM inventory_units
     GROUP BY product_id`,
  );
  return new Map(rows.map((row) => [row.product_id, { recorded: Number(row.recorded), available: Number(row.available) }]));
}

export async function searchListings(query: string): Promise<ListingMatch[]> {
  const needle = query.trim();
  if (needle.length < 2) return [];
  const like = `%${needle.replace(/[%_]/g, "")}%`;
  const rows = await sql<{
    id: string;
    name: string;
    brand: string;
    category: string;
    model: string | null;
    sku: string | null;
    upc: string | null;
    item: string | null;
    image: string;
    stock_qty: number | null;
    visibility: "visible" | "archived";
    recorded: number | string;
    available: number | string;
    source_stocks: Array<number | string> | null;
  }>(
    `SELECT p.id, p.name, p.brand, p.category, p.model, p.sku, p.upc, p.item, p.image, p.stock_qty, p.visibility,
            COUNT(u.id) AS recorded,
            COUNT(u.id) FILTER (WHERE u.status = 'available') AS available,
            ARRAY(
              SELECT s.stock FROM product_sources ps
              JOIN source_rows s ON s.id = ps.source_id
              WHERE ps.product_id = p.id
            ) AS source_stocks
     FROM products p
     LEFT JOIN inventory_units u ON u.product_id = p.id
     WHERE p.id ILIKE $1
        OR p.name ILIKE $1
        OR COALESCE(p.model, '') ILIKE $1
        OR COALESCE(p.sku, '') ILIKE $1
        OR COALESCE(p.upc, '') ILIKE $1
        OR COALESCE(p.item, '') ILIKE $1
     GROUP BY p.id
     ORDER BY
       CASE WHEN lower(p.id) = lower($2) OR lower(COALESCE(p.sku, '')) = lower($2) OR COALESCE(p.upc, '') = $2 THEN 0 ELSE 1 END,
       p.name
     LIMIT 20`,
    [like, needle],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    model: row.model,
    sku: row.sku,
    upc: row.upc,
    item: row.item,
    image: row.image,
    stockQty: listingStock(row.stock_qty, row.source_stocks),
    visibility: row.visibility,
    recordedUnits: Number(row.recorded),
    availableUnits: Number(row.available),
  }));
}

export async function listStockRecords(query = ""): Promise<StockRecord[]> {
  const needle = query.trim();
  const like = needle === "" ? null : `%${needle.replace(/[%_]/g, "")}%`;
  const rows = await sql<{
    id: string;
    product_id: string;
    serial_number: string;
    status: UnitStatus;
    condition: string | null;
    warehouse: string | null;
    bin_location: string | null;
    supplier_reference: string | null;
    purchase_order_reference: string | null;
    sales_order_reference: string | null;
    received_at: string | null;
    created_at: string;
    updated_at: string;
    name: string;
    brand: string;
    model: string | null;
    sku: string | null;
    upc: string | null;
    stock_qty: number | null;
    visibility: "visible" | "archived";
    source_stocks: Array<number | string> | null;
  }>(
    `SELECT u.id, u.product_id, u.serial_number, u.status, u.condition, u.warehouse, u.bin_location,
            u.supplier_reference, u.purchase_order_reference, u.sales_order_reference,
            u.received_at, u.created_at, u.updated_at,
            p.name, p.brand, p.model, p.sku, p.upc, p.stock_qty, p.visibility,
            ARRAY(
              SELECT s.stock FROM product_sources ps
              JOIN source_rows s ON s.id = ps.source_id
              WHERE ps.product_id = p.id
            ) AS source_stocks
     FROM inventory_units u
     JOIN products p ON p.id = u.product_id
     WHERE $1::text IS NULL
        OR u.serial_number ILIKE $1
        OR u.product_id ILIKE $1
        OR p.name ILIKE $1
        OR COALESCE(p.model, '') ILIKE $1
        OR COALESCE(p.sku, '') ILIKE $1
        OR COALESCE(p.upc, '') ILIKE $1
        OR COALESCE(u.warehouse, '') ILIKE $1
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT 200`,
    [like],
  );
  return rows.map((row) => ({
    id: row.id,
    productId: row.product_id,
    serialNumber: row.serial_number,
    status: row.status,
    condition: row.condition,
    warehouse: row.warehouse,
    binLocation: row.bin_location,
    supplierReference: row.supplier_reference,
    purchaseOrderReference: row.purchase_order_reference,
    salesOrderReference: row.sales_order_reference,
    receivedAt: row.received_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    name: row.name,
    brand: row.brand,
    model: row.model,
    sku: row.sku,
    upc: row.upc,
    listingStock: listingStock(row.stock_qty, row.source_stocks),
    visibility: row.visibility,
  }));
}

export async function getStockRecord(unitId: string): Promise<StockRecord | null> {
  const rows = await sql<{ serial_number: string }>("SELECT serial_number FROM inventory_units WHERE id = $1", [unitId]);
  const serial = rows[0]?.serial_number;
  if (!serial) return null;
  return (await listStockRecords(serial)).find((row) => row.id === unitId) ?? null;
}

export async function listUnitEvents(unitId: string): Promise<StockEvent[]> {
  const rows = await sql<{
    id: string;
    event_type: string;
    previous_status: string | null;
    new_status: string | null;
    actor_reference: string;
    notes: string | null;
    created_at: string;
  }>(
    `SELECT id, event_type, previous_status, new_status, actor_reference, notes, created_at
     FROM inventory_unit_events
     WHERE unit_id = $1
     ORDER BY created_at DESC, id DESC`,
    [unitId],
  );
  return rows.map((row) => ({
    id: row.id,
    eventType: row.event_type,
    previousStatus: row.previous_status,
    newStatus: row.new_status,
    actorReference: row.actor_reference,
    notes: row.notes,
    createdAt: row.created_at,
  }));
}

export async function receiveUnit(input: {
  productId?: unknown;
  serialNumber?: unknown;
  warehouse?: unknown;
  condition?: unknown;
  binLocation?: unknown;
  supplierReference?: unknown;
  purchaseOrderReference?: unknown;
  notes?: unknown;
}, admin: AdminActor): Promise<{ error: string } | { record: StockRecord }> {
  const productId = textOrNull(input.productId) ?? "";
  const serialNumber = textOrNull(input.serialNumber) ?? "";
  const warehouse = textOrNull(input.warehouse);
  const condition = textOrNull(input.condition);
  const binLocation = textOrNull(input.binLocation);
  const supplierReference = textOrNull(input.supplierReference);
  const purchaseOrderReference = textOrNull(input.purchaseOrderReference);
  const notes = textOrNull(input.notes);
  if (!productId) return { error: "Choose a website listing before recording a unit." };
  if (!serialNumber) return { error: "Enter the serial number." };
  if (serialNumber.length > 200) return { error: "Serial number is too long." };
  if ((warehouse?.length ?? 0) > 120 || (binLocation?.length ?? 0) > 120) return { error: "Warehouse or bin is too long." };
  if ((condition?.length ?? 0) > 80) return { error: "Condition is too long." };
  if ((supplierReference?.length ?? 0) > 120 || (purchaseOrderReference?.length ?? 0) > 120) {
    return { error: "Supplier or purchase order reference is too long." };
  }
  if ((notes?.length ?? 0) > 500) return { error: "Notes are too long." };

  try {
    const unitId = await withTransaction(async (run) => {
      const products = await run<{ id: string }>("SELECT id FROM products WHERE id = $1", [productId]);
      if (!products[0]) throw new Error("Listing not found.");
      const duplicate = await run<{ id: string }>(
        "SELECT id FROM inventory_units WHERE serial_key = upper(trim($1))",
        [serialNumber],
      );
      if (duplicate[0]) throw new Error("That serial number is already recorded.");
      const now = stamp();
      const id = randomUUID();
      await run(
        `INSERT INTO inventory_units (
           id, product_id, serial_number, status, condition, warehouse, bin_location,
           supplier_reference, purchase_order_reference, received_at, created_at, updated_at
         ) VALUES ($1, $2, $3, 'available', $4, $5, $6, $7, $8, $9, $9, $9)`,
        [id, productId, serialNumber, condition, warehouse, binLocation, supplierReference, purchaseOrderReference, now],
      );
      await run(
        `INSERT INTO inventory_unit_events (
           id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
         ) VALUES ($1, $2, 'receive', NULL, 'available', $3, $4, $5)`,
        [randomUUID(), id, admin.email, notes ?? "Received in website admin", now],
      );
      return id;
    });
    const records = await listStockRecords(serialNumber);
    const record = records.find((row) => row.id === unitId);
    if (!record) return { error: "The unit was saved but could not be reloaded." };
    return { record };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The unit could not be recorded.";
    if (message === "Listing not found." || message === "That serial number is already recorded.") return { error: message };
    if (/unique|duplicate/i.test(message)) return { error: "That serial number is already recorded." };
    return { error: "The unit could not be recorded." };
  }
}

export async function updateUnitStatus(unitId: string, input: {
  status?: unknown;
  salesOrderReference?: unknown;
  notes?: unknown;
}, admin: AdminActor): Promise<{ error: string } | { record: StockRecord; events: StockEvent[] }> {
  const status = textOrNull(input.status) ?? "";
  const salesOrderReference = textOrNull(input.salesOrderReference);
  const notes = textOrNull(input.notes);
  if (!isStatus(status)) return { error: "Choose a valid status." };
  if ((salesOrderReference?.length ?? 0) > 120) return { error: "Sales order reference is too long." };
  if ((notes?.length ?? 0) > 500) return { error: "Notes are too long." };

  try {
    await withTransaction(async (run) => {
      const rows = await run<{ id: string; status: string; serial_number: string }>(
        "SELECT id, status, serial_number FROM inventory_units WHERE id = $1",
        [unitId],
      );
      const current = rows[0];
      if (!current) throw new Error("Unit not found.");
      if (current.status === status && salesOrderReference == null && notes == null) {
        throw new Error("No status change to save.");
      }
      const now = stamp();
      await run(
        `UPDATE inventory_units
         SET status = $2,
             sales_order_reference = COALESCE($3, sales_order_reference),
             updated_at = $4
         WHERE id = $1`,
        [unitId, status, salesOrderReference, now],
      );
      await run(
        `INSERT INTO inventory_unit_events (
           id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
         ) VALUES ($1, $2, 'status', $3, $4, $5, $6, $7)`,
        [randomUUID(), unitId, current.status, status, admin.email, notes, now],
      );
    });
    const record = await getStockRecord(unitId);
    if (!record) return { error: "The unit was updated but could not be reloaded." };
    return { record, events: await listUnitEvents(unitId) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The unit could not be updated.";
    if (message === "Unit not found." || message === "No status change to save.") return { error: message };
    return { error: "The unit could not be updated." };
  }
}
