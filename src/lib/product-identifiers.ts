import type { PublicDetail, Spec } from "./product-content.ts";
import { manufacturerPartNumber } from "./catalog-policy.ts";

export type GtinField = "gtin8" | "gtin12" | "gtin13" | "gtin14";

export type CatalogIdentifiers = {
  manufacturerPartNumber: string | null;
  modelNumber: string | null;
  upc: string | null;
  gtinField: GtinField | null;
  catalogSku: string | null;
  bestBuySku: string | null;
};

const PART_LABEL = /^(manufacturer part number|mfr part number|manufacturer part #|part number)$/i;

export function catalogIdentifiers(product: Pick<PublicDetail, "id" | "name" | "model" | "sku" | "upc" | "specs"> & { bestBuySku?: string | null }): CatalogIdentifiers {
  const catalogSku = text(product.sku);
  const bestBuySku = text(product.bestBuySku);
  const manufacturer = verifiedPart(product, catalogSku, bestBuySku);
  const modelNumber = modelCode(product.model, product.upc, catalogSku, product.name);
  const upc = gtin(product.upc);
  return {
    manufacturerPartNumber: manufacturer,
    modelNumber,
    upc: upc?.value ?? null,
    gtinField: upc?.field ?? null,
    catalogSku,
    bestBuySku,
  };
}

function verifiedPart(product: Pick<PublicDetail, "id" | "specs" | "upc">, catalogSku: string | null, bestBuySku: string | null): string | null {
  const fromFile = manufacturerPartNumber(product.id);
  const fromSpecs = product.specs.find((spec) => PART_LABEL.test(spec.label))?.value;
  const value = text(fromFile) ?? text(fromSpecs);
  if (!value || value === catalogSku || value === bestBuySku) return null;
  if (value === text(product.upc)) return null;
  if (!fromFile && /^\d{8,14}$/.test(value)) return null;
  return value;
}

function modelCode(model: string | null, upc: string | null, sku: string | null, name: string): string | null {
  const labeled = name.match(/\bModel:\s*([A-Za-z0-9][A-Za-z0-9./_+-]*)/i)?.[1];
  const applePart = name.match(/\b([A-Z0-9]{4,}\/[A-Z])\b/)?.[1];
  const value = text(model) ?? text(labeled) ?? text(applePart);
  if (!value || value === text(upc) || value === sku) return null;
  return value;
}

function gtin(value: string | null): { value: string; field: GtinField } | null {
  const textValue = text(value);
  if (!textValue || !/^\d+$/.test(textValue)) return null;
  const field = ({ 8: "gtin8", 12: "gtin12", 13: "gtin13", 14: "gtin14" } as const)[textValue.length];
  return field ? { value: textValue, field } : null;
}

function text(value: string | null | undefined): string | null {
  const cleaned = value?.trim() ?? "";
  return cleaned || null;
}

export function identifierSpecs(identifiers: CatalogIdentifiers): Spec[] {
  return [
    identifiers.manufacturerPartNumber ? { label: "Manufacturer Part Number", value: identifiers.manufacturerPartNumber } : null,
    identifiers.modelNumber ? { label: "Model Number", value: identifiers.modelNumber } : null,
    identifiers.upc ? { label: "UPC", value: identifiers.upc } : null,
    identifiers.bestBuySku ? { label: "Best Buy SKU", value: identifiers.bestBuySku } : null,
    identifiers.catalogSku && identifiers.catalogSku !== identifiers.bestBuySku ? { label: "Catalog SKU", value: identifiers.catalogSku } : null,
  ].filter((spec): spec is Spec => Boolean(spec));
}
