import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession, tokensMatch } from "../../../../lib/auth";
import { deleteSerialUnit, getStockRecord, listUnitEvents, updateSerialUnit, withDuplicateOwner } from "../../../../lib/stock-records";

export const GET: APIRoute = async ({ cookies, locals, params }) => {
  const headers = privateNoStore();
  const admin = locals.admin ?? await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const id = params.id ?? "";
  const record = await getStockRecord(id);
  if (!record) return new Response(JSON.stringify({ error: "Unit not found." }), { status: 404, headers });
  const events = await listUnitEvents(id);
  return new Response(JSON.stringify({ record, events }), { status: 200, headers });
};

export const PATCH: APIRoute = async ({ request, cookies, locals, params }) => {
  const headers = privateNoStore();
  const admin = locals.admin ?? await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const id = params.id ?? "";
  let body: { csrf?: unknown; serialNumber?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The unit could not be updated." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await updateSerialUnit(id, body, admin);
  const status = "error" in result ? (result.error === "Unit not found." ? 404 : 400) : 200;
  const payload = "error" in result ? await withDuplicateOwner(result, body.serialNumber) : result;
  return new Response(JSON.stringify(payload), { status, headers });
};

export const DELETE: APIRoute = async ({ request, cookies, locals, params }) => {
  const headers = privateNoStore();
  const admin = locals.admin ?? await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const id = params.id ?? "";
  let body: { csrf?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The unit could not be deleted." }), { status: 400, headers });
  }
  if (!tokensMatch(String(body.csrf ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const result = await deleteSerialUnit(id, admin);
  const status = "error" in result ? (result.error === "Unit not found." ? 404 : 400) : 200;
  return new Response(JSON.stringify(result), { status, headers });
};
