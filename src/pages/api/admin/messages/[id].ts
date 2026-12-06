import type { APIRoute } from "astro";
import { privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";
import { updateContactMessageStatus } from "../../../../lib/contact-messages";

export const prerender = false;

export const PATCH: APIRoute = async ({ request, cookies, params }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let body: { csrf?: unknown; status?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The message could not be updated." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  const result = await updateContactMessageStatus(params.id ?? "", typeof body.status === "string" ? body.status : "");
  if ("error" in result) return new Response(JSON.stringify(result), { status: result.error === "Message not found." ? 404 : 400, headers });
  return new Response(JSON.stringify(result), { status: 200, headers });
};
