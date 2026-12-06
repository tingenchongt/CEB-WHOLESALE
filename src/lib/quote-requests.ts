import { sql, withTransaction, type Query } from "./db.ts";
import { listPublicProducts } from "./inventory.ts";
import type { QuoteSubmission } from "./quote-fields.ts";
import { renderQuotePdf, type QuotePdfData } from "./quote-pdf.ts";

export const QUOTE_STATUSES = ["new", "reviewing", "replied", "closed"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export type StoredQuote = {
  id: string;
  reference: string;
  downloadToken: string;
  replay: boolean;
};

type RequestRow = {
  id: string;
  reference: string;
  first_name: string;
  last_name: string;
  company: string;
  email: string;
  phone: string | null;
  inquiry_type: string;
  delivery_country: string;
  city_postal: string | null;
  message: string | null;
  status: string | null;
  internal_note: string | null;
  download_token: string | null;
  created_at: string;
  updated_at: string | null;
};

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505";
}

export function makeReference(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const stamp = ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value ?? "00").join("");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `QR-${stamp}-${suffix}`;
}

export async function submitQuoteRequest(value: QuoteSubmission): Promise<StoredQuote | { error: "unavailable"; unavailable: string[] }> {
  const existing = await findByIdempotency(value.idempotencyKey);
  if (existing) return { ...existing, replay: true };

  const catalog = await listPublicProducts();
  const byId = new Map(catalog.map((product) => [product.id, product]));
  const unavailable = value.items.filter((item) => !byId.has(item.productId)).map((item) => item.productId);
  if (unavailable.length) return { error: "unavailable", unavailable };

  const token = crypto.randomUUID() + crypto.randomUUID().replaceAll("-", "");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const reference = makeReference();
    try {
      const id = await insertQuote(value, byId, reference, token);
      return { id, reference, downloadToken: token, replay: false };
    } catch (error) {
      const replay = await findByIdempotency(value.idempotencyKey);
      if (replay) return { ...replay, replay: true };
      if (!isUniqueViolation(error) || attempt === 4) throw error;
    }
  }
  throw new Error("Could not store the quote request.");
}

async function insertQuote(
  value: QuoteSubmission,
  byId: Map<string, { id: string; name: string; brand: string; model: string | null; sku: string | null; upc: string | null; image: string }>,
  reference: string,
  token: string,
): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const first = value.items[0];
  const product = first ? byId.get(first.productId) : undefined;
  await withTransaction(async (run) => {
    await run(
      `INSERT INTO quote_requests (
        id, first_name, last_name, company, email, phone, inquiry_type, product_id, product_name,
        product_model, product_upc, quantity, delivery_country, city_postal, message, created_at,
        reference, status, idempotency_key, download_token, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'new',$18,$19,$16)`,
      [
        id,
        value.firstName,
        value.lastName,
        value.company,
        value.email,
        value.phone || null,
        value.inquiryType,
        product?.id ?? null,
        product?.name ?? null,
        product?.model ?? null,
        product?.upc ?? null,
        first?.quantity ?? null,
        value.country,
        value.cityPostal || null,
        value.message || null,
        now,
        reference,
        value.idempotencyKey,
        token,
      ],
    );
    for (const [index, item] of value.items.entries()) {
      const snapshot = byId.get(item.productId);
      if (!snapshot) throw new Error("Product disappeared before it could be saved.");
      await run(
        `INSERT INTO quote_request_items (
          id, request_id, product_id, product_name, product_brand, product_model, product_sku, product_upc, product_image, quantity, sort_order
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          crypto.randomUUID(),
          id,
          snapshot.id,
          snapshot.name,
          snapshot.brand,
          snapshot.model,
          snapshot.sku,
          snapshot.upc,
          snapshot.image,
          item.quantity,
          index,
        ],
      );
    }
  });
  return id;
}

async function findByIdempotency(key: string): Promise<Omit<StoredQuote, "replay"> | null> {
  const rows = await sql<{ id: string; reference: string; download_token: string | null }>(
    "SELECT id, reference, download_token FROM quote_requests WHERE idempotency_key = $1",
    [key],
  );
  const row = rows[0];
  if (!row?.reference || !row.download_token) return null;
  return { id: row.id, reference: row.reference, downloadToken: row.download_token };
}

export async function countNewQuotes(): Promise<number> {
  const rows = await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM quote_requests WHERE status = 'new' OR status IS NULL");
  return Number(rows[0]?.count ?? 0);
}

export type QuoteListItem = {
  id: string;
  reference: string;
  createdAt: string;
  customer: string;
  company: string;
  email: string;
  productCount: number;
  unitCount: number;
  status: QuoteStatus;
};

export async function listQuotes(): Promise<QuoteListItem[]> {
  const rows = await sql<{
    id: string;
    reference: string | null;
    created_at: string;
    first_name: string;
    last_name: string;
    company: string;
    email: string;
    status: string | null;
    product_count: number | string;
    unit_count: number | string;
  }>(
    `SELECT quote_requests.id, quote_requests.reference, quote_requests.created_at, quote_requests.first_name,
            quote_requests.last_name, quote_requests.company, quote_requests.email, quote_requests.status,
            COUNT(quote_request_items.id) AS product_count,
            COALESCE(SUM(quote_request_items.quantity), 0) AS unit_count
     FROM quote_requests
     LEFT JOIN quote_request_items ON quote_request_items.request_id = quote_requests.id
     GROUP BY quote_requests.id
     ORDER BY quote_requests.created_at DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    reference: row.reference || `QR-LEGACY-${row.id.slice(0, 8)}`,
    createdAt: row.created_at,
    customer: `${row.first_name} ${row.last_name}`.trim(),
    company: row.company,
    email: row.email,
    productCount: Number(row.product_count),
    unitCount: Number(row.unit_count),
    status: normalizeStatus(row.status),
  }));
}

