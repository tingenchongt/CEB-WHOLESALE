import { readFileSync } from "node:fs";
import path from "node:path";

export type RetiredProduct = {
  from: string;
  to: string;
  reason: string;
};

type ManufacturerPart = {
  manufacturerPartNumber: string;
  source: string;
};

const root = path.join(process.cwd(), "data", "catalog");

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(root, file), "utf8")) as T;
}

export const retiredProducts: RetiredProduct[] = readJson<RetiredProduct[]>("retired.json");
export const manufacturerParts: Record<string, ManufacturerPart> = readJson<Record<string, ManufacturerPart>>("manufacturer-parts.json");

const retiredById = new Map(retiredProducts.map((row) => [row.from, row]));

export function retiredProduct(id: string): RetiredProduct | null {
  return retiredById.get(id) ?? null;
}

export function isRetiredProduct(id: string): boolean {
  return retiredById.has(id);
}

export function manufacturerPartNumber(id: string): string | null {
  const value = manufacturerParts[id]?.manufacturerPartNumber?.trim() ?? "";
  return value || null;
}
