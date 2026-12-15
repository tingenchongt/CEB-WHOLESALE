import type { APIRoute } from "astro";

export const prerender = false;

import { listPublicProducts, publicProductKeys } from "../../lib/inventory";

const allowed = new Set(publicProductKeys());

export const GET: APIRoute = async () => {
  const products = (await listPublicProducts()).map((product) => {
    const safe: Record<string, unknown> = {};
    for (const key of allowed) safe[key] = product[key];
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
