export type ListingChoice = { id: string; sku: string | null; visibility?: string | null };

export const AMBIGUOUS_LISTING = "More than one listing matches that model, part number, or UPC.";

const listingNumber = (id: string) => Number(id.replace(/\D/g, "")) || 0;

/** Picks the listing an exact model, SKU, UPC, or part number points to. Null means the match is ambiguous. */
export function pickListing<T extends ListingChoice>(matches: T[]): T | null {
  if (matches.length < 2) return matches[0] ?? null;
  const visible = matches.filter((match) => match.visibility === "visible");
  if (visible.length === 1) return visible[0] ?? null;
  const pool = visible.length ? visible : matches;
  // The same product can be listed twice. One shared SKU means either listing describes the same device.
  const sku = pool[0]?.sku?.trim().toLowerCase();
  if (!sku || pool.some((match) => match.sku?.trim().toLowerCase() !== sku)) return null;
  return [...pool].sort((a, b) => listingNumber(a.id) - listingNumber(b.id))[0] ?? null;
}
