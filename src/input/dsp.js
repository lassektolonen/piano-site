/**
 * The signal tools the ear needs (src/input/ear.js): a Fourier transform and a window.
 * Taken over from spike S2 (spikes/s2-sound/lib/dsp.js), where they were measured.
 *
 * Pure module: no DOM, no AudioContext.
 */

/**
 * An in-place complex FFT of one fixed size (a power of two).
 * @param {number} size
 * @returns {{ size: number, forward: (re: Float32Array | Float64Array, im: Float32Array | Float64Array) => void, inverse: (re: Float32Array | Float64Array, im: Float32Array | Float64Array) => void }}
 */
export function createFft(size) {
  if (size < 2 || (size & (size - 1)) !== 0) throw new Error(`FFT size must be a power of two, got ${size}`);
  const bits = Math.round(Math.log2(size));
  const reversed = new Uint32Array(size);
  for (let i = 0; i < size; i += 1) {
    let r = 0;
    for (let b = 0; b < bits; b += 1) r |= ((i >>> b) & 1) << (bits - 1 - b);
    reversed[i] = r >>> 0;
  }
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i += 1) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = Math.sin((2 * Math.PI * i) / size);
  }

  /** @param {Float32Array | Float64Array} re @param {Float32Array | Float64Array} im @param {number} sign */
  const transform = (re, im, sign) => {
    for (let i = 0; i < size; i += 1) {
      const j = /** @type {number} */ (reversed[i]);
      if (j > i) {
        const r = /** @type {number} */ (re[i]);
        re[i] = /** @type {number} */ (re[j]);
        re[j] = r;
        const m = /** @type {number} */ (im[i]);
        im[i] = /** @type {number} */ (im[j]);
        im[j] = m;
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (2 * half);
      for (let start = 0; start < size; start += 2 * half) {
        for (let k = 0; k < half; k += 1) {
          const wr = /** @type {number} */ (cos[k * step]);
          const wi = sign * /** @type {number} */ (sin[k * step]);
          const a = start + k;
          const b = a + half;
          const br = /** @type {number} */ (re[b]);
          const bi = /** @type {number} */ (im[b]);
          const tr = br * wr + bi * wi;
          const ti = bi * wr - br * wi;
          re[b] = /** @type {number} */ (re[a]) - tr;
          im[b] = /** @type {number} */ (im[a]) - ti;
          re[a] = /** @type {number} */ (re[a]) + tr;
          im[a] = /** @type {number} */ (im[a]) + ti;
        }
      }
    }
  };

  return {
    size,
    forward: (re, im) => transform(re, im, 1),
    inverse: (re, im) => {
      transform(re, im, -1);
      for (let i = 0; i < size; i += 1) {
        re[i] = /** @type {number} */ (re[i]) / size;
        im[i] = /** @type {number} */ (im[i]) / size;
      }
    },
  };
}

/** @param {number} size @returns {Float32Array} a periodic Hann window */
export function hann(size) {
  const window = new Float32Array(size);
  for (let i = 0; i < size; i += 1) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  return window;
}


/** @param {number} pitch MIDI note number @param {number} [a4] @returns {number} Hz, equal temperament */
export const hertz = (pitch, a4 = 440) => a4 * 2 ** ((pitch - 69) / 12);
