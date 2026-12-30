import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";
import { updateProduct } from "../../../../lib/inventory";

export const PATCH: APIRoute = async ({ request, cookies, params }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const id = params.id ?? "";
  let body: { csrf?: unknown };
  try {
    const payload: unknown = await request.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid product data.");
    body = payload as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The product could not be saved." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await updateProduct(id, body, admin);
  const status = "error" in result ? (result.error === "Product not found." ? 404 : 400) : 200;
  return new Response(JSON.stringify(result), { status, headers });
};
