import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addLine, parseCart, replaceLine } from "./quote-cart.ts";

describe("quote cart", () => {
  it("stores only ids and quantities", () => {
    const lines = parseCart(JSON.stringify([
      { id: "ceb-001", quantity: 2, priceUsd: "9.00", stock: 4 },
      { id: "ceb-001", quantity: 3 },
      { id: "bad", quantity: 0 },
    ]));
    assert.deepEqual(lines, [{ id: "ceb-001", quantity: 5 }]);
    assert.equal(JSON.stringify(lines).includes("price"), false);
    assert.equal(JSON.stringify(lines).includes("stock"), false);
  });

  it("adds to an existing product and merges a replacement", () => {
    const added = addLine([{ id: "ceb-002", quantity: 2 }], "ceb-002", 4);
    assert.equal(added.merged, true);
    assert.equal(added.quantity, 6);
    const replaced = replaceLine(
      [{ id: "ceb-001", quantity: 4 }, { id: "ceb-003", quantity: 1 }],
      "ceb-001",
      "ceb-003",
    );
    assert.equal(replaced.merged, true);
    assert.deepEqual(replaced.lines, [{ id: "ceb-003", quantity: 5 }]);
    const swapped = replaceLine(replaced.lines, "ceb-003", "ceb-004");
    assert.equal(swapped.merged, false);
    assert.equal(swapped.lines[0].quantity, 5);
  });
});
