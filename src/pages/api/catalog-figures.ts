import type { APIRoute } from "astro";

export const prerender = false;

import { loadCatalogProof } from "../../lib/catalog-figures";

export const GET: APIRoute = async () => {
  try {
    const proof = await loadCatalogProof();
    return new Response(JSON.stringify(proof), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: "unavailable" }), {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
};
