import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { duplicateTone, wavBytes } from "./duplicate-sound.ts";

describe("duplicate sound", () => {
  it("is a loud alert of about 0.7 seconds", () => {
    const samples = duplicateTone(44100);
    assert.ok(samples.length > 44100 * 0.7);
    const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    assert.ok(peak >= 0.5 && peak <= 1);
  });

  it("encodes as a WAV file", () => {
    const bytes = wavBytes(duplicateTone(22050), 22050);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "RIFF");
    assert.equal(new DataView(bytes).getUint32(40, true), bytes.byteLength - 44);
  });
});
