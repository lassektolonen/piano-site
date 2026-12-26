/**
 * The learned notes of a piano: for every key, what one strike of it adds to the spectrum.
 *
 * A note is kept as one or more **forms**, each a spectrum of unit length over the points of
 * the ear of the learned notes (`note-ear.js`): the mean flux of the frames that end a given
 * time after the strike begins to sound. Two forms per key are kept, an early one (35 to 75 ms
 * into the sound, while the window still fills) and a later one (90 to 150 ms), since the
 * spectrum of a strike changes as the window takes it in.
 *
 * What a device keeps of them is **what was learned** (`Learned`): per key the sum of the forms
 * of the strikes it was learned from, in the units of the spectrum and not of the room, so
 * that the same notes serve when the room is measured anew (`notesIn`). Keys not learned take
 * the note of the nearest learned key, stretched by the interval (`fillNotes`).
 *
 * The notes and their numbers are those of spike S4 (`spikes/s4-learned-notes/lib/notes.js`);
 * a unit test holds the two to the same numbers.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { shapeOf } from './note-ear.js';

export const LOW = 21; // A0
export const HIGH = 108; // C8
export const KEYS = HIGH - LOW + 1;

/** After the strike begins to sound: the frames a form is the mean of, in ms. */
export const FORMS = Object.freeze([Object.freeze([35, 75]), Object.freeze([90, 150])]);

/**
 * @typedef {Object} Notes
 * @property {number} bins
 * @property {number} forms              per key
 * @property {Float32Array} data         `KEYS × forms × bins`; a form not learned is all zero
 * @property {Uint16Array} strikes       per key: how many strikes it was learned from
 */

/** @param {number} bins @param {number} [forms] @returns {Notes} */
export function emptyNotes(bins, forms = FORMS.length) {
  return { bins, forms, data: new Float32Array(KEYS * forms * bins), strikes: new Uint16Array(KEYS) };
}

/** @param {Notes} notes @returns {Notes} */
export const copyOf = (notes) => ({ ...notes, data: notes.data.slice(), strikes: notes.strikes.slice() });

/**
 * The first frame whose window ends at or after this sample: the first that has heard it.
 * @param {number} sample @param {{ window: number, hop: number }} shape
 */
export const frameEnding = (sample, shape) => Math.ceil((sample - shape.window) / shape.hop);

/**
 * What a strike looks like in a stretch of flux: one spectrum per form, not yet of unit length.
 * @param {{ frames: number, bins: number, data: Float32Array }} flux
 * @param {number} sample     where the strike begins to sound, in the stretch
 * @param {Object} [options]
 * @param {readonly (readonly number[])[]} [options.forms]
 * @param {Partial<import('./note-ear.js').EarOptions>} [options.ear]
 * @returns {Float32Array | null} `forms × bins`, or null when the stretch ends before the strike is over
 */
export function strikeIn(flux, sample, options = {}) {
  const { forms = FORMS, ear } = options;
  const shape = shapeOf(ear);
  const perMs = shape.rate / 1000;
  const out = new Float32Array(forms.length * flux.bins);
  for (const [j, [from = 0, to = 0]] of forms.entries()) {
    const first = frameEnding(sample + from * perMs, shape);
    const last = frameEnding(sample + to * perMs, shape);
    if (first < 0 || last >= flux.frames) return null;
    for (let f = first; f <= last; f += 1) {
      for (let b = 0; b < flux.bins; b += 1) out[j * flux.bins + b] = /** @type {number} */ (out[j * flux.bins + b]) + /** @type {number} */ (flux.data[f * flux.bins + b]) / (last - first + 1);
    }
  }
  return out;
}

/**
 * Brings every form to unit length. A form that is all zero stays so.
 * @param {Notes} notes @returns {Notes} the same object
 */
export function normalised(notes) {
  const { bins, data } = notes;
  for (let row = 0; row < data.length; row += bins) {
    let sum = 0;
    for (let b = 0; b < bins; b += 1) sum += /** @type {number} */ (data[row + b]) ** 2;
    const length = Math.sqrt(sum);
    if (length > 1e-9) for (let b = 0; b < bins; b += 1) data[row + b] = /** @type {number} */ (data[row + b]) / length;
  }
  return notes;
}

