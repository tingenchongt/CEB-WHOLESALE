import type { PublicDetail, Spec } from "./product-content.ts";
import { catalogIdentifiers, identifierSpecs as verifiedIdentifierSpecs } from "./product-identifiers.ts";

const SITE_NAME = "CEB Wholesale";
const GENERIC_LINE = /^(laptop|chromebook|gaming laptop|notebook|desktop|monitor|tablet|headphones|speaker|product|best buy)(\s+(black|white|blue|green|silver|gold|gray|grey|pink|red))?$/i;

export type ListingIdentity = {
  brand: string;
  productLine: string;
  model: string | null;
  keySpec: string | null;
  title: string;
  heading: string;
  ambiguous: boolean;
};

export function catalogSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Best Buy title: Brand - line and configuration - memory - storage - color. */
export function bestBuyTitle(product: Pick<PublicDetail, "brand" | "name" | "specs">): string | null {
  const productName = product.specs.find((spec) => /^product name$/i.test(spec.label))?.value.trim() ?? "";
  const listedBrand = product.specs.find((spec) => /^brand$/i.test(spec.label))?.value.trim() ?? "";
  const color = product.specs.find((spec) => /^color$/i.test(spec.label))?.value.trim()
    ?? product.specs.find((spec) => /^color \/ finish$/i.test(spec.label))?.value.trim()
    ?? "";
  const brand = listedBrand || resolvedBrand(product.brand, product.name);
  if (productName && !/\b(?:sku|upc)\s*:/i.test(productName)) {
    return formatBestBuyTitle(productName, brand, color);
  }
  const name = clean(product.name);
  if (name.includes(" - ") && !/\b(?:sku|upc|model)\s*:/i.test(name)) return name;
  return null;
}

function formatBestBuyTitle(productName: string, brand: string, color: string): string {
  let name = clean(productName).replace(/\s+-\s+copilot\+?\s*pc\s*$/i, "");
  name = name.replace(/\s(20\d{2})\s*-\s*/g, " ($1) - ");
  name = name.replace(/\s(20\d{2})$/g, " ($1)");
  if (color && !hasPhrase(name, color)) name = `${name} - ${color}`;
  if (brand) {
    const rest = name.slice(brand.length).trim();
    if (name.toLowerCase().startsWith(brand.toLowerCase()) && rest && !rest.startsWith("-")) name = `${brand} - ${rest}`;
    else if (!name.toLowerCase().startsWith(brand.toLowerCase())) name = `${brand} - ${name}`;
  }
  return clean(name);
}

