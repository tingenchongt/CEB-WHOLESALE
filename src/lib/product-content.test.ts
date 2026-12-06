import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import records from "../../data/enrichment/best-buy.json" with { type: "json" };

const directory = await mkdtemp(path.join(tmpdir(), "ceb-content-"));
process.env.PGLITE_DIR = directory;
process.env.DATABASE_URL = "";
process.env.ADMIN_EMAIL = "admin@cebwholesale.test";
process.env.ADMIN_PASSWORD = `test-${randomBytes(18).toString("base64url")}`;

const { sql } = await import("./db.ts");
const { customerDetail, getPublicProduct, importEnrichment, saveAdminContent } = await import("./product-content.ts");

const verified = records[0];

describe("product content", () => {
  before(async () => {
    await sql("SELECT 1");
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("hides unpublished specifications and never includes a price or stock field", () => {
    const detail = customerDetail({
      id: "ceb-001",
      name: "Acer Laptop",
      brand: "Acer",
      category: "Laptops",
      model: "ANV16-I31-70WA",
      sku: "6675842",
      upc: "195133178556",
      item: null,
      image: "/images/stock/product-001.jpg",
    }, {
      description: verified.description ?? null,
      specs: JSON.stringify(verified.specs ?? []),
      gallery: "[]",
      included_items: "[]",
      source_url: verified.sourceUrl ?? null,
      source_sku: verified.sourceSku ?? null,
      source_model: verified.sourceModel ?? null,
      source_upc: verified.sourceUpc ?? null,
      match_status: "verified",
      verified_at: "2026-12-06",
      publish_status: "draft",
      updated_at: "2026-12-06",
    });
    assert.equal(detail.specs.length, 0);
    assert.equal(detail.model, "ANV16-I31-70WA");
    const keys = Object.keys(detail);
    assert.equal(keys.includes("price"), false);
    assert.equal(keys.includes("stock"), false);
    assert.equal(JSON.stringify(detail).includes("1050"), false);
  });

  it("refuses a verified match that does not share this product's identifiers", async () => {
    const rejected = await importEnrichment([{ ...verified, productId: "ceb-003", sourceSku: "6675842", sourceModel: "ANV16-I31-70WA" }]);
    assert.equal(rejected.errors[0]?.productId, "ceb-003");
  });

  it("stores one verified draft without duplicating the product, and publishes only after review", async () => {
    const before = Number((await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM products"))[0]?.count);
    const first = await importEnrichment([verified]);
    const second = await importEnrichment([verified]);
    assert.ok(first.applied.includes("ceb-001"));
    assert.ok(second.unchanged.includes("ceb-001"));
    const after = Number((await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM products"))[0]?.count);
    assert.equal(after, before);
    const hidden = await getPublicProduct("ceb-001");
    assert.equal(hidden?.specs.length, 0);
    assert.equal(hidden?.sku, "6675842");
    const published = await saveAdminContent("ceb-001", { publishStatus: "published" });
    assert.equal("error" in published, false);
    const visible = await getPublicProduct("ceb-001");
    assert.equal(visible?.specs.some((spec) => spec.label === "Processor" && spec.value === "Intel Core 7 240H"), true);
    assert.equal(JSON.stringify(visible).includes("1099"), false);
  });

  it("keeps mixed-model listings from receiving one configuration", async () => {
    const mixed = await getPublicProduct("ceb-009");
    assert.equal(mixed?.mixed, true);
    assert.equal(mixed?.specs.length, 0);
    assert.match(mixed?.description ?? "", /more than one model/);
    const other = await getPublicProduct("ceb-002");
    assert.notEqual(other?.id, mixed?.id);
    assert.equal(other?.name, "Acer Laptop");
    assert.notEqual(other?.model, "ANV16-I31-70WA");
  });
});
