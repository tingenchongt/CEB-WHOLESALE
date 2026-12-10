import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: process.env.SITE_URL || "https://cebwholesaleinc.com",
  output: "static",
  adapter: node({ mode: "standalone" }),
  trailingSlash: "always",
  integrations: [
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname;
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
