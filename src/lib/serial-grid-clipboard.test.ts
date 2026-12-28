import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copiedNotice, parseTsv, pasteTargets, rangeSize, toTsv } from "./serial-grid-clipboard.ts";

describe("serial grid clipboard", () => {
  it("builds the Airtable copied notice", () => {
    assert.equal(copiedNotice(1), "1 cell copied");
    assert.equal(copiedNotice(3), "3 cells copied");
  });

  it("round-trips a copied range as TSV", () => {
    const grid = [["MFHP4LL/A", "Apple"], ["MFHP4LL/A", "Apple"], ["MFHP4LL/A", "Apple"]];
    assert.equal(rangeSize({ r1: 6, c1: 2, r2: 8, c2: 2 }).cells, 3);
    assert.deepEqual(parseTsv(toTsv(grid)), grid);
  });

  it("pastes a copied block from the selected origin", () => {
    const targets = pasteTargets(
      { row: 10, col: 2 },
      [["MFHP4LL/A"], ["MFHP4LL/A"], ["MFHP4LL/A"]],
      { r1: 10, c1: 2, r2: 10, c2: 2 },
      30,
      9,
    );
    assert.deepEqual(targets, [
      { row: 10, col: 2, value: "MFHP4LL/A" },
      { row: 11, col: 2, value: "MFHP4LL/A" },
      { row: 12, col: 2, value: "MFHP4LL/A" },
    ]);
  });

  it("fills a selected range when one cell is pasted", () => {
    const targets = pasteTargets(
      { row: 7, col: 2 },
      [["airpods"]],
      { r1: 7, c1: 2, r2: 9, c2: 2 },
      30,
      9,
    );
    assert.equal(targets.length, 3);
    assert.deepEqual(targets.map((item) => item.row), [7, 8, 9]);
    assert.ok(targets.every((item) => item.value === "airpods"));
  });
});
