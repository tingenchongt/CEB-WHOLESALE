import { randomUUID } from "node:crypto";
import { manufacturerPartNumber, manufacturerParts } from "./catalog-policy.ts";
import { sql, withTransaction } from "./db.ts";
import { AMBIGUOUS_LISTING, pickListing } from "./listing-match.ts";
import {
  getStockflowListing,
  incrementStockflowQuantity,
  listStockflowCatalog,
  lookupStockflowCatalog,
  matchStockflowListing,
  searchStockflowCatalog,
  stockflowCatalogEnabled,
  type StockflowListing,
} from "./stockflow-catalog.ts";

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
  if (!productId) return model?.trim() || null;
  return manufacturerPartNumber(productId) ?? (model?.trim() || null);
}

function lookupFromStockflow(listing: StockflowListing, websiteId: string | null): ListingLookup {
  return {
    id: websiteId ?? listing.id,
    brand: listing.brand,
    model: listing.model,
    sku: listing.sku,
    upc: listing.upc,
    partNumber: listingPartNumber(websiteId, listing.model),
    costCents: listing.costCents,
  };
}

type WebsiteProductKey = { id: string; sku: string | null; upc: string | null; model: string | null; brand: string | null };

function uniqueWebsiteId(rows: WebsiteProductKey[]): string | null {
  return rows.length === 1 ? rows[0]?.id ?? null : null;
}

function websiteProductIdFromRows(
  listing: { sku: string | null; upc: string | null; model: string | null; brand: string | null },
  rows: WebsiteProductKey[],
): string | null {
  if (listing.sku) {
    const sku = listing.sku.trim().toLowerCase();
    const match = uniqueWebsiteId(rows.filter((row) => row.sku?.trim().toLowerCase() === sku));
    if (match) return match;
  }
  if (listing.upc) {
    const match = uniqueWebsiteId(rows.filter((row) => row.upc === listing.upc));
    if (match) return match;
  }
  if (listing.model) {
    const model = listing.model.trim().toLowerCase();
    const brand = listing.brand?.trim().toLowerCase() ?? "";
    const match = uniqueWebsiteId(rows.filter((row) => (
      row.model?.trim().toLowerCase() === model
      && (brand === "" || row.brand?.trim().toLowerCase() === brand)
    )));
    if (match) return match;
  }
  return null;
}

async function websiteProducts(): Promise<WebsiteProductKey[]> {
  return sql<WebsiteProductKey>("SELECT id, sku, upc, model, brand FROM products");
}

async function websiteProductIdFor(listing: { sku: string | null; upc: string | null; model: string | null; brand: string | null }): Promise<string | null> {
  return websiteProductIdFromRows(listing, await websiteProducts());
}

async function stockflowCatalogOrEmpty(): Promise<StockflowListing[]> {
  if (!stockflowCatalogEnabled()) return [];
  try {
    return await listStockflowCatalog();
  } catch {
    return [];
  }
}

async function enrichStockRecords(records: StockRecord[]): Promise<StockRecord[]> {
  if (!stockflowCatalogEnabled() || records.length === 0) return records;
  const catalog = await stockflowCatalogOrEmpty();
  if (catalog.length === 0) return records;
  return records.map((record) => {
    if (record.productId) return record;
    const match = matchStockflowListing(catalog, record);
    if (!match) return record;
    return {
      ...record,
      name: record.name ?? match.name,
      brand: record.brand ?? match.brand,
      model: record.model ?? match.model,
      sku: record.sku ?? match.sku,
      upc: record.upc ?? match.upc,
      partNumber: record.partNumber ?? match.model,
      listingStock: record.listingStock ?? match.quantity,
    };
  });
}

