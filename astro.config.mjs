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

function retiredRedirectFiles() {
  return {
    name: "retired-product-redirects",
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
      },
    },
  };
}

export default defineConfig({
  site: process.env.SITE_URL || "https://cebwholesaleinc.com",
  output: "static",
  adapter: node({ mode: "standalone" }),
  trailingSlash: "always",
  redirects,
  integrations: [
    retiredRedirectFiles(),
    sitemap({
      customPages: [new URL("/", site).href],
      filter: (page) => {
        const path = new URL(page).pathname;
        const productId = path.match(/^\/products\/(ceb-\d+)\/$/)?.[1];
        if (productId && retiredIds.has(productId)) return false;
        if (path.includes("/admin")) return false;
        if (path.startsWith("/api/")) return false;
        if (path.startsWith("/ring-carousel")) return false;
        if (path.startsWith("/quote/received")) return false;
        if (path.startsWith("/privacy-policy") || path.startsWith("/terms-of-use")) return false;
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
