import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { duplicateSerialKeys, serialKey } from "./serial-duplicates.ts";

describe("serial duplicates", () => {
  it("treats trimmed serials as the same key regardless of case", () => {
    assert.equal(serialKey("  abC-1 "), "ABC-1");
  });

  it("flags every serial that appears more than once", () => {
    const duplicates = duplicateSerialKeys(["SN-1", "sn-1", "SN-2", ""]);
    assert.equal(duplicates.has("SN-1"), true);
    assert.equal(duplicates.has("SN-2"), false);
    assert.equal(duplicates.size, 1);
  });
});
