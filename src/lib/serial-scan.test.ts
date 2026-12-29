import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeScan, stripPartIdentifier } from "./serial-scan.ts";

describe("serial scans", () => {
  it("keeps letters, digits, hyphens, and leading zeros", () => {
    assert.equal(normalizeScan("  00SN-19  "), "00SN-19");
    assert.equal(normalizeScan("SL9W460FP6V"), "SL9W460FP6V");
  });

  it("keeps symbols, spaces, and other characters", () => {
    assert.equal(normalizeScan("1PMDVH4LL/A"), "1PMDVH4LL/A");
    assert.equal(normalizeScan("$SN 12,34.5_#"), "$SN 12,34.5_#");
    assert.equal(normalizeScan("]C1ABC"), "]C1ABC");
  });

  it("drops invisible scanner control characters", () => {
    assert.equal(normalizeScan("SL9W460FP6V\u001d"), "SL9W460FP6V");
    assert.equal(normalizeScan("\u0002L9W460FP6V\u0003\u200B"), "L9W460FP6V");
  });

  it("strips the 1P identifier from a part barcode used as a model", () => {
    assert.equal(stripPartIdentifier("1PMDVH4LL/A"), "MDVH4LL/A");
    assert.equal(stripPartIdentifier("MDVH4LL/A"), "MDVH4LL/A");
    assert.equal(stripPartIdentifier("1PSERIAL99"), "1PSERIAL99");
  });
});
