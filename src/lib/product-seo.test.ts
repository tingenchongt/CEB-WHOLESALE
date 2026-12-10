import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogSlug, jsonLd, productMetaDescription, productPageTitle, productStructuredData, wholesaleCopy } from "./product-seo.ts";
import type { PublicDetail } from "./product-content.ts";

const product: PublicDetail = {
  id: "ceb-111",
  name: "Apple - AirPods with Charging Case (2nd generation) - White",
  brand: "Apple",
  category: "Audio",
  model: "MV7N2AM/A",
  sku: "13004902",
  upc: "190199098428",
  item: null,
  images: [{ src: "/images/stock/cards/ceb-111.jpg", alt: "AirPods" }],
  description: "Short.",
  highlights: [],
  specs: [{ label: "Color", value: "White" }],
  included: [],
  mixed: false,
};

describe("product SEO", () => {
  it("builds a unique wholesale title without repeating the brand or model", () => {
    assert.equal(
      productPageTitle(product),
      "Apple - AirPods with Charging Case (2nd generation) - White MV7N2AM/A Wholesale | CEB Wholesale",
    );
    assert.equal(productPageTitle({ ...product, name: "AirPods with Charging Case", model: "MV7N2AM/A" }).startsWith("Apple AirPods"), true);
  });

  it("describes the variant from CEB facts and does not include a retail price", () => {
    const description = productMetaDescription(product);
    assert.match(description, /UPC 190199098428/);
    assert.match(description, /Color White/);
    assert.match(description, /wholesale quote/i);
    assert.doesNotMatch(description, /\$|Best Buy|299\.99/);
    assert.doesNotMatch(wholesaleCopy(product), /\$|Best Buy/);
  });

  it("emits Product and BreadcrumbList data without an offer or review", () => {
    const data = productStructuredData(product, "https://cebwholesaleinc.com/products/ceb-111/");
    assert.equal(data.product["@type"], "Product");
    assert.equal(data.product.sku, "13004902");
    assert.equal(data.product.mpn, "MV7N2AM/A");
    assert.equal(data.product.gtin12, "190199098428");
    assert.equal("offers" in data.product, false);
    assert.equal("aggregateRating" in data.product, false);
    assert.equal(data.breadcrumb["@type"], "BreadcrumbList");
    const serialized = jsonLd(data.product);
    assert.doesNotMatch(serialized, /offers|aggregateRating|299\.99/);
    assert.equal(catalogSlug("Smart Home & Streaming"), "smart-home-and-streaming");
  });
});
