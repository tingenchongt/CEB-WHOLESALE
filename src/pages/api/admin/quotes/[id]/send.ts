import type { APIRoute } from "astro";
import { privateNoStore, readSession, tokensMatch } from "../../../../../lib/auth";
import { emailConfiguration } from "../../../../../lib/quote-email";
import { sendQuotation, type DraftInput } from "../../../../../lib/quote-quotation";

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, params }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const config = emailConfiguration();
  let body: DraftInput & { csrf?: unknown; idempotencyKey?: unknown; resend?: unknown; confirmUncertain?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The quotation could not be read.", emailReady: config.ready }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  const result = await sendQuotation(params.id ?? "", body, admin);
  if ("error" in result) return new Response(JSON.stringify({ error: result.error, uncertain: result.uncertain ?? false, alreadySent: result.alreadySent ?? false, emailReady: config.ready }), { status: result.status, headers });
  return new Response(JSON.stringify({ ...result, emailReady: true }), { status: 200, headers });
};
