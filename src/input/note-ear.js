/**
 * The ear of the learned notes: from sound to **what is new in it**, frame by frame.
 *
 * One short-time spectrum, as the ear of `ear.js` takes it (a Hann window of 93 ms at
 * 44.1 kHz, a new one every 5.8 ms), from 32 Hz to 6 kHz. Each point is divided by the room's
 * own level there (`roomOf`), so that a frame is counted in units of the room's noise and no
 * level is fixed. What is new in a frame is what stands above the loudest the same point was
 * a little earlier, 50 to 150 ms before: a strike adds to the spectrum, a note that only rings
 * on does not, and one that fades takes away. That rise is the frame's **flux**.
 *
 * `createEar` takes sound as it comes; `listen` is the same over a finished stretch. The ear
 * and its numbers are those of spike S4 (`spikes/s4-learned-notes/lib/ear.js`), where the
 * learned notes were measured; a unit test holds the two to the same numbers.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { createFft, hann } from './dsp.js';

export const EAR = Object.freeze({
  rate: 44_100, // the ear hears one rate; sound at another is brought to it first (resample.js)
  window: 4096, // samples
  hop: 256,
  lowBin: 3, // 32 Hz
  highHz: 6000,
  nearMs: 50, // what is new is new against the loudest between `farMs` and `nearMs` ago
  farMs: 150,
});

/** @typedef {typeof EAR} EarOptions */

/**
 * @param {Partial<EarOptions>} [options]
 * @returns {{ rate: number, window: number, hop: number, low: number, bins: number, near: number, far: number }}
 *   `low`: the first bin kept; `bins`: how many; `near`, `far`: in frames
 */
export function shapeOf(options = {}) {
  const ear = { ...EAR, ...options };
  const high = Math.floor(ear.highHz / (ear.rate / ear.window));
  const frames = (/** @type {number} */ ms) => Math.round(((ms / 1000) * ear.rate) / ear.hop);
  return { rate: ear.rate, window: ear.window, hop: ear.hop, low: ear.lowBin, bins: high - ear.lowBin, near: frames(ear.nearMs), far: frames(ear.farMs) };
}

/**
 * The spectrum of every frame of a stretch of sound: magnitudes, `bins` per frame.
 * @param {Float32Array} mono @param {Partial<EarOptions>} [options]
 * @returns {{ frames: number, bins: number, data: Float32Array }}
 */
export function spectra(mono, options = {}) {
  const shape = shapeOf(options);
  const frames = Math.max(0, 1 + Math.floor((mono.length - shape.window) / shape.hop));
  const data = new Float32Array(frames * shape.bins);
  const fft = createFft(shape.window);
  const window = hann(shape.window);
  const re = new Float64Array(shape.window);
  const im = new Float64Array(shape.window);
  for (let f = 0; f < frames; f += 1) {
    const at = f * shape.hop;
    for (let i = 0; i < shape.window; i += 1) {
      re[i] = /** @type {number} */ (mono[at + i]) * /** @type {number} */ (window[i]);
      im[i] = 0;
    }
    fft.forward(re, im);
    const row = f * shape.bins;
    for (let b = 0; b < shape.bins; b += 1) data[row + b] = Math.hypot(/** @type {number} */ (re[shape.low + b]), /** @type {number} */ (im[shape.low + b]));
  }
  return { frames, bins: shape.bins, data };
}

/**
 * The room's level at every point of the spectrum: the mean of stretches in which nothing is
 * played.
 * @param {readonly { frames: number, bins: number, data: Float32Array }[]} calm
 * @returns {Float32Array}
 */
export function roomOf(calm) {
  const bins = calm[0]?.bins ?? shapeOf().bins;
  const sum = new Float64Array(bins);
  let frames = 0;
  for (const stretch of calm) {
    for (let i = 0; i < stretch.data.length; i += 1) sum[i % bins] = /** @type {number} */ (sum[i % bins]) + /** @type {number} */ (stretch.data[i]);
    frames += stretch.frames;
  }
  return Float32Array.from(sum, (value) => value / Math.max(1, frames) + 1e-7);
}

/**
 * What is new in each frame, in units of the room's level.
 * @param {{ frames: number, bins: number, data: Float32Array }} spectrum
 * @param {Float32Array} room
 * @param {Partial<EarOptions>} [options]
 * @returns {{ frames: number, bins: number, data: Float32Array }}
 */
