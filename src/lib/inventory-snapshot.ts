import { readFile } from "node:fs/promises";
import path from "node:path";

type InventorySnapshot = { date: string; ids: string[] };
const validId = /^ceb-\d+$/;

export async function loadInventorySnapshot(): Promise<InventorySnapshot> {
  const file = path.join(process.cwd(), "data/inventory/current-stock.json");
  const value = JSON.parse(await readFile(file, "utf8")) as InventorySnapshot;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date) || !Number.isFinite(Date.parse(value.date))
      || !Array.isArray(value.ids) || value.ids.length === 0
      || value.ids.some((id) => typeof id !== "string" || !validId.test(id))
      || new Set(value.ids).size !== value.ids.length) {
    throw new Error("The current inventory must have a valid date and a unique list of CEB IDs.");
  }
  return value;
}

const highlightDuration = 14 * 24 * 60 * 60 * 1000;

export async function highlightedProductIds(now = Date.now()): Promise<Set<string>> {
  const file = path.join(process.cwd(), "data/catalog/first-published.json");
  const dates = JSON.parse(await readFile(file, "utf8")) as Record<string, string>;
  return new Set(Object.entries(dates).flatMap(([id, date]) => {
    const first = Date.parse(date);
    if (!validId.test(id) || !date.endsWith("Z") || !Number.isFinite(first)) {
      throw new Error(`Invalid first publication record for ${id}`);
    }
    return first <= now && now - first < highlightDuration ? [id] : [];
  }));
}
