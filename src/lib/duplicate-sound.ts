const TONES: Array<[number, number, number]> = [[920, 0, 0.16], [620, 0.18, 0.16], [310, 0.36, 0.34]];
const LENGTH = 0.72;
const VOLUME = 0.6;

/** The three-tone duplicate alert as samples, so playback does not depend on scheduled volume changes. */
export function duplicateTone(sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(LENGTH * sampleRate));
  for (const [frequency, offset, duration] of TONES) {
    const from = Math.floor(offset * sampleRate);
    const count = Math.floor(duration * sampleRate);
    const fade = Math.floor(0.008 * sampleRate);
    for (let index = 0; index < count; index += 1) {
      const edge = Math.min(1, index / fade, (count - index) / fade);
      const phase = (index * frequency) / sampleRate;
      samples[from + index] = (phase % 1 < 0.5 ? 1 : -1) * VOLUME * edge;
    }
  }
  return samples;
}

export function wavBytes(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (at: number, value: string) => [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, Math.round(sample * 32767), true));
  return bytes;
}
