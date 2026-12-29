# StockFlow and CEB Wholesale website workflow

This is the operating workflow for CEB Wholesale. Cursor, ChatGPT, and any other agent working in this repository or in `stockflow-ios` must follow it.

## Intended workflow

StockFlow is the main place staff work with products.

1. Add and maintain products in StockFlow.
2. Scan or type serial numbers in StockFlow. Each serial is saved against the matching product. The website admin Serials page can also save a serial before its model is known; `inventory_units.product_id` stays empty until someone enters the model.
3. Choose which products are highlighted.
4. The public CEB Wholesale website shows only the highlighted products.
5. The website admin page can view the same StockFlow product and serial records.
6. Customers never see serial numbers, warehouse locations, costs, or stock quantities.

The website admin inventory is not the main place to add products. Website listing pages, photos, and quote requests still belong to the website. Product entry, serial scanning, and highlight selection belong to StockFlow.

## Database

Use one shared CEB database for this workflow.

- Supabase project: `ceb-wholesale`
- Project ID: `onwhazbkijcrojdldhqf`
- Region: `us-east-1`

`stockflow-staging` is a separate StockFlow test database. Do not put CEB website listings, customer quotes, or live serial records there.

The website reads that shared database only when the server has `DATABASE_URL` set to the `ceb-wholesale` Session pooler connection string. Keep the password and connection string out of Git, chat, screenshots, and browser code.

StockFlow’s CEB inventory uses the same `ceb-wholesale` project. The generic StockFlow demo and the staging workspace stay separate.

## What each app does

### StockFlow

- Add products.
- Scan or enter serial numbers.
- Record serial status and history.
- Choose which products are highlighted for the website.

### Public website

- Show highlighted products only.
- Keep product pages, photos, brands, categories, and quote requests.
- Do not show serial numbers, costs, or private stock counts.

### Website admin

- Sign in separately from StockFlow.
- View StockFlow products, highlights, and serial records.
- Do not treat the website admin inventory as the main product-entry screen.

## Current status

This intended workflow is not fully built yet.

- The public website catalog still comes from the website listing archive and `data/inventory/current-stock.json`.
- The website Node server reads the shared `ceb-wholesale` database when `DATABASE_URL` is set.
- Website admin Serials shows the same `inventory_units` records that StockFlow writes through `ceb_receive_unit`.
- The StockFlow CEB inventory branch can read website listing IDs and save scanned serials.
- StockFlow does not yet add new website products or choose the public website highlights.
- Receiving a serial does not change website `products.stock_qty` or publish a product.
- Saving a new serial that matches a StockFlow catalog product adds 1 to that product's StockFlow catalog quantity once. Editing or re-saving the same serial does not add again. Serials that were already matched before this count stay uncounted. Marking a serial sold or deleting it does not change that StockFlow count.
- Entering or scanning a UPC on the Serial numbers page matches the StockFlow product the same way Model # does, and fills Model #, brand, SKU, cost, and the other listing fields. UPC and serial values stay strings, including leading zeros. An 11-digit, 12-digit, or 13-digit UPC is matched exactly. A new UPC rematches the row even when Model # already names a different product.
- Clearing Model # or a matched UPC on a serial row unlinks the product and clears brand, SKU, UPC, Model #, and cost.
- A serial can be saved for a product that has no website listing. The typed model, brand, SKU, and UPC stay on the serial in the `entered_` columns until it is matched to a listing. A listing's own values always win.
- There are two databases today. A trigger on `inventory_units` copies each serial change from `ceb-wholesale` to a separate StockFlow Supabase project through `sync_website_serial`. StockFlow can add serials to `ceb-wholesale` through `receive_stockflow_serial`.
- The admin Serial numbers page looks up model, SKU, and UPC in the StockFlow catalog when `STOCKFLOW_DATABASE_URL` is set. Serial rows stay in `ceb-wholesale.inventory_units`. If StockFlow has the product and the website listing does not, the serial keeps the StockFlow brand, SKU, and UPC in the `entered_` columns. A website listing still wins when the same SKU, UPC, or model exists there.

Until the StockFlow highlight flow is live, keep using [the listing archive workflow](inventory-workflow.md) for the current public catalog. Do not remove that archive process early.

## Rules for agents

- Read this file before changing inventory, catalog visibility, serials, or StockFlow connection work.
- Keep one product identity. Reuse the existing CEB product ID when the listing already exists.
- Preserve SKU, UPC, model, and serial values as strings. Keep leading zeros.
- Match serials and product identifiers exactly. Do not guess a missing digit.
- Do not publish a product on the website unless it is highlighted for the public catalog.
- Do not show serials or private stock data on public pages, public APIs, sitemaps, or customer emails.
- Do not apply StockFlow’s generic `backend/001_inventory.sql` schema to the CEB database. That schema does not match the website `products` table.
- Do not commit database passwords, connection strings, service-role keys, or customer data.
