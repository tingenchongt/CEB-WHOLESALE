import { existsSync, readFileSync } from "node:fs";

const read = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), "utf8"));
const inStock = new Set(read("inventory/current-stock.json").ids);
const retired = new Set(read("catalog/retired.json").map(({ from }) => from));
const records = new Map(read("enrichment/best-buy.json").map((record) => [record.productId, record]));
const catalog = new Map();
for (const product of read("inventory/stock-products.json")) {
  const key = product.upc || product.sourceTitle.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!catalog.has(key)) catalog.set(key, product);
}

const result = [];
for (const product of catalog.values()) {
  if (retired.has(product.id)) continue;
  const record = records.get(product.id);
  const imageFiles = record?.gallery ?? [];
  const savedPhotos = imageFiles.filter(({ src }) =>
    src.startsWith("/images/") && existsSync(new URL(`../public${src}`, import.meta.url)),
  );
  const missing = [];
  if (record?.matchStatus !== "verified") missing.push("Exact source match");
  if (!record?.sourceUrl) missing.push("Source link");
  if (!record?.description?.trim()) missing.push("Description");
  if (!record?.features?.length) missing.push("Feature descriptions");
  if (!record?.specs?.length) missing.push("Specifications");
  if (!record?.included?.length) missing.push("Box contents");
  if (savedPhotos.length < 2) missing.push("Multiple gallery photos");
  if (savedPhotos.length < imageFiles.length) missing.push("Missing gallery file");
  result.push({
    id: product.id,
    sku: record?.sourceSku ?? product.sku,
    model: record?.sourceModel ?? product.model,
    name: product.name,
    inStock: inStock.has(product.id),
    sourceUrl: record?.sourceUrl ?? null,
    savedPhotos: savedPhotos.length,
    missing,
  });
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  for (const [heading, products] of [
    ["Live listings", result.filter((product) => product.inStock)],
    ["Archived listings", result.filter((product) => !product.inStock)],
  ]) {
    console.log(`${heading} (${products.length})`);
    for (const field of new Set(products.flatMap(({ missing }) => missing))) {
      console.log(`  ${products.filter(({ missing }) => missing.includes(field)).length} need ${field.toLowerCase()}`);
    }
  }
}
