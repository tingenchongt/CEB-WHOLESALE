import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogIdentifiers } from "./product-identifiers.ts";
import { bestBuyTitle, catalogSlug, jsonLd, listingIdentity, productHeading, productIdentifierSummary, productMetaDescription, productPageTitle, productStructuredData, wholesaleCopy } from "./product-seo.ts";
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
  bestBuySku: "13004902",
  images: [{ src: "/images/stock/cards/ceb-111.jpg", alt: "AirPods" }],
  description: "Short.",
  highlights: [],
  specs: [{ label: "Color", value: "White" }],
  included: [],
  mixed: false,
};

const nitro: PublicDetail = {
  ...product,
  id: "ceb-001",
  name: "Acer Laptop Model: ANV16-I31-70WA SKU: 6675842 UPC: 195133178556",
  brand: "Acer",
  category: "Laptops",
  model: "ANV16-I31-70WA",
  sku: "6675842",
  upc: "195133178556",
  description: "The Acer Nitro V 16 (ANV16-I31-70WA) is an Obsidian Black 16-inch gaming laptop with a 1920 x 1200 IPS display at 165Hz, an Intel Core 7 240H processor, and NVIDIA GeForce RTX 5060 graphics.",
  specs: [
    { label: "Model Number", value: "ANV16-I31-70WA" },
    { label: "Color", value: "Obsidian Black" },
    { label: "Graphics", value: "NVIDIA GeForce RTX 5060" },
    { label: "Total Storage Capacity", value: "512 gigabytes" },
  ],
};

