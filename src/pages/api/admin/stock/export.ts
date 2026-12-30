import type { APIRoute } from "astro";
export const prerender = false;

import { privateNoStore, readSession } from "../../../../lib/auth";
import {
  buildSerialWorkbook,
  renderSerialPdf,
  serialExportMeta,
  serialExportRow,
} from "../../../../lib/serial-export";
import { listSerialGrid } from "../../../../lib/stock-records";

function downloadHeaders(contentType: string, filename: string): Headers {
  const headers = privateNoStore();
  headers.set("Content-Type", contentType);
  headers.set("Content-Disposition", `attachment; filename="${filename}"`);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export const GET: APIRoute = async ({ cookies, locals, url }) => {
  const headers = privateNoStore();
  const admin = locals.admin ?? await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const format = (url.searchParams.get("format") ?? "").trim().toLowerCase();
  if (format !== "pdf" && format !== "xlsx") {
    return new Response(JSON.stringify({ error: "Choose PDF or Excel." }), { status: 400, headers });
  }
  try {
    const query = {
      q: url.searchParams.get("q") ?? "",
      brand: url.searchParams.get("brand") ?? "",
      scanner: url.searchParams.get("scanner") ?? "",
      status: url.searchParams.get("status") ?? "",
      sort: url.searchParams.get("sort") ?? "entry",
      dir: url.searchParams.get("dir") ?? "asc",
    };
    const grid = await listSerialGrid(query, { persistMatches: false });
    const rows = grid.rows.filter((row) => row.serialNumber.trim()).map(serialExportRow);
    const meta = serialExportMeta(query, rows.length);
    if (format === "xlsx") {
      const workbook = buildSerialWorkbook(rows, meta);
      return new Response(workbook, {
        status: 200,
        headers: downloadHeaders("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${meta.filename}.xlsx`),
      });
    }
    const pdf = await renderSerialPdf(rows, meta);
    return new Response(Buffer.from(pdf), {
      status: 200,
      headers: downloadHeaders("application/pdf", `${meta.filename}.pdf`),
    });
  } catch {
    return new Response(JSON.stringify({ error: "The serial export could not be created." }), { status: 500, headers });
  }
};
