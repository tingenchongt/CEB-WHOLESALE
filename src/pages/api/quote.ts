import type { APIRoute } from "astro";
import { saveQuote, validateQuote, resolveQuoteSelection } from "../../lib/quote";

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
  const productId = typeof body.productId === "string" ? body.productId.trim() : "";
  const product = productId ? await resolveQuoteSelection(productId, productId) : null;
  const checked = validateQuote(body, Boolean(product));
  if (!checked.ok) {
    return new Response(JSON.stringify({ errors: checked.errors }), { status: 400, headers });
  }
  if (checked.value.inquiryType === "selected" && !product) {
    return new Response(JSON.stringify({ errors: { productId: "Choose a product from the catalog, or switch to general sourcing." } }), { status: 400, headers });
  }
  try {
    const id = await saveQuote(checked.value, product);
    return new Response(JSON.stringify({ ok: true, id }), { status: 201, headers });
  } catch {
    return new Response(JSON.stringify({ error: "We couldn't send your request. Your details are still here. Please try again." }), { status: 500, headers });
  }
};
