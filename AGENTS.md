# Agent instructions

Read [docs/stockflow-website-workflow.md](docs/stockflow-website-workflow.md) before changing inventory, catalog visibility, serial records, or the StockFlow connection.

StockFlow is the main place to add products, scan serial numbers, and choose highlights. The public website shows highlighted products only. Serial numbers and private stock data stay on the admin side.

The shared CEB database is the Supabase project `ceb-wholesale`. Do not use `stockflow-staging` for live CEB listings, quotes, or serial writes. The admin Serial numbers page may read the StockFlow catalog through `STOCKFLOW_DATABASE_URL`.

Until that StockFlow highlight flow is live, the current public catalog still follows [docs/inventory-workflow.md](docs/inventory-workflow.md).
