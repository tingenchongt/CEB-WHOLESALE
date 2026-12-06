import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextProofValue, PROOF_DURATION, PROOF_STAGGER, staggeredProofValue } from "./catalog-proof.ts";

describe("catalog figure count-up", () => {
  it("eases out to the exact count and staggers later columns", () => {
    assert.equal(nextProofValue(104, 0), 0);
    assert.equal(nextProofValue(104, PROOF_DURATION), 104);
    assert.equal(nextProofValue(100, PROOF_DURATION / 2) > 50, true);
    assert.equal(staggeredProofValue(100, PROOF_STAGGER, 1), 0);
    assert.equal(staggeredProofValue(100, PROOF_STAGGER + PROOF_DURATION, 1), 100);
    assert.equal(nextProofValue(1000, -20), 0);
  });
});
