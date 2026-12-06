export type CatalogProof = {
  products: number;
  brands: number;
  categories: number;
};

export function formatProof(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

/** Accept only the three public counts. Prices, stock, and other fields are ignored. */
export function parseProofPayload(payload: unknown): CatalogProof | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const next = {
    products: record.products,
    brands: record.brands,
    categories: record.categories,
  };
  for (const key of ["products", "brands", "categories"] as const) {
    const value = next[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return null;
  }
  return next as CatalogProof;
}

export function proofChanged(current: CatalogProof | null, next: CatalogProof): boolean {
  if (!current) return true;
  return current.products !== next.products || current.brands !== next.brands || current.categories !== next.categories;
}
