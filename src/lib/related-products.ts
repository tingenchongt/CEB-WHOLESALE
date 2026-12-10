import type { PublicDetail } from "./product-content.ts";
import { listingIdentity } from "./product-seo.ts";

const STOP = new Set(["laptop", "laptops", "gaming", "with", "inch", "from", "that", "this", "your", "chip", "core", "intel", "series", "generation", "classic"]);

export function relatedProducts(current: PublicDetail, catalog: readonly PublicDetail[], limit = 8): PublicDetail[] {
  const model = normalize(current.model);
  const family = familyTokens(current);
  const gaming = isGamingLaptop(current);
  return catalog
    .filter((item) => item.id !== current.id)
    .filter((item) => !(model && normalize(item.model) === model))
    .filter((item) => !(current.upc && item.upc === current.upc))
    .map((item) => ({ item, score: relevance(current, item, family, gaming) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
    .slice(0, limit)
    .map((row) => row.item);
}

function relevance(current: PublicDetail, item: PublicDetail, family: string[], gaming: boolean): number {
  const sameCategory = item.category === current.category;
  const itemGaming = isGamingLaptop(item);
  if (!sameCategory && !(gaming && itemGaming)) return 0;
  let score = sameCategory ? 50 : 20;
  if (item.brand.toLowerCase() === current.brand.toLowerCase()) score += 20;
  if (family.some((token) => familyTokens(item).includes(token) || item.name.toLowerCase().includes(token))) score += 40;
  if (gaming && itemGaming) score += 30;
  const wanted = specValues(current);
  for (const value of specValues(item)) {
    if (wanted.has(value)) score += 5;
  }
  return score;
}

function isGamingLaptop(product: PublicDetail): boolean {
  if (!/laptop/i.test(product.category)) return false;
  return /gaming|nitro|predator|legion|rog|tuf|victus|alienware|omen/i.test(`${product.name} ${product.description}`);
}

function familyTokens(product: PublicDetail): string[] {
  const line = listingIdentity(product).productLine.toLowerCase();
  return [...new Set(line.split(/[^a-z0-9]+/).filter((token) => token.length >= 4 && !STOP.has(token)))];
}

function specValues(product: PublicDetail): Set<string> {
  return new Set(product.specs
    .filter((spec) => /graphics|gpu|storage|color|screen size/i.test(spec.label))
    .map((spec) => spec.value.toLowerCase().replace(/\s+/g, " ").trim())
    .filter(Boolean));
}

function normalize(value: string | null): string {
  return (value ?? "").trim().toLowerCase();
}