export type AdminQuoteItem = {
  productId: string | null;
  name: string;
  brand: string | null;
  model: string | null;
  sku: string | null;
  upc: string | null;
  image: string | null;
  quantity: number;
  adminPriceUsd: string | null;
  adminStock: number | null;
  listed: boolean;
};

export type AdminQuote = QuotePdfData & {
  id: string;
  status: QuoteStatus;
  internalNote: string;
  phone: string;
  items: AdminQuoteItem[];
};

export async function getAdminQuote(id: string): Promise<AdminQuote | null> {
  const rows = await sql<RequestRow>("SELECT * FROM quote_requests WHERE id = $1", [id]);
  const row = rows[0];
  if (!row) return null;
  const items = await sql<{
    product_id: string | null;
    product_name: string;
    product_brand: string | null;
    product_model: string | null;
    product_sku: string | null;
    product_upc: string | null;
    product_image: string | null;
    quantity: number;
    price_cents: number | null;
    stock_qty: number | null;
    visibility: string | null;
  }>(
    `SELECT quote_request_items.product_id, quote_request_items.product_name, quote_request_items.product_brand,
            quote_request_items.product_model, quote_request_items.product_sku, quote_request_items.product_upc,
            quote_request_items.product_image, quote_request_items.quantity,
            products.price_cents, products.stock_qty, products.visibility
     FROM quote_request_items
     LEFT JOIN products ON products.id = quote_request_items.product_id
     WHERE quote_request_items.request_id = $1
     ORDER BY quote_request_items.sort_order, quote_request_items.product_name`,
    [id],
  );
  return {
    id: row.id,
    reference: row.reference,
    submittedAt: formatQuoteDate(row.created_at),
    status: normalizeStatus(row.status),
    firstName: row.first_name,
    lastName: row.last_name,
    company: row.company,
    email: row.email,
    phone: row.phone ?? "",
    country: row.delivery_country,
    cityPostal: row.city_postal ?? "",
    message: row.message ?? "",
    internalNote: row.internal_note ?? "",
    items: items.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      brand: item.product_brand,
      model: item.product_model,
      sku: item.product_sku,
      upc: item.product_upc,
      image: item.product_image,
      quantity: item.quantity,
      adminPriceUsd: centsToDollars(item.price_cents),
      adminStock: item.stock_qty,
      listed: item.visibility === "visible",
    })),
  };
}

export async function updateQuoteAdmin(id: string, input: { status?: unknown; internalNote?: unknown }): Promise<{ error: string } | { ok: true }> {
  const current = await sql<{ id: string }>("SELECT id FROM quote_requests WHERE id = $1", [id]);
  if (!current[0]) return { error: "Quote request not found." };
  const sets: string[] = [];
  const params: unknown[] = [id];
  if ("status" in input) {
    const status = typeof input.status === "string" ? input.status : "";
    if (!QUOTE_STATUSES.includes(status as QuoteStatus)) return { error: "Choose a valid status." };
    params.push(status);
    sets.push(`status = $${params.length}`);
  }
  if ("internalNote" in input) {
    const note = typeof input.internalNote === "string" ? input.internalNote.trim() : "";
    if (note.length > 4000) return { error: "Use 4,000 characters or fewer for the internal note." };
    params.push(note || null);
    sets.push(`internal_note = $${params.length}`);
  }
  if (!sets.length) return { error: "Nothing to update." };
  params.push(new Date().toISOString());
  sets.push(`updated_at = $${params.length}`);
  await sql(`UPDATE quote_requests SET ${sets.join(", ")} WHERE id = $1`, params);
  return { ok: true };
}

export async function quotePdfForToken(token: string): Promise<Uint8Array | null> {
  if (!token || token.length < 20 || token.length > 120) return null;
  const rows = await sql<{ id: string }>("SELECT id FROM quote_requests WHERE download_token = $1", [token]);
  const id = rows[0]?.id;
  if (!id) return null;
  return quotePdfForId(id);
}

export async function quotePdfForId(id: string): Promise<Uint8Array | null> {
  const quote = await getAdminQuote(id);
  if (!quote) return null;
  const data: QuotePdfData = {
    reference: quote.reference,
    submittedAt: quote.submittedAt,
    firstName: quote.firstName,
    lastName: quote.lastName,
    company: quote.company,
    email: quote.email,
    phone: quote.phone,
    country: quote.country,
    cityPostal: quote.cityPostal,
    message: quote.message,
    items: quote.items.map((item) => ({
      name: item.name,
      model: item.model,
      sku: item.sku,
      upc: item.upc,
      quantity: item.quantity,
    })),
  };
  return renderQuotePdf(data);
}

export function formatQuoteDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function normalizeStatus(status: string | null): QuoteStatus {
  return QUOTE_STATUSES.includes(status as QuoteStatus) ? status as QuoteStatus : "new";
}

function centsToDollars(cents: number | null): string | null {
  if (cents == null) return null;
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

export async function countQuoteRows(run: Query = sql): Promise<number> {
  const rows = await run<{ count: number | string }>("SELECT COUNT(*) AS count FROM quote_requests");
  return Number(rows[0]?.count ?? 0);
}
