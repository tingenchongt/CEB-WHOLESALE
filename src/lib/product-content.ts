import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql, type Query } from "./db.ts";
import { listNewestFirst } from "./inventory-snapshot.ts";
import { isVerifiedUpc } from "./stock-catalog.ts";

export type Spec = { label: string; value: string };
export type GalleryImage = { src: string; alt: string };
export type MatchStatus = "unmatched" | "pending_review" | "verified" | "mixed";
export type PublishStatus = "draft" | "published";

export type EnrichmentInput = {
  productId: string;
  description?: string | null;
  specs?: Spec[];
  features?: Spec[];
  gallery?: GalleryImage[];
  included?: string[];
  sourceUrl?: string | null;
  sourceSku?: string | null;
  sourceModel?: string | null;
  sourceUpc?: string | null;
  matchStatus: MatchStatus;
  verifiedAt?: string | null;
  publishStatus?: PublishStatus;
};

export type PublicDetail = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  item: string | null;
  /** Retailer SKU from a verified listing. This is not a manufacturer part number. */
  bestBuySku: string | null;
  images: GalleryImage[];
  description: string;
  highlights: Spec[];
  features?: Spec[];
  bestBuyUrl?: string | null;
  specs: Spec[];
  included: string[];
  mixed: boolean;
};

type ProductIdentity = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  item: string | null;
  image: string;
};

type ContentRow = {
  description: string | null;
  specs: string;
  features?: string;
  gallery: string;
  included_items: string;
  source_url: string | null;
  source_sku: string | null;
  source_model: string | null;
  source_upc: string | null;
  match_status: string;
  verified_at: string | null;
  publish_status: string;
  updated_at: string;
};

const MATCHES = new Set<MatchStatus>(["unmatched", "pending_review", "verified", "mixed"]);

export function isMixedListing(name: string): boolean {
  return /mixed models/i.test(name);
}

export function customerDetail(product: ProductIdentity, content: ContentRow | null): PublicDetail {
  const mixed = isMixedListing(product.name);
  const published = content?.publish_status === "published";
  const verified = content?.match_status === "verified" && published && !mixed;
  const specs = verified ? parseSpecs(content?.specs) : [];
  const features = verified ? parseSpecs(content?.features) : [];
  const included = verified ? parseList(content?.included_items) : [];
  const gallery = verified ? parseGallery(content?.gallery) : [];
  const images = gallery.length ? gallery : [{ src: product.image, alt: product.model ? `${product.name}, model ${product.model}` : product.name }];
  const bestBuyUrl = verified && /^https:\/\/www\.bestbuy\.com\/(?:product|site)\//i.test(content?.source_url ?? "")
    ? content?.source_url ?? null : null;
  const storedDescription = published && content?.description?.trim() && !mixed ? content.description.trim() : "";
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    model: product.model,
    sku: product.sku,
    upc: isVerifiedUpc(product.upc) ? product.upc : null,
    item: product.item,
    bestBuySku: verified ? content?.source_sku?.trim() || null : null,
    bestBuyUrl,
    images,
    features,
    description: mixed
      ? "This listing covers more than one model. Ask which configuration you need when you request a quote."
      : storedDescription || fallbackDescription(product),
    highlights: specs.slice(0, 6),
    specs,
    included,
    mixed,
  };
}

function fallbackDescription(product: ProductIdentity): string {
  const model = product.model ? `, model ${product.model}` : "";
  return `${product.brand} ${product.category.toLowerCase()}${model}. Wholesale pricing is confirmed in the quote reply.`;
}

export function parseSpecs(value: string | null | undefined): Spec[] {
  const parsed = parseJson(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const label = "label" in entry && typeof entry.label === "string" ? entry.label.trim() : "";
    const text = "value" in entry && typeof entry.value === "string" ? entry.value.trim() : "";
    if (!label || !text || /undefined|null/i.test(text)) return [];
    return [{ label, value: text }];
  });
}

function parseList(value: string | null | undefined): string[] {
  const parsed = parseJson(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry) => typeof entry === "string" && entry.trim() ? [entry.trim()] : []);
}

function parseGallery(value: string | null | undefined): GalleryImage[] {
  const parsed = parseJson(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const src = "src" in entry && typeof entry.src === "string" ? entry.src.trim() : "";
    const alt = "alt" in entry && typeof entry.alt === "string" ? entry.alt.trim() : "";
    if (!src.startsWith("/images/") && !src.startsWith("/product-images/")) return [];
    return [{ src, alt: alt || "Product photo" }];
  });
}

