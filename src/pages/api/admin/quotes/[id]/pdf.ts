import type { APIRoute } from "astro";
import { readSession } from "../../../../../lib/auth";
import { quotePdfForId } from "../../../../../lib/quote-requests";

export const prerender = false;

export const GET: APIRoute = async ({ cookies, params }) => {
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const pdf = await quotePdfForId(params.id ?? "");
  if (!pdf) {
    return new Response(JSON.stringify({ error: "Quote request not found." }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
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
