import type { APIRoute } from "astro";

import { listPublicProducts, publicProductKeys } from "../../lib/inventory";
import { listPublicDetails } from "../../lib/product-content";
import { productHeading } from "../../lib/product-seo";

const allowed = new Set(publicProductKeys());

export const GET: APIRoute = async () => {
  const titles = new Map((await listPublicDetails()).map((product) => [product.id, productHeading(product)]));
  const products = (await listPublicProducts()).map((product) => {
    const safe: Record<string, unknown> = {};
    for (const key of allowed) safe[key] = product[key];
    safe.name = titles.get(product.id) ?? product.name;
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
