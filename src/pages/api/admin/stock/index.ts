import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";
import { findSerialUnit, listListingLookups, listSerialGrid, lookupListing, receiveUnit, searchListings, withDuplicateOwner } from "../../../../lib/stock-records";

export const GET: APIRoute = async ({ cookies, locals, url }) => {
  const headers = privateNoStore();
  const admin = locals.admin ?? await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  try {
    if (url.searchParams.has("listings")) {
      return new Response(JSON.stringify({ listings: await listListingLookups() }), { status: 200, headers });
    }
    const lookup = (url.searchParams.get("lookup") ?? "").trim();
    if (lookup) {
      const result = await lookupListing(lookup);
      if ("error" in result) return new Response(JSON.stringify(result), { status: 400, headers });
      return new Response(JSON.stringify(result), { status: 200, headers });
    }
    const exactSerial = (url.searchParams.get("exactSerial") ?? "").trim();
    if (exactSerial) {
      const match = await findSerialUnit(exactSerial);
      return new Response(JSON.stringify({
        exists: Boolean(match),
        id: match?.id ?? null,
        serialNumber: match?.serialNumber ?? null,
        scanner: match?.scanner ?? null,
      }), { status: 200, headers });
    }
    const query = url.searchParams.get("q") ?? "";
    const [grid, listings] = await Promise.all([
      listSerialGrid({
        q: query,
        brand: url.searchParams.get("brand") ?? "",
        scanner: url.searchParams.get("scanner") ?? "",
        status: url.searchParams.get("status") ?? "",
        sort: url.searchParams.get("sort") ?? "date",
        dir: url.searchParams.get("dir") ?? "desc",
        page: Number(url.searchParams.get("page") ?? "1"),
      }),
      query.trim().length >= 2 ? searchListings(query) : Promise.resolve([]),
    ]);
    return new Response(JSON.stringify({ ...grid, listings }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({ error: "The serial list could not be loaded." }), { status: 500, headers });
  }
};

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const headers = privateNoStore();
  const admin = locals.admin ?? await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  let body: { csrf?: unknown; serialNumber?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The unit could not be recorded." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await receiveUnit(body, admin);
  if ("error" in result) return new Response(JSON.stringify(await withDuplicateOwner(result, body.serialNumber)), { status: 400, headers });
  return new Response(JSON.stringify(result), { status: 201, headers });
};