/**
 * Learns the notes from strikes whose key and moment are known: the mean of each key's
 * strikes, form by form.
 *
 * @param {{ frames: number, bins: number, data: Float32Array }} flux
 * @param {readonly { key: number, sample: number }[]} strikes   `key`: MIDI note number; `sample`: where it begins to sound
 * @param {Object} [options]
 * @param {readonly (readonly number[])[]} [options.forms]
 * @param {Partial<import('./note-ear.js').EarOptions>} [options.ear]
 * @param {Notes} [options.into]   notes to add to, not yet normalised
 * @returns {Notes}
 */
export function learn(flux, strikes, options = {}) {
  const forms = options.forms ?? FORMS;
  const notes = options.into ?? emptyNotes(flux.bins, forms.length);
  const size = notes.forms * notes.bins;
  for (const { key, sample } of strikes) {
    if (key < LOW || key > HIGH) continue;
    const seen = strikeIn(flux, sample, options);
    if (!seen) continue;
    const at = (key - LOW) * size;
    for (let i = 0; i < size; i += 1) notes.data[at + i] = /** @type {number} */ (notes.data[at + i]) + /** @type {number} */ (seen[i]);
    notes.strikes[key - LOW] = /** @type {number} */ (notes.strikes[key - LOW]) + 1;
  }
  return options.into ? notes : normalised(notes);
}

/**
 * What a device has learned of a piano's notes.
 * @typedef {Object} Learned
 * @property {number} bins
 * @property {number} forms
 * @property {Float32Array} sums      `KEYS × forms × bins`: per key the sum of the forms of its strikes, each form in the
 *                                    spectrum's own units (the flux times the room's level at every point)
 * @property {Uint16Array} strikes    per key: how many strikes it was learned from
 * @property {Uint8Array} run         per key: 1 when it was learned in a run over the keys (a key so learned is not learned
 *                                    again while pieces are played)
 */

/** @param {number} bins @param {number} [forms] @returns {Learned} */
export function emptyLearned(bins, forms = FORMS.length) {
  return { bins, forms, sums: new Float32Array(KEYS * forms * bins), strikes: new Uint16Array(KEYS), run: new Uint8Array(KEYS) };
}

/** @param {Learned} learned @returns {number} keys with at least one strike */
export const learnedKeys = (learned) => learned.strikes.reduce((sum, count) => sum + (count > 0 ? 1 : 0), 0);

/**
 * Strikes added to what was learned, each in the room's units as `strikeIn` gives it.
 * @param {Learned} learned   changed in place
 * @param {{ frames: number, bins: number, data: Float32Array }} flux
 * @param {readonly { key: number, sample: number }[]} strikes
 * @param {Float32Array} room   the room's level at every point, that the flux is counted in
 * @param {Object} [options]
 * @param {boolean} [options.run]   the strikes are of a run over the keys
 * @param {boolean} [options.fresh] what was learned of these keys before is dropped first: a run learns its keys anew
 * @param {Partial<import('./note-ear.js').EarOptions>} [options.ear]
 * @returns {number} strikes added
 */
export function addStrikes(learned, flux, strikes, room, options = {}) {
  const size = learned.forms * learned.bins;
  let added = 0;
  const cleared = new Set();
  for (const { key, sample } of strikes) {
    if (key < LOW || key > HIGH) continue;
    const seen = strikeIn(flux, sample, options);
    if (!seen) continue;
    const at = (key - LOW) * size;
    if (options.fresh && !cleared.has(key)) {
      learned.sums.fill(0, at, at + size);
      learned.strikes[key - LOW] = 0;
      cleared.add(key);
    }
    for (let i = 0; i < size; i += 1) learned.sums[at + i] = /** @type {number} */ (learned.sums[at + i]) + /** @type {number} */ (seen[i]) * /** @type {number} */ (room[i % learned.bins]);
    learned.strikes[key - LOW] = /** @type {number} */ (learned.strikes[key - LOW]) + 1;
    if (options.run) learned.run[key - LOW] = 1;
    added += 1;
  }
  return added;
}

