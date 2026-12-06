import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch, updateAdminProfile } from "../../../lib/auth";

export const GET: APIRoute = async ({ cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  }
  return new Response(JSON.stringify({ name: admin.name, email: admin.email, role: admin.role }), { status: 200, headers });
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  }
  let body: { csrf?: unknown; name?: unknown; email?: unknown; currentPassword?: unknown; role?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The profile could not be saved." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await updateAdminProfile(admin.id, body);
  if ("error" in result) return new Response(JSON.stringify({ error: result.error }), { status: result.status, headers });
  return new Response(JSON.stringify(result), { status: 200, headers });
};
