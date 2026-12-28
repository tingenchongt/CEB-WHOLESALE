import { randomUUID } from "node:crypto";
import { manufacturerPartNumber, manufacturerParts } from "./catalog-policy.ts";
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
  productId: string | null;
  serialNumber: string;
  status: UnitStatus;
  condition: string | null;
  warehouse: string | null;
  binLocation: string | null;
  supplierReference: string | null;
  purchaseOrderReference: string | null;
  salesOrderReference: string | null;
  costCents: number | null;
  scanner: string | null;
  receivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  name: string | null;
  brand: string | null;
  model: string | null;
  sku: string | null;
  upc: string | null;
  partNumber: string | null;
  listingStock: number | null;
  visibility: "visible" | "archived" | null;
};

export type ListingLookup = {
  id: string;
  brand: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  partNumber: string | null;
  costCents: number | null;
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

function listingPartNumber(productId: string | null, model: string | null): string | null {
  if (!productId) return null;
  return manufacturerPartNumber(productId) ?? (model?.trim() || null);
}

function listingStock(confirmed: number | null, sourceStocks: Array<number | string> | null): number | null {
  if (confirmed != null) return Number(confirmed);
  const values = [...new Set((sourceStocks ?? []).map((value) => Number(value)).filter((value) => Number.isFinite(value)))];
  return values.length === 1 ? values[0] ?? null : null;
}

export type StockConnectionSummary = {
  recordedUnits: number;
  availableUnits: number;
  stockFlowReceipts: number;
  lastUpdatedAt: string | null;
  lastStockFlowAt: string | null;
};

export async function stockConnectionSummary(): Promise<StockConnectionSummary> {
  const totals = await sql<{
    recorded: number | string;
    available: number | string;
    last_updated: string | null;
  }>(
    `SELECT COUNT(*) AS recorded,
            COUNT(*) FILTER (WHERE status = 'available') AS available,
            MAX(updated_at) AS last_updated
     FROM inventory_units`,
  );
  const stockFlow = await sql<{ receipts: number | string; last_receipt: string | null }>(
    `SELECT COUNT(*) AS receipts, MAX(created_at) AS last_receipt
     FROM inventory_unit_events
     WHERE notes ILIKE '%StockFlow%'`,
  );
  return {
    recordedUnits: Number(totals[0]?.recorded ?? 0),
    availableUnits: Number(totals[0]?.available ?? 0),
    stockFlowReceipts: Number(stockFlow[0]?.receipts ?? 0),
    lastUpdatedAt: totals[0]?.last_updated ?? null,
    lastStockFlowAt: stockFlow[0]?.last_receipt ?? null,
  };
}

export async function recordedCounts(): Promise<Map<string, { recorded: number; available: number }>> {
  const rows = await sql<{ product_id: string; recorded: number | string; available: number | string }>(
    `SELECT product_id,
            COUNT(*) AS recorded,
            COUNT(*) FILTER (WHERE status = 'available') AS available
     FROM inventory_units
     WHERE product_id IS NOT NULL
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
    product_id: string | null;
    serial_number: string;
    status: UnitStatus;
    condition: string | null;
    warehouse: string | null;
    bin_location: string | null;
    supplier_reference: string | null;
    purchase_order_reference: string | null;
    sales_order_reference: string | null;
    cost_cents: number | null;
    scanner: string | null;
    received_at: string | null;
    created_at: string;
    updated_at: string;
    name: string | null;
    brand: string | null;
    model: string | null;
    sku: string | null;
    upc: string | null;
    stock_qty: number | null;
    visibility: "visible" | "archived" | null;
    source_stocks: Array<number | string> | null;
  }>(
    `SELECT u.id, u.product_id, u.serial_number, u.status, u.condition, u.warehouse, u.bin_location,
            u.supplier_reference, u.purchase_order_reference, u.sales_order_reference,
            u.cost_cents, u.scanner, u.received_at, u.created_at, u.updated_at,
            p.name, p.brand, p.model, p.sku, p.upc, p.stock_qty, p.visibility,
            ARRAY(
              SELECT s.stock FROM product_sources ps
              JOIN source_rows s ON s.id = ps.source_id
              WHERE ps.product_id = p.id
            ) AS source_stocks
     FROM inventory_units u
     LEFT JOIN products p ON p.id = u.product_id
     WHERE $1::text IS NULL
        OR u.serial_number ILIKE $1
        OR u.product_id ILIKE $1
        OR p.name ILIKE $1
        OR COALESCE(p.model, '') ILIKE $1
        OR COALESCE(p.sku, '') ILIKE $1
        OR COALESCE(p.upc, '') ILIKE $1
        OR COALESCE(u.warehouse, '') ILIKE $1
        OR COALESCE(u.scanner, '') ILIKE $1
        OR COALESCE(u.supplier_reference, '') ILIKE $1
        OR COALESCE(p.brand, '') ILIKE $1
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
    costCents: row.cost_cents == null ? null : Number(row.cost_cents),
    scanner: row.scanner,
    receivedAt: row.received_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    name: row.name,
    brand: row.brand,
    model: row.model,
    sku: row.sku,
    upc: row.upc,
    partNumber: listingPartNumber(row.product_id, row.model),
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

const GRID_SORT: Record<string, string> = {
  serial: "u.serial_number",
  status: "u.status",
  model: "p.model",
  brand: "p.brand",
  cost: "u.cost_cents",
  date: "COALESCE(u.received_at, u.created_at)",
  scanner: "u.scanner",
  vendor: "u.supplier_reference",
};

function scanStamp(value: string | null, fallback: string): string {
  if (!value) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T12:00:00.000Z`;
  return Number.isNaN(Date.parse(value)) ? fallback : new Date(value).toISOString();
}

function dollarsToCents(value: unknown): number | null | { error: string } {
  if (value == null || value === "") return null;
  const text = String(value).trim().replace(/[$,]/g, "");
  if (!text) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { error: "Enter cost as dollars, for example 120.00." };
  return Math.round(Number(text) * 100);
}

export type SerialGridQuery = {
  q?: string;
  brand?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: number;
};

export async function findSerialUnit(serialNumber: string): Promise<{ id: string; serialNumber: string } | null> {
  const serial = serialNumber.trim();
  if (!serial) return null;
  const rows = await sql<{ id: string; serial_number: string }>(
    "SELECT id, serial_number FROM inventory_units WHERE serial_key = upper(trim($1))",
    [serial],
  );
  return rows[0] ? { id: rows[0].id, serialNumber: rows[0].serial_number } : null;
}

export async function listSerialGrid(query: SerialGridQuery): Promise<{
  rows: StockRecord[];
  total: number;
  costCents: number;
  page: number;
  pageSize: number;
  views: Array<{ brand: string; count: number }>;
}> {
  const pageSize = 100;
  const page = Math.max(1, Number(query.page) || 1);
  const needle = (query.q ?? "").trim();
  const like = needle === "" ? null : `%${needle.replace(/[%_]/g, "")}%`;
  const brand = (query.brand ?? "").trim() || null;
  const status = (query.status ?? "").trim() || null;
  const sortKey = GRID_SORT[query.sort ?? ""] ? (query.sort as string) : "date";
  const direction = query.dir === "asc" ? "ASC" : "DESC";
  const where = `WHERE ($1::text IS NULL
        OR u.serial_number ILIKE $1
        OR u.product_id ILIKE $1
        OR p.name ILIKE $1
        OR COALESCE(p.model, '') ILIKE $1
        OR COALESCE(p.sku, '') ILIKE $1
        OR COALESCE(p.upc, '') ILIKE $1
        OR COALESCE(p.brand, '') ILIKE $1
        OR COALESCE(u.scanner, '') ILIKE $1
        OR COALESCE(u.supplier_reference, '') ILIKE $1
        OR COALESCE(u.status, '') ILIKE $1)
      AND ($2::text IS NULL OR p.brand = $2)
      AND ($3::text IS NULL OR u.status = $3)`;
  const totals = await sql<{ total: number | string; cost_cents: number | string | null }>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(u.cost_cents), 0) AS cost_cents
     FROM inventory_units u
     LEFT JOIN products p ON p.id = u.product_id
     ${where}`,
    [like, brand, status],
  );
  const rows = await sql<{
    id: string;
    product_id: string | null;
    serial_number: string;
    status: UnitStatus;
    condition: string | null;
    warehouse: string | null;
    bin_location: string | null;
    supplier_reference: string | null;
    purchase_order_reference: string | null;
    sales_order_reference: string | null;
    cost_cents: number | null;
    scanner: string | null;
    received_at: string | null;
    created_at: string;
    updated_at: string;
    name: string | null;
    brand: string | null;
    model: string | null;
    sku: string | null;
    upc: string | null;
    stock_qty: number | null;
    visibility: "visible" | "archived" | null;
    source_stocks: Array<number | string> | null;
  }>(
    `SELECT u.id, u.product_id, u.serial_number, u.status, u.condition, u.warehouse, u.bin_location,
            u.supplier_reference, u.purchase_order_reference, u.sales_order_reference,
            u.cost_cents, u.scanner, u.received_at, u.created_at, u.updated_at,
            p.name, p.brand, p.model, p.sku, p.upc, p.stock_qty, p.visibility,
            ARRAY(
              SELECT s.stock FROM product_sources ps
              JOIN source_rows s ON s.id = ps.source_id
              WHERE ps.product_id = p.id
            ) AS source_stocks
     FROM inventory_units u
     LEFT JOIN products p ON p.id = u.product_id
     ${where}
     ORDER BY ${GRID_SORT[sortKey]} ${direction}, u.id DESC
     LIMIT $4 OFFSET $5`,
    [like, brand, status, pageSize, (page - 1) * pageSize],
  );
  const views = await sql<{ brand: string; count: number | string }>(
    `SELECT p.brand, COUNT(*) AS count
     FROM inventory_units u
     JOIN products p ON p.id = u.product_id
     GROUP BY p.brand
     ORDER BY p.brand`,
  );
  return {
    rows: rows.map((row) => ({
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
      costCents: row.cost_cents == null ? null : Number(row.cost_cents),
      scanner: row.scanner,
      receivedAt: row.received_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      name: row.name,
      brand: row.brand,
      model: row.model,
      sku: row.sku,
      upc: row.upc,
      partNumber: listingPartNumber(row.product_id, row.model),
      listingStock: listingStock(row.stock_qty, row.source_stocks),
      visibility: row.visibility,
    })),
    total: Number(totals[0]?.total ?? 0),
    costCents: Number(totals[0]?.cost_cents ?? 0),
    page,
    pageSize,
    views: views.map((row) => ({ brand: row.brand, count: Number(row.count) })),
  };
}

async function listingCostCents(productId: string): Promise<number | null> {
  const previous = await sql<{ cost_cents: number | string }>(
    `SELECT cost_cents FROM inventory_units
     WHERE product_id = $1 AND cost_cents IS NOT NULL AND cost_cents > 0
     ORDER BY updated_at DESC, id DESC
     LIMIT 1`,
    [productId],
  );
  if (previous[0]) return Number(previous[0].cost_cents);
  const prices = await sql<{ price_cents: number | string }>(
    `SELECT DISTINCT s.price_cents
     FROM product_sources ps
     JOIN source_rows s ON s.id = ps.source_id
     WHERE ps.product_id = $1 AND s.price_cents IS NOT NULL AND s.price_cents > 0`,
    [productId],
  );
  if (prices.length !== 1 || !prices[0]) return null;
  return Number(prices[0].price_cents);
}

export async function lookupListing(query: string): Promise<{ error: string } | { match: ListingLookup | null }> {
  const needle = query.trim();
  if (!needle) return { match: null };
  const partIds = Object.entries(manufacturerParts)
    .filter(([, row]) => row.manufacturerPartNumber.trim().toLowerCase() === needle.toLowerCase())
    .map(([id]) => id);
  const rows = await sql<{ id: string; brand: string; model: string | null; sku: string | null; upc: string | null }>(
    `SELECT id, brand, model, sku, upc
     FROM products
     WHERE lower(COALESCE(sku, '')) = lower($1)
        OR COALESCE(upc, '') = $1
        OR lower(COALESCE(model, '')) = lower($1)
     ORDER BY id
     LIMIT 5`,
    [needle],
  );
  const ids = new Set(rows.map((row) => row.id));
  for (const id of partIds) {
    if (ids.has(id)) continue;
    const extra = await sql<{ id: string; brand: string; model: string | null; sku: string | null; upc: string | null }>(
      "SELECT id, brand, model, sku, upc FROM products WHERE id = $1",
      [id],
    );
    if (extra[0]) {
      rows.push(extra[0]);
      ids.add(extra[0].id);
    }
  }
  if (rows.length === 0) return { match: null };
  if (rows.length > 1) return { error: "More than one listing matches that model, part number, or UPC." };
  const row = rows[0]!;
  return {
    match: {
      id: row.id,
      brand: row.brand,
      model: row.model,
      sku: row.sku,
      upc: row.upc,
      partNumber: listingPartNumber(row.id, row.model),
      costCents: await listingCostCents(row.id),
    },
  };
}

async function resolveListingId(input: {
  productId?: unknown;
  model?: unknown;
  brand?: unknown;
  sku?: unknown;
  upc?: unknown;
  partNumber?: unknown;
}): Promise<{ error: string } | { productId: string }> {
  const productId = textOrNull(input.productId);
  if (productId) {
    const rows = await sql<{ id: string }>("SELECT id FROM products WHERE id = $1", [productId]);
    if (!rows[0]) return { error: "Listing not found." };
    return { productId: rows[0].id };
  }

  const sku = textOrNull(input.sku);
  const upc = textOrNull(input.upc);
  const model = textOrNull(input.model);
  const partNumber = textOrNull(input.partNumber);
  const brand = textOrNull(input.brand);
  const lookups: Array<{ label: string; sql: string; params: unknown[] }> = [];
  if (sku) lookups.push({ label: "SKU", sql: "SELECT id FROM products WHERE sku = $1 ORDER BY id LIMIT 3", params: [sku] });
  if (upc) lookups.push({ label: "UPC", sql: "SELECT id FROM products WHERE upc = $1 ORDER BY id LIMIT 3", params: [upc] });
  if (partNumber) {
    const found = await lookupListing(partNumber);
    if ("error" in found) return found;
    if (found.match) return { productId: found.match.id };
  }
  if (model) {
    lookups.push({
      label: "model",
      sql: `SELECT id FROM products WHERE model = $1 AND ($2::text IS NULL OR brand = $2) ORDER BY id LIMIT 3`,
      params: [model, brand],
    });
  }
  if (lookups.length === 0) return { error: "Enter a model, part number, SKU, or UPC that matches one listing." };

  for (const lookup of lookups) {
    const matches = await sql<{ id: string }>(lookup.sql, lookup.params);
    if (matches.length === 1 && matches[0]) return { productId: matches[0].id };
    if (matches.length > 1) return { error: `More than one listing uses that ${lookup.label}. Enter a more specific listing.` };
  }
  return { error: "Enter a model, part number, SKU, or UPC that matches one listing." };
}

const BRAND_NEEDS_MODEL = "Enter the model number first. The brand fills in from it.";

/** A serial can be saved before its listing is known. A brand alone does not identify one. */
function namesListing(input: { productId?: unknown; model?: unknown; sku?: unknown; upc?: unknown; partNumber?: unknown }): boolean {
  return [input.productId, input.model, input.sku, input.upc, input.partNumber].some((value) => textOrNull(value) !== null);
}

export async function receiveUnit(input: {
  productId?: unknown;
  model?: unknown;
  brand?: unknown;
  sku?: unknown;
  upc?: unknown;
  partNumber?: unknown;
  serialNumber?: unknown;
  warehouse?: unknown;
  condition?: unknown;
  binLocation?: unknown;
  supplierReference?: unknown;
  purchaseOrderReference?: unknown;
  costUsd?: unknown;
  scanner?: unknown;
  scannedAt?: unknown;
  status?: unknown;
  notes?: unknown;
}, admin: AdminActor): Promise<{ error: string } | { record: StockRecord }> {
  const serialNumber = textOrNull(input.serialNumber) ?? "";
  const warehouse = textOrNull(input.warehouse);
  const condition = textOrNull(input.condition);
  const binLocation = textOrNull(input.binLocation);
  const supplierReference = textOrNull(input.supplierReference);
  const purchaseOrderReference = textOrNull(input.purchaseOrderReference);
  const scanner = textOrNull(input.scanner) ?? admin.email.split("@")[0] ?? admin.email;
  const scannedAt = textOrNull(input.scannedAt);
  const status = textOrNull(input.status) ?? "available";
  const notes = textOrNull(input.notes);
  const cost = dollarsToCents(input.costUsd);
  if (cost && typeof cost === "object") return cost;
  let productId: string | null = null;
  if (namesListing(input)) {
    const listing = await resolveListingId(input);
    if ("error" in listing) return listing;
    productId = listing.productId;
  } else if (textOrNull(input.brand)) {
    return { error: BRAND_NEEDS_MODEL };
  }
  if (!serialNumber) return { error: "Enter the serial number." };
  if (serialNumber.length > 200) return { error: "Serial number is too long." };
  if (!isStatus(status)) return { error: "Choose a valid status." };
  if ((warehouse?.length ?? 0) > 120 || (binLocation?.length ?? 0) > 120) return { error: "Warehouse or bin is too long." };
  if ((condition?.length ?? 0) > 80) return { error: "Condition is too long." };
  if ((supplierReference?.length ?? 0) > 120 || (purchaseOrderReference?.length ?? 0) > 120) {
    return { error: "Vendor or purchase order reference is too long." };
  }
  if (scanner.length > 80) return { error: "Scanner name is too long." };
  if ((notes?.length ?? 0) > 500) return { error: "Notes are too long." };

  try {
    const unitId = await withTransaction(async (run) => {
      if (productId) {
        const products = await run<{ id: string }>("SELECT id FROM products WHERE id = $1", [productId]);
        if (!products[0]) throw new Error("Listing not found.");
      }
      const duplicate = await run<{ id: string }>(
        "SELECT id FROM inventory_units WHERE serial_key = upper(trim($1))",
        [serialNumber],
      );
      if (duplicate[0]) throw new Error("That serial number is already recorded.");
      const now = stamp();
      const scanned = scanStamp(scannedAt, now);
      const id = randomUUID();
      await run(
        `INSERT INTO inventory_units (
           id, product_id, serial_number, status, condition, warehouse, bin_location,
           supplier_reference, purchase_order_reference, cost_cents, scanner, received_at, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)`,
        [id, productId, serialNumber, status, condition, warehouse, binLocation, supplierReference, purchaseOrderReference, cost, scanner, scanned, now],
      );
      await run(
        `INSERT INTO inventory_unit_events (
           id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
         ) VALUES ($1, $2, 'receive', NULL, $3, $4, $5, $6)`,
        [randomUUID(), id, status, admin.email, notes ?? "Received in website admin", now],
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

export async function updateSerialUnit(unitId: string, input: {
  serialNumber?: unknown;
  productId?: unknown;
  model?: unknown;
  brand?: unknown;
  sku?: unknown;
  upc?: unknown;
  partNumber?: unknown;
  status?: unknown;
  salesOrderReference?: unknown;
  supplierReference?: unknown;
  costUsd?: unknown;
  scanner?: unknown;
  scannedAt?: unknown;
  notes?: unknown;
}, admin: AdminActor): Promise<{ error: string } | { record: StockRecord; events: StockEvent[] }> {
  const current = await getStockRecord(unitId);
  if (!current) return { error: "Unit not found." };

  const serialNumber = input.serialNumber === undefined ? current.serialNumber : (textOrNull(input.serialNumber) ?? "");
  if (!serialNumber) return { error: "Enter the serial number." };
  if (serialNumber.length > 200) return { error: "Serial number is too long." };

  let productId = current.productId;
  if (namesListing(input)) {
    const listing = await resolveListingId({
      productId: input.productId,
      model: input.model ?? current.model,
      brand: input.brand ?? current.brand,
      sku: input.sku ?? current.sku,
      upc: input.upc ?? current.upc,
      partNumber: input.partNumber ?? current.partNumber,
    });
    if ("error" in listing) return listing;
    productId = listing.productId;
  } else if (!productId && textOrNull(input.brand)) {
    return { error: BRAND_NEEDS_MODEL };
  }

  const status = input.status === undefined ? current.status : (textOrNull(input.status) ?? "");
  if (!isStatus(status)) return { error: "Choose a valid status." };
  const supplierReference = input.supplierReference === undefined ? current.supplierReference : textOrNull(input.supplierReference);
  const scanner = input.scanner === undefined ? current.scanner : textOrNull(input.scanner);
  const scannedAt = input.scannedAt === undefined ? current.receivedAt : textOrNull(input.scannedAt);
  const notes = textOrNull(input.notes);
  const cost = input.costUsd === undefined ? current.costCents : dollarsToCents(input.costUsd);
  if (cost && typeof cost === "object") return cost;
  if ((supplierReference?.length ?? 0) > 120) return { error: "Vendor is too long." };
  if ((scanner?.length ?? 0) > 80) return { error: "Scanner name is too long." };
  if ((notes?.length ?? 0) > 500) return { error: "Notes are too long." };

  try {
    await withTransaction(async (run) => {
      const duplicate = await run<{ id: string }>(
        "SELECT id FROM inventory_units WHERE serial_key = upper(trim($1)) AND id <> $2",
        [serialNumber, unitId],
      );
      if (duplicate[0]) throw new Error("That serial number is already recorded.");
      const now = stamp();
      const scanned = scannedAt ? scanStamp(scannedAt, now) : null;
      await run(
        `UPDATE inventory_units
         SET product_id = $2,
             serial_number = $3,
             status = $4,
             supplier_reference = $5,
             cost_cents = $6,
             scanner = $7,
             received_at = $8,
             updated_at = $9
         WHERE id = $1`,
        [unitId, productId, serialNumber, status, supplierReference, cost, scanner, scanned, now],
      );
      await run(
        `INSERT INTO inventory_unit_events (
           id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
         ) VALUES ($1, $2, 'edit', $3, $4, $5, $6, $7)`,
        [randomUUID(), unitId, current.status, status, admin.email, notes ?? "Edited in website admin", now],
      );
    });
    const record = await getStockRecord(unitId);
    if (!record) return { error: "The unit was updated but could not be reloaded." };
    return { record, events: await listUnitEvents(unitId) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The unit could not be updated.";
    if (message === "That serial number is already recorded.") return { error: message };
    if (/unique|duplicate/i.test(message)) return { error: "That serial number is already recorded." };
    return { error: "The unit could not be updated." };
  }
}

export async function deleteSerialUnit(unitId: string, _admin: AdminActor): Promise<{ error: string } | { serialNumber: string }> {
  const current = await getStockRecord(unitId);
  if (!current) return { error: "Unit not found." };
  try {
    await withTransaction(async (run) => {
      const rows = await run<{ id: string }>("SELECT id FROM inventory_units WHERE id = $1", [unitId]);
      if (!rows[0]) throw new Error("Unit not found.");
      await run("DELETE FROM inventory_unit_events WHERE unit_id = $1", [unitId]);
      await run("DELETE FROM inventory_units WHERE id = $1", [unitId]);
    });
    return { serialNumber: current.serialNumber };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The unit could not be deleted.";
    if (message === "Unit not found.") return { error: message };
    return { error: "The unit could not be deleted." };
  }
}

export async function updateUnitStatus(unitId: string, input: {
  status?: unknown;
  salesOrderReference?: unknown;
  supplierReference?: unknown;
  costUsd?: unknown;
  scanner?: unknown;
  scannedAt?: unknown;
  notes?: unknown;
}, admin: AdminActor): Promise<{ error: string } | { record: StockRecord; events: StockEvent[] }> {
  const status = textOrNull(input.status) ?? "";
  const salesOrderReference = textOrNull(input.salesOrderReference);
  const supplierReference = textOrNull(input.supplierReference);
  const scanner = textOrNull(input.scanner);
  const scannedAt = textOrNull(input.scannedAt);
  const notes = textOrNull(input.notes);
  const cost = dollarsToCents(input.costUsd);
  if (cost && typeof cost === "object") return cost;
  if (!isStatus(status)) return { error: "Choose a valid status." };
  if ((salesOrderReference?.length ?? 0) > 120) return { error: "Sales order reference is too long." };
  if ((supplierReference?.length ?? 0) > 120) return { error: "Vendor is too long." };
  if ((scanner?.length ?? 0) > 80) return { error: "Scanner name is too long." };
  if ((notes?.length ?? 0) > 500) return { error: "Notes are too long." };

  try {
    await withTransaction(async (run) => {
      const rows = await run<{ id: string; status: string; serial_number: string }>(
        "SELECT id, status, serial_number FROM inventory_units WHERE id = $1",
        [unitId],
      );
      const current = rows[0];
      if (!current) throw new Error("Unit not found.");
      const now = stamp();
      const scanned = scannedAt ? scanStamp(scannedAt, now) : null;
      await run(
        `UPDATE inventory_units
         SET status = $2,
             sales_order_reference = COALESCE($3, sales_order_reference),
             supplier_reference = COALESCE($4, supplier_reference),
             cost_cents = COALESCE($5, cost_cents),
             scanner = COALESCE($6, scanner),
             received_at = COALESCE($7, received_at),
             updated_at = $8
         WHERE id = $1`,
        [unitId, status, salesOrderReference, supplierReference, cost, scanner, scanned, now],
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
