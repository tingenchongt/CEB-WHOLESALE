import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession } from "../../../lib/auth";
import { dashboardSummary } from "../../../lib/inventory";

export const GET: APIRoute = async ({ cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  }
  return new Response(JSON.stringify(await dashboardSummary()), { status: 200, headers });
};
