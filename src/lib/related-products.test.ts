import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { relatedProducts } from "./related-products.ts";
import type { PublicDetail } from "./product-content.ts";

function product(partial: Partial<PublicDetail> & Pick<PublicDetail, "id" | "name" | "brand" | "category">): PublicDetail {
  return {
    model: null,
    sku: null,
    upc: null,
    item: null,
    bestBuySku: null,
    images: [],
    description: partial.name,
    highlights: [],
    specs: [],
    included: [],
    mixed: false,
    ...partial,
  };
}

const nitro = product({
  id: "ceb-001",
  name: "Acer Laptop Model: ANV16-I31-70WA",
  brand: "Acer",
  category: "Laptops",
  model: "ANV16-I31-70WA",
  description: "The Acer Nitro V 16 (ANV16-I31-70WA) is an Obsidian Black 16-inch gaming laptop with NVIDIA GeForce RTX 5060 graphics.",
  specs: [{ label: "Graphics", value: "NVIDIA GeForce RTX 5060" }],
});

describe("related products", () => {
  it("starts with other Acer Nitro gaming laptops and skips the current item", () => {
    const catalog = [
      nitro,
      product({ id: "same", name: "Acer Nitro V 16 duplicate", brand: "Acer", category: "Laptops", model: "ANV16-I31-70WA", description: "Acer Nitro gaming laptop" }),
      product({ id: "nitro-2", name: "Acer Nitro V 15", brand: "Acer", category: "Laptops", model: "ANV15-51-789J", description: "Acer Nitro gaming laptop with RTX 4060" }),
      product({ id: "swift", name: "Acer Swift Air 14", brand: "Acer", category: "Laptops", model: "SFA14", description: "Acer Swift laptop" }),
      product({ id: "asus", name: "ASUS ROG Strix G16", brand: "ASUS", category: "Laptops", model: "G614", description: "ASUS ROG gaming laptop" }),
      product({ id: "audio", name: "Apple AirPods", brand: "Apple", category: "Audio", model: "MV7N2AM/A", description: "Apple AirPods" }),
    ];
    const related = relatedProducts(nitro, catalog);
    assert.deepEqual(related.map((item) => item.id), ["nitro-2", "asus", "swift"]);
  });
});
