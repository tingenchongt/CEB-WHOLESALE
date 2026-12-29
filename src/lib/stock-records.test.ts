import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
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
const { setStockflowQueryForTests } = await import("./stockflow-db.ts");
const { listAdminProducts } = await import("./inventory.ts");
const { deleteSerialUnit, findSerialUnit, listSerialGrid, listStockRecords, listUnitEvents, lookupListing, receiveUnit, searchListings, stockConnectionSummary, updateSerialUnit, updateUnitStatus, withDuplicateOwner } = await import("./stock-records.ts");

const admin = { id: "admin-test", email: "admin@cebwholesale.test" };

describe("stock records", () => {
  before(async () => {
    await sql("SELECT 1");
  });

  after(async () => {
    setStockflowQueryForTests(undefined);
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
    assert.equal(typeof byUpc.match?.upc, "string");
    assert.equal(byUpc.match?.upc, "195133178556");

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
    assert.equal("record" in brandOnly && brandOnly.record.brand, "Sony");

    const linked = await updateSerialUnit(saved.record.id, { model: "1000031652" }, admin);
    assert.ok(!("error" in linked), "error" in linked ? linked.error : "");
    if ("error" in linked) return;
    assert.equal(linked.record.productId, "ceb-1316");
    assert.equal(linked.record.sku, "6523167");

    const kept = await updateSerialUnit(saved.record.id, { model: "", brand: "", sku: "", upc: "", costUsd: "" }, admin);
    assert.ok(!("error" in kept), "error" in kept ? kept.error : "");
    if ("error" in kept) return;
    assert.equal(kept.record.productId, null);
    assert.equal(kept.record.model, null);
    assert.equal(kept.record.brand, null);
    assert.equal(kept.record.sku, null);
    assert.equal(kept.record.upc, null);
    assert.equal(kept.record.costCents, null);

    await listAdminProducts();
    const removed = await deleteSerialUnit(saved.record.id, admin);
    assert.ok(!("error" in removed));
  });

  it("keeps a model that has no website listing, and moves to the listing when one matches", async () => {
    const saved = await receiveUnit({ serialNumber: "UNLISTED-01", model: "MH5V4LL/A", brand: "Testbrand", upc: "000000000017" }, admin);
    assert.ok("record" in saved, "error" in saved ? saved.error : "");
    const { id } = saved.record;
    assert.deepEqual([saved.record.productId, saved.record.model, saved.record.brand, saved.record.upc], [null, "MH5V4LL/A", "Testbrand", "000000000017"]);

    const grid = await listSerialGrid({ q: "mh5v4", brand: "Testbrand", sort: "model" });
    assert.equal(grid.rows[0]?.id, id);
    assert.ok(grid.views.some((view) => view.brand === "Testbrand" && view.count === 1));

    const edited = await updateSerialUnit(id, { sku: "NEW-SKU", status: "sold" }, admin);
    assert.ok("record" in edited);
    assert.deepEqual([edited.record.model, edited.record.sku, edited.record.upc], ["MH5V4LL/A", "NEW-SKU", "000000000017"]);
    const cleared = await updateSerialUnit(id, { upc: "" }, admin);
    assert.ok("record" in cleared && cleared.record.upc === null && cleared.record.model === "MH5V4LL/A");

    const linked = await updateSerialUnit(id, { model: "1000031652" }, admin);
    assert.ok("record" in linked);
    assert.deepEqual([linked.record.productId, linked.record.brand, linked.record.sku], ["ceb-1316", "Sony", "6523167"]);
    const refused = await updateSerialUnit(id, { upc: "000000000017" }, admin);
    assert.ok("record" in refused && refused.record.productId === "ceb-1316" && refused.record.upc !== "000000000017");
    const moved = await updateSerialUnit(id, { model: "OTHER-MODEL" }, admin);
    assert.ok("record" in moved);
    assert.deepEqual([moved.record.productId, moved.record.model, moved.record.brand, moved.record.sku], [null, "OTHER-MODEL", null, null]);
    await deleteSerialUnit(id, admin);
  });

  it("sends an unlisted model to StockFlow and accepts one from it", async () => {
    await sql("CREATE SCHEMA ceb_private");
    await sql("CREATE SCHEMA net");
    await sql("CREATE TABLE ceb_private.stockflow_serial_sync (id INT, endpoint TEXT, api_key TEXT, sync_secret TEXT)");
    await sql("INSERT INTO ceb_private.stockflow_serial_sync VALUES (1, 'http://test', 'key', 'secret')");
    await sql("CREATE TABLE net.sent (body JSONB)");
    await sql(`CREATE FUNCTION net.http_post(url TEXT, body JSONB, headers JSONB, timeout_milliseconds INT) RETURNS BIGINT
      LANGUAGE sql AS 'INSERT INTO net.sent VALUES (body); SELECT 1::bigint'`);
    const migration = await readFile("migrations/015_serial_unlisted_product.sql", "utf8");
    await sql(migration.slice(migration.indexOf("DO $stockflow$")));
    await sql(`CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON inventory_units
      FOR EACH ROW EXECUTE FUNCTION ceb_private.push_website_serial()`);

    await receiveUnit({ serialNumber: "SYNC-01", model: "MH5V4LL/A", brand: "Apple" }, admin);
    await receiveUnit({ serialNumber: "SYNC-02", productId: "ceb-1316" }, admin);
    const sent = await sql<{ body: Record<string, unknown> }>("SELECT body FROM net.sent");
    assert.deepEqual(sent.map(({ body }) => [body.serial_number, body.unit_model, body.unit_brand, body.product_id]), [
      ["SYNC-01", "MH5V4LL/A", "Apple", null],
      ["SYNC-02", "1000031652", "Sony", "ceb-1316"],
    ]);

    const scan = (serial: string, model: string | null) => sql(
      "SELECT public.receive_stockflow_serial('secret', $1, listing_model => $2)", [serial, model],
    );
    await scan("PHONE-01", "MH5V4LL/A");
    await scan("PHONE-02", "1000031652");
    await assert.rejects(scan("PHONE-03", null), /Enter a model/);
    await assert.rejects(scan("phone-01", "MH5V4LL/A"), /already recorded/);
    const rows = (await listSerialGrid({ q: "PHONE-", sort: "serial", dir: "asc" })).rows;
    assert.deepEqual(rows.map((row) => [row.serialNumber, row.productId, row.model]), [
      ["PHONE-01", null, "MH5V4LL/A"],
      ["PHONE-02", "ceb-1316", "1000031652"],
    ]);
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

  it("fills a model from the StockFlow catalog when the website has no listing", async () => {
    const edition = "31764d99-e1b8-5f9c-bc4c-0d3bbdd74c75";
    await sql("CREATE TABLE workspace_catalog_editions (id UUID PRIMARY KEY, published BOOLEAN NOT NULL)");
    await sql("CREATE TABLE workspace_catalog_items (edition_id UUID NOT NULL, id TEXT PRIMARY KEY, item JSONB NOT NULL)");
    await sql("CREATE TABLE workspace_catalog_costs (edition_id UUID NOT NULL, item_id TEXT NOT NULL, cost_cents INTEGER)");
    await sql("INSERT INTO workspace_catalog_editions (id, published) VALUES ($1::uuid, true)", [edition]);
    await sql(
      `INSERT INTO workspace_catalog_items (edition_id, id, item) VALUES
         ($1::uuid, 'cards-ipad', $2::jsonb),
         ($1::uuid, 'cards-neo', $3::jsonb)`,
      [
        edition,
        JSON.stringify({
          name: "Apple 13-inch iPad Air M4 Wi-Fi 256GB - Blue",
          brand: "Apple",
          category: "APPLE PRODUCT",
          model: "MH5V4LL/A",
          sku: "5498340",
          upc: "195950798968",
          quantity: 6,
        }),
        JSON.stringify({
          name: "Apple MacBook Neo 256GB - Silver",
          brand: "Apple",
          model: "MHFA4LL/A",
          sku: "6615873",
          upc: "195950850864",
          quantity: 1,
        }),
      ],
    );
    await sql("INSERT INTO workspace_catalog_costs (edition_id, item_id, cost_cents) VALUES ($1::uuid, 'cards-ipad', 89900)", [edition]);
    setStockflowQueryForTests(sql);

    const byModel = await lookupListing("MH5V4LL/A");
    assert.ok("match" in byModel && byModel.match, "error" in byModel ? byModel.error : "StockFlow model missed");
    if (!("match" in byModel) || !byModel.match) return;
    assert.equal(byModel.match.id, "cards-ipad");
    assert.equal(byModel.match.brand, "Apple");
    assert.equal(byModel.match.sku, "5498340");
    assert.equal(byModel.match.upc, "195950798968");
    assert.equal(byModel.match.costCents, 89900);

    const saved = await receiveUnit({ model: "MH5V4LL/A", serialNumber: "STOCKFLOW-IPAD-01" }, admin);
    assert.ok("record" in saved, "error" in saved ? saved.error : "");
    if (!("record" in saved)) return;
    assert.equal(saved.record.productId, null);
    assert.equal(saved.record.brand, "Apple");
    assert.equal(saved.record.sku, "5498340");
    assert.equal(saved.record.upc, "195950798968");

    const grid = await listSerialGrid({ q: "STOCKFLOW-IPAD-01" });
    assert.equal(grid.rows[0]?.sku, "5498340");

    const quantityOf = async (id: string) => {
      const rows = await sql<{ quantity: string | null }>(
        "SELECT item->>'quantity' AS quantity FROM workspace_catalog_items WHERE id = $1",
        [id],
      );
      return Number(rows[0]?.quantity);
    };

    const waiting = await receiveUnit({ model: "LATE-ADD-01", serialNumber: "STOCKFLOW-LATE-01" }, admin);
    assert.ok("record" in waiting, "error" in waiting ? waiting.error : "");
    if (!("record" in waiting)) return;
    assert.equal(waiting.record.brand, null);
    await sql(
      `INSERT INTO workspace_catalog_items (edition_id, id, item) VALUES ($1::uuid, 'cards-late', $2::jsonb)`,
      [edition, JSON.stringify({ name: "Late catalog add", brand: "Latebrand", model: "LATE-ADD-01", sku: "LATE01", upc: "195950798999", quantity: 3 })],
    );
    await sql("INSERT INTO workspace_catalog_costs (edition_id, item_id, cost_cents) VALUES ($1::uuid, 'cards-late', 12500)", [edition]);
    const late = await listSerialGrid({ q: "STOCKFLOW-LATE-01" });
    assert.equal(late.rows[0]?.brand, "Latebrand");
    assert.equal(late.rows[0]?.sku, "LATE01");
    assert.equal(late.rows[0]?.upc, "195950798999");
    assert.equal(late.rows[0]?.costCents, 12500);
    const stored = await sql<{ entered_brand: string | null; stockflow_counted_item: string | null }>(
      "SELECT entered_brand, stockflow_counted_item FROM inventory_units WHERE serial_number = $1",
      ["STOCKFLOW-LATE-01"],
    );
    assert.equal(stored[0]?.entered_brand, "Latebrand");
    assert.equal(stored[0]?.stockflow_counted_item, "cards-late");
    assert.equal(await quantityOf("cards-late"), 4);
    await listSerialGrid({ q: "STOCKFLOW-LATE-01" });
    assert.equal(await quantityOf("cards-late"), 4);
    assert.equal(await quantityOf("cards-ipad"), 7);

    const edited = await updateSerialUnit(saved.record.id, { status: "reserved", costUsd: "899.00" }, admin);
    assert.ok("record" in edited, "error" in edited ? edited.error : "");
    assert.equal(await quantityOf("cards-ipad"), 7);

    const sold = await updateUnitStatus(saved.record.id, { status: "sold" }, admin);
    assert.ok(!("error" in sold));
    assert.equal(await quantityOf("cards-ipad"), 7);

    const mapped = await lookupListing("6615873");
    assert.ok("match" in mapped && mapped.match?.id === "ceb-042");
    const linked = await receiveUnit({ sku: "6615873", serialNumber: "STOCKFLOW-NEO-01" }, admin);
    assert.ok("record" in linked, "error" in linked ? linked.error : "");
    if (!("record" in linked)) return;
    assert.equal(linked.record.productId, "ceb-042");
    assert.equal(linked.record.model, "MHFA4LL/A");
    assert.equal(await quantityOf("cards-neo"), 2);

    await sql(
      `INSERT INTO inventory_units (
         id, product_id, serial_number, status, scanner, received_at, created_at, updated_at,
         entered_model, entered_brand, entered_sku, entered_upc
       ) VALUES ($1, NULL, $2, 'available', 'legacy', $3, $3, $3, $4, $5, $6, $7)`,
      ["legacy-ipad", "STOCKFLOW-EXISTING-01", new Date().toISOString(), "MH5V4LL/A", "Apple", "5498340", "195950798968"],
    );
    const migration = await readFile("migrations/016_serial_stockflow_count.sql", "utf8");
    await sql(migration.slice(migration.indexOf("UPDATE inventory_units")));
    const existingEdit = await updateSerialUnit("legacy-ipad", { costUsd: "910.00" }, admin);
    assert.ok("record" in existingEdit, "error" in existingEdit ? existingEdit.error : "");
    assert.equal(await quantityOf("cards-ipad"), 7);

    const rematched = await updateSerialUnit(saved.record.id, { model: "MHFA4LL/A" }, admin);
    assert.ok("record" in rematched, "error" in rematched ? rematched.error : "");
    assert.equal(await quantityOf("cards-ipad"), 7);
    assert.equal(await quantityOf("cards-neo"), 2);
    const rematchedBack = await updateSerialUnit(saved.record.id, { model: "MH5V4LL/A" }, admin);
    assert.ok("record" in rematchedBack, "error" in rematchedBack ? rematchedBack.error : "");
    assert.equal(await quantityOf("cards-ipad"), 7);

    const cleared = await updateSerialUnit(saved.record.id, { model: "" }, admin);
    assert.ok("record" in cleared, "error" in cleared ? cleared.error : "");
    if (!("record" in cleared)) return;
    assert.equal(cleared.record.productId, null);
    assert.equal(cleared.record.model, null);
    assert.equal(cleared.record.brand, null);
    assert.equal(cleared.record.sku, null);
    assert.equal(cleared.record.upc, null);
    const reloaded = await listSerialGrid({ q: "STOCKFLOW-IPAD-01" });
    assert.equal(reloaded.rows[0]?.model, null);
    assert.equal(reloaded.rows[0]?.sku, null);

    const removed = await deleteSerialUnit(saved.record.id, admin);
    assert.ok(!("error" in removed));
    assert.equal(await quantityOf("cards-ipad"), 7);
    await deleteSerialUnit("legacy-ipad", admin);

    setStockflowQueryForTests(undefined);
  });

  it("falls back to website listings when the StockFlow link is missing or unusable", async () => {
    const previous = process.env.STOCKFLOW_DATABASE_URL;
    process.env.STOCKFLOW_DATABASE_URL = "not-a-postgres-url";
    setStockflowQueryForTests(undefined);
    const byModel = await lookupListing("ANV16-I31-70WA");
    assert.ok("match" in byModel && byModel.match, "error" in byModel ? byModel.error : "website model missed");
    if (!("match" in byModel) || !byModel.match) return;
    assert.equal(byModel.match.brand, "Acer");
    const byUpc = await lookupListing("195133178556");
    assert.ok("match" in byUpc && byUpc.match, "error" in byUpc ? byUpc.error : "website UPC missed");
    if (!("match" in byUpc) || !byUpc.match) return;
    assert.equal(byUpc.match.brand, "Acer");
    assert.equal(byUpc.match.upc, "195133178556");
    const leadingZero = await lookupListing("045496886707");
    assert.ok("match" in leadingZero && leadingZero.match, "error" in leadingZero ? leadingZero.error : "leading-zero website UPC missed");
    if (!("match" in leadingZero) || !leadingZero.match) return;
    assert.equal(leadingZero.match.upc, "045496886707");
    const grid = await listSerialGrid({ q: "00PS5TEST02" });
    assert.equal(grid.rows[0]?.serialNumber, "00PS5TEST02");
    if (previous === undefined) delete process.env.STOCKFLOW_DATABASE_URL;
    else process.env.STOCKFLOW_DATABASE_URL = previous;
  });

  it("fills Model #, brand, SKU, and cost from a UPC, keeps leading zeros, and counts once", async () => {
    const edition = "31764d99-e1b8-5f9c-bc4c-0d3bbdd74c75";
    await sql("CREATE TABLE IF NOT EXISTS workspace_catalog_editions (id UUID PRIMARY KEY, published BOOLEAN NOT NULL)");
    await sql("CREATE TABLE IF NOT EXISTS workspace_catalog_items (edition_id UUID NOT NULL, id TEXT PRIMARY KEY, item JSONB NOT NULL)");
    await sql("CREATE TABLE IF NOT EXISTS workspace_catalog_costs (edition_id UUID NOT NULL, item_id TEXT NOT NULL, cost_cents INTEGER)");
    await sql("INSERT INTO workspace_catalog_editions (id, published) VALUES ($1::uuid, true) ON CONFLICT (id) DO NOTHING", [edition]);
    await sql(
      `INSERT INTO workspace_catalog_items (edition_id, id, item) VALUES
         ($1::uuid, 'upc-zero', $2::jsonb),
         ($1::uuid, 'upc-twelve', $3::jsonb),
         ($1::uuid, 'upc-thirteen', $4::jsonb)
       ON CONFLICT (id) DO UPDATE SET item = EXCLUDED.item`,
      [
        edition,
        JSON.stringify({ name: "Leading zero camera", brand: "Zerobrands", model: "ZERO-MODEL-01", sku: "ZERO-SKU-01", upc: "012345678905", quantity: 2 }),
        JSON.stringify({ name: "Twelve digit speaker", brand: "Twelvebrand", model: "TWELVE-MODEL-01", sku: "TWELVE-SKU-01", upc: "123456789012", quantity: 5 }),
        JSON.stringify({ name: "Thirteen digit tablet", brand: "Thirteenbrand", model: "THIRTEEN-MODEL-01", sku: "THIRTEEN-SKU-01", upc: "0123456789012", quantity: 1 }),
      ],
    );
    await sql("DELETE FROM workspace_catalog_costs WHERE item_id IN ('upc-zero', 'upc-twelve', 'upc-thirteen', 'upc-late')");
    await sql(
      `INSERT INTO workspace_catalog_costs (edition_id, item_id, cost_cents) VALUES
         ($1::uuid, 'upc-zero', 3100),
         ($1::uuid, 'upc-twelve', 4200),
         ($1::uuid, 'upc-thirteen', 5300)`,
      [edition],
    );
    setStockflowQueryForTests(sql);

    const byZero = await lookupListing("012345678905");
    assert.ok("match" in byZero && byZero.match, "error" in byZero ? byZero.error : "leading-zero UPC missed");
    if (!("match" in byZero) || !byZero.match) return;
    assert.equal(byZero.match.model, "ZERO-MODEL-01");
    assert.equal(byZero.match.brand, "Zerobrands");
    assert.equal(byZero.match.sku, "ZERO-SKU-01");
    assert.equal(byZero.match.upc, "012345678905");
    assert.equal(byZero.match.costCents, 3100);
    const stripped = await lookupListing("12345678905");
    assert.ok("match" in stripped && stripped.match == null);

    const byTwelve = await lookupListing("123456789012");
    assert.ok("match" in byTwelve && byTwelve.match?.model === "TWELVE-MODEL-01");
    const byThirteen = await lookupListing("0123456789012");
    assert.ok("match" in byThirteen && byThirteen.match, "error" in byThirteen ? byThirteen.error : "13-digit UPC missed");
    if (!("match" in byThirteen) || !byThirteen.match) return;
    assert.equal(byThirteen.match.upc, "0123456789012");
    assert.equal(byThirteen.match.model, "THIRTEEN-MODEL-01");
    assert.equal(typeof byThirteen.match.upc, "string");

    const saved = await receiveUnit({ upc: "012345678905", serialNumber: "UPC-ZERO-01", costUsd: "31.00" }, admin);
    assert.ok("record" in saved, "error" in saved ? saved.error : "");
    if (!("record" in saved)) return;
    assert.equal(saved.record.model, "ZERO-MODEL-01");
    assert.equal(saved.record.brand, "Zerobrands");
    assert.equal(saved.record.sku, "ZERO-SKU-01");
    assert.equal(saved.record.upc, "012345678905");
    assert.equal(saved.record.costCents, 3100);

    const quantityOf = async (id: string) => {
      const rows = await sql<{ quantity: string | null }>(
        "SELECT item->>'quantity' AS quantity FROM workspace_catalog_items WHERE id = $1",
        [id],
      );
      return Number(rows[0]?.quantity);
    };
    assert.equal(await quantityOf("upc-zero"), 3);
    const edited = await updateSerialUnit(saved.record.id, { status: "reserved", costUsd: "31.00" }, admin);
    assert.ok("record" in edited, "error" in edited ? edited.error : "");
    assert.equal(await quantityOf("upc-zero"), 3);

    const thirteen = await receiveUnit({ upc: "0123456789012", serialNumber: "UPC-THIRTEEN-01" }, admin);
    assert.ok("record" in thirteen, "error" in thirteen ? thirteen.error : "");
    if (!("record" in thirteen)) return;
    assert.equal(thirteen.record.model, "THIRTEEN-MODEL-01");
    assert.equal(thirteen.record.upc, "0123456789012");
    assert.equal(await quantityOf("upc-thirteen"), 2);

    const waiting = await receiveUnit({ upc: "099999999999", serialNumber: "UPC-LATE-01" }, admin);
    assert.ok("record" in waiting, "error" in waiting ? waiting.error : "");
    if (!("record" in waiting)) return;
    assert.equal(waiting.record.brand, null);
    assert.equal(waiting.record.upc, "099999999999");
    await sql(
      `INSERT INTO workspace_catalog_items (edition_id, id, item) VALUES ($1::uuid, 'upc-late', $2::jsonb)`,
      [edition, JSON.stringify({ name: "Late UPC add", brand: "Lateupc", model: "LATE-UPC-01", sku: "LATEUPC", upc: "099999999999", quantity: 8 })],
    );
    await sql("INSERT INTO workspace_catalog_costs (edition_id, item_id, cost_cents) VALUES ($1::uuid, 'upc-late', 6400)", [edition]);
    const late = await listSerialGrid({ q: "UPC-LATE-01" });
    assert.equal(late.rows[0]?.brand, "Lateupc");
    assert.equal(late.rows[0]?.model, "LATE-UPC-01");
    assert.equal(late.rows[0]?.sku, "LATEUPC");
    assert.equal(late.rows[0]?.upc, "099999999999");
    assert.equal(late.rows[0]?.costCents, 6400);
    assert.equal(await quantityOf("upc-late"), 9);
    await listSerialGrid({ q: "UPC-LATE-01" });
    assert.equal(await quantityOf("upc-late"), 9);

    const websiteListing = await lookupListing("195133178556");
    assert.ok("match" in websiteListing && websiteListing.match, "error" in websiteListing ? websiteListing.error : "website UPC missed");
    if (!("match" in websiteListing) || !websiteListing.match) return;
    const website = await receiveUnit({ upc: "195133178556", serialNumber: "UPC-WEBSITE-01" }, admin);
    assert.ok("record" in website, "error" in website ? website.error : "");
    if (!("record" in website)) return;
    assert.equal(website.record.productId, websiteListing.match.id);
    assert.equal(website.record.brand, "Acer");
    assert.equal(website.record.model, websiteListing.match.model);
    assert.equal(website.record.upc, "195133178556");
    const clearedWebsite = await updateSerialUnit(website.record.id, { upc: "" }, admin);
    assert.ok("record" in clearedWebsite, "error" in clearedWebsite ? clearedWebsite.error : "");
    if (!("record" in clearedWebsite)) return;
    assert.equal(clearedWebsite.record.productId, null);
    assert.equal(clearedWebsite.record.model, null);
    assert.equal(clearedWebsite.record.brand, null);
    assert.equal(clearedWebsite.record.sku, null);
    assert.equal(clearedWebsite.record.upc, null);
    assert.equal(clearedWebsite.record.costCents, null);

    const clearedStockflow = await updateSerialUnit(saved.record.id, { model: "", brand: "", sku: "", upc: "", costUsd: "" }, admin);
    assert.ok("record" in clearedStockflow, "error" in clearedStockflow ? clearedStockflow.error : "");
    if (!("record" in clearedStockflow)) return;
    assert.equal(clearedStockflow.record.model, null);
    assert.equal(clearedStockflow.record.brand, null);
    assert.equal(clearedStockflow.record.sku, null);
    assert.equal(clearedStockflow.record.upc, null);
    assert.equal(await quantityOf("upc-zero"), 3);

    const removed = await deleteSerialUnit(saved.record.id, admin);
    assert.ok(!("error" in removed));
    assert.equal(await quantityOf("upc-zero"), 3);
    await deleteSerialUnit(thirteen.record.id, admin);
    await deleteSerialUnit(waiting.record.id, admin);
    await deleteSerialUnit(website.record.id, admin);
    setStockflowQueryForTests(undefined);
  });

  it("matches an 11-digit UPC, keeps leading zeros, and rematches a row that already has a model", async () => {
    const edition = "31764d99-e1b8-5f9c-bc4c-0d3bbdd74c75";
    await sql("CREATE TABLE IF NOT EXISTS workspace_catalog_editions (id UUID PRIMARY KEY, published BOOLEAN NOT NULL)");
    await sql("CREATE TABLE IF NOT EXISTS workspace_catalog_items (edition_id UUID NOT NULL, id TEXT PRIMARY KEY, item JSONB NOT NULL)");
    await sql("CREATE TABLE IF NOT EXISTS workspace_catalog_costs (edition_id UUID NOT NULL, item_id TEXT NOT NULL, cost_cents INTEGER)");
    await sql("INSERT INTO workspace_catalog_editions (id, published) VALUES ($1::uuid, true) ON CONFLICT (id) DO NOTHING", [edition]);
    await sql(
      `INSERT INTO workspace_catalog_items (edition_id, id, item) VALUES
         ($1::uuid, 'upc-eleven', $2::jsonb),
         ($1::uuid, 'upc-eleven-zero', $3::jsonb),
         ($1::uuid, 'upc-old-model', $4::jsonb)
       ON CONFLICT (id) DO UPDATE SET item = EXCLUDED.item`,
      [
        edition,
        JSON.stringify({
          name: "Apple iPad Air M4",
          brand: "Apple",
          model: "MH5V4LL/B",
          sku: "6533612",
          upc: "19595079919",
          quantity: 4,
        }),
        JSON.stringify({
          name: "Leading zero eleven",
          brand: "Zerobrands",
          model: "ELEVEN-ZERO-01",
          sku: "ELEVEN-ZERO-SKU",
          upc: "01234567890",
          quantity: 1,
        }),
        JSON.stringify({
          name: "Apple 13-inch iPad Air M4 Wi-Fi 256GB - Blue",
          brand: "Apple",
          model: "MH5V4LL/A",
          sku: "5498340",
          upc: "195950798968",
          quantity: 6,
        }),
      ],
    );
    await sql("DELETE FROM workspace_catalog_costs WHERE item_id IN ('upc-eleven', 'upc-eleven-zero', 'upc-old-model')");
    await sql(
      `INSERT INTO workspace_catalog_costs (edition_id, item_id, cost_cents) VALUES
         ($1::uuid, 'upc-eleven', 74900),
         ($1::uuid, 'upc-eleven-zero', 1800),
         ($1::uuid, 'upc-old-model', 89900)`,
      [edition],
    );
    setStockflowQueryForTests(sql);

    const byEleven = await lookupListing("19595079919");
    assert.ok("match" in byEleven && byEleven.match, "error" in byEleven ? byEleven.error : "11-digit UPC missed");
    if (!("match" in byEleven) || !byEleven.match) return;
    assert.equal(byEleven.match.model, "MH5V4LL/B");
    assert.equal(byEleven.match.sku, "6533612");
    assert.equal(byEleven.match.upc, "19595079919");
    assert.equal(byEleven.match.brand, "Apple");
    assert.equal(byEleven.match.costCents, 74900);
    const padded = await lookupListing("019595079919");
    assert.ok("match" in padded && padded.match == null);

    const byZero = await lookupListing("01234567890");
    assert.ok("match" in byZero && byZero.match, "error" in byZero ? byZero.error : "leading-zero 11-digit UPC missed");
    if (!("match" in byZero) || !byZero.match) return;
    assert.equal(byZero.match.upc, "01234567890");
    assert.equal(typeof byZero.match.upc, "string");
    const stripped = await lookupListing("1234567890");
    assert.ok("match" in stripped && stripped.match == null);

    const saved = await receiveUnit({ upc: "19595079919", serialNumber: "UPC-ELEVEN-01" }, admin);
    assert.ok("record" in saved, "error" in saved ? saved.error : "");
    if (!("record" in saved)) return;
    assert.equal(saved.record.model, "MH5V4LL/B");
    assert.equal(saved.record.sku, "6533612");
    assert.equal(saved.record.upc, "19595079919");
    assert.equal(saved.record.brand, "Apple");

    const zeroSaved = await receiveUnit({ upc: "01234567890", serialNumber: "UPC-ELEVEN-ZERO-01" }, admin);
    assert.ok("record" in zeroSaved, "error" in zeroSaved ? zeroSaved.error : "");
    if (!("record" in zeroSaved)) return;
    assert.equal(zeroSaved.record.upc, "01234567890");
    assert.equal(zeroSaved.record.model, "ELEVEN-ZERO-01");

    const existing = await receiveUnit({ model: "MH5V4LL/A", serialNumber: "UPC-ELEVEN-REMATCH-01" }, admin);
    assert.ok("record" in existing, "error" in existing ? existing.error : "");
    if (!("record" in existing)) return;
    assert.equal(existing.record.model, "MH5V4LL/A");
    assert.equal(existing.record.upc, "195950798968");
    const rematched = await updateSerialUnit(existing.record.id, { upc: "19595079919", model: "MH5V4LL/A" }, admin);
    assert.ok("record" in rematched, "error" in rematched ? rematched.error : "");
    if (!("record" in rematched)) return;
    assert.equal(rematched.record.model, "MH5V4LL/B");
    assert.equal(rematched.record.sku, "6533612");
    assert.equal(rematched.record.upc, "19595079919");
    assert.equal(rematched.record.brand, "Apple");

    const websiteBefore = await sql<{ upc: string | null; model: string | null; sku: string | null }>(
      "SELECT upc, model, sku FROM products WHERE id = $1",
      ["ceb-1316"],
    );
    await sql("UPDATE products SET upc = $2 WHERE id = $1", ["ceb-1316", "12345678901"]);
    const website = await lookupListing("12345678901");
    assert.ok("match" in website && website.match, "error" in website ? website.error : "website 11-digit UPC missed");
    if (!("match" in website) || !website.match) return;
    assert.equal(website.match.id, "ceb-1316");
    assert.equal(website.match.upc, "12345678901");
    const websiteSaved = await receiveUnit({ upc: "12345678901", serialNumber: "UPC-ELEVEN-WEB-01" }, admin);
    assert.ok("record" in websiteSaved, "error" in websiteSaved ? websiteSaved.error : "");
    if (!("record" in websiteSaved)) return;
    assert.equal(websiteSaved.record.productId, "ceb-1316");
    assert.equal(websiteSaved.record.upc, "12345678901");
    await sql("UPDATE products SET upc = $2 WHERE id = $1", ["ceb-1316", websiteBefore[0]?.upc ?? null]);

    await deleteSerialUnit(saved.record.id, admin);
    await deleteSerialUnit(zeroSaved.record.id, admin);
    await deleteSerialUnit(existing.record.id, admin);
    await deleteSerialUnit(websiteSaved.record.id, admin);
    setStockflowQueryForTests(undefined);
  });

  it("saves a new serial and fills brand, SKU, and UPC when the model matches", async () => {
    const saved = await receiveUnit({ model: "1000031652", serialNumber: "NEW-SERIAL-01" }, admin);
    assert.ok("record" in saved, "error" in saved ? saved.error : "");
    if (!("record" in saved)) return;
    assert.equal(saved.record.serialNumber, "NEW-SERIAL-01");
    assert.equal(saved.record.productId, "ceb-1316");
    assert.equal(saved.record.brand, "Sony");
    assert.equal(saved.record.sku, "6523167");
    await deleteSerialUnit(saved.record.id, admin);
  });

  it("lists each user's serials and names who scanned a duplicate", async () => {
    const other = { id: "other-test", email: "maria@cebwholesale.test" };
    const saved = await receiveUnit({ serialNumber: "USERVIEW-01" }, other);
    assert.ok(!("error" in saved));
    if ("error" in saved) return;
    const grid = await listSerialGrid({ scanner: "maria" });
    assert.deepEqual(grid.rows.map((row) => row.serialNumber), ["USERVIEW-01"]);
    assert.ok(grid.users.some((user) => user.scanner === "maria" && user.count === 1));
    const duplicate = await receiveUnit({ serialNumber: "userview-01" }, admin);
    assert.ok("error" in duplicate);
    if (!("error" in duplicate)) return;
    assert.equal((await withDuplicateOwner(duplicate, "userview-01")).duplicate?.scanner, "maria");
    await deleteSerialUnit(saved.record.id, admin);
  });

  it("lists every serial in one grid and keeps entry order until Date/scan sorting is chosen", async () => {
    const inserted: string[] = [];
    try {
      for (let index = 1; index <= 112; index += 1) {
        const id = `grid-row-${String(index).padStart(3, "0")}`;
        const serial = `GRIDROW-${String(index).padStart(3, "0")}`;
        const created = new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();
        const received = new Date(Date.UTC(2026, 5, 1, 0, 0, 113 - index)).toISOString();
        await sql(
          `INSERT INTO inventory_units (id, product_id, serial_number, status, received_at, created_at, updated_at, scanner)
           VALUES ($1, NULL, $2, 'available', $3, $4, $4, 'grid-test')`,
          [id, serial, received, created],
        );
        inserted.push(id);
      }
      const entry = await listSerialGrid({ q: "GRIDROW-" });
      assert.equal(entry.total, 112);
      assert.equal(entry.rows.length, 112);
      assert.equal(entry.rows[0]?.serialNumber, "GRIDROW-001");
      assert.equal(entry.rows[99]?.serialNumber, "GRIDROW-100");
      assert.equal(entry.rows[100]?.serialNumber, "GRIDROW-101");
      assert.equal(entry.rows[111]?.serialNumber, "GRIDROW-112");

      const newest = await listSerialGrid({ q: "GRIDROW-", sort: "date", dir: "desc" });
      assert.equal(newest.rows.length, 112);
      assert.equal(newest.rows[0]?.serialNumber, "GRIDROW-001");
      assert.equal(newest.rows[111]?.serialNumber, "GRIDROW-112");

      const oldest = await listSerialGrid({ q: "GRIDROW-", sort: "date", dir: "asc" });
      assert.equal(oldest.rows[0]?.serialNumber, "GRIDROW-112");
      assert.equal(oldest.rows[111]?.serialNumber, "GRIDROW-001");
    } finally {
      for (const id of inserted) await sql("DELETE FROM inventory_units WHERE id = $1", [id]);
    }
  });
});
