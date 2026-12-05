import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { advancePhase, cardOffset, wrap } from "./brands-gallery.ts";

const count = 15;
const step = 244;
const span = count * step;

function positions(phase: number) {
  return Array.from({ length: count }, (_, index) => cardOffset(index, phase, step, count));
}

function gaps(phase: number) {
  const sorted = positions(phase).slice().sort((a, b) => a - b);
  const diffs = sorted.slice(1).map((value, index) => value - sorted[index]);
  diffs.push(sorted[0] + span - sorted[sorted.length - 1]);
  return diffs;
}

describe("endless brand gallery", () => {
  it("keeps even spacing and returns the first brand after each full loop", () => {
    const start = positions(0);
    for (const loops of [1, 2, 3, 5]) {
      const again = positions(loops * span);
      again.forEach((value, index) => assert.ok(Math.abs(value - start[index]) < 0.001));
    }
    for (const phase of [0, 80, span / 2, span - 1, -640, -3 * span + 120]) {
      for (const gap of gaps(phase)) assert.ok(Math.abs(gap - step) < 0.001);
    }
    const order = positions(40);
    const first = order[0];
    const last = order[count - 1];
    const circular = wrap(first - last, span);
    assert.ok(Math.abs(circular - step) < 0.001 || Math.abs(circular - (span - step)) < 0.001);
  });

  it("drifts forward and can be pushed backward without a blank frame", () => {
    let phase = 0;
    let momentum = 0;
    let traveled = 0;
    const dt = 1 / 120;
    for (let frame = 0; frame < 120 * 200; frame += 1) {
      const before = phase;
      const next = advancePhase(phase, dt, momentum, span);
      let delta = next.phase - before;
      if (delta < 0) delta += span;
      traveled += delta;
      phase = next.phase;
      momentum = next.momentum;
    }
    assert.ok(traveled > span * 1.1);

    const forward = positions(phase);
    momentum = -750;
    const reversed = advancePhase(phase, 0.5, momentum, span);
    assert.ok(reversed.phase !== phase);
    const backward = wrap(phase - reversed.phase, span);
    assert.ok(backward > 0 && backward < span);
    for (const gap of gaps(reversed.phase)) assert.ok(Math.abs(gap - step) < 0.001);
    assert.equal(forward.length, count);
  });
});
