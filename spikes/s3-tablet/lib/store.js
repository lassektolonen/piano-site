/**
 * A long recording held in memory as 16-bit samples, which is what a WAV file holds anyway:
 * half an hour of one channel at 48 kHz is 170 MB this way and 345 MB as floats, and a tablet
 * has to keep the page alive besides.
 *
 * Pure: no DOM. `fromFloats` wraps a recording that is already in memory (the command line).
 */

const CHUNK = 1 << 16;

/**
 * @typedef {Object} Store
 * @property {number} sampleRate
 * @property {() => number} frames
 * @property {(block: Float32Array) => void} push   appends; samples beyond ±1 are cut
 * @property {(from: number, to: number) => Float32Array} read   frames `from` to `to`, clipped to what exists
 * @property {() => { peak: number, clipped: number }} stats   the largest magnitude seen (1 is full scale) and how many samples hit it
 * @property {() => Uint8Array} toWav   the recording as a mono 16-bit WAV file
 */

/** @param {number} sampleRate @returns {Store} */
export function createStore(sampleRate) {
  /** @type {Int16Array[]} */
  const chunks = [];
  let frames = 0;
  let peak = 0;
  let clipped = 0;

  /** @param {Float32Array} block */
  const push = (block) => {
    for (let i = 0; i < block.length; i += 1) {
      const x = /** @type {number} */ (block[i]);
      const magnitude = Math.abs(x);
      if (magnitude > peak) peak = magnitude;
      if (magnitude >= 1) clipped += 1;
      const at = frames % CHUNK;
      if (at === 0) chunks.push(new Int16Array(CHUNK));
      /** @type {Int16Array} */ (chunks[chunks.length - 1])[at] = Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
      frames += 1;
    }
  };

  /** @param {number} from @param {number} to */
  const read = (from, to) => {
    const start = Math.max(0, Math.floor(from));
    const end = Math.min(frames, Math.floor(to));
    const out = new Float32Array(Math.max(0, end - start));
    for (let i = start; i < end; i += 1) out[i - start] = /** @type {number} */ ((/** @type {Int16Array} */ (chunks[Math.floor(i / CHUNK)]))[i % CHUNK]) / 32768;
    return out;
  };

  const toWav = () => {
    const bytes = new Uint8Array(44 + frames * 2);
    const view = new DataView(bytes.buffer);
    const text = (/** @type {number} */ at, /** @type {string} */ s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF');
    view.setUint32(4, 36 + frames * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, frames * 2, true);
    for (let c = 0; c < chunks.length; c += 1) {
      const chunk = /** @type {Int16Array} */ (chunks[c]);
      const count = Math.min(CHUNK, frames - c * CHUNK);
      for (let i = 0; i < count; i += 1) view.setInt16(44 + (c * CHUNK + i) * 2, /** @type {number} */ (chunk[i]), true);
    }
    return bytes;
  };

  return { sampleRate, frames: () => frames, push, read, stats: () => ({ peak, clipped }), toWav };
}

/**
 * A recording in memory as a store that only reads.
 * @param {Float32Array} mono @param {number} sampleRate
 * @returns {Pick<Store, 'sampleRate' | 'frames' | 'read'>}
 */
export function fromFloats(mono, sampleRate) {
  return {
    sampleRate,
    frames: () => mono.length,
    read: (from, to) => mono.subarray(Math.max(0, Math.floor(from)), Math.min(mono.length, Math.floor(to))),
  };
}
