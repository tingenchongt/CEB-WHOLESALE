import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";
import { createProduct, listAdminProducts } from "../../../../lib/inventory";

export const GET: APIRoute = async ({ cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const products = await listAdminProducts();
  return new Response(JSON.stringify({ products }), { status: 200, headers });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let body: { csrf?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The product could not be saved." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await createProduct(body, admin);
  if ("error" in result) return new Response(JSON.stringify(result), { status: 400, headers });
  return new Response(JSON.stringify(result), { status: 201, headers });
};
