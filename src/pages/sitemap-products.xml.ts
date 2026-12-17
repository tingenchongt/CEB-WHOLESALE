import type { APIRoute } from "astro";
import { listPublicProducts } from "../lib/inventory";

export const GET: APIRoute = async ({ site }) => {
  const products = await listPublicProducts();
  const urls = products.map(({ id }) => new URL(`/products/${encodeURIComponent(id)}/`, site).href);
  const entries = urls.sort().map((url) => `  <url><loc>${url}</loc></url>`).join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
};
