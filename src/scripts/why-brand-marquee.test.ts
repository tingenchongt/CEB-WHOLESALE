import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { galleryBrands, uniquePublishedBrands } from "../data/brands-gallery.ts";
import { BRAND_MARQUEE_SPEED, marqueeCopyCount, marqueeDurationMs, unscaledOffset } from "./why-brand-marquee.ts";

describe("published brand logos", () => {
  it("lists every unique published brand from the Brands page and ignores duplicates", () => {
    const published = uniquePublishedBrands(galleryBrands);
    assert.equal(published.length, galleryBrands.length);
    assert.equal(published.length, new Set(published.map((brand) => brand.name.toLowerCase())).size);
    assert.deepEqual(published.map((brand) => brand.logo), galleryBrands.map((brand) => brand.logo));
    assert.ok(published.length > 6);

    const first = galleryBrands[0];
    const expanded = uniquePublishedBrands([
      ...galleryBrands,
      { ...first, id: `${first.id}-copy` },
      { name: "Northwind", id: "northwind", href: "https://example.com/northwind", logo: "", published: true },
      { name: "Hidden", id: "hidden", href: "https://example.com/hidden", logo: "/missing.png", published: false },
    ]);
    assert.equal(expanded.length, published.length + 1);
    assert.equal(expanded.at(-1)?.name, "Northwind");
    assert.equal(expanded.some((brand) => brand.name === "Hidden"), false);

    const unpublished = uniquePublishedBrands(galleryBrands.map((brand, index) => (
      index === 2 ? { ...brand, published: false as const } : brand
    )));
    assert.equal(unpublished.length, published.length - 1);
    assert.equal(unpublished.some((brand) => brand.id === galleryBrands[2].id), false);
  });
});

describe("brand marquee loop", () => {
  it("duplicates only enough to fill the row and keeps a constant speed", () => {
    assert.equal(marqueeCopyCount(1000, 420), 2);
    assert.equal(marqueeCopyCount(180, 420), 4);
    assert.equal(marqueeCopyCount(0, 420), 1);

    const short = marqueeDurationMs(900);
    const long = marqueeDurationMs(1800);
    assert.equal(long, short * 2);
    assert.equal(short, Math.round((900 / BRAND_MARQUEE_SPEED) * 1000));
    assert.equal(unscaledOffset(47.75, 95.5, 100), 50);
  });
});
