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

  it("publishes a reviewed Best Buy match without duplicating the product", async () => {
    const before = Number((await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM products"))[0]?.count);
    const first = await importEnrichment([verified], sql, true);
    const second = await importEnrichment([verified], sql, true);
    assert.ok(first.applied.includes("ceb-001") || first.unchanged.includes("ceb-001"));
    assert.ok(second.unchanged.includes("ceb-001"));
    const after = Number((await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM products"))[0]?.count);
    assert.equal(after, before);
    await sql("UPDATE products SET visibility = 'archived' WHERE id = $1", ["ceb-001"]);
    const visible = await getPublicProduct("ceb-001");
    assert.equal(visible, null);
    const stored = await sql<{ specs: string; publish_status: string }>(
      "SELECT specs, publish_status FROM product_content WHERE product_id = $1",
      ["ceb-001"],
    );
    assert.equal(stored[0]?.publish_status, "published");
    assert.match(stored[0]?.specs ?? "", /processor/i);
    assert.equal((stored[0]?.specs ?? "").includes("1099"), false);
    await sql("UPDATE products SET visibility = 'visible' WHERE id = $1", ["ceb-001"]);
    assert.equal((await getPublicProduct("ceb-001"))?.bestBuySku, verified.sourceSku);
  });

  it("checks every stored match with a few queries, and writes only what changed", async () => {
    const texts: string[] = [];
    const counted: typeof sql = (text, params) => {
      texts.push(text);
      return sql(text, params);
    };
    await importEnrichment(records as Parameters<typeof importEnrichment>[0], counted, true);
    texts.length = 0;
    const repeat = await importEnrichment(records as Parameters<typeof importEnrichment>[0], counted, true);
    assert.equal(repeat.applied.length, 0);
    assert.equal(texts.length, 2);

    await sql("UPDATE product_content SET description = 'Changed' WHERE product_id = $1", ["ceb-001"]);
    texts.length = 0;
    const repaired = await importEnrichment(records as Parameters<typeof importEnrichment>[0], counted, true);
    assert.deepEqual(repaired.applied, ["ceb-001"]);
    assert.equal(texts.length, 3);
  });

  it("keeps an archived configuration ready for publication when it returns to stock", async () => {
    const id = "ceb-1312";
    assert.equal(await getPublicProduct(id), null);
    const archived = await sql<{ features: string; gallery: string; source_url: string }>(
      "SELECT features, gallery, source_url FROM product_content WHERE product_id = $1", [id],
    );
    assert.match(archived[0]?.features ?? "", /RTX 5060/);
    assert.equal(JSON.parse(archived[0]?.gallery ?? "[]").length, 8);
    await sql("UPDATE products SET visibility = 'visible' WHERE id = $1", [id]);
    try {
      const product = await getPublicProduct(id);
      assert.equal(product?.bestBuySku, "12699015");
      assert.equal(product?.bestBuyUrl, archived[0]?.source_url);
      assert.match(product?.features?.[1]?.value ?? "", /RTX 5060/);
      await saveAdminContent(id, { description: product?.description, publishStatus: "published" });
      assert.equal((await getPublicProduct(id))?.images.length, 8);
    } finally {
      await sql("UPDATE products SET visibility = 'archived' WHERE id = $1", [id]);
    }
  });

  it("does not publish one configuration for a mixed-model name", () => {
    const mixed = customerDetail({
      id: "mixed-lot",
      name: "Amazon Echo Dot 5 - Mixed Models",
      brand: "Amazon",
      category: "Smart Home & Streaming",
      model: "B09B8V1LZ3",
      sku: "6522258",
      upc: "840080503653",
      item: null,
      image: "/images/stock/catalog-mark.webp",
    }, {
      description: "One specific Echo Dot configuration.",
      specs: JSON.stringify([{ label: "Color", value: "Charcoal" }]),
      gallery: "[]",
      included_items: "[]",
      source_url: "https://www.bestbuy.com/product/example/1",
      source_sku: "6522258",
      source_model: "B09B8V1LZ3",
      source_upc: "840080503653",
      match_status: "verified",
      verified_at: "2026-12-10",
      publish_status: "published",
      updated_at: "2026-12-10",
    });
    assert.equal(mixed.mixed, true);
    assert.equal(mixed.specs.length, 0);
    assert.match(mixed.description, /more than one model/);
  });
});
