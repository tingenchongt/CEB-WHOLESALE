import type { APIRoute } from "astro";
import { validateQuoteSubmission } from "../../lib/quote-fields";
import { submitQuoteRequest } from "../../lib/quote-requests";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: "We couldn't read that request. Please try again." }), { status: 400, headers });
  }
  if (typeof body.botField === "string" && body.botField.trim()) {
    return new Response(JSON.stringify({ error: "We couldn't send your request. Please try again." }), { status: 400, headers });
  }
  const checked = validateQuoteSubmission(normalizeBody(body));
  if (!checked.ok) {
    return new Response(JSON.stringify({ errors: checked.errors }), { status: 400, headers });
  }
  try {
    const saved = await submitQuoteRequest(checked.value);
    if ("error" in saved) {
      return new Response(JSON.stringify({
        errors: { items: "Remove products that are no longer listed, then submit again." },
        unavailable: saved.unavailable,
      }), { status: 400, headers });
    }
    return new Response(JSON.stringify({
      ok: true,
      id: saved.id,
      reference: saved.reference,
      downloadToken: saved.downloadToken,
      replay: saved.replay,
      productCount: saved.productCount,
      unitCount: saved.unitCount,
      items: saved.items,
    }), { status: saved.replay ? 200 : 201, headers });
  } catch (error) {
    console.error("quote submit failed", error);
    return new Response(JSON.stringify({ error: "We couldn't send your request. Your details are still here. Please try again." }), { status: 500, headers });
  }
};

function normalizeBody(body: Record<string, unknown>): Record<string, unknown> {
  const inquiryType = body.inquiryType === "selected" ? "cart" : body.inquiryType;
  let items = body.items;
  if (!Array.isArray(items) && inquiryType === "cart" && typeof body.productId === "string" && body.productId.trim()) {
    items = [{ productId: body.productId, quantity: body.quantity }];
  }
  return { ...body, inquiryType, items: items ?? [] };
}
