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
  publicImage,
  selectProducts,
  type StockRow,
} from "./stock-catalog.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const archive = JSON.parse(fs.readFileSync(path.join(root, "data/inventory/stock-products.json"), "utf8")) as StockRow[];
const rows = archive.filter((row) => row.snapshotDate === "2026-12-10");

describe("stock catalog", () => {
  it("keeps every December 10 source row and a public card for each identity", () => {
    assert.equal(rows.length, 658);
    assert.equal(rows.some((row) => /mixed models/i.test(row.name)), false);
    assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
    const catalog = buildCatalog(rows);
    assert.equal(catalog.length, 653);
    assert.equal(publicCards(rows).length, catalog.length);
    for (const row of rows) {
      assert.equal(typeof row.upc === "string" || row.upc === null, true);
      assert.equal(fs.existsSync(path.join(root, "public", publicImage(row.image))), true);
    }
  });

  it("does not sum the duplicate MacBook or choose one price", () => {
    const dup = buildCatalog(rows).find((row) => row.upc === "195951080291");
    assert.ok(dup);
    assert.equal(dup.stock, null);
    assert.equal(dup.priceUSD, null);
    assert.equal(dup.needsStockConfirmation, true);
    assert.deepEqual(dup.sourceRows.map((row) => row.stock), [2, 2]);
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
    assert.equal(rows.find((row) => row.upc === "840414613300")?.stock, 1411);
    assert.equal(rows.some((row) => row.upc === "045496886707"), true);
    const corrected = rows.find((row) => row.id === "ceb-054");
    assert.ok(corrected);
    assert.equal(corrected.upc, "195951374031");
    const invalidSource = { ...corrected, upc: "19595137403" };
    const [invalid] = publicCards([invalidSource]);
    assert.ok(invalid);
    assert.equal(invalid.upc, null);
    assert.equal(isVerifiedUpc(invalidSource.upc), false);
    assert.equal(inquiryMessage(invalid).split("\n").some((line) => line.startsWith("UPC:")), false);
    assert.doesNotMatch(inquiryMessage(invalid), /Listed stock/);
  });

  it("searches, filters, sorts, and pages without dropping a product", () => {
    const catalog = buildCatalog(rows);
    assert.equal(selectProducts(catalog, { query: "195133178556" }).length, 1);
    assert.equal(selectProducts(catalog, { query: "ANV16-I31-70WA" })[0]?.stock, 0);
    assert.equal(selectProducts(catalog, { query: "impossible-no-item-zzzz" }).length, 0);
    assert.equal(selectProducts(catalog, { brand: "Apple" }).every((row) => row.brand === "Apple"), true);
    assert.equal(selectProducts(catalog, { category: "Laptops" }).every((row) => row.category === "Laptops"), true);
    assert.equal(selectProducts(catalog, { query: "MacBook Air 13-inch M5 - Sky Blue" }).length, 2);
    assert.equal(selectProducts(catalog, { query: "Echo Dot (5th Gen)" }).length >= 3, true);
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
    assert.equal(seen.size, catalog.length);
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
