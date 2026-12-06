import type { APIRoute } from "astro";
export const prerender = false;

import { destroySession, privateNoStore, readSession, tokensMatch } from "../../../lib/auth";

export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let csrf = "";
  try {
    const body = await request.json() as { csrf?: unknown };
    csrf = typeof body.csrf === "string" ? body.csrf : "";
  } catch {
    csrf = "";
  }
  if (!tokensMatch(csrf, admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  await destroySession(cookies);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