export function fluxOf(spectrum, room, options = {}) {
  const { near, far } = shapeOf(options);
  const { frames, bins, data } = spectrum;
  const out = new Float32Array(frames * bins);
  for (let f = 0; f < frames; f += 1) {
    // The first frames have no past of their own: the first frame stands in for it.
    const from = Math.max(0, f - far);
    const to = Math.max(0, f - near);
    for (let b = 0; b < bins; b += 1) {
      let before = 0;
      for (let g = from; g <= to; g += 1) {
        const value = /** @type {number} */ (data[g * bins + b]);
        if (value > before) before = value;
      }
      const rise = (/** @type {number} */ (data[f * bins + b]) - before) / /** @type {number} */ (room[b]);
      out[f * bins + b] = rise > 0 ? rise : 0;
    }
  }
  return { frames, bins, data: out };
}

/**
 * @param {Float32Array} mono @param {Float32Array} room @param {Partial<EarOptions>} [options]
 * @returns {{ frames: number, bins: number, data: Float32Array }}
 */
export const listen = (mono, room, options = {}) => fluxOf(spectra(mono, options), room, options);

/**
 * The same ear for sound as it comes. `push` takes any number of samples and calls `heard`
 * for every frame that they complete, with the frame's flux and its spectrum (rows that are
 * reused: copy what is kept).
 *
 * The room is read at every frame: a room measured anew is given by changing the array in
 * place.
 *
 * `source`: where the spectra come from. Left out, they are taken from the sound
 * (`createSpectra`); a bench that hears one recording many times gives the spectra it kept.
 *
 * @param {Float32Array} room
 * @param {Partial<EarOptions>} [options]
 * @param {Spectra} [source]
 * @returns {{ push: (samples: Float32Array, heard: (flux: Float32Array, frame: number, spectrum: Float32Array) => void) => void, frames: () => number }}
 */
export function createEar(room, options = {}, source = createSpectra(options)) {
  const { bins, near, far } = shapeOf(options);
  let frame = 0;
  // The spectra of the last `far + 1` frames, in a ring.
  const past = new Float32Array((far + 1) * bins);
  const flux = new Float32Array(bins);

  return {
    frames: () => frame,
    push(samples, heard) {
      source.push(samples, (spectrum) => {
        const row = (frame % (far + 1)) * bins;
        past.set(spectrum, row);
        const from = Math.max(0, frame - far);
        const to = Math.max(0, frame - near);
        for (let b = 0; b < bins; b += 1) {
          let before = 0;
          for (let g = from; g <= to; g += 1) {
            const value = /** @type {number} */ (past[(g % (far + 1)) * bins + b]);
            if (value > before) before = value;
          }
          const rise = (/** @type {number} */ (past[row + b]) - before) / /** @type {number} */ (room[b]);
          flux[b] = rise > 0 ? rise : 0;
        }
        heard(flux, frame, past.subarray(row, row + bins));
        frame += 1;
      });
    },
  };
}

/**
 * @typedef {Object} Spectra   the spectrum of every frame of sound as it comes
 * @property {(samples: Float32Array, each: (spectrum: Float32Array) => void) => void} push
 *   any number of samples; `each` is called for every frame they complete, with its magnitudes (a row that is reused)
 */

/**
 * The spectra of sound as it comes: a frame every `hop` samples once `window` samples are in hand.
 * @param {Partial<EarOptions>} [options]
 * @returns {Spectra}
 */
export function createSpectra(options = {}) {
  const { window: size, hop, bins, low } = shapeOf(options);
  const fft = createFft(size);
  const taper = hann(size);
  const held = new Float32Array(size);
  let filled = 0;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const spectrum = new Float32Array(bins);

  return {
    push(samples, each) {
      let at = 0;
      while (at < samples.length) {
        const take = Math.min(size - filled, samples.length - at);
        held.set(samples.subarray(at, at + take), filled);
        filled += take;
        at += take;
        if (filled < size) break;
        for (let i = 0; i < size; i += 1) {
          re[i] = /** @type {number} */ (held[i]) * /** @type {number} */ (taper[i]);
          im[i] = 0;
        }
        fft.forward(re, im);
        for (let b = 0; b < bins; b += 1) spectrum[b] = Math.hypot(/** @type {number} */ (re[low + b]), /** @type {number} */ (im[low + b]));
        each(spectrum);
        held.copyWithin(0, hop);
        filled = size - hop;
      }
    },
  };
}
