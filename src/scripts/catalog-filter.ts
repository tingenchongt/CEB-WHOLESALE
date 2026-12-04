export type StockId = "in" | "out" | "inquiry";
export type FacetGroup = "category" | "brand" | "stock";
export type SortId = "featured" | "name-asc" | "name-desc" | "brand" | "category";

export type CatalogRecord = {
  slug: string;
  name: string;
  brand: string;
  categoryId: string;
  categoryLabel: string;
  brands: string[];
  stock: StockId;
  quantity: number | null;
  search: string;
  order: number;
};

export type CatalogQuery = {
  q: string;
  categories: string[];
  brands: string[];
  stock: StockId[];
  sort: SortId;
};

export const SORTS: SortId[] = ["featured", "name-asc", "name-desc", "brand", "category"];
export const STOCKS: StockId[] = ["in", "out", "inquiry"];

/** Display order for categories that exist in the catalog. Labels normalize the stored category value. */
export const CATEGORY_ORDER = [
  "Laptops",
  "Desktop computers",
  "Gaming",
  "Tablets",
  "Headphones",
  "Smart speakers",
  "Smart displays",
  "Virtual reality",
  "Streaming",
  "Smart home",
  "Accessories",
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  Laptops: "Laptops",
  "Desktop computers": "Desktop computers",
  Gaming: "Gaming consoles",
  Tablets: "Tablets",
  Headphones: "Headphones",
  "Smart speakers": "Smart speakers",
  "Smart displays": "Smart displays",
  "Virtual reality": "Virtual reality",
  Streaming: "Streaming devices",
  "Smart home": "Smart home",
  Accessories: "Accessories",
};

export function categoryId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export function categoryLabel(value: string): string {
  return CATEGORY_LABELS[value] ?? value;
}

export function categoryRank(value: string): number {
  const index = CATEGORY_ORDER.indexOf(value as (typeof CATEGORY_ORDER)[number]);
  return index === -1 ? CATEGORY_ORDER.length : index;
}

/** Missing or non-numeric quantities are unknown. Zero is out of stock. */
export function quantityFromAttribute(value: string | null | undefined): number | null {
  if (value == null || value.trim() === "") return null;
  const quantity = Number(value);
  return Number.isFinite(quantity) ? quantity : null;
}

export function stockOf(quantity: number | null | undefined): StockId {
  if (quantity == null || !Number.isFinite(quantity)) return "inquiry";
  return quantity <= 0 ? "out" : "in";
}

export function availabilityLabel(stock: StockId, quantity?: number | null): string {
  if (stock === "in" && quantity != null) return `${quantity} in stock`;
  if (stock === "out") return "Out of stock";
  return "Availability on inquiry";
}

export function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

export function emptyQuery(): CatalogQuery {
  return { q: "", categories: [], brands: [], stock: [], sort: "featured" };
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function isStock(value: string): value is StockId {
  return (STOCKS as string[]).includes(value);
}

function isSort(value: string): value is SortId {
  return (SORTS as string[]).includes(value);
}

export function parseQuery(params: URLSearchParams): CatalogQuery {
  const sort = params.get("sort") || "featured";
  const stock = params.getAll("stock").filter(isStock);
  return {
    q: (params.get("q") || "").trim(),
    categories: uniqueSorted(params.getAll("category")),
    brands: uniqueSorted(params.getAll("brand")),
    stock: STOCKS.filter((id) => stock.includes(id)),
    sort: isSort(sort) ? sort : "featured",
  };
}

/** Canonical catalog query string. Drops paging and previous catalog keys, and keeps any other params. */
export function writeQuery(current: URLSearchParams, query: CatalogQuery): string {
  const params = new URLSearchParams(current);
  for (const key of ["q", "category", "brand", "stock", "sort", "page"]) params.delete(key);
  if (query.q) params.set("q", query.q);
  for (const id of uniqueSorted(query.categories)) params.append("category", id);
  for (const id of uniqueSorted(query.brands)) params.append("brand", id);
  for (const id of STOCKS) if (query.stock.includes(id)) params.append("stock", id);
  if (query.sort !== "featured") params.set("sort", query.sort);
  return params.toString();
}

export function matchesRecord(record: CatalogRecord, query: CatalogQuery): boolean {
  const q = query.q.trim().toLowerCase();
  if (q && !record.search.includes(q)) return false;
  if (query.categories.length && !query.categories.includes(record.categoryId)) return false;
  if (query.brands.length && !record.brands.some((brand) => query.brands.includes(brand))) return false;
  if (query.stock.length && !query.stock.includes(record.stock)) return false;
  return true;
}

function optionMatches(record: CatalogRecord, group: FacetGroup, optionId: string): boolean {
  if (group === "category") return record.categoryId === optionId;
  if (group === "brand") return record.brands.includes(optionId);
  return record.stock === optionId;
}

/** Count for one option, using search and every other group, but not its own group. */
export function facetCount(records: CatalogRecord[], query: CatalogQuery, group: FacetGroup, optionId: string): number {
  const scoped: CatalogQuery = {
    ...query,
    categories: group === "category" ? [] : query.categories,
    brands: group === "brand" ? [] : query.brands,
    stock: group === "stock" ? [] : query.stock,
  };
  return records.filter((record) => matchesRecord(record, scoped) && optionMatches(record, group, optionId)).length;
}

export function compareRecords(a: CatalogRecord, b: CatalogRecord, sort: SortId): number {
  if (sort === "name-asc") return a.name.localeCompare(b.name);
  if (sort === "name-desc") return b.name.localeCompare(a.name);
  if (sort === "brand") return a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name);
  if (sort === "category") return a.categoryLabel.localeCompare(b.categoryLabel) || a.name.localeCompare(b.name);
  return a.order - b.order;
}
