import type { PublicDetail, Spec } from "./product-content.ts";

const SITE_NAME = "CEB Wholesale";
const VARIANT_LABEL = /color|storage|capacity|memory|screen size|display size|size|case size|band|connectivity|generation/i;

export function catalogSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function productHeading(product: Pick<PublicDetail, "brand" | "name" | "model">): string {
  const name = clean(product.name);
  const brand = clean(product.brand);
  let heading = name;
  if (brand && !startsWith(name, brand)) heading = `${brand} ${name}`;
  const model = clean(product.model ?? "");
  if (model && !contains(heading, model)) heading = `${heading} ${model}`;
  return heading;
}

export function productPageTitle(product: Pick<PublicDetail, "brand" | "name" | "model">): string {
  return `${productHeading(product)} Wholesale | ${SITE_NAME}`;
}

export function productMetaDescription(product: Pick<PublicDetail, "brand" | "name" | "model" | "upc" | "description" | "specs" | "highlights">): string {
  const heading = productHeading(product);
  const facts = [
    product.upc ? `UPC ${product.upc}` : "",
    variantPhrase(product.specs.length ? product.specs : product.highlights),
  ].filter(Boolean);
  const ending = " Request a wholesale quote from CEB Wholesale Inc.";
  const lead = facts.length ? `${heading}. ${facts.join(". ")}.` : `${heading}.`;
  const room = 160 - ending.length;
  const trimmed = lead.length <= room ? lead : `${lead.slice(0, room).replace(/\s+\S*$/, "").replace(/[.,;:\s]+$/, "")}.`;
  return `${trimmed}${ending}`.replace(/\s+/g, " ").trim();
}

export function wholesaleCopy(product: Pick<PublicDetail, "brand" | "name" | "model" | "upc" | "description" | "specs">): string {
  const stored = clean(product.description);
  if (stored.length > 80 && !/best buy|\$\d/i.test(stored)) return stored;
  const heading = productHeading(product);
  const facts = [
    product.upc ? `UPC ${product.upc}` : "",
    variantPhrase(product.specs),
  ].filter(Boolean);
  const detail = facts.length ? ` ${facts.join(". ")}.` : "";
  return `${heading} is available for wholesale from CEB Wholesale Inc.${detail} Request a quote for pricing and availability. This page does not place an order.`.replace(/\s+/g, " ").trim();
}

export function variantSpecs(specs: Spec[]): Spec[] {
  const picked = specs.filter((spec) => VARIANT_LABEL.test(spec.label));
  return (picked.length ? picked : specs).slice(0, 6);
}

export function productStructuredData(
  product: PublicDetail,
  pageUrl: string,
): { product: Record<string, unknown>; breadcrumb: Record<string, unknown> } {
  const origin = new URL(pageUrl).origin;
  const images = product.images
    .map((image) => image.src.startsWith("http") ? image.src : new URL(image.src, origin).href)
    .filter(Boolean);
  const record: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productHeading(product),
    description: productMetaDescription(product),
    sku: product.sku || product.id,
    brand: { "@type": "Brand", name: product.brand },
    url: pageUrl,
  };
  if (product.model) record.mpn = product.model;
  if (product.upc && /^\d{12}$/.test(product.upc)) record.gtin12 = product.upc;
  if (images.length) record.image = images;
  const categoryUrl = new URL(`/products/category/${catalogSlug(product.category)}/`, origin).href;
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: new URL("/", origin).href },
      { "@type": "ListItem", position: 2, name: "Products", item: new URL("/products/", origin).href },
      { "@type": "ListItem", position: 3, name: product.category, item: categoryUrl },
      { "@type": "ListItem", position: 4, name: productHeading(product), item: pageUrl },
    ],
  };
  return { product: record, breadcrumb };
}

export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function variantPhrase(specs: Spec[]): string {
  const chosen = variantSpecs(specs);
  if (!chosen.length) return "";
  return chosen.map((spec) => `${spec.label} ${spec.value}`).join(", ");
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function startsWith(value: string, prefix: string): boolean {
  return value.toLowerCase().startsWith(prefix.toLowerCase());
}

function contains(value: string, part: string): boolean {
  return value.toLowerCase().includes(part.toLowerCase());
}
