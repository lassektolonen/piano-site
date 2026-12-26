/**
 * The detector's ear: from sound to, for every key of the piano, how strong a handful of its
 * overtones are at this moment, and whether each of them stands clear in the spectrum.
 *
 * It does not decide anything. `detector.js` does, from these numbers and from the keys the
 * app is waiting for. The split matters twice: the app runs this part where the sound arrives
 * (`src/input/ear.js`) and the deciding part where the score is (`src/input/detect.js`), and
 * the scoring can ask thousands of questions of one recording without listening to it again.
 *
 * One short-time spectrum (Hann window of about 93 ms, a new one about every 6 ms). For each
 * key a few partials are looked up, those the window can tell apart from the neighbouring
 * semitone's. A partial "stands clear" when it is a peak of its own (the highest point within
 * 65 cents lies within 30 cents of where it should be), is not the side lobe of something
 * far louder nearby, and is well above the noise around it.
 *
 * Pure.
 */

import { createFft, hann, hertz } from './dsp.js';

export const LOW = 21; // A0
export const HIGH = 108; // C8
export const KEYS = HIGH - LOW + 1;

export const FRONT_END = Object.freeze({
  windowMs: 93, // the analysis window; the next power of two in samples is taken
  hopsPerWindow: 16, // a new spectrum every 1/16 of the window
  slots: 6, // partials looked at per key
  maxHz: 5500, // no partial above this is used
  toleranceCents: 30, // how far from its place a partial may be found
  zoneCents: 65, // within this, it must be the highest point
  wideCents: 250, // within this, nothing may be more than `shadowDb` louder
  shadowDb: 25,
  resolveBins: 1.5, // `zoneCents` must be at least this many bins, or the partial is not used
  salienceDb: 15, // above the quiet quarter of its band
  floorQuantile: 0.25,
  silenceDb: -85, // nothing under this counts, dB under full scale
  a4: 440,
});

/** @typedef {typeof FRONT_END} FrontEndOptions */

/**
 * The inharmonicity coefficient B of a typical piano string: partial k lies at
 * k·f0·√(1 + B·k²). Lowest in the tenor, rising to both ends.
 * @param {number} pitch @returns {number}
 */
export const typicalInharmonicity = (pitch) => 2.5e-4 * Math.exp(0.0926 * (pitch - 60)) + 2.5e-4 * Math.exp(-0.085 * (pitch - 21));

/**
 * @param {number} pitch @param {number} k @param {number} [a4]
 * @returns {number} Hz, where partial k of this key is expected
 */
export const partialHz = (pitch, k, a4 = 440) => k * hertz(pitch, a4) * Math.sqrt(1 + typicalInharmonicity(pitch) * k * k);

/**
 * @typedef {Object} Slot   one partial of one key, as bins of the spectrum
 * @property {number} k        partial number
 * @property {number} hz       where it is expected
 * @property {number} nominal  k times the key's fundamental: deviations are given against this
 * @property {number} lo       search window, bins, both ends included
 * @property {number} hi
 * @property {number} zoneLo   it must be the highest bin of this stretch
 * @property {number} zoneHi
 * @property {number} wideLo   nothing in this stretch may be far louder
 * @property {number} wideHi
 * @property {number} band     which noise-floor band it lies in
 */

/**
 * @typedef {Object} Table
 * @property {number} sampleRate
 * @property {number} size       samples per spectrum
 * @property {number} hop        samples between spectra
 * @property {number} bins       bins computed, from 0
 * @property {number} slots
 * @property {Slot[][]} keys     by key (index 0 is A0): its slots, fewer than `slots` at the top of the keyboard
 * @property {{ lo: number, hi: number }[]} bands
 * @property {FrontEndOptions} options
 */

/**
 * @param {number} sampleRate
 * @param {Partial<FrontEndOptions>} [overrides]
 * @returns {Table}
 */
