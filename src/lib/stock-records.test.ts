import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const directory = await mkdtemp(path.join(tmpdir(), "ceb-stock-"));
const password = `test-${randomBytes(18).toString("base64url")}`;
process.env.PGLITE_DIR = directory;
process.env.DATABASE_URL = "";
process.env.ADMIN_EMAIL = "admin@cebwholesale.test";
process.env.ADMIN_PASSWORD = password;

const { sql } = await import("./db.ts");
const { listAdminProducts } = await import("./inventory.ts");
const { deleteSerialUnit, findSerialUnit, listSerialGrid, listStockRecords, listUnitEvents, lookupListing, receiveUnit, searchListings, stockConnectionSummary, updateSerialUnit, updateUnitStatus } = await import("./stock-records.ts");

const admin = { id: "admin-test", email: "admin@cebwholesale.test" };

describe("stock records", () => {
  before(async () => {
    await sql("SELECT 1");
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("finds a website listing by SKU and records a serial against that listing", async () => {
    const listings = await searchListings("ceb-1316");
    const listing = listings.find((row) => row.id === "ceb-1316");
    assert.ok(listing, "PS5 listing should match its CEB ID");
    assert.equal(listing?.model, "1000031652");
    assert.equal(listing?.sku, "6523167");

    const before = await sql<{ stock_qty: number | null }>("SELECT stock_qty FROM products WHERE id = $1", ["ceb-1316"]);
    const saved = await receiveUnit({
      productId: "ceb-1316",
      serialNumber: "  00PS5TEST01  ",
      warehouse: "Main",
      notes: "Opening serial",
    }, admin);
    assert.ok(!("error" in saved), "error" in saved ? saved.error : "");
    if ("error" in saved) return;
    assert.equal(saved.record.serialNumber, "00PS5TEST01");
    assert.equal(saved.record.productId, "ceb-1316");
    assert.equal(saved.record.status, "available");

    const duplicate = await receiveUnit({ productId: "ceb-1316", serialNumber: "00ps5test01" }, admin);
    assert.equal("error" in duplicate && duplicate.error, "That serial number is already recorded.");
    const existing = await findSerialUnit(" 00ps5test01 ");
    assert.equal(existing?.id, saved.record.id);
    assert.equal(await findSerialUnit("missing-serial"), null);

    const after = await sql<{ stock_qty: number | null }>("SELECT stock_qty FROM products WHERE id = $1", ["ceb-1316"]);
    assert.equal(after[0]?.stock_qty ?? null, before[0]?.stock_qty ?? null);

    const records = await listStockRecords("00PS5TEST01");
    assert.equal(records.length, 1);
    assert.equal(records[0]?.name.includes("PlayStation 5"), true);

    const events = await listUnitEvents(saved.record.id);
    assert.equal(events[0]?.eventType, "receive");
    assert.equal(events[0]?.actorReference, admin.email);

    const updated = await updateUnitStatus(saved.record.id, { status: "reserved", notes: "Held for a quote" }, admin);
    assert.ok(!("error" in updated));
    if ("error" in updated) return;
    assert.equal(updated.record.status, "reserved");
    assert.equal(updated.events[0]?.newStatus, "reserved");

    const adminRows = await listAdminProducts();
    const product = adminRows.find((row) => row.id === "ceb-1316");
    assert.equal(product?.recordedUnits, 1);
    assert.equal(product?.availableUnits, 0);

    const grid = await listSerialGrid({ q: "00PS5TEST01", sort: "serial", dir: "asc" });
    assert.equal(grid.total, 1);
    assert.equal(grid.rows[0]?.serialNumber, "00PS5TEST01");
    assert.equal(grid.rows[0]?.model, "1000031652");
    assert.equal(grid.rows[0]?.brand, "Sony");
    assert.equal(grid.views.some((view) => view.brand === "Sony"), true);

    const connection = await stockConnectionSummary();
    assert.equal(connection.recordedUnits, 1);
    assert.equal(connection.availableUnits, 0);

    const { updateSerialUnit } = await import("./stock-records.ts");
    const edited = await updateSerialUnit(saved.record.id, {
      serialNumber: "00PS5TEST02",
      status: "sold",
      costUsd: "410.00",
      scanner: "admin",
      supplierReference: "Warehouse",
    }, admin);
    assert.ok(!("error" in edited), "error" in edited ? edited.error : "");
    if ("error" in edited) return;
    assert.equal(edited.record.serialNumber, "00PS5TEST02");
    assert.equal(edited.record.status, "sold");
    assert.equal(edited.record.costCents, 41000);
    const stored = await sql<{ serial_number: string; status: string; cost_cents: number | null }>(
      "SELECT serial_number, status, cost_cents FROM inventory_units WHERE id = $1",
      [saved.record.id],
    );
    assert.equal(stored[0]?.serial_number, "00PS5TEST02");
    assert.equal(stored[0]?.status, "sold");
    assert.equal(Number(stored[0]?.cost_cents), 41000);
  });

  it("fills brand, SKU, part number, and cost from a model, part number, or UPC", async () => {
    const byModel = await lookupListing("ANV16-I31-70WA");
    assert.ok(!("error" in byModel) && byModel.match, "error" in byModel ? byModel.error : "model lookup missed");
    if ("error" in byModel || !byModel.match) return;
    assert.equal(byModel.match.brand, "Acer");
    assert.equal(byModel.match.sku, "6675842");
    assert.equal(byModel.match.upc, "195133178556");
    assert.equal(byModel.match.partNumber, "NH.U5EAA.005");
    assert.equal(byModel.match.costCents, 105000);

    const byPart = await lookupListing("NH.U5EAA.005");
    assert.ok(!("error" in byPart) && byPart.match?.id === byModel.match.id);

    const byUpc = await lookupListing("195133178556");
    assert.ok(!("error" in byUpc) && byUpc.match?.id === byModel.match.id);

    const saved = await receiveUnit({ partNumber: "NH.U5EAA.005", serialNumber: "PART-TEST-01", scannedAt: "2026-12-24T19:31:00.000Z" }, admin);
    assert.ok(!("error" in saved), "error" in saved ? saved.error : "");
    if ("error" in saved) return;
    assert.equal(saved.record.productId, byModel.match.id);
    assert.equal(saved.record.partNumber, "NH.U5EAA.005");
    assert.equal(saved.record.receivedAt, "2026-12-24T19:31:00.000Z");
  });

  it("rejects a serial for a listing that does not exist", async () => {
    const result = await receiveUnit({ productId: "ceb-missing", serialNumber: "ABC123" }, admin);
    assert.equal("error" in result && result.error, "Listing not found.");
  });

  it("saves a serial with no model, lists it, and links the listing later", async () => {
    const saved = await receiveUnit({ serialNumber: "NOMODEL-01" }, admin);
    assert.ok(!("error" in saved), "error" in saved ? saved.error : "");
    if ("error" in saved) return;
    assert.equal(saved.record.productId, null);
    assert.equal(saved.record.model, null);
    assert.equal(saved.record.brand, null);

    const grid = await listSerialGrid({ q: "NOMODEL-01" });
    assert.equal(grid.total, 1);
    assert.equal(grid.rows[0]?.serialNumber, "NOMODEL-01");
    assert.ok((await listSerialGrid({})).rows.some((row) => row.id === saved.record.id));
    assert.ok((await listSerialGrid({})).views.every((view) => view.brand));

    const duplicate = await receiveUnit({ serialNumber: "nomodel-01" }, admin);
    assert.equal("error" in duplicate && duplicate.error, "That serial number is already recorded.");

    const status = await updateSerialUnit(saved.record.id, { status: "reserved", model: "", sku: "" }, admin);
    assert.ok(!("error" in status), "error" in status ? status.error : "");
    if ("error" in status) return;
    assert.equal(status.record.productId, null);
    assert.equal(status.record.status, "reserved");

    const brandOnly = await updateSerialUnit(saved.record.id, { brand: "Sony" }, admin);
    assert.match("error" in brandOnly ? brandOnly.error : "", /model number first/);
    const unknown = await updateSerialUnit(saved.record.id, { model: "NOT-A-MODEL" }, admin);
    assert.ok("error" in unknown);

    const linked = await updateSerialUnit(saved.record.id, { model: "1000031652" }, admin);
    assert.ok(!("error" in linked), "error" in linked ? linked.error : "");
    if ("error" in linked) return;
    assert.equal(linked.record.productId, "ceb-1316");
    assert.equal(linked.record.sku, "6523167");

    const kept = await updateSerialUnit(saved.record.id, { model: "", brand: "", sku: "", upc: "" }, admin);
    assert.ok(!("error" in kept) && kept.record.productId === "ceb-1316");

    await listAdminProducts();
    const removed = await deleteSerialUnit(saved.record.id, admin);
    assert.ok(!("error" in removed));
  });

  it("records a serial from an exact SKU and writes it to inventory_units", async () => {
    const saved = await receiveUnit({ sku: "6523167", serialNumber: "SKU-TEST-01" }, admin);
    assert.ok(!("error" in saved), "error" in saved ? saved.error : "");
    if ("error" in saved) return;
    assert.equal(saved.record.productId, "ceb-1316");
    const stored = await sql<{ serial_number: string; product_id: string }>(
      "SELECT serial_number, product_id FROM inventory_units WHERE serial_number = $1",
      ["SKU-TEST-01"],
    );
    assert.equal(stored[0]?.product_id, "ceb-1316");
  });

  it("deletes a serial and its history from the database", async () => {
    const saved = await receiveUnit({ sku: "6523167", serialNumber: "DELETE-TEST-01" }, admin);
    assert.ok(!("error" in saved), "error" in saved ? saved.error : "");
    if ("error" in saved) return;
    const removed = await deleteSerialUnit(saved.record.id, admin);
    assert.ok(!("error" in removed), "error" in removed ? removed.error : "");
    if ("error" in removed) return;
    assert.equal(removed.serialNumber, "DELETE-TEST-01");
    assert.equal(await findSerialUnit("DELETE-TEST-01"), null);
    const leftover = await sql<{ id: string }>("SELECT id FROM inventory_unit_events WHERE unit_id = $1", [saved.record.id]);
    assert.equal(leftover.length, 0);
    const again = await receiveUnit({ sku: "6523167", serialNumber: "DELETE-TEST-01" }, admin);
    assert.ok(!("error" in again), "error" in again ? again.error : "");
  });
});
