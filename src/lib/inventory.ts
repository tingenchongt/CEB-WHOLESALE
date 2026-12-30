import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Query } from "./db.ts";
import { sql, withTransaction } from "./db.ts";
import { hashPassword } from "./auth.ts";
import { isRetiredProduct } from "./catalog-policy.ts";
import { listNewestFirst, loadInventorySnapshot } from "./inventory-snapshot.ts";
import { buildCatalog, hasAvailableStock, isVerifiedUpc, publicImage, type StockRow } from "./stock-catalog.ts";

const PUBLIC_KEYS = [
  "id",
  "name",
  "brand",
  "category",
  "model",
  "sku",
  "upc",
  "item",
  "image",
  "sourceTitle",
  "order",
] as const;

export type PublicProduct = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  item: string | null;
  image: string;
  sourceTitle: string;
  order: number;
};

export type SourceSnapshot = {
  id: string;
  stock: number;
  priceUsd: string;
  reviewFlags: string[];
  sourceCardPage: number | null;
};

export type AdminProduct = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  rawIdentifier: string | null;
  item: string | null;
  image: string;
  priceUsd: string | null;
  stockQty: number | null;
  snapshotDate: string | null;
  inventoryUpdatedAt: string | null;
  visibility: "visible" | "archived";
  needsConfirmation: boolean;
  recordedUnits: number;
  availableUnits: number;
  sources: SourceSnapshot[];
  audit: AuditEntry[];
};

export type AuditEntry = {
  adminEmail: string;
  field: string;
  previousValue: string | null;
  newValue: string | null;
  createdAt: string;
};

type ProductRow = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  raw_identifier: string | null;
  item: string | null;
  source_title: string;
  image: string;
  price_cents: number | null;
  stock_qty: number | null;
  snapshot_date: string | null;
  inventory_updated_at: string | null;
  visibility: string;
  sort_order: number;
};

function centsToDollars(cents: number | null): string | null {
  if (cents == null) return null;
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

function dollarsToCents(value: number): number {
  const [dollars, fraction = "00"] = value.toFixed(2).split(".");
  return Number(dollars) * 100 + Number(fraction);
}

export function parsePrice(input: unknown): number | null | "invalid" {
  if (input == null || input === "") return null;
  if (typeof input !== "string" && typeof input !== "number") return "invalid";
  const text = String(input).trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return "invalid";
  const cents = dollarsToCents(Number(text));
  if (!Number.isSafeInteger(cents) || cents < 0) return "invalid";
  return cents;
}

export function parseQuantity(input: unknown): number | null | "invalid" {
  if (input == null || input === "") return null;
  if (typeof input !== "string" && typeof input !== "number") return "invalid";
  const text = String(input).trim();
  if (!/^\d+$/.test(text)) return "invalid";
  const quantity = Number(text);
  if (!Number.isSafeInteger(quantity) || quantity < 0) return "invalid";
  return quantity;
}

function textOrNull(input: unknown): string | null {
  if (input == null) return null;
  const text = String(input);
  const trimmed = text.trim();
  return trimmed === "" ? null : text.trim();
}

function identifier(input: unknown): string | null {
  if (input == null) return null;
  const text = String(input).trim();
  return text === "" ? null : text;
}

export function toPublicProduct(row: ProductRow): PublicProduct {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    model: row.model,
    sku: row.sku,
    upc: isVerifiedUpc(row.upc) ? row.upc : null,
    item: row.item,
    image: row.image,
    sourceTitle: row.source_title,
    order: row.sort_order,
  };
}

export function publicProductKeys(): readonly string[] {
  return PUBLIC_KEYS;
}

export async function seedInventory(run: Query = sql): Promise<void> {
  const existing = await run<{ count: number | string }>("SELECT COUNT(*) AS count FROM products");
  if (Number(existing[0]?.count ?? 0) > 0) return;
  const file = path.join(process.cwd(), "data", "inventory", "stock-products.json");
  const rows = JSON.parse(await readFile(file, "utf8")) as StockRow[];
  const now = new Date().toISOString();
  const groups = buildCatalog(rows);
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    if (!group) continue;
    const visibility = isRetiredProduct(group.id) || !hasAvailableStock(group.sourceRows) ? "archived" : "visible";
    await insertArchiveProduct(run, group, index, now, visibility);
  }
}

