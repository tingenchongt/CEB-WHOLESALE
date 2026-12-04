import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  availabilityLabel,
  compareRecords,
  facetCount,
  matchesRecord,
  parseQuery,
  quantityFromAttribute,
  stockOf,
  writeQuery,
  type CatalogRecord,
} from "./catalog-filter.ts";

function record(partial: Partial<CatalogRecord> & Pick<CatalogRecord, "slug" | "categoryId" | "brands" | "quantity">): CatalogRecord {
  const quantity = partial.quantity;
  return {
    slug: partial.slug,
    name: partial.name ?? partial.slug,
    brand: partial.brand ?? partial.brands[0] ?? "",
    categoryId: partial.categoryId,
    categoryLabel: partial.categoryLabel ?? partial.categoryId,
    brands: partial.brands,
    quantity,
    stock: stockOf(quantity),
    search: partial.search ?? `${partial.name ?? partial.slug} ${partial.brands.join(" ")}`.toLowerCase(),
    order: partial.order ?? 0,
  };
}

const records: CatalogRecord[] = [
  record({ slug: "laptops", name: "Laptops", categoryId: "laptops", brands: ["HP", "ASUS"], quantity: 0, order: 0, search: "laptops hp asus" }),
  record({ slug: "echo", name: "Echo Dot", categoryId: "smart-speakers", brands: ["Amazon"], quantity: null, order: 1, search: "echo dot amazon" }),
  record({ slug: "ps5", name: "PlayStation 5", categoryId: "gaming", brands: ["Sony"], quantity: 4, order: 2, search: "playstation ps5 sony" }),
  record({ slug: "xbox", name: "Xbox", categoryId: "gaming", brands: ["Microsoft"], quantity: 2, order: 3, search: "xbox microsoft" }),
];

describe("stock", () => {
  it("treats zero as out of stock and missing quantities as unknown", () => {
    assert.equal(stockOf(0), "out");
    assert.equal(stockOf(null), "inquiry");
    assert.equal(stockOf(undefined), "inquiry");
    assert.equal(quantityFromAttribute(""), null);
    assert.equal(quantityFromAttribute("0"), 0);
    assert.equal(quantityFromAttribute("nope"), null);
    assert.equal(stockOf(quantityFromAttribute("")), "inquiry");
    assert.equal(stockOf(quantityFromAttribute("0")), "out");
    assert.equal(stockOf(4), "in");
    assert.equal(availabilityLabel("in", 4), "4 in stock");
    assert.equal(availabilityLabel("out", 0), "Out of stock");
    assert.equal(availabilityLabel("inquiry", null), "Availability on inquiry");
  });
});

describe("filters", () => {
  it("uses OR inside a group and AND across groups", () => {
    const brands = matchesRecord(records[2], { q: "", categories: [], brands: ["Sony", "Microsoft"], stock: [], sort: "featured" });
    const both = matchesRecord(records[0], { q: "", categories: ["gaming"], brands: ["Sony"], stock: [], sort: "featured" });
    const sonyGaming = records.filter((item) => matchesRecord(item, { q: "", categories: ["gaming"], brands: ["Sony"], stock: [], sort: "featured" }));
    assert.equal(brands, true);
    assert.equal(both, false);
    assert.deepEqual(sonyGaming.map((item) => item.slug), ["ps5"]);
  });

  it("keeps a zero quantity out of the in-stock set and an unknown quantity out of out-of-stock", () => {
    const inStock = records.filter((item) => matchesRecord(item, { q: "", categories: [], brands: [], stock: ["in"], sort: "featured" }));
    const out = records.filter((item) => matchesRecord(item, { q: "", categories: [], brands: [], stock: ["out"], sort: "featured" }));
    const inquiry = records.filter((item) => matchesRecord(item, { q: "", categories: [], brands: [], stock: ["inquiry"], sort: "featured" }));
    assert.deepEqual(inStock.map((item) => item.slug), ["ps5", "xbox"]);
    assert.deepEqual(out.map((item) => item.slug), ["laptops"]);
    assert.deepEqual(inquiry.map((item) => item.slug), ["echo"]);
  });

  it("counts an option without applying its own group", () => {
    const query = { q: "play", categories: ["gaming"], brands: ["Sony"], stock: ["in"] as const, sort: "featured" as const };
    assert.equal(facetCount(records, query, "brand", "Sony"), 1);
    assert.equal(facetCount(records, query, "brand", "Microsoft"), 0);
    assert.equal(facetCount(records, query, "category", "gaming"), 1);
    assert.equal(facetCount(records, query, "stock", "in"), 1);
    assert.equal(facetCount(records, query, "stock", "out"), 0);
    assert.equal(facetCount(records, query, "stock", "inquiry"), 0);
  });

  it("round-trips the query string and drops paging", () => {
    const current = new URLSearchParams("page=3&utm=1");
    const next = writeQuery(current, {
      q: "echo dot",
      categories: ["gaming", "smart-speakers"],
      brands: ["Sony", "ASUS"],
      stock: ["inquiry", "in"],
      sort: "name-asc",
    });
    const params = new URLSearchParams(next);
    assert.equal(params.get("utm"), "1");
    assert.equal(params.get("page"), null);
    assert.deepEqual(parseQuery(params), {
      q: "echo dot",
      categories: ["gaming", "smart-speakers"],
      brands: ["ASUS", "Sony"],
      stock: ["in", "inquiry"],
      sort: "name-asc",
    });
    assert.equal(writeQuery(params, parseQuery(params)), next);
  });

  it("sorts without changing which records match", () => {
    const names = [...records].sort((a, b) => compareRecords(a, b, "name-desc")).map((item) => item.name);
    assert.deepEqual(names, ["Xbox", "PlayStation 5", "Laptops", "Echo Dot"]);
  });
});
