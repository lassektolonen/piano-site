/**
 * The ear of sound input: from sound to, for every key of the piano, how strong a handful of
 * its overtones are at this moment, and whether each of them stands clear in the spectrum.
 *
 * It does not decide anything. `detect.js` does, from these numbers and from the keys the
 * app is waiting for.
 *
 * One short-time spectrum (Hann window of about 93 ms, a new one about every 6 ms). For each
 * key a few partials are looked up, those the window can tell apart from the neighbouring
 * semitone's. A partial "stands clear" when it is a peak of its own (the highest point within
 * 65 cents lies within 30 cents of where it should be), is not the side lobe of something
 * far louder nearby, and is well above the noise around it.
 *
 * `FRONT_END` is the ear of spike S2 (spikes/s2-sound/lib/features.js), where it was measured
 * on the recording of 2026-12-11 (docs/TECHNICAL.md §4, *Sound input*); a unit test holds the
 * two to the same numbers. `LISTENING_EAR` is what the app listens with: the same ear, with
 * the level under which nothing counts set by the sound itself and not by a fixed number, so
 * that it hears a piano played quietly as it hears one played loudly.
 *
 * Where a key's partials are looked for is, left alone, where a piano at A 440 in equal
 * temperament with strings of a typical stiffness has them. Given the tuning of the piano that
 * is listened to (tuning.js), the table puts every key's partials where that piano's sound.
 *
 * Pure module: no DOM, no AudioContext.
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

/**
 * The ear the app listens with, laid over `FRONT_END`: `createFrontEnd(rate, LISTENING_EAR)`.
 *
 * A partial counts only when it is within `rangeDb` of the loudest thing heard in the last
 * `rangeMs` (the highest point of the spectrum from 60 Hz up). What lies further down is not
 * a strike: it is the late, weak partials of a strike already heard, or the room. A fixed
 * level does the same work at one loudness of the instrument only: `silenceDb` at −85 dB fits
 * the levels of the recordings the detector was measured on, and under it a piano turned down
 * by 12 dB loses its upper partials and a quarter of its steps. `silenceDb` stays as the
 * guard against a silent input, far below any microphone's own noise.
 *
 * Measured on the tablet's recording of 2026-12-12 with the piano turned down in the file
 * (docs/TECHNICAL.md §4, *How loud the piano must be*). **Untested on device.**
 */
/** @type {Readonly<Partial<FrontEndOptions>>} */
export const LISTENING_EAR = Object.freeze({
  silenceDb: -110,
  rangeDb: 40,
  rangeMs: 1500,
});

/**
 * @typedef {Object} RangeOptions
 * @property {number} [rangeDb]   nothing this far under the loudest thing heard lately counts; left out or 0: only `silenceDb` says what counts
 * @property {number} [rangeMs]   how long "lately" is
 */
/** @typedef {{ [K in keyof typeof FRONT_END]: number } & RangeOptions} FrontEndOptions */

/**
 * The inharmonicity coefficient B of a typical piano string: partial k lies at
 * k·f0·√(1 + B·k²). Lowest in the tenor, rising to both ends.
 * @param {number} pitch @returns {number}
 */
export const typicalInharmonicity = (pitch) => 2.5e-4 * Math.exp(0.0926 * (pitch - 60)) + 2.5e-4 * Math.exp(-0.085 * (pitch - 21));

/**
 * @param {number} pitch @param {number} k @param {number} [a4]
 * @returns {number} Hz, where partial k of this key is expected on a piano in equal temperament with typical strings
 */
export const partialHz = (pitch, k, a4 = 440) => k * hertz(pitch, a4) * Math.sqrt(1 + typicalInharmonicity(pitch) * k * k);

/**
 * @typedef {Object} Tuning   where each of the 88 keys of one piano sounds (src/input/tuning.js); index 0 is A0
 * @property {ArrayLike<number>} cents   the key's fundamental against equal temperament, cents
 * @property {ArrayLike<number>} b       its string's inharmonicity coefficient
 */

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
 * @property {Float64Array} f0   by key: the fundamental the partials are placed from, Hz
 * @property {Float64Array} b    by key: the inharmonicity they are placed with
 * @property {boolean} tuned     the places are a measured piano's, not equal temperament's
 */

/**
 * Where partial k of a key is looked for by this table, Hz.
 * @param {Pick<Table, 'f0' | 'b'>} table @param {number} pitch   on the keyboard @param {number} k
 * @returns {number}
 */
