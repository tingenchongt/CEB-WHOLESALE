import type { APIRoute } from "astro";

export const prerender = false;

import { listPublicProducts, publicProductKeys } from "../../lib/inventory";
import { listPublicDetails } from "../../lib/product-content";
import { productHeading } from "../../lib/product-seo";

const allowed = new Set(publicProductKeys());

export const GET: APIRoute = async () => {
  const details = await listPublicDetails();
  const titles = new Map(details.map((product) => [product.id, productHeading(product)]));
  const images = new Map(details.map((product) => [product.id, product.images[0]?.src]));
  const products = (await listPublicProducts()).map((product) => {
    const safe: Record<string, unknown> = {};
    for (const key of allowed) safe[key] = product[key];
    safe.name = titles.get(product.id) ?? product.name;
    safe.image = images.get(product.id) || product.image;
    return safe;
  });
  return new Response(JSON.stringify({ products }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
