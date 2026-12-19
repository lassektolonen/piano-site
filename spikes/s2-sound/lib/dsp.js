/**
 * The few signal tools the detector, the stand-in piano and the baseline share: a Fourier
 * transform, a window, a sample-rate converter and a convolution.
 *
 * Pure.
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

/** @param {number} x @returns {number} the zeroth-order modified Bessel function, for the Kaiser window */
function bessel0(x) {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 30; k += 1) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
    if (term < 1e-12 * sum) break;
  }
  return sum;
}

/**
 * Converts the sample rate with a windowed-sinc filter (Kaiser, about 80 dB down).
 * @param {Float32Array} input @param {number} fromRate @param {number} toRate
 * @returns {Float32Array}
 */
export function resample(input, fromRate, toRate) {
  if (fromRate === toRate) return input.slice();
  const ratio = toRate / fromRate;
  const cutoff = 0.5 * Math.min(1, ratio) * 0.94; // cycles per input sample
  const ZEROS = 14; // zero crossings of the sinc on each side
  const half = Math.ceil(ZEROS / (2 * cutoff));
  const PHASES = 512;
  const BETA = 8;
  const taps = 2 * half + 1;
  // table[phase][tap]: the filter for an output sample that falls phase/PHASES after an input sample
  const table = new Float32Array((PHASES + 1) * taps);
  const norm = bessel0(BETA);
  for (let phase = 0; phase <= PHASES; phase += 1) {
    const fraction = phase / PHASES;
    let sum = 0;
    for (let tap = 0; tap < taps; tap += 1) {
      const x = tap - half - fraction;
      const sinc = x === 0 ? 1 : Math.sin(2 * Math.PI * cutoff * x) / (2 * Math.PI * cutoff * x);
      const position = x / (half + 1);
      const window = Math.abs(position) >= 1 ? 0 : bessel0(BETA * Math.sqrt(1 - position * position)) / norm;
      const value = 2 * cutoff * sinc * window;
      table[phase * taps + tap] = value;
      sum += value;
    }
    for (let tap = 0; tap < taps; tap += 1) table[phase * taps + tap] = /** @type {number} */ (table[phase * taps + tap]) / sum;
  }

  const length = Math.floor(input.length * ratio);
  const output = new Float32Array(length);
  for (let j = 0; j < length; j += 1) {
    const position = j / ratio;
    const base = Math.floor(position);
    const phase = Math.round((position - base) * PHASES);
    const row = phase * taps;
    let sum = 0;
    const first = base - half;
    const from = Math.max(0, -first);
    const to = Math.min(taps, input.length - first);
    for (let tap = from; tap < to; tap += 1) sum += /** @type {number} */ (table[row + tap]) * /** @type {number} */ (input[first + tap]);
    output[j] = sum;
  }
  return output;
}

/**
 * Convolves a long signal with a short response, by overlap-add in the frequency domain.
 * @param {Float32Array} signal @param {Float32Array} response
 * @returns {Float32Array} as long as `signal`: the tail is cut
 */
export function convolve(signal, response) {
  let size = 2;
  while (size < 4 * response.length) size *= 2;
  const fft = createFft(size);
  const block = size - response.length + 1;
  const hr = new Float64Array(size);
  const hi = new Float64Array(size);
  hr.set(response);
  fft.forward(hr, hi);
  const output = new Float32Array(signal.length);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let start = 0; start < signal.length; start += block) {
    re.fill(0);
    im.fill(0);
    re.set(signal.subarray(start, Math.min(signal.length, start + block)));
    fft.forward(re, im);
    for (let k = 0; k < size; k += 1) {
      const a = /** @type {number} */ (re[k]);
      const b = /** @type {number} */ (im[k]);
      const c = /** @type {number} */ (hr[k]);
      const d = /** @type {number} */ (hi[k]);
      re[k] = a * c - b * d;
      im[k] = a * d + b * c;
    }
    fft.inverse(re, im);
    const end = Math.min(signal.length, start + size);
    for (let i = start; i < end; i += 1) output[i] = /** @type {number} */ (output[i]) + /** @type {number} */ (re[i - start]);
  }
  return output;
}

/** @param {number} seed @returns {() => number} mulberry32: 0 ≤ x < 1, the same sequence for the same seed */
export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {number} pitch MIDI note number @param {number} [a4] @returns {number} Hz, equal temperament */
export const hertz = (pitch, a4 = 440) => a4 * 2 ** ((pitch - 69) / 12);
