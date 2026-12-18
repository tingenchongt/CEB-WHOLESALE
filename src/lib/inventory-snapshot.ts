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

export async function activeHighlightExpiries(now = Date.now()): Promise<Map<string, number>> {
  const file = path.join(process.cwd(), "data/catalog/first-published.json");
  const featuredFile = path.join(process.cwd(), "data/catalog/highlighted.json");
  const [firstPublished, featured] = await Promise.all([
    readFile(file, "utf8"),
    readFile(featuredFile, "utf8"),
  ]);
  const publicationDates = JSON.parse(firstPublished) as Record<string, string>;
  const featuredDates = JSON.parse(featured) as Record<string, string>;
  const dates = { ...publicationDates, ...featuredDates };
  return new Map(Object.entries(dates).flatMap(([id, date]): [string, number][] => {
    const first = Date.parse(date);
    if (!validId.test(id) || !date.endsWith("Z") || !Number.isFinite(first)) {
      throw new Error(`Invalid product highlight date for ${id}`);
    }
    const expiresAt = first + highlightDuration;
    return first <= now && now < expiresAt ? [[id, expiresAt]] : [];
  }));
}

export async function listNewestFirst<T extends { id: string }>(products: T[], now = Date.now()): Promise<T[]> {
  const active = await activeHighlightExpiries(now);
  const priority = [...active].sort(([, left], [, right]) => right - left);
  const rank = new Map(priority.map(([id], index) => [id, index]));
  return products.toSorted((left, right) =>
    (rank.get(left.id) ?? priority.length) - (rank.get(right.id) ?? priority.length),
  );
}