function hasPhrase(text: string, phrase: string): boolean {
  const pattern = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(?:^|\\s|-)${pattern}(?:$|\\s|-)`, "i").test(text);
}

export function listingIdentity(product: Pick<PublicDetail, "brand" | "name" | "model" | "category" | "description" | "specs" | "highlights"> & Partial<Pick<PublicDetail, "id" | "sku" | "upc">> & { bestBuySku?: string | null }): ListingIdentity {
  const brand = resolvedBrand(product.brand, product.name);
  const model = (product.id ? catalogIdentifiers(product).modelNumber : null) ?? partNumber(product.model);
  const fromDescription = lineFromDescription(product.description, brand, model);
  const fromName = lineFromName(product.name, brand, model);
  const productLineSpec = product.specs.find(({ label }) => /^product (line|series)$/i.test(label))?.value;
  const productLine = specific(fromName) ? fromName : (productLineSpec?.trim() || (specific(fromDescription) ? fromDescription : ""));
  const ambiguous = !productLine;
  const line = productLine || (model ?? fallbackLine(product.category));
  const keySpec = gpuFromName(product.name, line)
    ?? chooseKeySpec(product.specs.length ? product.specs : product.highlights, line)
    ?? nameQualifier(product.name, brand, model, line);
  const partNumberText = verifiedPartNumber(product);
  const titleCore = dedupe([brand, line, model ?? "", partNumberText ?? "", keySpec ?? ""].filter(Boolean));
  const display = bestBuyTitle(product);
  return {
    brand,
    productLine: line,
    model,
    keySpec,
    title: `${titleCore.join(" ")} Wholesale | ${SITE_NAME}`,
    heading: display ?? (model && !contains(line, model) ? `${dedupe([brand, line]).join(" ")} (${model})` : dedupe([brand, line]).join(" ")),
    ambiguous,
  };
}

export function productPageTitle(product: Pick<PublicDetail, "brand" | "name" | "model" | "category" | "description" | "specs" | "highlights">): string {
  return listingIdentity(product).title;
}

export function productHeading(product: Pick<PublicDetail, "brand" | "name" | "model" | "category" | "description" | "specs" | "highlights">): string {
  return listingIdentity(product).heading;
}

export function productIdentifierSummary(product: Pick<PublicDetail, "brand" | "name" | "model" | "category" | "description" | "specs" | "highlights"> & Partial<Pick<PublicDetail, "id" | "sku" | "upc">> & { bestBuySku?: string | null }): string {
  const part = verifiedPartNumber(product);
  if (!part) return "";
  const identity = listingIdentity(product);
  const kind = productKind(product.description, product.name, product.category, identity.productLine);
  const lead = [identity.brand, identity.productLine, kind].filter(Boolean).join(" ");
  const model = identity.model && !contains(lead, identity.model) ? `, model ${identity.model}` : "";
  return `${lead}${model}, manufacturer part number ${part}.`;
}

export function productMetaDescription(product: Pick<PublicDetail, "brand" | "name" | "model" | "category" | "upc" | "description" | "specs" | "highlights"> & Partial<Pick<PublicDetail, "id" | "sku">> & { bestBuySku?: string | null }): string {
  const ending = " Request a wholesale quote from CEB Wholesale Inc.";
  const summary = productIdentifierSummary(product);
  if (summary) {
    const upc = product.upc ? ` UPC ${product.upc}.` : "";
    return `${summary}${upc}${ending}`.replace(/\s+/g, " ").trim();
  }
  const identity = listingIdentity(product);
  const upc = product.upc ? ` UPC ${product.upc}.` : "";
  const room = 160 - ending.length - upc.length;
  const lead = [identity.heading, identity.keySpec].filter(Boolean).join(". ");
  const shortened = lead.length < room
    ? lead
    : identity.heading.length < room
      ? identity.heading
      : lead.slice(0, room - 1).replace(/\s+\S*$/, "").replace(/[.,;:\s]+$/, "");
  return `${shortened}.${upc}${ending}`.replace(/\s+/g, " ").trim();
}

export function wholesaleCopy(product: Pick<PublicDetail, "brand" | "name" | "model" | "category" | "upc" | "description" | "specs" | "highlights">): string {
  const stored = clean(product.description);
  if (usefulDescription(stored)) return stored;
  const identity = listingIdentity(product);
  const facts = [identity.keySpec, product.upc ? `UPC ${product.upc}` : ""].filter(Boolean);
  const detail = facts.length ? ` ${facts.join(". ")}.` : "";
  return `${identity.heading} is available for wholesale from CEB Wholesale Inc.${detail} Request a quote for pricing and availability. This page does not place an order.`.replace(/\s+/g, " ").trim();
}

export function variantSpecs(specs: Spec[]): Spec[] {
  const labels = [/graphics|gpu/i, /storage|ssd/i, /capacity/i, /color/i, /screen size|display size|size/i, /memory/i];
  const picked: Spec[] = [];
  for (const label of labels) {
    const spec = specs.find((item) => label.test(item.label) && !picked.includes(item));
    if (spec) picked.push(spec);
  }
  return (picked.length ? picked : specs).slice(0, 6);
}

export function publishedSpecs(product: Pick<PublicDetail, "id" | "specs" | "model" | "sku" | "upc" | "item"> & { bestBuySku?: string | null }): Spec[] {
  const specs = [...product.specs];
  for (const spec of verifiedIdentifierSpecs(catalogIdentifiers(product))) {
    const covered = specs.some((item) => item.value === spec.value && item.label.toLowerCase() === spec.label.toLowerCase());
    if (!covered) specs.push(spec);
  }
  if (product.item && !specs.some((item) => item.value === product.item)) specs.push({ label: "Item", value: product.item });
  return specs;
}

export function productStructuredData(
  product: PublicDetail,
  pageUrl: string,
): { product: Record<string, unknown>; breadcrumb: Record<string, unknown> } {
  const origin = new URL(pageUrl).origin;
  const identity = listingIdentity(product);
  const identifiers = catalogIdentifiers(product);
  const images = product.images
    .map((image) => image.src.startsWith("http") ? image.src : new URL(image.src, origin).href)
    .filter(Boolean);
  const record: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: identity.heading,
    description: productMetaDescription(product),
    sku: identifiers.catalogSku || product.id,
    brand: { "@type": "Brand", name: identity.brand },
    url: pageUrl,
  };
  if (identifiers.manufacturerPartNumber) record.mpn = identifiers.manufacturerPartNumber;
  if (identifiers.modelNumber) record.model = identifiers.modelNumber;
  if (identifiers.upc && identifiers.gtinField) record[identifiers.gtinField] = identifiers.upc;
  if (images.length) record.image = images;
  const categoryUrl = new URL(`/products/category/${catalogSlug(product.category)}/`, origin).href;
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: new URL("/", origin).href },
      { "@type": "ListItem", position: 2, name: "Products", item: new URL("/products/", origin).href },
      { "@type": "ListItem", position: 3, name: product.category, item: categoryUrl },
      { "@type": "ListItem", position: 4, name: identity.heading, item: pageUrl },
    ],
  };
  return { product: record, breadcrumb };
}

export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function verifiedPartNumber(product: Parameters<typeof listingIdentity>[0]): string | null {
  if (!product.id) return null;
  return catalogIdentifiers({
    id: product.id,
    name: product.name,
    model: product.model,
    sku: product.sku ?? null,
    upc: product.upc ?? null,
    specs: product.specs,
    bestBuySku: product.bestBuySku,
  }).manufacturerPartNumber;
}

function productKind(description: string, name: string, category: string, line: string): string {
  if (/laptop/i.test(line)) return "";
  const source = `${description} ${name}`;
  if (/gaming laptop/i.test(source)) return "gaming laptop";
  if (/^laptops$/i.test(category)) return "laptop";
  return "";
}

function lineFromDescription(description: string, brand: string, model: string | null): string {
  const paren = description.match(/^(?:The|This)\s+(.+?)\s+\([^)]+\)/i);
  const sentence = description.match(/^(?:The|This)\s+(.+?)\s+(?:is|uses|has|comes)\b/i);
  const captured = paren?.[1] || sentence?.[1] || "";
  if (!captured) return "";
  return shortenLine(withoutBrand(clean(captured), brand, model));
}

function lineFromName(name: string, brand: string, model: string | null): string {
  let text = stripInventoryLabels(name, model);
  text = text.replace(new RegExp(`^${escapeRegExp(brand)}\\s*[-–—:]\\s*`, "i"), "");
  text = withoutBrand(text, brand, model);
  const pieces = text.split(/\s+[-–—]\s+/).map(clean).filter(Boolean);
  return shortenLine(pieces[0] || text);
}

function shortenLine(line: string): string {
  let text = clean(line).split(",")[0] ?? "";
  text = text.split(/\s+[-–—]\s+/)[0] ?? text;
  text = text.replace(/\s+(?:intel|amd|nvidia|mediatek|snapdragon|\d+(?:st|nd|rd|th)\s+gen)\b.*$/i, "");
  text = text.replace(/\s+(?:fhd|qhd|uhd|wuxga|wqxga|ips|oled|tn|\d+\s*hz)\b.*$/i, "");
  text = text.replace(/\s+gaming laptop$/i, "");
  text = text.replace(/\s+laptop$/i, "");
  if (text.length > 58) {
    const cut = text.match(/^(.{12,58}?)(?:\s+with|\s+designed|\s+built)\b/i);
    if (cut) text = cut[1];
  }
  return clean(text.replace(/[\s\-–—:]+$/g, ""));
}

function gpuFromName(name: string, line: string): string | null {
  const gpu = name.match(/\b(?:RTX|GTX|RX)\s*\d{3,4}(?:\s*(?:Ti|XT))?\b/i) || name.match(/\bArc\s+[A-Z]?\d+\b/i);
  if (!gpu) return null;
  const text = gpuLabel(gpu[0]);
  return contains(line, text) ? null : text;
}

function stripInventoryLabels(name: string, model: string | null): string {
  let text = clean(name).replace(/\((?:newest|latest) model\)/gi, "");
  text = text.replace(/\b(?:SKU|UPC|Item|P\/N)\s*:?\s*\S+/gi, "");
  text = text.replace(/SKU\s*:?\s*\d+/gi, "");
  text = text.replace(/\bU\d{11,14}\b/g, "");
  if (model) text = text.replace(new RegExp(`\\bModel\\s*:?\\s*${escapeRegExp(model)}`, "i"), "");
  text = text.replace(/\bModel\s*:?\s*\S+/gi, "");
  return clean(text.replace(/\s+[-–—:]\s*$/g, ""));
}

function nameQualifier(name: string, brand: string, model: string | null, line: string): string | null {
  const text = withoutBrand(stripInventoryLabels(name, model), brand, model);
  const parts = text.split(/\s+[-–—]\s+/).map(clean).slice(1).filter((part) => (
    part.length > 1
    && part.length <= 28
    && !/^\(?20\d\d\)?$/.test(part)
    && !/^U?\d{11,14}$/.test(part)
    && !/works with|android|ios|advanced|fitness|tracker|display/i.test(part)
  ));
  const storage = parts.find((part) => /ssd|storage/i.test(part) && /\b\d+\s?(?:GB|TB)\b/i.test(part))
    ?? parts.find((part) => /\b\d+\s?(?:GB|TB)\b/i.test(part));
  const size = storage?.match(/\b\d+\s?(?:GB|TB)\b/i)?.[0]?.replace(" ", "").toUpperCase();
  if (size && !contains(line, size)) return size;
  const suffix = [...parts].reverse().find((part) => !/sku|upc|model|chip|memory/i.test(part));
  if (!suffix || contains(line, suffix)) return null;
  return suffix;
}

function chooseKeySpec(specs: Spec[], line: string): string | null {
  const normalizedLine = line.replace(/(\d)\s+(?=[GT]B\b)/gi, "$1");
  const ranked = specs
    .map((spec) => ({ spec, text: shortenSpec(spec), score: specScore(spec) }))
    .filter((item) => item.text && item.score > 0 && !contains(normalizedLine, item.text))
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.text ?? null;
}

function specScore(spec: Spec): number {
  const text = shortenSpec(spec);
  if (!text) return 0;
  if (/graphics|gpu/i.test(spec.label) && /RTX|GTX|RX|ARC/.test(text)) return 40;
  if (/total storage|storage capacity|^storage$/i.test(spec.label) && /\d/.test(text)) return 30;
  if (/capacity/i.test(spec.label) && /\d/.test(text)) return 20;
  if (/^(case |product )?color$/i.test(spec.label)) return 10;
  return 0;
}

function shortenSpec(spec: Spec): string {
  const value = clean(spec.value);
  if (/graphics|gpu/i.test(spec.label)) {
    const gpu = value.match(/\b(?:RTX|GTX|RX)\s*\d{3,4}(?:\s*(?:Ti|XT))?\b/i) || value.match(/\bArc\s+[A-Z]?\d+\b/i);
    return gpu ? gpuLabel(gpu[0]) : "";
  }
  const size = value.match(/\b(\d+(?:\.\d+)?)\s*(gigabytes|terabytes|gb|tb)\b/i);
  if (size && /storage|ssd|capacity|hard drive/i.test(spec.label)) {
    const amount = Number(size[1]);
    const terabytes = /^t/i.test(size[2]) || (amount >= 1000 && amount % 1000 === 0);
    const shown = terabytes && !/^t/i.test(size[2]) ? String(amount / 1000) : size[1].replace(/\.0$/, "");
    return `${shown}${terabytes ? "TB" : "GB"}`;
  }
  if (/^(case |product )?color$/i.test(spec.label)) return clip(value, 24);
  return "";
}

function fallbackLine(category: string): string {
  const categoryName = clean(category);
  if (categoryName && !/^accessories$/i.test(categoryName)) return categoryName;
  return "product";
}

const KNOWN_BRANDS = ["Apple", "Acer", "ASUS", "Dell", "HP", "Lenovo", "MSI", "Samsung", "Sony", "Nintendo", "Microsoft", "Google", "LG", "Bose"];

function resolvedBrand(brand: string, name: string): string {
  const listed = clean(brand);
  const stripped = stripInventoryLabels(name, null);
  const leading = KNOWN_BRANDS.find((item) => new RegExp(`^${item}\\b`, "i").test(stripped));
  if (leading && leading.toLowerCase() !== listed.toLowerCase()) return leading;
  return listed || leading || "CEB";
}

function specific(value: string): boolean {
  const text = clean(value);
  if (text.length < 3) return false;
  if (GENERIC_LINE.test(text)) return false;
  if (/^best buy\b/i.test(text)) return false;
  if (/^\d+$/.test(text)) return false;
  return true;
}

function usefulDescription(stored: string): boolean {
  if (stored.length < 80) return false;
  if (/best buy/i.test(stored)) return false;
  if (/\$\d/.test(stored)) return false;
  return true;
}

function withoutBrand(value: string, brand: string, model: string | null): string {
  let text = clean(value);
  if (brand) text = text.replace(new RegExp(`^${escapeRegExp(brand)}\\s+`, "i"), "");
  if (model) text = text.replace(new RegExp(`\\b${escapeRegExp(model)}\\b`, "i"), "");
  return clean(text);
}

function dedupe(parts: string[]): string[] {
  const kept: string[] = [];
  for (const part of parts.map(clean).filter(Boolean)) {
    const already = kept.some((item) => contains(item, part));
    if (!already) kept.push(part);
  }
  return kept;
}

function gpuLabel(value: string): string {
  return value.replace(/\s+/g, " ").toUpperCase().replace(/\bTI\b/g, "Ti").replace(/\bXT\b/g, "XT");
}

function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, max).replace(/\s+\S*$/, "");
}

function clean(value: string): string {
  return value.replace(/\\+"/g, '"').replace(/\s+/g, " ").trim();
}

function contains(value: string, part: string): boolean {
  if (!part) return false;
  return value.toLowerCase().includes(part.toLowerCase());
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function partNumber(model: string | null): string | null {
  const text = clean(model ?? "").replace(/SKU.*$/i, "");
  if (!text || /^\d{8,14}$/.test(text)) return null;
  return text;
}
