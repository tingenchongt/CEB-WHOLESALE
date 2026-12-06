import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch } from "../../../../../lib/auth";
import { getAdminContent, saveAdminContent } from "../../../../../lib/product-content";

export const GET: APIRoute = async ({ cookies, params }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const content = await getAdminContent(params.id ?? "");
  if (!content) return new Response(JSON.stringify({ error: "Product not found." }), { status: 404, headers });
  return new Response(JSON.stringify({ content }), { headers });
};

export const PUT: APIRoute = async ({ request, cookies, params }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let body: { csrf?: unknown; description?: unknown; publishStatus?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The catalog content could not be saved." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await saveAdminContent(params.id ?? "", body);
  const status = "error" in result ? (result.error === "Product not found." ? 404 : 400) : 200;
  return new Response(JSON.stringify(result), { status, headers });
};