describe("product SEO", () => {
  it("builds the Acer Nitro title from the product line, model, and GPU", () => {
    const identity = listingIdentity(nitro);
    assert.equal(identity.title, "Acer Nitro V 16 ANV16-I31-70WA NH.U5EAA.005 RTX 5060 Wholesale | CEB Wholesale");
    assert.equal(identity.heading, "Acer Nitro V 16 (ANV16-I31-70WA)");
    assert.equal(productIdentifierSummary(nitro), "Acer Nitro V 16 gaming laptop, model ANV16-I31-70WA, manufacturer part number NH.U5EAA.005.");
    const meta = productMetaDescription(nitro);
    assert.match(meta, /NH\.U5EAA\.005/);
    assert.match(meta, /ANV16-I31-70WA/);
    assert.match(meta, /UPC 195133178556/);
    assert.equal(identity.ambiguous, false);
    assert.doesNotMatch(identity.title, /SKU|UPC|Model:/);
    assert.match(wholesaleCopy(nitro), /Nitro V 16/);
    const identifiers = catalogIdentifiers({ ...nitro, bestBuySku: "6675842" });
    assert.equal(identifiers.manufacturerPartNumber, "NH.U5EAA.005");
    assert.equal(identifiers.modelNumber, "ANV16-I31-70WA");
    assert.equal(identifiers.upc, "195133178556");
    assert.equal(identifiers.gtinField, "gtin12");
    assert.notEqual(identifiers.manufacturerPartNumber, identifiers.bestBuySku);
    const data = productStructuredData({ ...nitro, bestBuySku: "6675842" }, "https://cebwholesaleinc.com/products/ceb-001/");
    assert.equal(data.product.mpn, "NH.U5EAA.005");
    assert.equal(data.product.model, "ANV16-I31-70WA");
    assert.equal(data.product.gtin12, "195133178556");
    assert.equal("offers" in data.product, false);
  });

  it("keeps a model number that starts with the brand name", () => {
    const drive = listingIdentity({
      ...product,
      id: "ceb-1245",
      name: "WD - Blue 4TB PC Internal Hard Drive for Desktops",
      brand: "WD",
      category: "Storage",
      model: "WD40EZAX",
      sku: "9026007",
      upc: "718037898605",
      description: "WD Blue 4TB internal hard drive for desktop PCs. Model WD40EZAX. UPC 718037898605.",
      specs: [],
    });
    assert.match(drive.title, /WD40EZAX/);
    assert.doesNotMatch(drive.title, /WD40EZAX WD40EZAX/);
  });

  it("builds a clean title and heading and keeps retailer codes out of both", () => {
    assert.equal(productPageTitle(product), "Apple AirPods with Charging Case (2nd generation) MV7N2AM/A White Wholesale | CEB Wholesale");
    assert.equal(productHeading(product), "Apple - AirPods with Charging Case (2nd generation) - White");
    const ambiguous = listingIdentity({ ...product, name: "Best Buy", brand: "ASUS", model: "199291133464", description: "Best Buy. Model 199291133464.", specs: [] });
    assert.equal(ambiguous.ambiguous, true);
    assert.doesNotMatch(ambiguous.title, /SKU:|UPC:|Best Buy/);
  });

  it("describes the variant from CEB facts and does not include a retail price", () => {
    const description = productMetaDescription(product);
    assert.match(description, /UPC 190199098428/);
    assert.match(description, /White/);
    assert.match(description, /wholesale quote/i);
    assert.doesNotMatch(description, /\$|Best Buy|299\.99/);
    assert.doesNotMatch(wholesaleCopy(product), /\$|Best Buy/);
  });

  it("keeps a stray UPC token out of the product title", () => {
    const listing = {
      ...product,
      id: "ceb-053",
      name: "Apple Watch Series 12 (GPS) 42mm S/M - Dark Bronze Model: MJEF4LS/A SKU: 6572732 U195951374055",
      brand: "Apple",
      category: "Wearables",
      model: "MJEF4LS/A",
      sku: "6572732",
      upc: "195951374055",
      description: "",
      specs: [],
    };
    assert.equal(productPageTitle(listing), "Apple Watch Series 12 (GPS) 42mm S/M MJEF4LS/A Dark Bronze Wholesale | CEB Wholesale");
    assert.doesNotMatch(productPageTitle(listing), /195951374055/);
  });

  it("keeps catalog qualifiers balanced when the name contains a stock model label", () => {
    const listing = { ...product, name: "Amazon Echo Dot Kids (newest model) - Dragon Model: B09B96PMLY", brand: "Amazon", model: "B09B96PMLY" };
    assert.equal(productHeading(listing), "Amazon Echo Dot Kids (B09B96PMLY)");
  });

  it("shows a Best Buy title with the brand, configuration, year, and color", () => {
    const yoga = {
      ...product,
      id: "ceb-1308",
      name: "Lenovo Yoga 7a 16-inch 2-in-1 – Seashell",
      brand: "Lenovo",
      category: "Laptops",
      model: "83TF0048US",
      description: "Create anywhere with the Yoga 7a 2-in-1.",
      specs: [
        { label: "Brand", value: "Lenovo" },
        { label: "Product Name", value: "Yoga 7a 2-in-1 16\" 2K OLED Touchscreen Laptop - AMD Ryzen AI 5 430 2026- 8GB Memory - 512GB Storage - Copilot+ PC" },
        { label: "Color", value: "Seashell" },
      ],
    };
    const expected = "Lenovo - Yoga 7a 2-in-1 16\" 2K OLED Touchscreen Laptop - AMD Ryzen AI 5 430 (2026) - 8GB Memory - 512GB Storage - Seashell";
    assert.equal(bestBuyTitle(yoga), expected);
    assert.equal(listingIdentity(yoga).heading, expected);
  });

  it("publishes a sourced numeric manufacturer part number independently of the UPC and retailer SKU", () => {
    const listing = { ...product, id: "ceb-1076", model: null, upc: "711719567653", sku: "6566050", bestBuySku: "6566050" };
    const identifiers = catalogIdentifiers(listing);
    assert.equal(identifiers.manufacturerPartNumber, "1000038005");
    assert.equal(identifiers.upc, "711719567653");
    assert.equal(identifiers.modelNumber, null);
  });

  it("emits Product and BreadcrumbList data without an offer or review", () => {
    const data = productStructuredData(product, "https://cebwholesaleinc.com/products/ceb-111/");
    assert.equal(data.product["@type"], "Product");
    assert.equal(data.product.sku, "13004902");
    assert.equal(data.product.model, "MV7N2AM/A");
    assert.equal("mpn" in data.product, false);
    assert.equal(data.product.gtin12, "190199098428");
    assert.equal("offers" in data.product, false);
    assert.equal("aggregateRating" in data.product, false);
    assert.equal(data.breadcrumb["@type"], "BreadcrumbList");
    const serialized = jsonLd(data.product);
    assert.doesNotMatch(serialized, /offers|aggregateRating|299\.99/);
    assert.equal(catalogSlug("Smart Home & Streaming"), "smart-home-and-streaming");
  });
});
