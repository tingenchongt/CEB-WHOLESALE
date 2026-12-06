import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: process.env.SITE_URL || "https://ceb-wholesale-inc.com",
  output: "static",
  adapter: node({ mode: "standalone" }),
  trailingSlash: "always",
  integrations: [
    sitemap({
      filter: (page) => !page.includes("/admin") && !page.includes("/privacy-policy") && !page.includes("/terms-of-use"),
    }),
  ],
  vite: {
    ssr: {
      external: ["@electric-sql/pglite", "pg"],
    },
  },
});
