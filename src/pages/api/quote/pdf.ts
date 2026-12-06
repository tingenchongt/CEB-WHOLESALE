import type { APIRoute } from "astro";
import { quotePdfForToken } from "../../../lib/quote-requests";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  let token = "";
  try {
    const body = await request.json() as { token?: unknown };
    token = typeof body.token === "string" ? body.token.trim() : "";
    // This copy is always the unpriced request. Price flags are ignored.
  } catch {
    token = "";
  }
  const pdf = token ? await quotePdfForToken(token) : null;
  if (!pdf) {
    return new Response(JSON.stringify({ error: "That download is not available." }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  }
  return new Response(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "attachment; filename=\"ceb-quote-request.pdf\"",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
};
