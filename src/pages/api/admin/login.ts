import type { APIRoute } from "astro";
export const prerender = false;

import { authenticate, clientIp, privateNoStore, randomToken, readCsrfCookie, setCsrfCookie, tokensMatch, writeSessionCookie } from "../../../lib/auth";

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const headers = privateNoStore();
  let body: { email?: unknown; password?: unknown; csrf?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid email or password." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), readCsrfCookie(cookies))) {
    const token = randomToken();
    setCsrfCookie(cookies, token);
    return new Response(JSON.stringify({ error: "The form expired. Refresh and try again.", csrf: token }), { status: 403, headers });
  }
  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";
  const result = await authenticate(email, password, clientIp(request, clientAddress));
  if (result.status === "blocked") {
    return new Response(JSON.stringify({ error: "Too many attempts. Try again later." }), { status: 429, headers });
  }
  if (result.status !== "ok") {
    return new Response(JSON.stringify({ error: "Invalid email or password." }), { status: 401, headers });
  }
  writeSessionCookie(cookies, result.admin.sessionId);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
