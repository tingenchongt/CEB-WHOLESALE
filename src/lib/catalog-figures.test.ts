import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { catalogProofFromProducts, type FigureProduct } from "./catalog-figures.ts";
import { buildCatalog } from "./stock-catalog.ts";
import { formatProof, parseProofPayload, proofChanged } from "./proof-format.ts";
import type { StockRow } from "./stock-catalog.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const archive = JSON.parse(fs.readFileSync(path.join(root, "data/inventory/stock-products.json"), "utf8")) as StockRow[];
const rows = archive.filter((row) => row.snapshotDate === "2026-12-10");

function fromStock(row: StockRow, visibility = "visible"): FigureProduct {
  return {
    id: row.id,
    brand: row.brand,
    category: row.category,
    upc: row.upc,
    sourceTitle: row.sourceTitle,
    visibility,
  };
}

describe("catalog proof", () => {
  it("counts distinct published products and ignores the duplicate inventory row", () => {
    const proof = catalogProofFromProducts(rows.map((row) => fromStock(row)));
    assert.equal(rows.length, 658);
    assert.equal(proof.products, buildCatalog(rows).length);
    assert.equal(proof.products, 653);
    assert.deepEqual(Object.keys(proof).sort(), ["brands", "categories", "products"]);
    assert.equal(JSON.stringify(proof).includes("price"), false);
    assert.equal(JSON.stringify(proof).includes("stock"), false);
  });

  it("drops archived products and does not double-count a brand or category", () => {
    const proof = catalogProofFromProducts([
      { id: "a", brand: "Apple", category: "Laptops", upc: "123456789012", sourceTitle: "Mac", visibility: "visible" },
      { id: "a-copy", brand: "Apple", category: "Laptops", upc: "123456789012", sourceTitle: "Mac duplicate", visibility: "visible" },
      { id: "hidden", brand: "Secret", category: "Private", sourceTitle: "Secret item", visibility: "archived" },
      { id: "hp-lower", brand: "hp", category: "Audio", sourceTitle: "HP speaker", visibility: "visible" },
      { id: "hp-upper", brand: "HP", category: "audio", sourceTitle: "Another HP speaker", visibility: "visible" },
      { id: "blank", brand: "  ", category: "", sourceTitle: "Unlabeled", visibility: "visible" },
    ]);
    assert.equal(proof.products, 4);
    assert.equal(proof.brands, 2);
    assert.equal(proof.categories, 2);
  });

  it("formats counts and rejects a payload that is not the public counts", () => {
    assert.equal(formatProof(1040), "1,040");
    assert.equal(formatProof(21), "21");
    const proof = parseProofPayload({ products: 104, brands: 21, categories: 10, priceUSD: 12, stock: 4 });
    assert.deepEqual(proof, { products: 104, brands: 21, categories: 10 });
    assert.equal(parseProofPayload({ products: 1.5, brands: 2, categories: 3 }), null);
    assert.equal(parseProofPayload({ products: -1, brands: 2, categories: 3 }), null);
    assert.equal(proofChanged(proof, { products: 104, brands: 21, categories: 10 }), false);
    assert.equal(proofChanged(proof, { products: 105, brands: 21, categories: 10 }), true);
  });
});
