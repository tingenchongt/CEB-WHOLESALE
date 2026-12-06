import { listPublicProducts } from "./inventory.ts";
import type { CatalogProof } from "./proof-format.ts";

export type { CatalogProof } from "./proof-format.ts";

export type FigureProduct = {
  id: string;
  brand: string;
  category: string;
  upc?: string | null;
  sourceTitle?: string | null;
  /** Omitted products are already customer-visible. Archived or private rows are skipped. */
  visibility?: string | null;
};

/** Same identity the public catalog uses: a verified UPC, otherwise the normalized title. */
export function catalogIdentity(product: Pick<FigureProduct, "id" | "upc" | "sourceTitle">): string {
  const upc = product.upc?.trim() ?? "";
  if (/^\d{12}$/.test(upc)) return `upc:${upc}`;
  const title = (product.sourceTitle ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (title) return `title:${title}`;
  return `id:${product.id.trim()}`;
}

/** Distinct customer-visible products, brands, and categories. Prices and stock are not counted. */
export function catalogProofFromProducts(products: readonly FigureProduct[]): CatalogProof {
  const seen = new Set<string>();
  const brands = new Set<string>();
  const categories = new Set<string>();
  for (const product of products) {
    const visibility = product.visibility?.trim().toLowerCase();
    if (visibility && visibility !== "visible") continue;
    const key = catalogIdentity(product);
    if (!key || key === "id:" || seen.has(key)) continue;
    seen.add(key);
    const brand = product.brand.trim().toLowerCase();
    if (brand) brands.add(brand);
    const category = product.category.trim().toLowerCase();
    if (category) categories.add(category);
  }
  return { products: seen.size, brands: brands.size, categories: categories.size };
}

export async function loadCatalogProof(): Promise<CatalogProof> {
  return catalogProofFromProducts(await listPublicProducts());
}
