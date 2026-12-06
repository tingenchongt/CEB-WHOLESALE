import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextProofValue, PROOF_DURATION } from "./catalog-proof.ts";

describe("catalog figure count-up", () => {
  it("starts empty of a false final and finishes on the real count", () => {
    assert.equal(nextProofValue(104, 0), 0);
    assert.equal(nextProofValue(104, PROOF_DURATION), 104);
    assert.equal(nextProofValue(21, PROOF_DURATION / 2) > 0, true);
    assert.equal(nextProofValue(21, PROOF_DURATION / 2) < 21, true);
  });
});
