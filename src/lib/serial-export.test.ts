import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  SERIAL_EXPORT_COLUMNS,
  buildSerialWorkbook,
  renderSerialPdf,
  serialExportMeta,
  serialExportRow,
  serialPdfBytesContain,
  serialScanDate,
  spreadsheetText,
  unzipEntries,
} from "./serial-export.ts";

const directory = await mkdtemp(path.join(tmpdir(), "ceb-serial-export-"));
const password = `test-${randomBytes(18).toString("base64url")}`;
process.env.PGLITE_DIR = directory;
process.env.DATABASE_URL = "";
process.env.ADMIN_EMAIL = "admin@cebwholesale.test";
process.env.ADMIN_PASSWORD = password;

const { sql } = await import("./db.ts");
const { listSerialGrid, receiveUnit } = await import("./stock-records.ts");

const admin = { id: "admin-test", email: "admin@cebwholesale.test" };

describe("serial export", () => {
  before(async () => {
    await sql("SELECT 1");
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("formats scan dates as month, day, and year", () => {
    assert.equal(serialScanDate("2026-12-04"), "12/4/2026");
    assert.equal(serialScanDate("2026-12-04T19:31:00.000Z"), "12/4/2026");
    assert.equal(serialScanDate(null), "");
  });

  it("guards spreadsheet formula injection and keeps identifier text", () => {
    assert.equal(spreadsheetText("=1+1"), "'=1+1");
    assert.equal(spreadsheetText("+1234"), "'+1234");
    assert.equal(spreadsheetText("-CMD"), "'-CMD");
    assert.equal(spreadsheetText("@SUM(A1)"), "'@SUM(A1)");
    assert.equal(spreadsheetText("001234"), "001234");
  });

  it("names the current view and writes every grid column", () => {
    const meta = serialExportMeta({ brand: "Starlink", sort: "date", dir: "desc", status: "available", q: "kit" }, 2);
    assert.equal(meta.title, "CEB Wholesale serial numbers — Starlink (2)");
    assert.match(meta.subtitle, /2 serials/);
    assert.match(meta.subtitle, /Search: kit/);
    assert.match(meta.subtitle, /Status: available/);
    assert.match(meta.subtitle, /Sort: Date newest/);
    assert.equal(serialExportMeta({ scanner: "maria" }, 1).title, "CEB Wholesale serial numbers — maria (1)");
    assert.equal(serialExportMeta({}, 0).title, "CEB Wholesale serial numbers — Grid view (0)");
    assert.deepEqual([...SERIAL_EXPORT_COLUMNS], [
      "Serial Number", "Status", "Model#", "UPC", "Brand name", "Cost", "Date/scan", "Scanner", "Vendor", "SKU",
    ]);
  });

  it("writes Excel text cells so leading zeros survive", () => {
    const rows = [[
      "001234567890",
      "available",
      "00099",
      "012345678905",
      "Starlink",
      "$120.00",
      "12/4/2026",
      "admin",
      "Warehouse",
      "000SKU",
    ]] as const;
    const workbook = buildSerialWorkbook([...rows], serialExportMeta({ brand: "Starlink" }, 1));
    const sheet = unzipEntries(workbook).get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
    assert.match(sheet, /t="inlineStr"/);
    assert.match(sheet, />001234567890</);
    assert.match(sheet, />00099</);
    assert.match(sheet, />012345678905</);
    assert.match(sheet, />000SKU</);
    assert.doesNotMatch(sheet, /<c r="A2"[^>]*t="n"/);
    const injected = buildSerialWorkbook([[
      "=1+1", "available", "+MODEL", "@UPC", "Starlink", "$1.00", "12/4/2026", "admin", "-Vendor", "=SKU",
    ]], serialExportMeta({}, 1));
    const injectedSheet = unzipEntries(injected).get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
    assert.match(injectedSheet, /'=1\+1/);
    assert.match(injectedSheet, /'\+MODEL/);
    assert.match(injectedSheet, /'@UPC/);
    assert.match(injectedSheet, /'-Vendor/);
    assert.match(injectedSheet, /'=SKU/);
  });

  it("builds a landscape PDF with a repeated header, view title, and page numbers", async () => {
    const rows = Array.from({ length: 40 }, (_, index) => ([
      `SERIAL-${String(index + 1).padStart(3, "0")}`,
      "available",
      "KIT-1",
      "000111222333",
      "Starlink",
      "$10.00",
      "12/4/2026",
      "admin",
      "Dock",
      "SKU-1",
    ] as [string, string, string, string, string, string, string, string, string, string]));
    const meta = serialExportMeta({ brand: "Starlink" }, rows.length);
    const pdf = await renderSerialPdf(rows, meta);
    const document = await PDFDocument.load(pdf);
    assert.ok(document.getPageCount() >= 2);
    const page = document.getPage(0);
    assert.equal(page.getWidth(), 792);
    assert.equal(page.getHeight(), 612);
    assert.equal(serialPdfBytesContain(pdf, "Starlink"), true);
    assert.equal(serialPdfBytesContain(pdf, "Serial Number"), true);
    assert.equal(serialPdfBytesContain(pdf, "Page 1 of"), true);
    assert.equal(serialPdfBytesContain(pdf, "Page 2 of"), true);
    assert.equal(serialPdfBytesContain(pdf, "40 serials"), true);
  });

  it("exports the current filtered view without writing inventory", async () => {
    const first = await receiveUnit({
      serialNumber: "00EXPORT-01",
      model: "1000031652",
      scannedAt: "2026-12-04T19:31:00.000Z",
      supplierReference: "Dock",
    }, admin);
    const second = await receiveUnit({ serialNumber: "EXPORT-OTHER", brand: "Otherbrand" }, admin);
    assert.ok("record" in first && "record" in second);
    if (!("record" in first) || !("record" in second)) return;
    await sql(
      "UPDATE inventory_units SET entered_brand = $2, entered_model = $3, entered_upc = $4, entered_sku = $5, cost_cents = $6, scanner = $7 WHERE id = $1",
      [second.record.id, "Otherbrand", "00099", "000111222333", "000SKU", 2500, "maria"],
    );
    const before = await sql<{ updated_at: string }>("SELECT updated_at FROM inventory_units WHERE id = $1", [first.record.id]);
    const grid = await listSerialGrid({ q: "00EXPORT-01", sort: "serial", dir: "asc" }, { persistMatches: false });
    const after = await sql<{ updated_at: string }>("SELECT updated_at FROM inventory_units WHERE id = $1", [first.record.id]);
    assert.equal(after[0]?.updated_at, before[0]?.updated_at);
    assert.equal(grid.rows.length, 1);
    assert.equal(grid.rows[0]?.serialNumber, "00EXPORT-01");
    const exported = serialExportRow(grid.rows[0]!);
    assert.equal(exported[0], "00EXPORT-01");
    assert.equal(exported[6], "12/4/2026");
    const brandView = await listSerialGrid({ brand: "Otherbrand" }, { persistMatches: false });
    assert.deepEqual(brandView.rows.map((row) => row.serialNumber), ["EXPORT-OTHER"]);
    const userView = await listSerialGrid({ scanner: "maria" }, { persistMatches: false });
    assert.ok(userView.rows.some((row) => row.serialNumber === "EXPORT-OTHER"));
    const sold = await listSerialGrid({ status: "sold" }, { persistMatches: false });
    assert.equal(sold.rows.some((row) => row.serialNumber === "00EXPORT-01"), false);
  });
});
