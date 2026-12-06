import type { APIRoute } from "astro";
export const prerender = false;

import { changeAdminPassword, privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";

export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  }
  let body: { csrf?: unknown; currentPassword?: unknown; newPassword?: unknown; role?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The password could not be changed." }), { status: 400, headers });
  }
  if ("role" in body) return new Response(JSON.stringify({ error: "You cannot change your role." }), { status: 403, headers });
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await changeAdminPassword(
    admin.id,
    typeof body.currentPassword === "string" ? body.currentPassword : "",
    typeof body.newPassword === "string" ? body.newPassword : "",
  );
  if ("error" in result) return new Response(JSON.stringify({ error: result.error }), { status: result.status, headers });
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
