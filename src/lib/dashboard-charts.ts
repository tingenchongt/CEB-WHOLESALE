import { sql } from "./db.ts";
import { QUOTE_STATUSES } from "./quote-requests.ts";
import { UNIT_STATUSES } from "./stock-records.ts";

export type ChartRow = {
  id: string;
  label: string;
  value: number;
};

export type DashboardCharts = {
  visibility: ChartRow[];
  confirmation: ChartRow[];
  quotes: ChartRow[];
  serials: ChartRow[];
  brands: ChartRow[];
  categories: ChartRow[];
};

const QUOTE_LABELS: Record<(typeof QUOTE_STATUSES)[number], string> = {
  new: "New",
  reviewing: "Reviewing",
  quoted: "Quoted",
  closed: "Closed",
};

const SERIAL_LABELS: Record<(typeof UNIT_STATUSES)[number], string> = {
  received: "Received",
  available: "Available",
  reserved: "Reserved",
  sold: "Sold",
  returned: "Returned",
  damaged: "Damaged",
  retired: "Retired",
};

function countMap(rows: Array<{ id: string; n: number | string }>): Map<string, number> {
  return new Map(rows.map((row) => [row.id, Number(row.n ?? 0)]));
}

export async function dashboardCharts(): Promise<DashboardCharts> {
  const visibilityRows = await sql<{ id: string; n: number | string }>(
    `SELECT visibility AS id, COUNT(*) AS n FROM products GROUP BY visibility`,
  );
  const confirmation = await sql<{ confirmed: number | string; snapshot: number | string }>(
    `SELECT
       COUNT(*) FILTER (WHERE price_cents IS NOT NULL AND stock_qty IS NOT NULL) AS confirmed,
       COUNT(*) FILTER (WHERE price_cents IS NULL OR stock_qty IS NULL) AS snapshot
     FROM products`,
  );
  const quoteRows = await sql<{ id: string; n: number | string }>(
    `SELECT CASE
        WHEN status = 'replied' THEN 'quoted'
        WHEN status IS NULL OR status = '' THEN 'new'
        ELSE status
      END AS id,
      COUNT(*) AS n
     FROM quote_requests
     GROUP BY 1`,
  );
  const serialRows = await sql<{ id: string; n: number | string }>(
    `SELECT status AS id, COUNT(*) AS n FROM inventory_units GROUP BY status`,
  );
  const brandRows = await sql<{ id: string; n: number | string }>(
    `SELECT brand AS id, COUNT(*) AS n
     FROM products
     GROUP BY brand
     ORDER BY n DESC, brand
     LIMIT 6`,
  );
  const categoryRows = await sql<{ id: string; n: number | string }>(
    `SELECT category AS id, COUNT(*) AS n
     FROM products
     WHERE visibility = 'visible'
     GROUP BY category
     ORDER BY n DESC, category
     LIMIT 6`,
  );

  const visibility = countMap(visibilityRows);
  const quotes = countMap(quoteRows);
  const serials = countMap(serialRows);

  return {
    visibility: [
      { id: "visible", label: "Active", value: visibility.get("visible") ?? 0 },
      { id: "archived", label: "Archived", value: visibility.get("archived") ?? 0 },
    ],
    confirmation: [
      { id: "confirmed", label: "Confirmed", value: Number(confirmation[0]?.confirmed ?? 0) },
      { id: "snapshot", label: "Snapshot only", value: Number(confirmation[0]?.snapshot ?? 0) },
    ],
    quotes: QUOTE_STATUSES.map((id) => ({ id, label: QUOTE_LABELS[id], value: quotes.get(id) ?? 0 })),
    serials: UNIT_STATUSES.map((id) => ({ id, label: SERIAL_LABELS[id], value: serials.get(id) ?? 0 })),
    brands: brandRows.map((row) => ({ id: row.id, label: row.id, value: Number(row.n ?? 0) })),
    categories: categoryRows.map((row) => ({ id: row.id, label: row.id, value: Number(row.n ?? 0) })),
  };
}
