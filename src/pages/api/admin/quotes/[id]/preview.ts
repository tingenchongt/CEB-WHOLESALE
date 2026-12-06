import type { APIRoute } from "astro";
import { privateNoStore, readSession, tokensMatch } from "../../../../../lib/auth";
import { previewQuotation, type DraftInput } from "../../../../../lib/quote-quotation";

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, params }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let body: DraftInput & { csrf?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The preview could not be read." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  const result = await previewQuotation(params.id ?? "", body);
  if ("error" in result) return new Response(JSON.stringify({ error: result.error }), { status: result.error === "Quote request not found." ? 404 : 400, headers });
  return new Response(JSON.stringify(result), { status: 200, headers });
};
