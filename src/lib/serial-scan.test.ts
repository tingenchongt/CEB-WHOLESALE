import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSerialCharset, looksLikePartNumber, normalizeScan, stripPartIdentifier } from "./serial-scan.ts";

describe("serial scans", () => {
  it("keeps letters, digits, hyphens, and leading zeros", () => {
    assert.equal(normalizeScan("  00SN-19  "), "00SN-19");
    assert.equal(normalizeScan("SL9W460FP6V"), "SL9W460FP6V");
    assert.equal(isSerialCharset("SL9W460FP6V"), true);
  });

  it("strips scanner control characters and an AIM Code 128 prefix", () => {
    assert.equal(normalizeScan("SL9W460FP6V\u001d"), "SL9W460FP6V");
    assert.equal(normalizeScan("]C1SL9W460FP6V"), "SL9W460FP6V");
    assert.equal(normalizeScan("\u0002]C1L9W460FP6V\u0003"), "L9W460FP6V");
    assert.equal(normalizeScan(" ]C0SL9W460FP6V\u200B"), "SL9W460FP6V");
  });

  it("treats the Apple 1P part barcode as a part number and leaves the slash in place", () => {
    assert.equal(stripPartIdentifier("1PMDVH4LL/A"), "MDVH4LL/A");
    assert.equal(stripPartIdentifier("MDVH4LL/A"), "MDVH4LL/A");
    assert.equal(looksLikePartNumber("1PMDVH4LL/A"), true);
    assert.equal(looksLikePartNumber("MDVH4LL/A"), true);
    assert.equal(stripPartIdentifier("1PSERIAL99"), "1PSERIAL99");
    assert.equal(looksLikePartNumber("1PSERIAL99"), false);
    assert.equal(looksLikePartNumber("https://support.apple.com/boxinfo/124944"), false);
  });
});
