import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customerTestimonials, insightGuides, sampleTestimonials, verifiedRating, visibleInsights, visibleTestimonials } from "./homepage-sections.ts";

describe("homepage section publication", () => {
  it("shows labeled samples only in a preview and never treats them as approved reviews", () => {
    const flipped = sampleTestimonials.map((item) => ({ ...item, approvedForPublication: true }));
    const preview = visibleTestimonials([...flipped, ...customerTestimonials], true);
    const production = visibleTestimonials([...flipped, ...customerTestimonials], false);
    assert.equal(preview.length, 3);
    assert.equal(preview.every((item) => item.origin === "ai_sample"), true);
    assert.equal(production.length, 0);
    assert.equal(verifiedRating, null);
  });

  it("publishes a customer quote only when that entry is marked as real and approved", () => {
    const real = {
      id: "real-1",
      quote: "Approved wording.",
      displayName: "Approved buyer",
      role: "Retailer",
      portrait: "1" as const,
      origin: "customer" as const,
      approvedForPublication: true,
    };
    const unapproved = { ...real, id: "real-2", approvedForPublication: false };
    const shown = visibleTestimonials([real, unapproved], false);
    assert.deepEqual(shown.map((item) => item.id), ["real-1"]);
  });

  it("keeps unapproved buying guides out of production", () => {
    assert.equal(visibleInsights(insightGuides, false).length, 0);
    assert.equal(visibleInsights(insightGuides, true).length, 3);
  });
});