function parseJson(value: string | null | undefined): unknown {
  if (!value) return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

export async function listPublicDetails(): Promise<Array<PublicDetail & { order: number }>> {
  const products = await sql<ProductIdentity & { sort_order: number }>(
    `SELECT id, name, brand, category, model, sku, upc, item, image, sort_order
     FROM products WHERE visibility = 'visible' ORDER BY sort_order, name`,
  );
  const content = await sql<ContentRow & { product_id: string }>(
    `SELECT product_id, description, specs, gallery, features, included_items, source_url, source_sku, source_model, source_upc,
            match_status, verified_at, publish_status, updated_at
     FROM product_content`,
  );
  const byId = new Map(content.map((row) => [row.product_id, row]));
  return (await listNewestFirst(products)).map((product, order) => ({
    ...customerDetail(product, byId.get(product.id) ?? null),
    order,
  }));
}

export async function getPublicProduct(slug: string): Promise<PublicDetail | null> {
  const id = slug.trim();
  if (!id) return null;
  const rows = await sql<ProductIdentity>(
    `SELECT id, name, brand, category, model, sku, upc, item, image
     FROM products WHERE id = $1 AND visibility = 'visible'`,
    [id],
  );
  const product = rows[0];
  if (!product) return null;
  const content = await sql<ContentRow>(
    `SELECT description, specs, gallery, features, included_items, source_url, source_sku, source_model, source_upc,
            match_status, verified_at, publish_status, updated_at
     FROM product_content WHERE product_id = $1`,
    [product.id],
  );
  return customerDetail(product, content[0] ?? null);
}

export type AdminContent = {
  productId: string;
  description: string;
  specs: Spec[];
  features: Spec[];
  gallery: GalleryImage[];
  included: string[];
  sourceUrl: string | null;
  sourceSku: string | null;
  sourceModel: string | null;
  sourceUpc: string | null;
  matchStatus: string;
  verifiedAt: string | null;
  publishStatus: PublishStatus;
};

export async function getAdminContent(productId: string): Promise<AdminContent | null> {
  const rows = await sql<ContentRow & { product_id: string }>(
    `SELECT product_id, description, specs, gallery, features, included_items, source_url, source_sku, source_model, source_upc,
            match_status, verified_at, publish_status, updated_at
     FROM product_content WHERE product_id = $1`,
    [productId],
  );
  const row = rows[0];
  if (!row) {
    const exists = await sql<{ id: string }>("SELECT id FROM products WHERE id = $1", [productId]);
    if (!exists[0]) return null;
    return {
      productId,
      description: "",
      specs: [],
      features: [],
      gallery: [],
      included: [],
      sourceUrl: null,
      sourceSku: null,
      sourceModel: null,
      sourceUpc: null,
      matchStatus: "unmatched",
      verifiedAt: null,
      publishStatus: "draft",
    };
  }
  return {
    productId: row.product_id,
    description: row.description ?? "",
    specs: parseSpecs(row.specs),
    features: parseSpecs(row.features),
    gallery: parseGallery(row.gallery),
    included: parseList(row.included_items),
    sourceUrl: row.source_url,
    sourceSku: row.source_sku,
    sourceModel: row.source_model,
    sourceUpc: row.source_upc,
    matchStatus: row.match_status,
    verifiedAt: row.verified_at,
    publishStatus: row.publish_status === "published" ? "published" : "draft",
  };
}

export async function saveAdminContent(
  productId: string,
  input: { description?: unknown; publishStatus?: unknown },
): Promise<{ error: string } | { content: AdminContent }> {
  const current = await getAdminContent(productId);
  if (!current) return { error: "Product not found." };
  const description = typeof input.description === "string" ? input.description.trim() : current.description;
  if (description.length > 2000) return { error: "Use 2,000 characters or fewer for the description." };
  const publishStatus = input.publishStatus === "published" ? "published" : "draft";
  if (publishStatus === "published" && current.matchStatus === "verified" && !current.specs.length && !description) {
    return { error: "Add a description before publishing." };
  }
  await upsertContent({
    productId,
    description,
    specs: current.specs,
    features: current.features,
    included: current.included,
    gallery: current.gallery,
    sourceUrl: current.sourceUrl,
    sourceSku: current.sourceSku,
    sourceModel: current.sourceModel,
    sourceUpc: current.sourceUpc,
    matchStatus: normalizeStatus(current.matchStatus),
    verifiedAt: current.verifiedAt,
    publishStatus,
  }, { trusted: true });
  const saved = await getAdminContent(productId);
  if (!saved) return { error: "The catalog content could not be saved." };
  return { content: saved };
}

function normalizeStatus(value: string): MatchStatus {
  return MATCHES.has(value as MatchStatus) ? value as MatchStatus : "unmatched";
}

/** Load reviewed Best Buy matches so product pages ship with descriptions, specs, and photos. */
export async function seedPublishedContent(run: Query): Promise<void> {
  let text = "";
  try {
    text = await readFile(path.join(process.cwd(), "data", "enrichment", "best-buy.json"), "utf8");
  } catch {
    return;
  }
  const records = JSON.parse(text) as EnrichmentInput[];
  if (!Array.isArray(records) || records.length === 0) return;
  await importEnrichment(records, run, true);
}

export async function importEnrichment(records: EnrichmentInput[], run: Query = sql, trusted = false): Promise<{ applied: string[]; unchanged: string[]; errors: { productId: string; error: string }[] }> {
  const applied: string[] = [];
  const unchanged: string[] = [];
  const errors: { productId: string; error: string }[] = [];
  const stored = await loadStored(run);
  for (const record of records) {
    const result = await upsertContent(record, { trusted, run, stored });
    if ("error" in result) errors.push({ productId: record.productId, error: result.error });
    else if (result.changed) applied.push(record.productId);
    else unchanged.push(record.productId);
  }
  const mixed = await markMixedListings(run, stored);
  return { applied: [...applied, ...mixed.applied], unchanged: [...unchanged, ...mixed.unchanged], errors };
}

type StoredContent = { products: Map<string, ProductIdentity>; content: Map<string, ContentRow> };

/** Reads products and their content together. Hundreds of single reads made the first request after a start take over a minute. */
async function loadStored(run: Query, productId: string | null = null): Promise<StoredContent> {
  const products = await run<ProductIdentity>(
    `SELECT id, name, brand, category, model, sku, upc, item, image
     FROM products WHERE $1::text IS NULL OR id = $1`,
    [productId],
  );
  const content = await run<ContentRow & { product_id: string }>(
    `SELECT product_id, description, specs, gallery, features, included_items, source_url, source_sku, source_model, source_upc,
            match_status, verified_at, publish_status, updated_at
     FROM product_content WHERE $1::text IS NULL OR product_id = $1`,
    [productId],
  );
  return {
    products: new Map(products.map((row) => [row.id, row])),
    content: new Map(content.map((row) => [row.product_id, row])),
  };
}

async function markMixedListings(run: Query, stored: StoredContent): Promise<{ applied: string[]; unchanged: string[] }> {
  const applied: string[] = [];
  const unchanged: string[] = [];
  for (const row of stored.products.values()) {
    if (!isMixedListing(row.name)) continue;
    const result = await upsertContent({
      productId: row.id,
      description: "This listing covers more than one model. Ask which configuration you need when you request a quote.",
      specs: [],
      included: [],
      gallery: [],
      sourceUrl: null,
      sourceSku: null,
      sourceModel: null,
      sourceUpc: null,
      matchStatus: "mixed",
      verifiedAt: null,
      publishStatus: "draft",
    }, { trusted: true, run, keepVerified: true, stored });
    if ("error" in result) continue;
    if (result.changed) applied.push(row.id);
    else unchanged.push(row.id);
  }
  return { applied, unchanged };
}

async function upsertContent(input: EnrichmentInput, options: { trusted: boolean; run?: Query; keepVerified?: boolean; stored?: StoredContent }): Promise<{ error: string } | { changed: boolean }> {
  const run = options.run ?? sql;
  const stored = options.stored ?? await loadStored(run, input.productId);
  const product = stored.products.get(input.productId);
  if (!product) return { error: "Product not found." };
  const previous = stored.content.get(product.id);
  if (options.keepVerified && previous?.match_status === "verified") return { changed: false };
  const mixed = isMixedListing(product.name);
  const matchStatus: MatchStatus = mixed ? "mixed" : input.matchStatus;
  if (!MATCHES.has(matchStatus)) return { error: "Choose a valid match status." };
  if (!options.trusted && matchStatus === "verified") {
    const sku = input.sourceSku?.trim() ?? "";
    const model = input.sourceModel?.trim() ?? "";
    const upc = input.sourceUpc?.trim() ?? "";
    const skuOk = Boolean(product.sku && sku && product.sku === sku);
    const modelOk = Boolean(product.model && model && product.model === model);
    const upcOk = Boolean(product.upc && upc && product.upc === upc);
    const checks = [skuOk, modelOk, upcOk].filter(Boolean).length;
    if (!input.sourceUrl?.startsWith("https://www.bestbuy.com/")) return { error: "A verified match needs a Best Buy source URL." };
    if (checks < 2) return { error: "A verified match needs two identifiers that already belong to this product." };
  }
  const specs = mixed ? [] : (input.specs ?? []).filter((spec) => spec.label.trim() && spec.value.trim());
  const features = mixed ? [] : (input.features ?? []).filter((feature) => feature.label.trim() && feature.value.trim());
  const included = mixed ? [] : (input.included ?? []).map((item) => item.trim()).filter(Boolean);
  const gallery = (input.gallery ?? []).filter((image) => image.src.startsWith("/images/") || image.src.startsWith("/product-images/"));
  const description = mixed
    ? "This listing covers more than one model. Ask which configuration you need when you request a quote."
    : (input.description?.trim() || null);
  const publishStatus: PublishStatus = input.publishStatus === "published" ? "published" : "draft";
  const next = {
    description,
    specs: JSON.stringify(specs),
    features: JSON.stringify(features),
    gallery: JSON.stringify(gallery),
    included: JSON.stringify(included),
    sourceUrl: mixed ? null : input.sourceUrl ?? null,
    sourceSku: mixed ? null : input.sourceSku ?? null,
    sourceModel: mixed ? null : input.sourceModel ?? null,
    sourceUpc: mixed ? null : input.sourceUpc ?? null,
    matchStatus,
    verifiedAt: matchStatus === "verified" ? input.verifiedAt ?? null : null,
    publishStatus: mixed ? "draft" as const : publishStatus,
  };
  if (previous && sameContent(previous, next)) return { changed: false };
  const now = new Date().toISOString();
  await run(
    `INSERT INTO product_content (
      product_id, description, specs, gallery, features, included_items, source_url, source_sku, source_model, source_upc,
      match_status, verified_at, publish_status, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT (product_id) DO UPDATE SET
      description = EXCLUDED.description,
      specs = EXCLUDED.specs,
      gallery = EXCLUDED.gallery,
      features = EXCLUDED.features,
      included_items = EXCLUDED.included_items,
      source_url = EXCLUDED.source_url,
      source_sku = EXCLUDED.source_sku,
      source_model = EXCLUDED.source_model,
      source_upc = EXCLUDED.source_upc,
      match_status = EXCLUDED.match_status,
      verified_at = EXCLUDED.verified_at,
      publish_status = EXCLUDED.publish_status,
      updated_at = EXCLUDED.updated_at`,
    [
      product.id,
      next.description,
      next.specs,
      next.gallery,
      next.features,
      next.included,
      next.sourceUrl,
      next.sourceSku,
      next.sourceModel,
      next.sourceUpc,
      next.matchStatus,
      next.verifiedAt,
      next.publishStatus,
      now,
    ],
  );
  stored.content.set(product.id, {
    description: next.description,
    specs: next.specs,
    features: next.features,
    gallery: next.gallery,
    included_items: next.included,
    source_url: next.sourceUrl,
    source_sku: next.sourceSku,
    source_model: next.sourceModel,
    source_upc: next.sourceUpc,
    match_status: next.matchStatus,
    verified_at: next.verifiedAt,
    publish_status: next.publishStatus,
    updated_at: now,
  });
  return { changed: true };
}

function sameContent(previous: ContentRow, next: {
  description: string | null;
  specs: string;
  gallery: string;
  features: string;
  included: string;
  sourceUrl: string | null;
  sourceSku: string | null;
  sourceModel: string | null;
  sourceUpc: string | null;
  matchStatus: string;
  verifiedAt: string | null;
  publishStatus: string;
}): boolean {
  return previous.description === next.description
    && previous.specs === next.specs
    && previous.gallery === next.gallery
    && previous.features === next.features
    && previous.included_items === next.included
    && previous.source_url === next.sourceUrl
    && previous.source_sku === next.sourceSku
    && previous.source_model === next.sourceModel
    && previous.source_upc === next.sourceUpc
    && previous.match_status === next.matchStatus
    && previous.verified_at === next.verifiedAt
    && previous.publish_status === next.publishStatus;
}