async function insertArchiveSource(run: Query, row: StockRow): Promise<void> {
  await run(
    `INSERT INTO source_rows (
      id, source_title, name, brand, category, model, sku, upc, raw_identifier, item,
      stock, price_cents, image, source_card_page, source_stock_page, snapshot_date, review_flags
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     ON CONFLICT (id) DO NOTHING`,
    [
      row.id,
      row.sourceTitle,
      row.name,
      row.brand,
      row.category,
      row.model,
      row.sku,
      row.upc,
      row.rawIdentifier,
      row.item,
      row.stock,
      dollarsToCents(row.priceUSD),
      publicImage(row.image),
      row.sourceCardPage,
      row.sourceStockPage,
      row.snapshotDate,
      JSON.stringify(row.reviewFlags ?? []),
    ],
  );
}

async function insertArchiveProduct(
  run: Query,
  group: ReturnType<typeof buildCatalog>[number],
  index: number,
  now: string,
  visibility: "visible" | "archived",
) {
  const key = group.upc || group.sourceTitle.toLowerCase().replace(/[^a-z0-9]/g, "");
  await run(
    `INSERT INTO products (
      id, group_key, name, brand, category, model, sku, upc, raw_identifier, item, source_title, image,
      price_cents, stock_qty, snapshot_date, inventory_updated_at, visibility, sort_order, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULL,NULL,$13,NULL,$14,$15,$16,$16)`,
    [
      group.id,
      key,
      group.name,
      group.brand,
      group.category,
      group.model,
      group.sku,
      group.upc,
      group.rawIdentifier,
      group.item,
      group.sourceTitle,
      publicImage(group.image),
      group.snapshotDate,
      visibility,
      index,
      now,
    ],
  );
  for (const source of group.sourceRows) {
    await insertArchiveSource(run, source);
    await run("INSERT INTO product_sources (product_id, source_id) VALUES ($1, $2)", [group.id, source.id]);
  }
}

export async function applyInventorySnapshot(run: Query): Promise<void> {
  const snapshot = await loadInventorySnapshot();
  const file = path.join(process.cwd(), "data", "inventory", "stock-products.json");
  const archive = buildCatalog(JSON.parse(await readFile(file, "utf8")) as StockRow[]);
  const archiveIds = new Set(archive.map((group) => group.id));
  for (const id of snapshot.ids) {
    if (!archiveIds.has(id) || isRetiredProduct(id)) throw new Error(`Invalid current-stock product: ${id}`);
  }
  const existing = new Set((await run<{ id: string }>("SELECT id FROM products")).map(({ id }) => id));
  const now = new Date().toISOString();
  for (const [order, group] of archive.entries()) {
    if (existing.has(group.id)) continue;
    await insertArchiveProduct(run, group, order, now, "archived");
  }
  // Keep corrected archive identities on rows that were already stored.
  for (const id of ["ceb-272", "ceb-1309"]) {
    const group = archive.find((row) => row.id === id);
    if (!group || !existing.has(id)) continue;
    await run(
      `UPDATE products SET name = $2, brand = $3, category = $4, model = $5, sku = $6, upc = $7,
              source_title = $8, image = $9, updated_at = $10
       WHERE id = $1`,
      [id, group.name, group.brand, group.category, group.model, group.sku, group.upc, group.sourceTitle, publicImage(group.image), now],
    );
    await run(
      `UPDATE source_rows SET source_title = $2, name = $3, brand = $4, category = $5, model = $6, sku = $7, upc = $8, image = $9
       WHERE id = $1`,
      [id, group.sourceTitle, group.name, group.brand, group.category, group.model, group.sku, group.upc, publicImage(group.image)],
    );
  }
  // Archive sales listings by changing visibility. Product content and quote history retain their IDs.
  await run(
    `UPDATE products SET visibility = 'archived', updated_at = $2
     WHERE visibility <> 'archived' AND NOT (id = ANY($1::text[]))`,
    [snapshot.ids, now],
  );
  await run(
    `UPDATE products SET visibility = 'visible', snapshot_date = $2, updated_at = $3
     WHERE id = ANY($1::text[]) AND (visibility <> 'visible' OR snapshot_date IS DISTINCT FROM $2)`,
    [snapshot.ids, snapshot.date, now],
  );
}

