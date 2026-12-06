/** December 5, 2026 inventory snapshot. Grouping matches the supplied catalog-tools.js. */

export const PAGE_SIZE = 24;
export const SNAPSHOT_LABEL = "Inventory snapshot: December 5, 2026";

export type StockRow = {
  id: string;
  name: string;
  sourceTitle: string;
  brand: string;
  category: string;
  sourceCategory: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  rawIdentifier: string | null;
  item: string | null;
  stock: number;
  stockUnit: string;
  priceUSD: number;
  image: string;
  sourceCardPage: number;
  sourceStockPage: number;
  snapshotDate: string;
  reviewFlags: string[];
};

export type CatalogGroup = StockRow & {
  stock: number | null;
  priceUSD: number | null;
  sourceRows: StockRow[];
  needsStockConfirmation: boolean;
  reviewFlags: string[];
};

export type CatalogFilters = {
  query?: string;
  brand?: string;
  category?: string;
  sort?: string;
};

export type PublicCard = {
  id: string;
  name: string;
  sourceTitle: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  /** 12-digit source UPC only. Invalid or unlabeled identifiers stay out of this field. */
  upc: string | null;
  item: string | null;
  stock: number | null;
  priceUSD: number | null;
  image: string;
  needsStockConfirmation: boolean;
  search: string;
  order: number;
};

type ExistingIdentity = {
  slug: string;
  model?: string | null;
  upc?: string | null;
};

export function isVerifiedUpc(upc: string | null | undefined): upc is string {
  return typeof upc === "string" && /^\d{12}$/.test(upc);
}

export function buildCatalog(rows: StockRow[]): CatalogGroup[] {
  const groups = new Map<string, StockRow[]>();
  for (const row of rows) {
    const key = row.upc || row.sourceTitle.toLowerCase().replace(/[^a-z0-9]/g, "");
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((group) => ({
    ...group[0],
    stock: group.length > 1 ? null : group[0].stock,
    priceUSD: new Set(group.map((row) => row.priceUSD)).size === 1 ? group[0].priceUSD : null,
    sourceRows: group,
    needsStockConfirmation: group.length > 1,
    reviewFlags: [...new Set(group.flatMap((row) => row.reviewFlags))],
  }));
}

export function selectProducts<T extends Pick<CatalogGroup, "sourceTitle" | "brand" | "category" | "model" | "sku" | "upc" | "rawIdentifier" | "item" | "priceUSD">>(
  products: T[],
  filters: CatalogFilters = {},
): T[] {
  const query = (filters.query || "").trim().toLowerCase();
  const results = products.filter((product) =>
    (!query || [product.sourceTitle, product.brand, product.category, product.model, product.sku, product.upc, product.rawIdentifier, product.item].filter(Boolean).join(" ").toLowerCase().includes(query)) &&
    (!filters.brand || product.brand === filters.brand) &&
    (!filters.category || product.category === filters.category));
  if (filters.sort === "name") results.sort((a, b) => a.sourceTitle.localeCompare(b.sourceTitle));
  if (filters.sort === "price-asc") results.sort((a, b) => (a.priceUSD ?? Infinity) - (b.priceUSD ?? Infinity));
  if (filters.sort === "price-desc") results.sort((a, b) => (b.priceUSD ?? -Infinity) - (a.priceUSD ?? -Infinity));
  return results;
}

export function searchText(product: Pick<CatalogGroup, "sourceTitle" | "brand" | "category" | "model" | "sku" | "upc" | "rawIdentifier" | "item">): string {
  return [product.sourceTitle, product.brand, product.category, product.model, product.sku, product.upc, product.rawIdentifier, product.item]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function publicImage(path: string): string {
  const file = path.replace(/^assets\//, "");
  return `/images/stock/${file}`;
}

/** One public card per grouped identity. Review notes stay on the source rows. */
export function publicCards(rows: StockRow[]): PublicCard[] {
  return buildCatalog(rows).map((group, order) => ({
    id: group.id,
    name: group.name,
    sourceTitle: group.sourceTitle,
    brand: group.brand,
    category: group.category,
    model: group.model,
    sku: group.sku,
    upc: isVerifiedUpc(group.upc) ? group.upc : null,
    item: group.item,
    stock: group.stock,
    priceUSD: group.priceUSD,
    image: publicImage(group.image),
    needsStockConfirmation: group.needsStockConfirmation,
    search: searchText(group),
    order,
  }));
}

/** Match an existing site product by exact UPC, or by exact model when no UPC is present. */
export function matchExistingSlug(row: StockRow, existing: ExistingIdentity[]): string | null {
  if (isVerifiedUpc(row.upc)) {
    const byUpc = existing.find((product) => product.upc && product.upc === row.upc);
    if (byUpc) return byUpc.slug;
  }
  if (!row.upc && row.model) {
    const model = row.model.trim().toLowerCase();
    const byModel = existing.find((product) => product.model && product.model.trim().toLowerCase() === model);
    if (byModel) return byModel.slug;
  }
  return null;
}

export function inquiryMessage(card: PublicCard): string {
  const lines = ["Inquiry about this item", `Product: ${card.name}`];
  if (card.model) lines.push(`Model: ${card.model}`);
  if (card.sku) lines.push(`SKU: ${card.sku}`);
  if (card.upc) lines.push(`UPC: ${card.upc}`);
  if (card.item) lines.push(`Item: ${card.item}`);
  lines.push(card.needsStockConfirmation || card.stock == null
    ? "Listed stock: Confirm available quantity"
    : `Listed stock: ${card.stock.toLocaleString("en-US")}`);
  lines.push(card.priceUSD == null
    ? "Document price: Request pricing"
    : `Document price: ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(card.priceUSD)} (subject to confirmation)`);
  lines.push(SNAPSHOT_LABEL);
  lines.push("Desired quantity: ");
  return lines.join("\n");
}

export function inquiryHref(card: PublicCard): string {
  const params = new URLSearchParams({
    interest: "catalog-item",
    inquiry: inquiryMessage(card),
  });
  return `/quote/?${params.toString()}`;
}