export const placeHz = (table, pitch, k) => k * /** @type {number} */ (table.f0[pitch - LOW]) * Math.sqrt(1 + /** @type {number} */ (table.b[pitch - LOW]) * k * k);

/**
 * @param {number} sampleRate
 * @param {Partial<FrontEndOptions>} [overrides]
 * @param {Tuning | null} [tuning]   the piano's own tuning; none: equal temperament at `a4`, strings of typical stiffness
 * @returns {Table}
 */
export function buildTable(sampleRate, overrides = {}, tuning = null) {
  const options = { ...FRONT_END, ...overrides };
  if (tuning && (tuning.cents.length !== KEYS || tuning.b.length !== KEYS)) throw new RangeError(`a tuning names ${KEYS} keys, got ${tuning.cents.length} and ${tuning.b.length}`);
  const f0s = new Float64Array(KEYS);
  const bs = new Float64Array(KEYS);
  for (let key = 0; key < KEYS; key += 1) {
    f0s[key] = tuning ? hertz(key + LOW, options.a4) * 2 ** (/** @type {number} */ (tuning.cents[key]) / 1200) : hertz(key + LOW, options.a4);
    bs[key] = tuning ? /** @type {number} */ (tuning.b[key]) : typicalInharmonicity(key + LOW);
  }
  const places = { f0: f0s, b: bs };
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
    const f0 = /** @type {number} */ (f0s[pitch - LOW]);
    for (let k = 1; k <= 40 && list.length < options.slots; k += 1) {
      const hz = placeHz(places, pitch, k);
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
  return { sampleRate, size, hop, bins, slots: options.slots, keys, bands, options, f0: f0s, b: bs, tuned: tuning !== null };
}

/**
 * @typedef {Object} Frame   what one spectrum says about the 88 keys
 * @property {number} end           samples heard when this spectrum was taken (its window ends here)
 * @property {Float32Array} level   dB under full scale, `KEYS × slots`; −200 where a key has no such slot
 * @property {Uint8Array} clear     per key, one bit per slot: the partial stands clear
 * @property {Int8Array} cents      `KEYS × slots`: how far the peak is from k times the fundamental
 */

/**
 * @typedef {Object} Limits   what a partial had to pass in the last spectrum
 * @property {Float32Array} floors   by band of the table: the level of its quiet quarter, dB under full scale; one array, changed in place
 * @property {number} quiet          the level under which nothing counts, wherever it lies
 */

/**
 * @typedef {Object} FrontEnd
 * @property {Table} table
 * @property {(samples: Float32Array) => Frame[]} push
 * @property {() => Limits} limits   those of the last frame
 */

/**
 * The streaming form: give it sound as it comes, get a frame per hop.
 *
 * @param {number} sampleRate
 * @param {Partial<FrontEndOptions>} [overrides]
 * @param {Tuning | null} [tuning]   the piano's own tuning (src/input/tuning.js); none: concert pitch
 * @returns {FrontEnd}
 */
export function createFrontEnd(sampleRate, overrides = {}, tuning = null) {
  const table = buildTable(sampleRate, overrides, tuning);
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

  // The loudest point of each of the last spectra, for the level that follows the sound.
  const rangeDb = options.rangeDb ?? 0;
  const tops = new Float32Array(rangeDb > 0 ? Math.max(1, Math.round(((options.rangeMs ?? 0) / 1000) * (sampleRate / hop)) + 1) : 1).fill(-Infinity);
  let spectra = 0;
  const lowest = /** @type {{ lo: number }} */ (bands[0]).lo;
  /** The level under which nothing counted in the last spectrum. */
  let quiet = options.silenceDb;

  /** @returns {number} the level under which nothing counts in the spectrum just taken, dB under full scale */
  const quietest = () => {
    if (!(rangeDb > 0)) return options.silenceDb;
    let top = -Infinity;
    for (let b = lowest; b < bins; b += 1) if (/** @type {number} */ (db[b]) > top) top = /** @type {number} */ (db[b]);
    tops[spectra % tops.length] = top;
    spectra += 1;
    let loudest = top;
    for (let i = 0; i < tops.length; i += 1) if (/** @type {number} */ (tops[i]) > loudest) loudest = /** @type {number} */ (tops[i]);
    return Math.max(options.silenceDb, loudest - rangeDb);
  };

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

    quiet = quietest();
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
        if (value < quiet || value < /** @type {number} */ (floors[slot.band]) + options.salienceDb) continue;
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
    limits: () => ({ floors, quiet }),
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