/** Save a StockFlow match that arrived after the serial was stored with only a model. */
async function persistLateStockflowMatches(records: StockRecord[]): Promise<StockRecord[]> {
  if (!stockflowCatalogEnabled() || records.length === 0) return records;
  let catalog: StockflowListing[] = [];
  try {
    catalog = await listStockflowCatalog();
  } catch {
    return enrichStockRecords(records);
  }
  if (catalog.length === 0) return enrichStockRecords(records);
  const website = await websiteProducts();
  const next: StockRecord[] = [];
  for (const record of records) {
    const unmatched = !record.productId && !record.brand && Boolean(record.model || record.sku || record.upc);
    if (!unmatched) {
      next.push(record);
      continue;
    }
    const match = matchStockflowListing(catalog, record);
    if (!match) {
      next.push(record);
      continue;
    }
    const productId = websiteProductIdFromRows(match, website);
    const cost = record.costCents ?? match.costCents;
    try {
      const rows = await sql<StockRow>(
        `WITH changed AS (
           UPDATE inventory_units
              SET product_id = $2,
                  entered_model = $3,
                  entered_brand = $4,
                  entered_sku = $5,
                  entered_upc = $6,
                  cost_cents = COALESCE(cost_cents, $7),
                  updated_at = $8
            WHERE id = $1
              AND product_id IS NULL
              AND COALESCE(BTRIM(entered_brand), '') = ''
            RETURNING *
         )
         SELECT ${STOCK_COLUMNS}
           FROM changed u
           LEFT JOIN products p ON p.id = u.product_id`,
        [
          record.id,
          productId,
          productId ? null : (match.model ?? record.model),
          productId ? null : match.brand,
          productId ? null : match.sku,
          productId ? null : match.upc,
          cost,
          new Date().toISOString(),
        ],
      );
      const saved = rows[0] ? stockRecord(rows[0]) : record;
      await countAssignedSerial(saved);
      next.push(saved);
    } catch {
      next.push({
        ...record,
        name: record.name ?? match.name,
        brand: match.brand,
        model: record.model ?? match.model,
        sku: match.sku,
        upc: match.upc,
        partNumber: record.partNumber ?? match.model,
        listingStock: match.quantity,
        costCents: cost,
      });
    }
  }
  return next;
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
  if (stockflowCatalogEnabled()) {
    try {
      const listings = await searchStockflowCatalog(needle);
      const [counts, website] = await Promise.all([recordedCounts(), websiteProducts()]);
      return listings.map((listing) => {
        const websiteId = websiteProductIdFromRows(listing, website);
        const recorded = websiteId ? counts.get(websiteId) : undefined;
        return {
          id: websiteId ?? listing.id,
          name: listing.name,
          brand: listing.brand,
          category: listing.category,
          model: listing.model,
          sku: listing.sku,
          upc: listing.upc,
          item: null,
          image: "",
          stockQty: listing.quantity,
          visibility: "visible" as const,
          recordedUnits: recorded?.recorded ?? 0,
          availableUnits: recorded?.available ?? 0,
        };
      });
    } catch {
      // Fall through to website listings when StockFlow cannot be reached.
    }
  }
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

type StockRow = {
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
};

const STOCK_COLUMNS = `u.id, u.product_id, u.serial_number, u.status, u.condition, u.warehouse, u.bin_location,
            u.supplier_reference, u.purchase_order_reference, u.sales_order_reference,
            u.cost_cents, u.scanner, u.received_at, u.created_at, u.updated_at,
            p.name, COALESCE(p.brand, u.entered_brand) AS brand, COALESCE(p.model, u.entered_model) AS model,
            COALESCE(p.sku, u.entered_sku) AS sku, COALESCE(p.upc, u.entered_upc) AS upc, p.stock_qty, p.visibility,
            ARRAY(
              SELECT s.stock FROM product_sources ps
              JOIN source_rows s ON s.id = ps.source_id
              WHERE ps.product_id = p.id
            ) AS source_stocks`;

function stockRecord(row: StockRow): StockRecord {
  return {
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
  };
}

export async function listStockRecords(query = ""): Promise<StockRecord[]> {
  const needle = query.trim();
  const like = needle === "" ? null : `%${needle.replace(/[%_]/g, "")}%`;
  const rows = await sql<StockRow>(
    `SELECT ${STOCK_COLUMNS}
     FROM inventory_units u
     LEFT JOIN products p ON p.id = u.product_id
     WHERE $1::text IS NULL
        OR u.serial_number ILIKE $1
        OR u.product_id ILIKE $1
        OR p.name ILIKE $1
        OR COALESCE(p.model, u.entered_model, '') ILIKE $1
        OR COALESCE(p.sku, u.entered_sku, '') ILIKE $1
        OR COALESCE(p.upc, u.entered_upc, '') ILIKE $1
        OR COALESCE(u.warehouse, '') ILIKE $1
        OR COALESCE(u.scanner, '') ILIKE $1
        OR COALESCE(u.supplier_reference, '') ILIKE $1
        OR COALESCE(p.brand, u.entered_brand, '') ILIKE $1
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT 200`,
    [like],
  );
  return enrichStockRecords(rows.map(stockRecord));
}

export async function getStockRecord(unitId: string): Promise<StockRecord | null> {
  const rows = await sql<StockRow>(
    `SELECT ${STOCK_COLUMNS}
     FROM inventory_units u
     LEFT JOIN products p ON p.id = u.product_id
     WHERE u.id = $1`,
    [unitId],
  );
  if (!rows[0]) return null;
  const [record] = await enrichStockRecords([stockRecord(rows[0])]);
  return record ?? null;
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
  entry: "u.created_at",
  serial: "u.serial_number",
  status: "u.status",
  model: "COALESCE(p.model, u.entered_model)",
  brand: "COALESCE(p.brand, u.entered_brand)",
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
  scanner?: string;
  status?: string;
  sort?: string;
  dir?: string;
};

export async function findSerialUnit(serialNumber: string): Promise<{ id: string; serialNumber: string; scanner: string | null } | null> {
  const serial = serialNumber.trim();
  if (!serial) return null;
  const rows = await sql<{ id: string; serial_number: string; scanner: string | null }>(
    "SELECT id, serial_number, scanner FROM inventory_units WHERE serial_key = upper(trim($1))",
    [serial],
  );
  return rows[0] ? { id: rows[0].id, serialNumber: rows[0].serial_number, scanner: rows[0].scanner } : null;
}

/** Adds who recorded the existing serial to a duplicate refusal. */
export async function withDuplicateOwner(result: { error: string }, serialNumber: unknown): Promise<{ error: string; duplicate?: { id: string; scanner: string | null } }> {
  if (!/already recorded/i.test(result.error) || typeof serialNumber !== "string") return result;
  const match = await findSerialUnit(serialNumber).catch(() => null);
  return match ? { ...result, duplicate: { id: match.id, scanner: match.scanner } } : result;
}

export async function listSerialGrid(query: SerialGridQuery, options: { persistMatches?: boolean } = {}): Promise<{
  rows: StockRecord[];
  total: number;
  costCents: number;
  views: Array<{ brand: string; count: number }>;
  users: Array<{ scanner: string; count: number }>;
}> {
  const needle = (query.q ?? "").trim();
  const like = needle === "" ? null : `%${needle.replace(/[%_]/g, "")}%`;
  const brand = (query.brand ?? "").trim() || null;
  const status = (query.status ?? "").trim() || null;
  const scanner = (query.scanner ?? "").trim() || null;
  const requested = (query.sort ?? "").trim();
  const sortKey = GRID_SORT[requested] ? requested : "entry";
  const direction = sortKey === "entry" ? "ASC" : query.dir === "asc" ? "ASC" : "DESC";
  const tieBreak = sortKey === "entry" ? "ASC" : "DESC";
  const where = `WHERE ($1::text IS NULL
        OR u.serial_number ILIKE $1
        OR u.product_id ILIKE $1
        OR p.name ILIKE $1
        OR COALESCE(p.model, u.entered_model, '') ILIKE $1
        OR COALESCE(p.sku, u.entered_sku, '') ILIKE $1
        OR COALESCE(p.upc, u.entered_upc, '') ILIKE $1
        OR COALESCE(p.brand, u.entered_brand, '') ILIKE $1
        OR COALESCE(u.scanner, '') ILIKE $1
        OR COALESCE(u.supplier_reference, '') ILIKE $1
        OR COALESCE(u.status, '') ILIKE $1)
      AND ($2::text IS NULL OR COALESCE(p.brand, u.entered_brand) = $2)
      AND ($3::text IS NULL OR u.status = $3)
      AND ($4::text IS NULL OR u.scanner = $4)`;
  const [totals, rows, views, users, accounts] = await Promise.all([
    sql<{ total: number | string; cost_cents: number | string | null }>(
      `SELECT COUNT(*) AS total, COALESCE(SUM(u.cost_cents), 0) AS cost_cents
       FROM inventory_units u
       LEFT JOIN products p ON p.id = u.product_id
       ${where}`,
      [like, brand, status, scanner],
    ),
    sql<StockRow>(
      `SELECT ${STOCK_COLUMNS}
       FROM inventory_units u
       LEFT JOIN products p ON p.id = u.product_id
       ${where}
       ORDER BY ${GRID_SORT[sortKey]} ${direction}, u.id ${tieBreak}`,
      [like, brand, status, scanner],
    ),
    sql<{ brand: string; count: number | string }>(
      `SELECT COALESCE(p.brand, u.entered_brand) AS brand, COUNT(*) AS count
       FROM inventory_units u
       LEFT JOIN products p ON p.id = u.product_id
       WHERE COALESCE(p.brand, u.entered_brand) IS NOT NULL
       GROUP BY 1
       ORDER BY 1`,
    ),
    sql<{ scanner: string; count: number | string }>(
      `SELECT scanner, COUNT(*) AS count
       FROM inventory_units
       WHERE scanner IS NOT NULL AND scanner <> ''
       GROUP BY scanner
       ORDER BY scanner`,
    ),
    sql<{ email: string }>("SELECT email FROM admins WHERE role = 'admin'"),
  ]);
  const persistMatches = options.persistMatches !== false;
  const matched = persistMatches
    ? await persistLateStockflowMatches(rows.map(stockRecord))
    : await enrichStockRecords(rows.map(stockRecord));
  const linked = persistMatches && matched.some((row, index) => row.brand !== stockRecord(rows[index]!).brand || row.productId !== rows[index]!.product_id);
  const nextViews = linked
    ? await sql<{ brand: string; count: number | string }>(
      `SELECT COALESCE(p.brand, u.entered_brand) AS brand, COUNT(*) AS count
       FROM inventory_units u
       LEFT JOIN products p ON p.id = u.product_id
       WHERE COALESCE(p.brand, u.entered_brand) IS NOT NULL
       GROUP BY 1
       ORDER BY 1`,
    )
    : views;
  return {
    rows: matched,
    total: Number(totals[0]?.total ?? 0),
    costCents: Number(totals[0]?.cost_cents ?? 0),
    views: nextViews.map((row) => ({ brand: row.brand, count: Number(row.count) })),
    users: mergeSerialUsers(users, accounts),
  };
}

function mergeSerialUsers(
  scanners: Array<{ scanner: string; count: number | string }>,
  accounts: Array<{ email: string }>,
): Array<{ scanner: string; count: number }> {
  const counts = new Map<string, number>();
  for (const row of scanners) counts.set(row.scanner, Number(row.count));
  for (const row of accounts) {
    const scanner = row.email.split("@")[0] || row.email;
    if (scanner && !counts.has(scanner)) counts.set(scanner, 0);
  }
  return [...counts.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([scanner, count]) => ({ scanner, count }));
}

/** Every listing a serial can be matched to, so the grid can fill a row without waiting for a request. */
export async function listListingLookups(): Promise<Array<ListingLookup & { visibility: string }>> {
  if (stockflowCatalogEnabled()) {
    try {
      const [listings, website] = await Promise.all([listStockflowCatalog(), websiteProducts()]);
      if (listings.length) {
        return listings.map((listing) => ({
          ...lookupFromStockflow(listing, websiteProductIdFromRows(listing, website)),
          visibility: listing.visibility,
        }));
      }
    } catch {
      // Use website listings when StockFlow cannot be reached.
    }
  }
  // The cost rule matches listingCostCents: the last recorded cost, otherwise the one source price.
  const rows = await sql<{
    id: string;
    brand: string;
    model: string | null;
    sku: string | null;
    upc: string | null;
    visibility: string;
    cost_cents: number | string | null;
  }>(
    `WITH previous AS (
       SELECT DISTINCT ON (product_id) product_id, cost_cents
       FROM inventory_units
       WHERE product_id IS NOT NULL AND cost_cents > 0
       ORDER BY product_id, updated_at DESC, id DESC
     ), prices AS (
       SELECT ps.product_id, MIN(s.price_cents) AS price_cents
       FROM product_sources ps
       JOIN source_rows s ON s.id = ps.source_id
       WHERE s.price_cents > 0
       GROUP BY ps.product_id
       HAVING COUNT(DISTINCT s.price_cents) = 1
     )
     SELECT p.id, p.brand, p.model, p.sku, p.upc, p.visibility,
            COALESCE(previous.cost_cents, prices.price_cents) AS cost_cents
     FROM products p
     LEFT JOIN previous ON previous.product_id = p.id
     LEFT JOIN prices ON prices.product_id = p.id
     ORDER BY p.id`,
  );
  return rows.map((row) => ({
    id: row.id,
    brand: row.brand,
    model: row.model,
    sku: row.sku,
    upc: row.upc,
    partNumber: listingPartNumber(row.id, row.model),
    costCents: row.cost_cents == null ? null : Number(row.cost_cents),
    visibility: row.visibility,
  }));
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
  if (stockflowCatalogEnabled()) {
    try {
      const found = await lookupStockflowCatalog(needle);
      if ("error" in found) return found;
      if (found.match) {
        return { match: lookupFromStockflow(found.match, await websiteProductIdFor(found.match)) };
      }
    } catch {
      // Fall through to website listings when StockFlow cannot be reached.
    }
  }
  const partIds = Object.entries(manufacturerParts)
    .filter(([, row]) => row.manufacturerPartNumber.trim().toLowerCase() === needle.toLowerCase())
    .map(([id]) => id);
  const rows = await sql<{ id: string; brand: string; model: string | null; sku: string | null; upc: string | null; visibility: string }>(
    `SELECT id, brand, model, sku, upc, visibility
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
    const extra = await sql<{ id: string; brand: string; model: string | null; sku: string | null; upc: string | null; visibility: string }>(
      "SELECT id, brand, model, sku, upc, visibility FROM products WHERE id = $1",
      [id],
    );
    if (extra[0]) {
      rows.push(extra[0]);
      ids.add(extra[0].id);
    }
  }
  if (rows.length === 0) return { match: null };
  const row = pickListing(rows);
  if (!row) return { error: AMBIGUOUS_LISTING };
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
}): Promise<{ error: string } | { productId: string | null; listing: ListingLookup | null }> {
  const productId = textOrNull(input.productId);
  if (productId) {
    const rows = await sql<{ id: string }>("SELECT id FROM products WHERE id = $1", [productId]);
    if (rows[0]) return { productId: rows[0].id, listing: null };
    if (stockflowCatalogEnabled()) {
      try {
        const listing = await getStockflowListing(productId);
        if (listing) return { productId: await websiteProductIdFor(listing), listing: lookupFromStockflow(listing, null) };
      } catch {
        return { error: "Listing not found." };
      }
    }
    return { error: "Listing not found." };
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
    if (found.match) {
      const websiteId = await sql<{ id: string }>("SELECT id FROM products WHERE id = $1", [found.match.id]);
      return { productId: websiteId[0]?.id ?? null, listing: found.match };
    }
  }
  if (model) {
    lookups.push({
      label: "model",
      sql: `SELECT id FROM products WHERE model = $1 AND ($2::text IS NULL OR brand = $2) ORDER BY id LIMIT 3`,
      params: [model, brand],
    });
  }

  for (const lookup of lookups) {
    const matches = await sql<{ id: string }>(lookup.sql, lookup.params);
    if (matches.length === 1 && matches[0]) return { productId: matches[0].id, listing: null };
    if (matches.length > 1) return { error: `More than one listing uses that ${lookup.label}. Enter a more specific listing.` };
  }
  for (const value of [model, sku, upc]) {
    if (!value) continue;
    const found = await lookupListing(value);
    if ("error" in found) return found;
    if (found.match && (!brand || found.match.brand.toLowerCase() === brand.toLowerCase())) {
      const websiteId = await sql<{ id: string }>("SELECT id FROM products WHERE id = $1", [found.match.id]);
      return { productId: websiteId[0]?.id ?? null, listing: found.match };
    }
  }
  return { productId: null, listing: null };
}

/** Count a newly assigned serial once. Edits and re-saves keep the same count. */
async function countAssignedSerial(record: StockRecord): Promise<void> {
  if (!stockflowCatalogEnabled()) return;
  try {
    const current = await sql<{ stockflow_counted_item: string | null }>(
      "SELECT stockflow_counted_item FROM inventory_units WHERE id = $1",
      [record.id],
    );
    const previous = current[0]?.stockflow_counted_item ?? null;
    if (previous) return;
    const catalog = await stockflowCatalogOrEmpty();
    const match = matchStockflowListing(catalog, record);
    if (!match) return;
    const claimed = await sql<{ id: string }>(
      `UPDATE inventory_units
          SET stockflow_counted_item = $2
        WHERE id = $1 AND stockflow_counted_item IS NULL
        RETURNING id`,
      [record.id, match.id],
    );
    if (!claimed[0]) return;
    try {
      const updated = await incrementStockflowQuantity(match.id);
      if (!updated) {
        await sql(
          "UPDATE inventory_units SET stockflow_counted_item = NULL WHERE id = $1 AND stockflow_counted_item = $2",
          [record.id, match.id],
        );
      }
    } catch {
      await sql(
        "UPDATE inventory_units SET stockflow_counted_item = NULL WHERE id = $1 AND stockflow_counted_item = $2",
        [record.id, match.id],
      ).catch(() => undefined);
    }
  } catch {
    // The serial is already saved. A later save can count it if StockFlow was unreachable.
  }
}

const NOT_ON_LISTING = "That does not match this device's product listing. To change the product, enter its model number.";

/** What was typed for a product that has no website listing. */
type EnteredProduct = { model: string | null; brand: string | null; sku: string | null; upc: string | null };

const NOTHING_ENTERED: EnteredProduct = { model: null, brand: null, sku: null, upc: null };

function enteredTooLong(entered: EnteredProduct): boolean {
  return Object.values(entered).some((value) => (value?.length ?? 0) > 80);
}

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
  let catalog: ListingLookup | null = null;
  if (namesListing(input)) {
    const listing = await resolveListingId(input);
    if ("error" in listing) return listing;
    productId = listing.productId;
    catalog = listing.listing;
  }
  const entered: EnteredProduct = productId ? NOTHING_ENTERED : {
    model: textOrNull(input.model) ?? textOrNull(input.partNumber) ?? catalog?.model ?? null,
    brand: textOrNull(input.brand) ?? catalog?.brand ?? null,
    sku: textOrNull(input.sku) ?? catalog?.sku ?? null,
    upc: textOrNull(input.upc) ?? catalog?.upc ?? null,
  };
  if (enteredTooLong(entered)) return { error: "Model, brand, SKU, or UPC is too long." };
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
    const now = stamp();
    // One statement saves the unit and its history together, without a trip to the database for each step.
    const rows = await sql<StockRow>(
      `WITH added AS (
         INSERT INTO inventory_units (
           id, product_id, serial_number, status, condition, warehouse, bin_location,
           supplier_reference, purchase_order_reference, cost_cents, scanner, received_at, created_at, updated_at,
           entered_model, entered_brand, entered_sku, entered_upc
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13, $17, $18, $19, $20)
         RETURNING *
       ), logged AS (
         INSERT INTO inventory_unit_events (
           id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
         ) SELECT $14::text, id, 'receive', NULL, status, $15::text, $16::text, created_at FROM added
       )
       SELECT ${STOCK_COLUMNS}
       FROM added u
       LEFT JOIN products p ON p.id = u.product_id`,
      [
        randomUUID(), productId, serialNumber, status, condition, warehouse, binLocation, supplierReference,
        purchaseOrderReference, cost, scanner, scanStamp(scannedAt, now), now,
        randomUUID(), admin.email, notes ?? "Received in website admin",
        entered.model, entered.brand, entered.sku, entered.upc,
      ],
    );
    if (!rows[0]) return { error: "The unit was saved but could not be reloaded." };
    const record = stockRecord(rows[0]);
    await countAssignedSerial(record);
    return { record };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The unit could not be recorded.";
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
}, admin: AdminActor): Promise<{ error: string } | { record: StockRecord }> {
  const chosen = textOrNull(input.productId);
  const [current, chosenListing] = await Promise.all([
    getStockRecord(unitId),
    chosen ? resolveListingId({ productId: chosen }) : null,
  ]);
  if (!current) return { error: "Unit not found." };

  const serialNumber = input.serialNumber === undefined ? current.serialNumber : (textOrNull(input.serialNumber) ?? "");
  if (!serialNumber) return { error: "Enter the serial number." };
  if (serialNumber.length > 200) return { error: "Serial number is too long." };

  let productId = current.productId;
  let entered: EnteredProduct = productId ? NOTHING_ENTERED : {
    model: input.model === undefined ? current.model : textOrNull(input.model),
    brand: input.brand === undefined ? current.brand : textOrNull(input.brand),
    sku: input.sku === undefined ? current.sku : textOrNull(input.sku),
    upc: input.upc === undefined ? current.upc : textOrNull(input.upc),
  };
  const clearingModel = input.model !== undefined && textOrNull(input.model) === null && textOrNull(input.productId) === null;
  const clearingUpc = input.upc !== undefined && textOrNull(input.upc) === null && textOrNull(input.productId) === null
    && Boolean(current.productId);
  const clearingMatch = clearingModel || clearingUpc;
  if (clearingMatch) {
    productId = null;
    entered = NOTHING_ENTERED;
  } else if (namesListing(input)) {
    const newModel = textOrNull(input.model);
    const newUpc = textOrNull(input.upc);
    const changesModel = newModel !== null && newModel.toLowerCase() !== current.model?.toLowerCase();
    const changesUpc = newUpc !== null && newUpc !== current.upc;
    // A new model or UPC is a new product, so the old listing's SKU, model, and UPC must not pull the row back to it.
    const listing = chosenListing ?? await resolveListingId(
      changesUpc && !changesModel
        ? { productId: input.productId, sku: input.sku, upc: input.upc, partNumber: input.partNumber, brand: input.brand }
        : !productId || changesModel || changesUpc ? input : {
          model: input.model ?? current.model,
          brand: input.brand ?? current.brand,
          sku: input.sku ?? current.sku,
          upc: input.upc ?? current.upc,
          partNumber: input.partNumber ?? current.partNumber,
        },
    );
    if ("error" in listing) return listing;
    if (listing.productId) {
      entered = NOTHING_ENTERED;
      productId = listing.productId;
    } else if (listing.listing) {
      const catalog = listing.listing;
      entered = {
        model: catalog.model,
        brand: catalog.brand,
        sku: catalog.sku,
        upc: catalog.upc,
      };
      productId = null;
    } else if (productId && changesUpc && !changesModel) {
      // An unmatched UPC does not replace a listing that is already on the row.
      entered = NOTHING_ENTERED;
    } else if (productId && !changesModel) {
      return { error: NOT_ON_LISTING };
    } else {
      const catalog = listing.listing;
      entered = productId ? {
        model: newModel ?? catalog?.model ?? null,
        brand: textOrNull(input.brand) ?? catalog?.brand ?? null,
        sku: textOrNull(input.sku) ?? catalog?.sku ?? null,
        upc: textOrNull(input.upc) ?? catalog?.upc ?? null,
      } : {
        model: input.model === undefined ? (current.model ?? catalog?.model ?? null) : (newModel ?? catalog?.model ?? null),
        brand: input.brand === undefined ? (current.brand ?? catalog?.brand ?? null) : (textOrNull(input.brand) ?? catalog?.brand ?? null),
        sku: input.sku === undefined ? (current.sku ?? catalog?.sku ?? null) : (textOrNull(input.sku) ?? catalog?.sku ?? null),
        upc: input.upc === undefined ? (current.upc ?? catalog?.upc ?? null) : (textOrNull(input.upc) ?? catalog?.upc ?? null),
      };
      productId = listing.productId;
    }
  }
  if (enteredTooLong(entered)) return { error: "Model, brand, SKU, or UPC is too long." };

  const status = input.status === undefined ? current.status : (textOrNull(input.status) ?? "");
  if (!isStatus(status)) return { error: "Choose a valid status." };
  const supplierReference = input.supplierReference === undefined ? current.supplierReference : textOrNull(input.supplierReference);
  const scanner = input.scanner === undefined ? current.scanner : textOrNull(input.scanner);
  const scannedAt = input.scannedAt === undefined ? current.receivedAt : textOrNull(input.scannedAt);
  const notes = textOrNull(input.notes);
  const cost = clearingMatch && (input.costUsd === undefined || String(input.costUsd).trim() === "")
    ? null
    : input.costUsd === undefined ? current.costCents : dollarsToCents(input.costUsd);
  if (cost && typeof cost === "object") return cost;
  if ((supplierReference?.length ?? 0) > 120) return { error: "Vendor is too long." };
  if ((scanner?.length ?? 0) > 80) return { error: "Scanner name is too long." };
  if ((notes?.length ?? 0) > 500) return { error: "Notes are too long." };

  try {
    const now = stamp();
    const rows = await sql<StockRow>(
      `WITH changed AS (
         UPDATE inventory_units
         SET product_id = $2,
             serial_number = $3,
             status = $4,
             supplier_reference = $5,
             cost_cents = $6,
             scanner = $7,
             received_at = $8,
             updated_at = $9,
             entered_model = $14,
             entered_brand = $15,
             entered_sku = $16,
             entered_upc = $17
         WHERE id = $1
         RETURNING *
       ), logged AS (
         INSERT INTO inventory_unit_events (
           id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
         ) SELECT $10::text, id, 'edit', $11::text, status, $12::text, $13::text, updated_at FROM changed
       )
       SELECT ${STOCK_COLUMNS}
       FROM changed u
       LEFT JOIN products p ON p.id = u.product_id`,
      [
        unitId, productId, serialNumber, status, supplierReference, cost, scanner,
        scannedAt ? scanStamp(scannedAt, now) : null, now,
        randomUUID(), current.status, admin.email, notes ?? "Edited in website admin",
        entered.model, entered.brand, entered.sku, entered.upc,
      ],
    );
    if (!rows[0]) return { error: "Unit not found." };
    const record = stockRecord(rows[0]);
    await countAssignedSerial(record);
    return { record };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The unit could not be updated.";
    if (/unique|duplicate/i.test(message)) return { error: "That serial number is already recorded." };
    return { error: "The unit could not be updated." };
  }
}

export async function deleteSerialUnit(unitId: string, _admin: AdminActor): Promise<{ error: string } | { serialNumber: string }> {
  try {
    const rows = await sql<{ serial_number: string }>(
      `WITH history AS (DELETE FROM inventory_unit_events WHERE unit_id = $1)
       DELETE FROM inventory_units WHERE id = $1 RETURNING serial_number`,
      [unitId],
    );
    if (!rows[0]) return { error: "Unit not found." };
    return { serialNumber: rows[0].serial_number };
  } catch {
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
