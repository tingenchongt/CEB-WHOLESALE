import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickListing } from "./listing-match.ts";

describe("pickListing", () => {
  it("returns the only match", () => {
    assert.equal(pickListing([{ id: "ceb-1", sku: null }])?.id, "ceb-1");
    assert.equal(pickListing([]), null);
  });

  it("prefers the one visible listing", () => {
    assert.equal(pickListing([
      { id: "ceb-1", sku: "1", visibility: "archived" },
      { id: "ceb-2", sku: "2", visibility: "visible" },
    ])?.id, "ceb-2");
  });

  it("treats copies with one SKU as the same product", () => {
    assert.equal(pickListing([
      { id: "ceb-1163", sku: "9", visibility: "archived" },
      { id: "ceb-884", sku: "9", visibility: "archived" },
    ])?.id, "ceb-884");
  });

  it("does not guess between different or missing SKUs", () => {
    assert.equal(pickListing([{ id: "ceb-1", sku: "1" }, { id: "ceb-2", sku: "2" }]), null);
    assert.equal(pickListing([{ id: "ceb-1", sku: null }, { id: "ceb-2", sku: null }]), null);
  });
});
