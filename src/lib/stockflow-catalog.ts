import { AMBIGUOUS_LISTING, pickListing } from "./listing-match.ts";
import { stockflowCatalogEnabled, stockflowSql } from "./stockflow-db.ts";

export type StockflowListing = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  quantity: number | null;
  costCents: number | null;
  visibility: "visible";
};

type CatalogRow = {
  id: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  model: string | null;
  sku: string | null;
  upc: string | null;
  quantity: number | string | null;
  cost_cents: number | string | null;
};

const CATALOG_SELECT = `
  SELECT items.id,
         items.item->>'name' AS name,
         items.item->>'brand' AS brand,
         items.item->>'category' AS category,
         NULLIF(BTRIM(items.item->>'model'), '') AS model,
         NULLIF(BTRIM(COALESCE(items.item->>'sku', items.item->>'bestBuySKU')), '') AS sku,
         NULLIF(BTRIM(items.item->>'upc'), '') AS upc,
         items.item->>'quantity' AS quantity,
         costs.cost_cents
    FROM workspace_catalog_items items
    JOIN workspace_catalog_editions editions
      ON editions.id = items.edition_id
     AND editions.published
    LEFT JOIN workspace_catalog_costs costs
      ON costs.edition_id = items.edition_id
     AND costs.item_id = items.id
`;

function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function listingFromRow(row: CatalogRow): StockflowListing {
  return {
    id: row.id,
    name: textOrNull(row.name) ?? row.id,
    brand: textOrNull(row.brand) ?? "",
    category: textOrNull(row.category) ?? "",
    model: textOrNull(row.model),
    sku: textOrNull(row.sku),
    upc: textOrNull(row.upc),
    quantity: row.quantity == null || row.quantity === "" ? null : Number(row.quantity),
    costCents: row.cost_cents == null || row.cost_cents === "" ? null : Number(row.cost_cents),
    visibility: "visible",
  };
}

export { stockflowCatalogEnabled };

export async function listStockflowCatalog(): Promise<StockflowListing[]> {
  if (!stockflowCatalogEnabled()) return [];
  const rows = await stockflowSql<CatalogRow>(`${CATALOG_SELECT} ORDER BY items.id`);
  return rows.map(listingFromRow);
}

export async function getStockflowListing(id: string): Promise<StockflowListing | null> {
  if (!stockflowCatalogEnabled()) return null;
  const rows = await stockflowSql<CatalogRow>(`${CATALOG_SELECT} WHERE items.id = $1`, [id]);
  return rows[0] ? listingFromRow(rows[0]) : null;
}

export async function searchStockflowCatalog(query: string): Promise<StockflowListing[]> {
  const needle = query.trim();
  if (!stockflowCatalogEnabled() || needle.length < 2) return [];
  const like = `%${needle.replace(/[%_]/g, "")}%`;
  const rows = await stockflowSql<CatalogRow>(
    `${CATALOG_SELECT}
     WHERE items.id ILIKE $1
        OR COALESCE(items.item->>'name', '') ILIKE $1
        OR COALESCE(items.item->>'model', '') ILIKE $1
        OR COALESCE(items.item->>'sku', items.item->>'bestBuySKU', '') ILIKE $1
        OR COALESCE(items.item->>'upc', '') ILIKE $1
        OR COALESCE(items.item->>'brand', '') ILIKE $1
     ORDER BY
       CASE
         WHEN lower(items.id) = lower($2)
           OR lower(COALESCE(items.item->>'sku', items.item->>'bestBuySKU', '')) = lower($2)
           OR COALESCE(items.item->>'upc', '') = $2
           OR lower(COALESCE(items.item->>'model', '')) = lower($2)
         THEN 0 ELSE 1
       END,
       items.item->>'name'
     LIMIT 20`,
    [like, needle],
  );
  return rows.map(listingFromRow);
}

export async function lookupStockflowCatalog(query: string): Promise<{ error: string } | { match: StockflowListing | null }> {
  const needle = query.trim();
  if (!stockflowCatalogEnabled() || !needle) return { match: null };
  const rows = await stockflowSql<CatalogRow>(
    `${CATALOG_SELECT}
     WHERE lower(COALESCE(items.item->>'sku', items.item->>'bestBuySKU', '')) = lower($1)
        OR COALESCE(items.item->>'upc', '') = $1
        OR lower(COALESCE(items.item->>'model', '')) = lower($1)
     ORDER BY items.id
     LIMIT 5`,
    [needle],
  );
  if (rows.length === 0) return { match: null };
  const match = pickListing(rows.map(listingFromRow));
  if (!match) return { error: AMBIGUOUS_LISTING };
  return { match };
}

/** Add one to the published StockFlow catalog count for this product. */
export async function incrementStockflowQuantity(itemId: string): Promise<boolean> {
  if (!stockflowCatalogEnabled() || !itemId.trim()) return false;
  const rows = await stockflowSql<{ id: string }>(
    `UPDATE workspace_catalog_items
        SET item = jsonb_set(
          item,
          '{quantity}',
          to_jsonb(COALESCE(NULLIF(item->>'quantity', '')::integer, 0) + 1)
        )
      WHERE id = $1
        AND edition_id IN (SELECT id FROM workspace_catalog_editions WHERE published)
      RETURNING id`,
    [itemId],
  );
  return Boolean(rows[0]);
}

export function matchStockflowListing(
  catalog: StockflowListing[],
  input: { model?: string | null; sku?: string | null; upc?: string | null },
): StockflowListing | null {
  const sku = input.sku?.trim().toLowerCase() ?? "";
  const upc = input.upc?.trim() ?? "";
  const model = input.model?.trim().toLowerCase() ?? "";
  const matches = catalog.filter((item) => (
    (sku !== "" && item.sku?.toLowerCase() === sku)
    || (upc !== "" && item.upc === upc)
    || (model !== "" && item.model?.toLowerCase() === model)
  ));
  if (matches.length === 0) return null;
  return pickListing(matches);
}