export function buildTable(sampleRate, overrides = {}) {
  const options = { ...FRONT_END, ...overrides };
  let size = 256;
  while (size < (options.windowMs / 1000) * sampleRate * 0.75) size *= 2;
  const hop = size / options.hopsPerWindow;
  const binHz = sampleRate / size;
  const cents = (/** @type {number} */ c) => 2 ** (c / 1200);
  const bins = Math.min(size / 2, Math.ceil((options.maxHz * cents(options.wideCents)) / binHz) + 2);

  // Noise-floor bands: a third of an octave, but never fewer than 24 bins.
  /** @type {{ lo: number, hi: number }[]} */
  const bands = [];
  let lo = Math.max(2, Math.floor(60 / binHz));
  while (lo < bins) {
    const hi = Math.min(bins - 1, Math.max(lo + 23, Math.floor(lo * 2 ** (1 / 3))));
    bands.push({ lo, hi });
    lo = hi + 1;
  }
  const bandOf = (/** @type {number} */ bin) => {
    const index = bands.findIndex((band) => bin <= band.hi);
    return index < 0 ? bands.length - 1 : index;
  };

  /** @type {Slot[][]} */
  const keys = [];
  for (let pitch = LOW; pitch <= HIGH; pitch += 1) {
    /** @type {Slot[]} */
    const list = [];
    const f0 = hertz(pitch, options.a4);
    for (let k = 1; k <= 40 && list.length < options.slots; k += 1) {
      const hz = partialHz(pitch, k, options.a4);
      if (hz > options.maxHz) break;
      if ((hz * (cents(options.zoneCents) - 1)) / binHz < options.resolveBins) continue;
      const bin = (/** @type {number} */ c) => Math.round((hz * cents(c)) / binHz);
      list.push({
        k,
        hz,
        nominal: k * f0,
        lo: bin(-options.toleranceCents),
        hi: bin(options.toleranceCents),
        zoneLo: bin(-options.zoneCents),
        zoneHi: bin(options.zoneCents),
        wideLo: Math.max(1, bin(-options.wideCents)),
        wideHi: Math.min(bins - 1, bin(options.wideCents)),
        band: bandOf(bin(0)),
      });
    }
    keys.push(list);
  }
  return { sampleRate, size, hop, bins, slots: options.slots, keys, bands, options };
}

/**
 * @typedef {Object} Frame   what one spectrum says about the 88 keys
 * @property {number} end           samples heard when this spectrum was taken (its window ends here)
 * @property {Float32Array} level   dB under full scale, `KEYS × slots`; −200 where a key has no such slot
 * @property {Uint8Array} clear     per key, one bit per slot: the partial stands clear
 * @property {Int8Array} cents      `KEYS × slots`: how far the peak is from k times the fundamental
 */

/**
 * The streaming form: give it sound as it comes, get a frame per hop.
 *
 * @param {number} sampleRate
 * @param {Partial<FrontEndOptions>} [overrides]
 * @returns {{ table: Table, push: (samples: Float32Array) => Frame[] }}
 */
