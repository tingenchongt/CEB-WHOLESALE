import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keepRowOrder, resetRowOrder, type OrderSlot } from "./serial-grid-order.ts";

type Row = { id: string; value?: string };
type Slot = OrderSlot<Row, string>;
const saved = (id: string, value = ""): Slot => ({ kind: "saved", row: { id, value } });
const draft = (name: string): Slot => ({ kind: "draft", draft: name });
const names = (slots: Slot[]) => slots.map((slot) => (slot.kind === "saved" ? slot.row.id : slot.draft));

describe("serial grid row order", () => {
  it("leaves a row entered near the bottom where it was entered", () => {
    const current = [saved("old"), draft("blank1"), draft("blank2"), saved("new"), draft("blank3")];
    const next = keepRowOrder(current, [{ id: "new", value: "fresh" }, { id: "old" }]);
    assert.deepEqual(names(next), ["old", "blank1", "blank2", "new", "blank3"]);
    assert.equal(next[3].kind === "saved" && next[3].row.value, "fresh");
  });

  it("drops removed rows and adds rows saved elsewhere", () => {
    const current = [saved("a"), saved("gone"), saved("b"), draft("blank")];
    const next = keepRowOrder(current, [{ id: "top" }, { id: "a" }, { id: "mid" }, { id: "b" }]);
    assert.deepEqual(names(next), ["top", "a", "mid", "b", "blank"]);
  });

  it("uses the server order for a new sort and keeps only unsaved entries", () => {
    const current = [saved("a"), draft("blank"), draft("typed"), saved("b")];
    const next = resetRowOrder(current, [{ id: "b" }, { id: "a" }], (name) => name === "typed");
    assert.deepEqual(names(next), ["b", "a", "typed"]);
  });
});
