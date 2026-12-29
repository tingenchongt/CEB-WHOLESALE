import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const directory = await mkdtemp(path.join(tmpdir(), "ceb-admin-"));
const password = `test-${randomBytes(18).toString("base64url")}`;
process.env.PGLITE_DIR = directory;
process.env.DATABASE_URL = "";
process.env.ADMIN_EMAIL = "admin@cebwholesale.test";
process.env.ADMIN_PASSWORD = password;

const { sql } = await import("./db.ts");
const { loadInventorySnapshot, activeHighlightExpiries, listNewestFirst } = await import("./inventory-snapshot.ts");
const { listPublicProducts, listAdminProducts, updateProduct, publicProductKeys, dashboardSummary } = await import("./inventory.ts");
const { authenticate, changeAdminPassword, inviteAdmin, listAdminAccounts, registerInvitedAdmin, updateAdminProfile } = await import("./auth.ts");
const { listSerialGrid } = await import("./stock-records.ts");

describe("admin inventory", () => {
  before(async () => {
    await sql("SELECT 1");
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("keeps every source row and one product per identity, with the duplicate unconfirmed", async () => {
    const sources = await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM source_rows");
    const products = await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM products");
    assert.ok(Number(sources[0]?.count) >= 658);
    assert.ok(Number(products[0]?.count) >= 653);
    const linked = await sql<{ count: number | string }>(
      "SELECT COUNT(*) AS count FROM product_sources WHERE product_id = $1",
      ["ceb-044"],
    );
    assert.equal(Number(linked[0]?.count), 2);
    const admin = await listAdminProducts();
    const duplicate = admin.find((product) => product.upc === "195951080291");
    assert.ok(duplicate);
    assert.equal(duplicate.needsConfirmation, true);
    assert.equal(duplicate.priceUsd, null);
    assert.equal(duplicate.stockQty, null);
    assert.deepEqual(duplicate.sources.map((source) => source.stock), [2, 2]);
    assert.deepEqual(duplicate.sources.map((source) => source.priceUsd), ["1750.00", "1779.00"]);
  });

  it("does not put prices or quantities in the public catalog", async () => {
    const products = await listPublicProducts();
    assert.deepEqual(new Set(products.map((product) => product.id)), new Set((await loadInventorySnapshot()).ids));
    for (const product of products) {
      assert.deepEqual(Object.keys(product).sort(), [...publicProductKeys()].sort());
      assert.equal("priceUsd" in product, false);
      assert.equal("stockQty" in product, false);
      assert.equal("sources" in product, false);
    }
    const flags = await sql<{ review_flags: string }>("SELECT review_flags FROM source_rows WHERE id = $1", ["ceb-054"]);
    assert.match(flags[0]?.review_flags ?? "", /11/);
  });

  it("rejects bad prices, keeps leading zeros, and audits a confirmed stock change", async () => {
    const admin = { id: "admin-test", email: "admin@cebwholesale.test" };
    const invalid = await updateProduct("ceb-001", {
      name: "Acer Laptop",
      brand: "Acer",
      category: "Laptops",
      model: "ANV16-I31-70WA",
      sku: "06675842",
      upc: "045496886707",
      image: "/images/stock/product-001.jpg",
      priceUsd: "-1",
      stockQty: "25",
      visibility: "visible",
    }, admin);
    assert.equal("error" in invalid, true);
    const saved = await updateProduct("ceb-001", {
      name: "Acer Laptop",
      brand: "Acer",
      category: "Laptops",
      model: "ANV16-I31-70WA",
      sku: "06675842",
      upc: "045496886707",
      image: "/images/stock/product-001.jpg",
      priceUsd: "1050.00",
      stockQty: "25",
      visibility: "archived",
    }, admin);
    assert.equal("product" in saved, true);
    if (!("product" in saved)) return;
    assert.equal(saved.product.sku, "06675842");
    assert.equal(saved.product.upc, "045496886707");
    assert.equal(saved.product.visibility, "archived");
    assert.equal(saved.product.needsConfirmation, false);
    assert.equal(saved.product.audit.some((entry) => entry.field === "stock" && entry.newValue === "25"), true);
    const restored = await updateProduct("ceb-001", {
      name: "Acer Laptop",
      brand: "Acer",
      category: "Laptops",
      model: "ANV16-I31-70WA",
      sku: "6675842",
      upc: "195133178556",
      image: "/images/stock/product-001.jpg",
      priceUsd: "",
      stockQty: "",
      visibility: "visible",
    }, admin);
    assert.equal("product" in restored && restored.product.needsConfirmation, true);
  });

  it("rejects unknown users and accepts the provisioned admin", async () => {
    const missing = await authenticate("nobody@cebwholesale.test", password, "127.0.0.1");
    assert.equal(missing.status, "invalid");
    const ok = await authenticate("admin@cebwholesale.test", password, "127.0.0.1");
    assert.equal(ok.status, "ok");
  });

  it("lets an invited email set a password once and keeps existing passwords hashed", async () => {
    const invited = await inviteAdmin("maria@cebwholesale.test");
    assert.equal("email" in invited && invited.email, "maria@cebwholesale.test");
    const pending = await authenticate("maria@cebwholesale.test", "anything-at-all", "127.0.0.1");
    assert.equal(pending.status, "register");
    const short = await registerInvitedAdmin("maria@cebwholesale.test", "short", "127.0.0.1");
    assert.equal(short.status, "invalid");
    const created = await registerInvitedAdmin(
      "maria@cebwholesale.test",
      "maria-password-1",
      "127.0.0.1",
      { ip: "127.0.0.1", userAgent: "Mozilla/5.0", device: "Chrome on macOS", location: "Local network" },
    );
    assert.equal(created.status, "ok");
    const stored = await sql<{ password_hash: string; password_ready: number | string }>(
      "SELECT password_hash, password_ready FROM admins WHERE email = $1",
      ["maria@cebwholesale.test"],
    );
    assert.match(stored[0]?.password_hash ?? "", /^scrypt\$/);
    assert.equal(Number(stored[0]?.password_ready), 1);
    const overwrite = await registerInvitedAdmin("maria@cebwholesale.test", "another-password", "127.0.0.1");
    assert.equal(overwrite.status, "invalid");
    const still = await authenticate("maria@cebwholesale.test", "maria-password-1", "203.0.113.8", {
      ip: "203.0.113.8",
      userAgent: "Mozilla/5.0",
      device: "Firefox on Windows",
      location: "Queens, NY, US",
    });
    assert.equal(still.status, "ok");
    const stranger = await registerInvitedAdmin("nobody@cebwholesale.test", "nobody-password", "127.0.0.1");
    assert.equal(stranger.status, "invalid");
    const accounts = await listAdminAccounts();
    const maria = accounts.find((row) => row.email === "maria@cebwholesale.test");
    assert.equal(maria?.status, "active");
    assert.equal(maria?.lastLogin?.device, "Firefox on Windows");
    assert.equal(maria?.lastLogin?.location, "Queens, NY, US");
    const grid = await listSerialGrid({});
    assert.ok(grid.users.some((user) => user.scanner === "maria"));
    const original = await sql<{ password_hash: string }>("SELECT password_hash FROM admins WHERE email = $1", ["admin@cebwholesale.test"]);
    assert.match(original[0]?.password_hash ?? "", /^scrypt\$/);
  });

  it("counts confirmed stock separately and refuses role changes", async () => {
    const before = await dashboardSummary();
    assert.ok(before.totalProducts >= 653);
    assert.equal(before.confirmedUnits, 0);
    assert.equal(before.needsConfirmation, before.totalProducts);
    const staff = await sql<{ id: string }>("SELECT id FROM admins LIMIT 1");
    const id = staff[0]?.id ?? "";
    const blocked = await updateAdminProfile(id, { name: "CEB Admin", role: "owner" });
    assert.equal("status" in blocked && blocked.status, 403);
    const saved = await updateAdminProfile(id, { name: "CEB Admin", email: "admin@cebwholesale.test" });
    assert.equal("name" in saved && saved.name, "CEB Admin");
    assert.equal("role" in saved && saved.role, "admin");
    const wrong = await changeAdminPassword(id, "not-the-password", `${password}-next-value`);
    assert.equal("status" in wrong && wrong.status, 403);
    const changed = await changeAdminPassword(id, password, `${password}-next-value`);
    assert.equal("ok" in changed, true);
  });

  it("highlights a product until exactly fourteen days after first publication", async () => {
    const raw = await import("../../data/catalog/first-published.json", { with: { type: "json" } });
    const [id, published] = Object.entries(raw.default)[0]!;
    const start = Date.parse(published);
    const end = start + 14 * 24 * 60 * 60 * 1000;
    assert.equal((await activeHighlightExpiries(start - 1)).has(id), false);
    assert.equal((await activeHighlightExpiries(end - 1)).has(id), true);
    assert.equal((await activeHighlightExpiries(end)).has(id), false);
  });

  it("prioritizes the most recently published batch while its highlight is active", async () => {
    const { default: dates } = await import("../../data/catalog/first-published.json", { with: { type: "json" } });
    const entries = Object.entries(dates);
    const newest = Math.max(...entries.map(([, date]) => Date.parse(date)));
    const batch = entries.filter(([, date]) => Date.parse(date) === newest).map(([id]) => ({ id }));
    const products = [{ id: "older" }, ...entries.map(([id]) => ({ id })).reverse()];
    assert.deepEqual((await listNewestFirst(products, newest)).slice(0, batch.length), batch);
    assert.deepEqual(await listNewestFirst(products, newest + 14 * 24 * 60 * 60 * 1000), products);
  });
});