export async function seedAdmin(run: Query = sql): Promise<void> {
  const existing = await run<{ count: number | string }>("SELECT COUNT(*) AS count FROM admins");
  if (Number(existing[0]?.count ?? 0) > 0) return;
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  const rawPassword = process.env.ADMIN_PASSWORD ?? "";
  const password = rawPassword.trim().replace(/^["']|["']$/g, "");
  if (!email || password.length < 12) return;
  await run(
    "INSERT INTO admins (id, email, display_name, password_hash, role, created_at) VALUES ($1, $2, $3, $4, 'admin', $5)",
    [crypto.randomUUID(), email, email.split("@")[0] || email, await hashPassword(password), new Date().toISOString()],
  );
}

async function sourcesByProduct(): Promise<Map<string, SourceSnapshot[]>> {
  const rows = await sql<{
    product_id: string;
    id: string;
    stock: number;
    price_cents: number;
    review_flags: string;
    source_card_page: number | null;
  }>(
    `SELECT product_sources.product_id, source_rows.id, source_rows.stock, source_rows.price_cents,
            source_rows.review_flags, source_rows.source_card_page
     FROM product_sources JOIN source_rows ON source_rows.id = product_sources.source_id
     ORDER BY source_rows.source_card_page`,
  );
  const map = new Map<string, SourceSnapshot[]>();
  for (const row of rows) {
    const list = map.get(row.product_id) ?? [];
    list.push({
      id: row.id,
      stock: row.stock,
      priceUsd: centsToDollars(row.price_cents) ?? "0.00",
      reviewFlags: JSON.parse(row.review_flags) as string[],
      sourceCardPage: row.source_card_page,
    });
    map.set(row.product_id, list);
  }
  return map;
}

async function auditByProduct(): Promise<Map<string, AuditEntry[]>> {
  const rows = await sql<{
    product_id: string;
    admin_email: string;
    field: string;
    previous_value: string | null;
    new_value: string | null;
    created_at: string;
  }>("SELECT product_id, admin_email, field, previous_value, new_value, created_at FROM inventory_audit ORDER BY created_at DESC");
  const map = new Map<string, AuditEntry[]>();
  for (const row of rows) {
    const list = map.get(row.product_id) ?? [];
    if (list.length < 8) {
      list.push({
        adminEmail: row.admin_email,
        field: row.field,
        previousValue: row.previous_value,
        newValue: row.new_value,
        createdAt: row.created_at,
      });
    }
    map.set(row.product_id, list);
  }
  return map;
}

function toAdmin(row: ProductRow, sources: SourceSnapshot[], audit: AuditEntry[], recorded?: { recorded: number; available: number }): AdminProduct {
  const priceUsd = centsToDollars(row.price_cents);
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    model: row.model,
    sku: row.sku,
    upc: row.upc,
    rawIdentifier: row.raw_identifier,
    item: row.item,
    image: row.image,
    priceUsd,
    stockQty: row.stock_qty,
    snapshotDate: row.snapshot_date,
    inventoryUpdatedAt: row.inventory_updated_at,
    visibility: row.visibility === "archived" ? "archived" : "visible",
    needsConfirmation: priceUsd == null || row.stock_qty == null,
    recordedUnits: recorded?.recorded ?? 0,
    availableUnits: recorded?.available ?? 0,
    sources,
    audit,
  };
}

const PRODUCT_COLUMNS = `id, name, brand, category, model, sku, upc, raw_identifier, item, source_title, image,
  price_cents, stock_qty, snapshot_date, inventory_updated_at, visibility, sort_order`;

export async function listPublicProducts(): Promise<PublicProduct[]> {
  const rows = await sql<ProductRow>(
    `SELECT ${PRODUCT_COLUMNS} FROM products WHERE visibility = 'visible' ORDER BY sort_order, name`,
  );
  return (await listNewestFirst(rows)).map((row, order) => ({ ...toPublicProduct(row), order }));
}

export async function listAdminProducts(): Promise<AdminProduct[]> {
  const { recordedCounts } = await import("./stock-records.ts");
  const [rows, sources, audit, recorded] = await Promise.all([
    sql<ProductRow>(`SELECT ${PRODUCT_COLUMNS} FROM products ORDER BY sort_order, name`),
    sourcesByProduct(),
    auditByProduct(),
    recordedCounts(),
  ]);
  return rows.map((row) => toAdmin(row, sources.get(row.id) ?? [], audit.get(row.id) ?? [], recorded.get(row.id)));
}

export type ProductInput = {
  name?: unknown;
  brand?: unknown;
  category?: unknown;
  model?: unknown;
  sku?: unknown;
  upc?: unknown;
  item?: unknown;
  image?: unknown;
  priceUsd?: unknown;
  stockQty?: unknown;
  visibility?: unknown;
};

export function validateProduct(input: ProductInput, partial = false): { error: string } | { value: Required<Pick<ProductInput, never>> & {
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  item: string | null;
  image: string;
  priceCents: number | null;
  stockQty: number | null;
  visibility: "visible" | "archived";
} } {
  const name = textOrNull(input.name) ?? "";
  const brand = textOrNull(input.brand) ?? "";
  const category = textOrNull(input.category) ?? "";
  if (!partial || input.name !== undefined) {
    if (!name) return { error: "Enter a product name." };
  }
  if (!brand) return { error: "Enter a brand." };
  if (!category) return { error: "Enter a category." };
  const image = textOrNull(input.image) ?? "";
  if (!isSafeImage(image)) return { error: "Use a catalog image path." };
  const priceCents = parsePrice(input.priceUsd);
  if (priceCents === "invalid") return { error: "Enter a price of 0 or more, with up to 2 decimal places." };
  const stockQty = parseQuantity(input.stockQty);
  if (stockQty === "invalid") return { error: "Enter a stock quantity of 0 or more, as a whole number." };
  const visibility = input.visibility == null || input.visibility === "" ? "visible" : String(input.visibility);
  if (visibility !== "visible" && visibility !== "archived") return { error: "Choose a valid status." };
  return {
    value: {
      name,
      brand,
      category,
      model: identifier(input.model),
      sku: identifier(input.sku),
      upc: identifier(input.upc),
      item: identifier(input.item),
      image,
      priceCents,
      stockQty,
      visibility,
    },
  };
}

function isSafeImage(value: string): boolean {
  if (value.includes("..") || value.includes("\\") || value.includes("?")) return false;
  return /^\/images\/stock\/[A-Za-z0-9._-]+$/.test(value)
    || /^\/images\/catalog\/ceb-\d+\/[A-Za-z0-9.-]+\.(?:jpg|jpeg|png|webp|avif)$/.test(value)
    || /^\/product-images\/[A-Za-z0-9.-]+\.(?:jpg|jpeg|png|webp)$/.test(value);
}

async function writeAudit(productId: string, adminId: string, email: string, field: string, previousValue: string | null, newValue: string | null, run: Query = sql): Promise<void> {
  if (previousValue === newValue) return;
  await run(
    `INSERT INTO inventory_audit (id, product_id, admin_id, admin_email, field, previous_value, new_value, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [crypto.randomUUID(), productId, adminId, email, field, previousValue, newValue, new Date().toISOString()],
  );
}

export async function createProduct(input: ProductInput, admin: { id: string; email: string }): Promise<{ error: string } | { product: AdminProduct }> {
  const parsed = validateProduct(input);
  if ("error" in parsed) return parsed;
  const value = parsed.value;
  const id = `local-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const orderRows = await sql<{ max: number | null }>("SELECT MAX(sort_order) AS max FROM products");
  const sortOrder = Number(orderRows[0]?.max ?? 0) + 1;
  const confirmed = value.priceCents != null && value.stockQty != null;
  await sql(
    `INSERT INTO products (
      id, group_key, name, brand, category, model, sku, upc, raw_identifier, item, source_title, image,
      price_cents, stock_qty, snapshot_date, inventory_updated_at, visibility, sort_order, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9,$10,$11,$12,$13,NULL,$14,$15,$16,$17,$17)`,
    [
      id,
      id,
      value.name,
      value.brand,
      value.category,
      value.model,
      value.sku,
      value.upc,
      value.item,
      value.name,
      value.image,
      value.priceCents,
      value.stockQty,
      confirmed ? now : null,
      value.visibility,
      sortOrder,
      now,
    ],
  );
  if (value.priceCents != null) await writeAudit(id, admin.id, admin.email, "price", null, centsToDollars(value.priceCents));
  if (value.stockQty != null) await writeAudit(id, admin.id, admin.email, "stock", null, String(value.stockQty));
  const product = (await listAdminProducts()).find((item) => item.id === id);
  if (!product) return { error: "The product could not be saved." };
  return { product };
}

export async function updateProduct(id: string, input: ProductInput, admin: { id: string; email: string }): Promise<{ error: string } | { product: AdminProduct }> {
  const failure = await withTransaction(async (run) => {
    const [current] = await run<ProductRow>(`SELECT ${PRODUCT_COLUMNS} FROM products WHERE id = $1 FOR UPDATE`, [id]);
    if (!current) return { error: "Product not found." };
    const parsed = validateProduct({
      name: current.name,
      brand: current.brand,
      category: current.category,
      model: current.model,
      sku: current.sku,
      upc: current.upc,
      item: current.item,
      image: current.image,
      priceUsd: centsToDollars(current.price_cents),
      stockQty: current.stock_qty,
      visibility: current.visibility,
      ...input,
    });
    if ("error" in parsed) return parsed;
    const value = parsed.value;
    const now = new Date().toISOString();
    const priceChanged = value.priceCents !== current.price_cents;
    const stockChanged = value.stockQty !== current.stock_qty;
    const inventoryUpdatedAt = priceChanged || stockChanged ? now : current.inventory_updated_at;
    await run(
      `UPDATE products SET name=$2, brand=$3, category=$4, model=$5, sku=$6, upc=$7, item=$8, image=$9,
        price_cents=$10, stock_qty=$11, inventory_updated_at=$12, visibility=$13, updated_at=$14
       WHERE id=$1`,
      [
        id,
        value.name,
        value.brand,
        value.category,
        value.model,
        value.sku,
        value.upc,
        value.item,
        value.image,
        value.priceCents,
        value.stockQty,
        inventoryUpdatedAt,
        value.visibility,
        now,
      ],
    );
    if (priceChanged) await writeAudit(id, admin.id, admin.email, "price", centsToDollars(current.price_cents), centsToDollars(value.priceCents), run);
    if (stockChanged) await writeAudit(id, admin.id, admin.email, "stock", current.stock_qty == null ? null : String(current.stock_qty), value.stockQty == null ? null : String(value.stockQty), run);
  });
  if (failure) return failure;
  const product = (await listAdminProducts()).find((item) => item.id === id);
  if (!product) return { error: "The product could not be saved." };
  return { product };
}

export type DashboardSummary = {
  totalProducts: number;
  activeProducts: number;
  confirmedUnits: number;
  needsConfirmation: number;
  recent: Array<{
    id: string;
    name: string;
    brand: string;
    priceUsd: string | null;
    stockQty: number | null;
    inventoryUpdatedAt: string;
    snapshotDate: string | null;
  }>;
};

export async function dashboardSummary(): Promise<DashboardSummary> {
  const totals = await sql<{
    total: number | string;
    active: number | string;
    needs_confirmation: number | string;
    confirmed_units: number | string;
  }>(
    `SELECT
       COUNT(*) AS total,
       COUNT(*) FILTER (WHERE visibility = 'visible') AS active,
       COUNT(*) FILTER (WHERE price_cents IS NULL OR stock_qty IS NULL) AS needs_confirmation,
       COALESCE(SUM(stock_qty) FILTER (WHERE stock_qty IS NOT NULL AND visibility = 'visible'), 0) AS confirmed_units
     FROM products`,
  );
  const row = totals[0];
  const recent = await sql<{
    id: string;
    name: string;
    brand: string;
    price_cents: number | null;
    stock_qty: number | null;
    inventory_updated_at: string;
    snapshot_date: string | null;
  }>(
    `SELECT id, name, brand, price_cents, stock_qty, inventory_updated_at, snapshot_date
     FROM products
     WHERE inventory_updated_at IS NOT NULL
     ORDER BY inventory_updated_at DESC
     LIMIT 6`,
  );
  return {
    totalProducts: Number(row?.total ?? 0),
    activeProducts: Number(row?.active ?? 0),
    confirmedUnits: Number(row?.confirmed_units ?? 0),
    needsConfirmation: Number(row?.needs_confirmation ?? 0),
    recent: recent.map((item) => ({
      id: item.id,
      name: item.name,
      brand: item.brand,
      priceUsd: centsToDollars(item.price_cents),
      stockQty: item.stock_qty,
      inventoryUpdatedAt: item.inventory_updated_at,
      snapshotDate: item.snapshot_date,
    })),
  };
}
