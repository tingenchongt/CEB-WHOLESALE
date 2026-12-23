import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";
import { listStockRecords, receiveUnit, searchListings } from "../../../../lib/stock-records";

export const GET: APIRoute = async ({ cookies, url }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const query = url.searchParams.get("q") ?? "";
  const [records, listings] = await Promise.all([
    listStockRecords(query),
    query.trim().length >= 2 ? searchListings(query) : Promise.resolve([]),
  ]);
  return new Response(JSON.stringify({ records, listings }), { status: 200, headers });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let body: { csrf?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The unit could not be recorded." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await receiveUnit(body, admin);
  if ("error" in result) return new Response(JSON.stringify(result), { status: 400, headers });
  return new Response(JSON.stringify(result), { status: 201, headers });
};
