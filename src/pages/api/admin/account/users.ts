import type { APIRoute } from "astro";
export const prerender = false;

import { inviteAdmin, listAdminAccounts, privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";

export const GET: APIRoute = async ({ cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  }
  return new Response(JSON.stringify({ users: await listAdminAccounts() }), { status: 200, headers });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  }
  let body: { csrf?: unknown; email?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The invite could not be saved." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await inviteAdmin(body.email);
  if ("error" in result) return new Response(JSON.stringify({ error: result.error }), { status: result.status, headers });
  return new Response(JSON.stringify({ ...result, users: await listAdminAccounts() }), { status: 201, headers });
};
