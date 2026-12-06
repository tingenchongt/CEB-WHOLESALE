import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { products } from "../data/site.ts";
import {
  PAGE_SIZE,
  buildCatalog,
  inquiryMessage,
  isVerifiedUpc,
  matchExistingSlug,
  publicCards,
  selectProducts,
  type StockRow,
} from "./stock-catalog.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rows = JSON.parse(fs.readFileSync(path.join(root, "data/inventory/stock-products.json"), "utf8")) as StockRow[];
const report = JSON.parse(fs.readFileSync(path.join(root, "data/inventory/stock-reconciliation.json"), "utf8")) as {
  matchedRows: number;
  stockRows: number;
};

describe("stock catalog", () => {
  it("keeps all 105 source rows and 104 public identities", () => {
    assert.equal(rows.length, 105);
    assert.equal(report.matchedRows, 105);
    assert.equal(report.stockRows, 105);
    assert.equal(new Set(rows.map((row) => row.id)).size, 105);
    const catalog = buildCatalog(rows);
    assert.equal(catalog.length, 104);
    assert.equal(publicCards(rows).length, 104);
    for (const row of rows) {
      assert.equal(typeof row.upc === "string" || row.upc === null, true);
      assert.equal(fs.existsSync(path.join(root, "public/images/stock", row.image.replace(/^assets\//, ""))), true);
    }
  });

  it("does not sum the duplicate MacBook or choose one price", () => {
    const dup = buildCatalog(rows).find((row) => row.upc === "195951080291");
    assert.ok(dup);
    assert.equal(dup.stock, null);
    assert.equal(dup.priceUSD, null);
    assert.equal(dup.needsStockConfirmation, true);
    assert.deepEqual(dup.sourceRows.map((row) => row.stock), [4, 5]);
    assert.deepEqual(dup.sourceRows.map((row) => row.priceUSD), [1750, 1779]);
    const card = publicCards(rows).find((row) => row.id === "ceb-044");
    assert.ok(card);
    assert.equal(card.stock, null);
    assert.equal(card.priceUSD, null);
    assert.equal(card.upc, "195951080291");
    assert.match(inquiryMessage(card), /Contact for pricing and availability/);
    assert.doesNotMatch(inquiryMessage(card), /1,750|1,779|1750|1779|Listed stock|Confirm available quantity/);
    assert.equal("reviewFlags" in card, false);
  });

  it("preserves full quantities, leading-zero UPCs, and hides invalid identifiers", () => {
    assert.equal(rows.find((row) => row.upc === "840414613300")?.stock, 1988);
    assert.equal(rows.find((row) => row.upc === "840414612631")?.stock, 7485);
    assert.equal(rows.some((row) => row.upc === "045496886707"), true);
    const invalid = publicCards(rows).find((row) => row.id === "ceb-054");
    const unlabeled = publicCards(rows).find((row) => row.id === "ceb-053");
    const unlabeledModel = publicCards(rows).find((row) => row.id === "ceb-057");
    assert.ok(invalid && unlabeled && unlabeledModel);
    assert.equal(invalid.upc, null);
    assert.equal(isVerifiedUpc(rows.find((row) => row.id === "ceb-054")?.upc), false);
    assert.equal(unlabeled.upc, null);
    assert.match(unlabeled.search, /195951374055/);
    assert.equal(unlabeledModel.model, null);
    assert.match(unlabeledModel.name, /MJEP4LS\/A/);
    assert.equal(inquiryMessage(invalid).includes("UPC:"), false);
    assert.doesNotMatch(inquiryMessage(invalid), /304|Listed stock/);
  });

  it("searches, filters, sorts, and pages without dropping a product", () => {
    const catalog = buildCatalog(rows);
    assert.equal(selectProducts(catalog, { query: "195133178556" }).length, 1);
    assert.equal(selectProducts(catalog, { query: "ANV16-I31-70WA" })[0]?.stock, 25);
    assert.equal(selectProducts(catalog, { query: "impossible-no-item-zzzz" }).length, 0);
    assert.equal(selectProducts(catalog, { brand: "Apple" }).every((row) => row.brand === "Apple"), true);
    assert.equal(selectProducts(catalog, { category: "Laptops" }).every((row) => row.category === "Laptops"), true);
    assert.equal(selectProducts(catalog, { query: "MacBook Air 13-inch M5 - Sky Blue" }).length, 2);
    assert.equal(selectProducts(catalog, { query: "Echo Dot (5th Gen)" }).length, 3);
    for (const sort of ["price-asc", "price-desc"] as const) {
      const sorted = selectProducts(catalog, { sort });
      assert.equal(sorted.at(-1)?.priceUSD, null);
      const priced = sorted.filter((row) => row.priceUSD !== null);
      for (let index = 1; index < priced.length; index += 1) {
        const previous = priced[index - 1]?.priceUSD ?? 0;
        const current = priced[index]?.priceUSD ?? 0;
        assert.equal(sort === "price-asc" ? current >= previous : current <= previous, true);
      }
    }
    const seen = new Set<string>();
    for (let index = 0; index < catalog.length; index += PAGE_SIZE) {
      for (const row of catalog.slice(index, index + PAGE_SIZE)) seen.add(row.id);
    }
    assert.equal(seen.size, 104);
  });

  it("does not merge snapshot rows into generic existing products", () => {
    const matches = rows
      .map((row) => matchExistingSlug(row, products))
      .filter((slug): slug is string => Boolean(slug));
    assert.deepEqual(matches, []);
    assert.equal(products.length >= 10, true);
    const forced = matchExistingSlug(
      { ...rows[0], upc: "195133178556" },
      [{ slug: "acer-anv", model: "something-else", upc: "195133178556" }],
    );
    assert.equal(forced, "acer-anv");
    const generic = matchExistingSlug(
      { ...rows[0], upc: null, model: "ANV16-I31-70WA" },
      [{ slug: "laptops", model: "Multiple configurations" }],
    );
    assert.equal(generic, null);
  });
});