export function createFrontEnd(sampleRate, overrides = {}) {
  const table = buildTable(sampleRate, overrides);
  const { size, hop, bins, slots, keys, bands, options } = table;
  const fft = createFft(size);
  const window = hann(size);
  const ring = new Float32Array(size);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const db = new Float32Array(bins);
  const floors = new Float32Array(bands.length);
  const histogram = new Uint16Array(160);
  const scale = 4 / size; // a full-scale sine reads 0 dB
  let heard = 0;
  let sinceFrame = 0;

  /** @returns {Frame} */
  const frame = () => {
    const start = heard % size; // the oldest sample in the ring
    for (let i = 0; i < size; i += 1) {
      re[i] = /** @type {number} */ (ring[(start + i) % size]) * /** @type {number} */ (window[i]);
      im[i] = 0;
    }
    fft.forward(re, im);
    for (let b = 0; b < bins; b += 1) {
      const magnitude = Math.hypot(/** @type {number} */ (re[b]), /** @type {number} */ (im[b])) * scale;
      db[b] = 20 * Math.log10(magnitude + 1e-8);
    }
    bands.forEach((band, index) => {
      histogram.fill(0);
      for (let b = band.lo; b <= band.hi; b += 1) {
        const cell = Math.max(0, Math.min(159, Math.round(/** @type {number} */ (db[b]) + 159)));
        histogram[cell] = /** @type {number} */ (histogram[cell]) + 1;
      }
      const target = Math.ceil(options.floorQuantile * (band.hi - band.lo + 1));
      let seen = 0;
      let cell = 0;
      while (cell < 159 && seen + /** @type {number} */ (histogram[cell]) < target) {
        seen += /** @type {number} */ (histogram[cell]);
        cell += 1;
      }
      floors[index] = cell - 159;
    });

    const level = new Float32Array(KEYS * slots).fill(-200);
    const clear = new Uint8Array(KEYS);
    const cents = new Int8Array(KEYS * slots);
    for (let key = 0; key < KEYS; key += 1) {
      const list = /** @type {Slot[]} */ (keys[key]);
      let bits = 0;
      for (let s = 0; s < list.length; s += 1) {
        const slot = /** @type {Slot} */ (list[s]);
        let peak = slot.lo;
        for (let b = slot.lo + 1; b <= slot.hi; b += 1) if (/** @type {number} */ (db[b]) > /** @type {number} */ (db[peak])) peak = b;
        const value = /** @type {number} */ (db[peak]);
        level[key * slots + s] = value;
        if (value < options.silenceDb || value < /** @type {number} */ (floors[slot.band]) + options.salienceDb) continue;
        let own = true;
        for (let b = slot.zoneLo; b <= slot.zoneHi && own; b += 1) if (/** @type {number} */ (db[b]) > value) own = false;
        if (!own) continue;
        let shadowed = false;
        for (let b = slot.wideLo; b <= slot.wideHi && !shadowed; b += 1) if (/** @type {number} */ (db[b]) > value + options.shadowDb) shadowed = true;
        if (shadowed) continue;
        // Where exactly: a parabola through the peak and its two neighbours. Bins are coarse
        // against 30 cents in the bass, so the tolerance is held against this finer place.
        const left = /** @type {number} */ (db[peak - 1]);
        const right = /** @type {number} */ (db[peak + 1]);
        const bend = left - 2 * value + right;
        const offset = bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / bend)) : 0;
        const hz = ((peak + offset) * table.sampleRate) / size;
        if (Math.abs(1200 * Math.log2(hz / slot.hz)) > options.toleranceCents) continue;
        bits |= 1 << s;
        cents[key * slots + s] = Math.max(-127, Math.min(127, Math.round(1200 * Math.log2(hz / slot.nominal))));
      }
      clear[key] = bits;
    }
    return { end: heard, level, clear, cents };
  };

  return {
    table,
    push(samples) {
      /** @type {Frame[]} */
      const frames = [];
      for (let i = 0; i < samples.length; i += 1) {
        ring[heard % size] = /** @type {number} */ (samples[i]);
        heard += 1;
        sinceFrame += 1;
        if (sinceFrame === hop) {
          sinceFrame = 0;
          if (heard >= size) frames.push(frame());
        }
      }
      return frames;
    },
  };
}

/**
 * @typedef {Object} Analysis   a whole recording, frame after frame
 * @property {Table} table
 * @property {number} count           frames
 * @property {Int32Array} ends        per frame, the sample its window ends at
 * @property {Float32Array} level     `count × KEYS × slots`
 * @property {Uint8Array} clear       `count × KEYS`
 * @property {Int8Array} cents        `count × KEYS × slots`
 */

/**
 * @param {Float32Array} mono @param {number} sampleRate
 * @param {Partial<FrontEndOptions>} [overrides]
 * @returns {Analysis}
 */
export function analyse(mono, sampleRate, overrides = {}) {
  const frontEnd = createFrontEnd(sampleRate, overrides);
  const { table } = frontEnd;
  const per = KEYS * table.slots;
  const capacity = Math.max(0, Math.floor((mono.length - table.size) / table.hop) + 1);
  const ends = new Int32Array(capacity);
  const level = new Float32Array(capacity * per);
  const clear = new Uint8Array(capacity * KEYS);
  const cents = new Int8Array(capacity * per);
  let count = 0;
  const CHUNK = 1 << 16;
  for (let at = 0; at < mono.length; at += CHUNK) {
    for (const frame of frontEnd.push(mono.subarray(at, Math.min(mono.length, at + CHUNK)))) {
      if (count >= capacity) break;
      ends[count] = frame.end;
      level.set(frame.level, count * per);
      clear.set(frame.clear, count * KEYS);
      cents.set(frame.cents, count * per);
      count += 1;
    }
  }
  return { table, count, ends: ends.subarray(0, count), level: level.subarray(0, count * per), clear: clear.subarray(0, count * KEYS), cents: cents.subarray(0, count * per) };
}
