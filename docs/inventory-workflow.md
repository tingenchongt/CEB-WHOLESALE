# Daily inventory and listing archive

The intended operating workflow is in [stockflow-website-workflow.md](stockflow-website-workflow.md). StockFlow is the main place to add products, scan serials, and choose highlights. The public website shows highlighted products only. Until that flow is live, use this archive process for the current public catalog.

Use the newest complete **Cards_InStock** export to select the live catalog. A product absent from that export is archived by visibility. Preserve its CEB ID, URL, archived general data, descriptions, photos, verified sources, and quote history.

## Daily update

1. Extract every page of the in-stock card PDF. On macOS, run `swift scripts/read-inventory-cards.swift "/path/to/Cards_InStock.pdf" > /tmp/ceb-in-stock-pages.json`. Check the export date, all page headers, and positive stock. Do not replace the live list from a partial, unreadable, or older export.
2. Match to `data/inventory/stock-products.json` and `data/enrichment/best-buy.json`. Start with exact UPC, then verify model, Best Buy SKU, and variant details. Preserve identifiers as strings. Do not infer missing UPC digits. Resolve duplicate lots to one canonical CEB ID. Keep retired redirects intact.
3. For a returning item, reuse its original CEB ID, descriptions, and locally saved images. Restore it by adding that ID to `data/inventory/current-stock.json`. To hide a product from the public catalog, remove only its ID from that file.
4. Add a genuinely new listing to the archive files under one unused CEB ID. Find its exact Best Buy listing using model, SKU, or UPC. Verify configuration and color. Write an original description and feature summaries from confirmed facts, add specifications and verified box contents, and save the product's high-resolution gallery under `public/images/catalog/<id>/`. Check each photo opens and shows the correct product and variant. Record the source URL and identifiers. Where Best Buy has no exact listing, flag the exception and record any authoritative alternate source. Keep unverified new items in the dated review notes until they have accurate content.
5. Set `data/inventory/current-stock.json` to the new date and the full set of verified, in-stock CEB IDs. Omit items missing from the export. Avoid committing the raw PDF, current private quantities, prices, customer information, or credentials. Add a dated reconciliation note with totals, changes, and items requiring review.
6. Add each newly published ID and its first public UTC timestamp to `data/catalog/first-published.json`. This date is permanent. A newly published product goes to the top of the Products page and the homepage highlights while that highlight is active. The live homepage highlights first-time listings for 14 days while they are in stock. A restock keeps the original date. The homepage checks expiry at build time and in each visitor’s browser, so no cleanup deploy is needed. A product sent without a quantity stays at stock 0 and off `data/inventory/current-stock.json` until stock is above zero. Do not add that ID to `first-published.json` or `highlighted.json` until it is public.
7. Build locally, compare the generated catalog, API, and sitemap against the snapshot, and check a restored and new product. Verify that an out-of-stock product is absent from the current catalog and still present in the archive. Open a PR and confirm the Render deploy serves the expected catalog and highlights.

## Where the archive lives

- `data/inventory/stock-products.json` stores long-lived product identities and original source records. Its historical quantity and price fields are not current availability.
- `data/enrichment/best-buy.json` stores descriptions, features, specifications, box contents, sources, and image paths. The database imports these records for both active and archived products. Keep public gallery files versioned along with the JSON so they still work if the source listing disappears.
- `data/inventory/current-stock.json` stores the current positive-stock selection. Deployment reconciles visibility in one database transaction and adds missing archive rows without deleting products or their content.
- Archive product assets in Git before publishing. Admin-only uploads and edits in the hosting database require separate backups if they have not been copied to the versioned archive.

Run `node scripts/audit-catalog-content.mjs --json` for the per-product content gaps. Run the same command without `--json` for counts. Check the exact saved retailer link for each gap. A blank field means the archive needs verification or the retailer does not identify that detail.

The [December 14 reconciliation](inventory-reconciliation-2026-12-14.md) shows the format for a daily review.

## Archived product enrichment

The [December 18 archive report](archive-enrichment-2026-12-18.md) records progress, source conflicts, importer usage and remaining gaps. Consult `data/catalog/archive-content-status.json` for every archived listing and `data/catalog/archive-source-review.json` for checked sources and saved photo provenance. Field coverage alone does not establish a complete retailer listing.