/**
 * The notes for listening in a room: what was learned, counted in the room's units, each form
 * of unit length, and the keys not learned filled from those that were (`fillNotes`).
 * @param {Learned} learned
 * @param {Float32Array} room
 * @param {Partial<import('./note-ear.js').EarOptions>} [ear]
 * @returns {Notes | null} null: no key learned
 */
export function notesIn(learned, room, ear) {
  if (learnedKeys(learned) === 0) return null;
  const notes = emptyNotes(learned.bins, learned.forms);
  for (let i = 0; i < notes.data.length; i += 1) notes.data[i] = /** @type {number} */ (learned.sums[i]) / /** @type {number} */ (room[i % learned.bins]);
  notes.strikes.set(learned.strikes);
  normalised(notes);
  return learnedKeys(learned) < KEYS ? fillNotes(notes, ear) : notes;
}

/**
 * Notes for every key from a few learned ones: a key not learned takes the note of the nearest
 * key that was, stretched along the frequencies by the interval between the two (a key a fifth
 * up has its partials at 1.5 times the frequencies). The stretch leaves out what a string's
 * stiffness does over a wider interval, which is what a run over fewer keys costs.
 *
 * @param {Notes} notes   normalised; at least one key learned
 * @param {Partial<import('./note-ear.js').EarOptions>} [ear]
 * @returns {Notes} a new one
 */
export function fillNotes(notes, ear) {
  const { low } = shapeOf(ear);
  const out = copyOf(notes);
  const { bins, forms, data, strikes } = out;
  const size = forms * bins;
  const learned = [];
  for (let k = 0; k < KEYS; k += 1) if (/** @type {number} */ (strikes[k]) > 0) learned.push(k);
  if (!learned.length) throw new Error('no key learned to fill the others from');
  for (let k = 0; k < KEYS; k += 1) {
    if (/** @type {number} */ (strikes[k]) > 0) continue;
    const from = learned.reduce((best, each) => (Math.abs(each - k) < Math.abs(best - k) ? each : best));
    const stretch = 2 ** ((k - from) / 12);
    for (let j = 0; j < forms; j += 1) {
      const source = from * size + j * bins;
      const target = k * size + j * bins;
      for (let b = 0; b < bins; b += 1) {
        // The point of the learned key's spectrum at the frequency this one's partial comes from.
        const x = (low + b) / stretch - low;
        const i = Math.floor(x);
        const part = x - i;
        const at = (/** @type {number} */ n) => (n >= 0 && n < bins ? /** @type {number} */ (notes.data[source + n]) : 0);
        data[target + b] = (1 - part) * at(i) + part * at(i + 1);
      }
    }
  }
  // The filled keys are of unit length again; the learned ones already are.
  return normalised(out);
}

/**
 * Notes for a piano that has not been heard: partials where a typical string puts them, each
 * as wide as the window makes it, falling off with their number, in units of the room's
 * level. A starting point until a key has been learned.
 *
 * @param {Float32Array} room
 * @param {Partial<import('./note-ear.js').EarOptions>} [ear]
 * @returns {Notes}
 */
export function typicalNotes(room, ear) {
  const shape = shapeOf(ear);
  const hz = shape.rate / shape.window;
  const notes = emptyNotes(shape.bins, 1);
  for (let k = 0; k < KEYS; k += 1) {
    const pitch = k + LOW;
    const f0 = 440 * 2 ** ((pitch - 69) / 12);
    const stiff = 2.5e-4 * Math.exp(0.0926 * (pitch - 60)) + 2.5e-4 * Math.exp(-0.085 * (pitch - 21));
    for (let n = 1; n < 60; n += 1) {
      const f = n * f0 * Math.sqrt(1 + stiff * n * n);
      if (f > (shape.low + shape.bins - 1) * hz) break;
      for (let b = 0; b < shape.bins; b += 1) {
        const off = ((shape.low + b) * hz - f) / (1.3 * hz);
        if (Math.abs(off) < 6) notes.data[k * shape.bins + b] = /** @type {number} */ (notes.data[k * shape.bins + b]) + Math.exp(-0.5 * off * off) / n / /** @type {number} */ (room[b]);
      }
    }
    notes.strikes[k] = 0;
  }
  return normalised(notes);
}
