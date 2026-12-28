import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import sitemap from "@astrojs/sitemap";

const retired = JSON.parse(readFileSync(new URL("./data/catalog/retired.json", import.meta.url), "utf8"));
const retiredIds = new Set(retired.map((row) => row.from));
const redirects = Object.fromEntries(retired.map((row) => [`/products/${row.from}/`, `/products/${row.to}/`]));
const site = process.env.SITE_URL || "https://cebwholesaleinc.com";
const { ids: currentIds } = JSON.parse(readFileSync(new URL("./data/inventory/current-stock.json", import.meta.url), "utf8"));
const available = new Set(currentIds);
const stockArchive = JSON.parse(readFileSync(new URL("./data/inventory/stock-products.json", import.meta.url), "utf8"));
const archived = stockArchive.map(({ id }) => id).filter((id) => /^ceb-\d+$/.test(id) && !available.has(id) && !retiredIds.has(id));

function productStatusPages() {
  return {
    name: "product-status-pages",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const root = fileURLToPath(dir);
        for (const row of retired) {
          const folder = path.join(root, "products", row.from);
          mkdirSync(folder, { recursive: true });
          const target = `/products/${row.to}/`;
          writeFileSync(path.join(folder, "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="canonical" href="${site}${target}">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${target}">
<title>Redirecting</title>
</head>
<body>
<p><a href="${target}">This product is listed at ${target}</a></p>
</body>
</html>
`);
        }
        // Static hosting can still serve an older file when its path is omitted from a deployment.
        for (const id of archived) {
          const folder = path.join(root, "products", id);
          mkdirSync(folder, { recursive: true });
          writeFileSync(path.join(folder, "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Product unavailable | CEB Wholesale Inc.</title>
</head>
<body style="max-width:36rem;margin:12vh auto;padding:0 1.25rem;font-family:system-ui,sans-serif;color:#182534">
<main>
<h1>Currently out of stock</h1>
<p><a href="/products/">Browse available products</a></p>
</main>
</body>
</html>
`);
        }
      },
    },
  };
}

export default defineConfig({
  site: process.env.SITE_URL || "https://cebwholesaleinc.com",
  output: "static",
  adapter: node({ mode: "standalone" }),
  server: { host: true },
  trailingSlash: "always",
  redirects,
  integrations: [
    productStatusPages(),
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname;
        const productId = path.match(/^\/products\/(ceb-\d+)\/$/)?.[1];
        if (productId && !available.has(productId)) return false;
        if (path.includes("/admin")) return false;
        if (path.startsWith("/api/")) return false;
        if (path.startsWith("/ring-carousel")) return false;
        if (path.startsWith("/quote/received")) return false;
        if (path.startsWith("/privacy-policy") || path.startsWith("/terms-of-use")) return false;
        if (path === "/sitemap.xml" || path === "/sitemap.xml/") return false;
        return !page.includes("?");
      },
    }),
  ],
  vite: {
    ssr: {
      external: ["@electric-sql/pglite", "pg"],
    },
  },
});
