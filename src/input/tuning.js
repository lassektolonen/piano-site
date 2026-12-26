/**
 * The tuning of the piano that is listened to: where its strings really sound.
 *
 * The ear (ear.js) looks for every key's partials at fixed places, and takes a partial only
 * within 30 cents of its place. Left to itself it puts those places where a piano tuned to
 * A 440 in equal temperament, with strings of a typical stiffness, would have them. A piano
 * is not there. Its tuning is stretched (the bass lower, the top higher than equal
 * temperament, by tens of cents at the ends), an instrument that has not been tuned for some
 * years has sunk as a whole, and how stiff its strings are, which moves the upper partials,
 * is its maker's choice.
 *
 * This module finds out, from the sound of single struck keys:
 *
 * - `measureKey`: one strike of one key, heard for about a third of a second, gives how far
 *   the key's fundamental lies from equal temperament (cents) and how stiff its string is
 *   (the inharmonicity coefficient B: partial k lies at k·f0·√(1 + B·k²)).
 * - `fitTuning`: a few keys measured so, one in every octave, give a curve over all 88 keys:
 *   lines between the keys measured. A key that does not agree with its neighbours is left
 *   out of it.
 * - `tuningOf`: that curve, with the keys that were played one by one and sound far from it
 *   (`offLine`, `OWN`) moved to where they sound.
 *
 * The curve (`Tuning`) is what `buildTable` of ear.js takes. It belongs to the instrument: it
 * does not change with the room, the microphone or where the device stands.
 *
 * Measured on recordings of a digital piano lowered and raised in the file, and on recorded
 * notes of one grand piano (docs/TECHNICAL.md §4, *The piano's tuning*). **Untested on an
 * acoustic piano, untested on device.**
 *
 * Pure module: no DOM, no AudioContext.
 */

import { createFft, hann, hertz } from './dsp.js';
import { HIGH, KEYS, LOW, typicalInharmonicity } from './ear.js';

/**
 * How one key is measured.
 *
 * The window holds `periods` periods of the key's fundamental: four times the ear's window in
 * the bass, where the partials lie 30 Hz apart (a bin is 2.7 Hz at 44.1 kHz), and the ear's own
 * from the fifth octave up, where a longer one would take the strings of one key, a few cents
 * apart, for two peaks and choose one of them; the ear hears them as one, and so must this.
 * The key is first looked for anywhere within `reachCents` of concert pitch, with strings from
 * a third as stiff as typical to three times: the place and stiffness at which the most of its
 * partials are found. Then the partials found there say exactly.
 */
export const MEASURE = Object.freeze({
  windowMs: 370, // the longest window; the next power of two in samples is taken
  leastMs: 93, // the shortest: the ear's
  periods: 40, // of the key's fundamental in the window
  afterMs: 40, // the window begins this long after the strike: past the hammer's noise
  partials: 16, // the first so many partials are looked at
  maxHz: 5500, // none above this (the ear uses none above it either)
  reachCents: 75, // how far from concert pitch a key is looked for
  stepCents: 2.5, // the grid of that search
  nearCents: 8, // in the search, a partial counts within this of its place
  holdCents: 20, // once the place is known, a partial is taken within this of it
  agreeCents: 6, // a partial further than this from where the fitted string puts it is left out
  salienceDb: 15, // a peak counts when it is this far above the quiet quarter of its band
  floorQuantile: 0.25,
  clearDb: 20, // the clearest partial found must stand this far above it, or the key was not heard well enough
  stiffFrom: 2, // partials needed before the stiffness is taken from the sound
  stiffLeast: 0.2, // the stiffness found is kept within these multiples of the typical
  stiffMost: 5,
  ownDb: 12, // something this much louder than the key's loudest partial, and not the key's: the key is not what sounds
  belowDb: 6, // partials of the key an octave below, within this of the key's own: that key was struck
  apartShare: 0.1, // of the partials found, by amplitude, at least this share is none that the octave above has too, and likewise the twelfth
  riseDb: 10, // where the sound before is given: a peak has newly begun to sound when it stands this far over what was there before
  foundShare: 0.3, // where the sound before is given: of the partials the key has under `maxHz` (the first `partials`), at least this share is found
  ownShare: 0.5, // where the sound before is given: of what has newly begun to sound, by amplitude, at least this share lies on the key's partials, and of the key's partials found at least this share has newly begun
  looks: 3, // the strike is measured so many times, each a step later than the one before
  stepMs: 100, // that step, or half the window where that is less
  steadyCents: 6, // two of the looks must agree within this
});

/** @typedef {{ [K in keyof typeof MEASURE]: number }} MeasureOptions */

/** The stiffnesses tried in the search, as multiples of the typical string's. */
const STIFFNESSES = Object.freeze([0.3, 0.45, 0.67, 1, 1.5, 2.2, 3.3]);

/**
 * How the curve is drawn from the keys measured.
 * `oddCents`: a key this far from the line between its neighbours is left out; `oddEndCents`:
 * the same for the lowest and the highest key, against the key beside it (a piano's curve is
 * steepest at its ends). `beyondCents`: beyond the outermost keys the curve goes on as their
 * last line does, by at most this much.
 */
export const CURVE = Object.freeze({ oddCents: 20, oddEndCents: 40, beyondCents: 15 });

/**
 * @typedef {Object} KeyTuning   what one strike says about one key
 * @property {number} pitch            MIDI note number
 * @property {number} cents            the fundamental against equal temperament at A 440; negative: flat
 * @property {number | null} stiffness the string's B; null when too few partials were heard to tell
 * @property {number[]} partials       the numbers of the partials it was measured from
 * @property {number} spreadCents      how far those lie from where the fitted string puts them (RMS)
 * @property {number} levelDb          the loudest of them, dB under full scale
 * @property {number} overDb           how far the clearest of them stands over the noise around it, dB
 * @property {number} share            how much of what sounds is this string's: of the spectrum's peaks, by amplitude, the share on its partials (0 to 1); where the sound before was given, of the peaks that have newly begun to sound
 */

/**
 * @typedef {Object} Tuning   where each of the 88 keys sounds; index 0 is A0
 * @property {number[]} cents   the fundamental against equal temperament at A 440
 * @property {number[]} b       the string's inharmonicity coefficient
 */

/**
 * @param {number} sampleRate @param {number} pitch
 * @param {Pick<MeasureOptions, 'windowMs' | 'leastMs' | 'periods' | 'stepMs'>} options
 * @returns {{ size: number, step: number }} samples in one window for this key, and from one look to the next
 */
function windowFor(sampleRate, pitch, options) {
  const ms = Math.min(options.windowMs, Math.max(options.leastMs, (1000 * options.periods) / hertz(pitch)));
  let size = 256;
  while (size < (ms / 1000) * sampleRate * 0.75) size *= 2;
  return { size, step: Math.min(size / 2, Math.round((options.stepMs / 1000) * sampleRate)) };
}

/**
 * @param {number} sampleRate @param {number} [pitch]   left out: the lowest key, which needs the most
 * @param {Partial<MeasureOptions>} [overrides]
 * @returns {number} samples of sound `measureKey` needs for this key, from where it begins to look
 */
export function measureLength(sampleRate, pitch = LOW, overrides = {}) {
  const options = { ...MEASURE, ...overrides };
  const { size, step } = windowFor(sampleRate, pitch, options);
  return size + (options.looks - 1) * step;
}

/**
 * @param {number} sampleRate @param {number} [pitch]   left out: the lowest key, whose look is the longest
 * @param {Partial<MeasureOptions>} [overrides]
 * @returns {number} samples in one look at this key
 */
export function lookLength(sampleRate, pitch = LOW, overrides = {}) {
  return windowFor(sampleRate, pitch, { ...MEASURE, ...overrides }).size;
}

/** @type {Map<number, { fft: ReturnType<typeof createFft>, window: Float32Array, re: Float32Array, im: Float32Array }>} */
const tools = new Map();
/** @param {number} size */
function toolsFor(size) {
  let made = tools.get(size);
  if (!made) {
    made = { fft: createFft(size), window: hann(size), re: new Float32Array(size), im: new Float32Array(size) };
    tools.set(size, made);
  }
  return made;
}

/** @typedef {{ hz: number, db: number, over: number, rise: number }} Peak   a peak of the spectrum: where, how loud (dB under full scale), how far over the noise around it (dB), and how far over what was there before (dB; without a before, endlessly) */

/**
 * One long spectrum, in dB under full scale (a full-scale sine reads 0), as far up as the partials are looked for.
 * @param {Float32Array} sound @param {number} from @param {number} size @param {number} sampleRate
 * @param {MeasureOptions} options
 * @returns {Float32Array}
 */
function spectrumOf(sound, from, size, sampleRate, options) {
  const { fft, window, re, im } = toolsFor(size);
  for (let i = 0; i < size; i += 1) {
    re[i] = /** @type {number} */ (sound[from + i]) * /** @type {number} */ (window[i]);
    im[i] = 0;
  }
  fft.forward(re, im);
  const binHz = sampleRate / size;
  const bins = Math.min(size / 2 - 1, Math.ceil((options.maxHz * 2 ** (options.reachCents / 600)) / binHz) + 2);
  const scale = 4 / size;
  const db = new Float32Array(bins + 1);
  for (let b = 0; b <= bins; b += 1) db[b] = 20 * Math.log10(Math.hypot(/** @type {number} */ (re[b]), /** @type {number} */ (im[b])) * scale + 1e-10);
  return db;
}

/**
 * The peaks of one long spectrum that stand above the noise around them.
 * @param {Float32Array} db   the spectrum (`spectrumOf`)
 * @param {number} binHz
 * @param {MeasureOptions} options
 * @param {Float32Array | null} [past]   the spectrum of the sound before, of the same size
 * @returns {Peak[]} rising in Hz
 */
function peaksOf(db, binHz, options, past = null) {
  const bins = db.length - 1;

  /** @type {Peak[]} */
  const peaks = [];
  // Bands of a third of an octave, never fewer than 48 bins; in each, the level of its quiet quarter.
  let lo = Math.max(2, Math.floor(20 / binHz));
  while (lo < bins) {
    const hi = Math.min(bins - 1, Math.max(lo + 47, Math.floor(lo * 2 ** (1 / 3))));
    const sorted = Float32Array.from(db.subarray(lo, hi + 1)).sort();
    const floor = /** @type {number} */ (sorted[Math.floor(options.floorQuantile * (sorted.length - 1))]);
    for (let b = lo; b <= hi; b += 1) {
      const value = /** @type {number} */ (db[b]);
      const left = /** @type {number} */ (db[b - 1]);
      const right = /** @type {number} */ (db[b + 1]);
      if (value < floor + options.salienceDb || value <= left || value < right) continue;
      // Where exactly: a parabola through the peak and its two neighbours.
      const bend = left - 2 * value + right;
      const offset = bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / bend)) : 0;
      const was = past ? Math.max(/** @type {number} */ (past[b - 1]), /** @type {number} */ (past[b]), /** @type {number} */ (past[b + 1])) : -Infinity;
      peaks.push({ hz: (b + offset) * binHz, db: value - 0.25 * (left - right) * offset, over: value - floor, rise: value - was });
    }
    lo = hi + 1;
  }
  return peaks;
}

/**
 * The loudest peak within so many cents of a place.
 * @param {readonly Peak[]} peaks @param {number} hz @param {number} cents
 * @returns {Peak | null}
 */
function peakNear(peaks, hz, cents) {
  const low = hz * 2 ** (-cents / 1200);
  const high = hz * 2 ** (cents / 1200);
  let a = 0;
  let z = peaks.length;
  while (a < z) {
    const mid = (a + z) >> 1;
    if (/** @type {{ hz: number }} */ (peaks[mid]).hz < low) a = mid + 1;
    else z = mid;
  }
  /** @type {Peak | null} */
  let best = null;
  for (let i = a; i < peaks.length; i += 1) {
    const peak = /** @type {Peak} */ (peaks[i]);
    if (peak.hz > high) break;
    if (!best || peak.db > best.db) best = peak;
  }
  return best;
}

/**
 * One struck key, measured.
 *
 * The strike is looked at `looks` times, a step apart, and the middle one of the answers is
 * given: where a room cancels a partial, or something else sounds for a moment, one look can
 * be far off, and the others are not.
 *
 * @param {Float32Array} sound   one channel; the key was struck `MEASURE.afterMs` before `from`, and nothing else was
 * @param {number} sampleRate
 * @param {number} pitch         the key that was struck, MIDI note number
 * @param {Object} [setup]
 * @param {number} [setup.from]  the first sample looked at (0); `measureLength` samples from there are needed
 * @param {number} [setup.before]  where the moment of the strike is not known: the first sample of a stretch as long as one look (`lookLength`) that ends before `from`, and before the strike if there was one. The key is then told only if it has newly begun to sound since, and hardly anything else has
 * @param {Partial<MeasureOptions>} [setup.options]
 * @returns {KeyTuning | null} null: the key cannot be told from this sound (too little of it, no partial of the key
 *   found, only such as a key an octave or a twelfth above gives as well, the octave below sounding as loud, something
 *   else sounding louder, or no two looks that agree)
 */
export function measureKey(sound, sampleRate, pitch, setup = {}) {
  const options = { ...MEASURE, ...setup.options };
  const from = setup.from ?? 0;
  if (pitch < LOW || pitch > HIGH || from < 0) return null;
  const { size, step } = windowFor(sampleRate, pitch, options);
  const before = setup.before ?? null;
  if (before !== null && (before < 0 || before + size > from)) return null;
  const past = before === null ? null : spectrumOf(sound, before, size, sampleRate, options);
  /** @type {KeyTuning[]} */
  const seen = [];
  for (let look = 0; look < options.looks; look += 1) {
    const at = from + look * step;
    if (at + size > sound.length) break;
    const one = lookAt(sound, at, size, sampleRate, pitch, options, past);
    if (one) seen.push(one);
  }
  if (seen.length === 0) return null;
  if (options.looks === 1) return /** @type {KeyTuning} */ (seen[0]);
  seen.sort((a, b) => a.cents - b.cents);
  // The middle look, if another agrees with it; of two looks, the clearer.
  for (const middle of seen.length === 2 ? [...seen].sort((a, b) => b.overDb - a.overDb) : [/** @type {KeyTuning} */ (seen[(seen.length - 1) >> 1])]) {
    if (seen.some((other) => other !== middle && Math.abs(other.cents - middle.cents) <= options.steadyCents)) return middle;
  }
  return null;
}

/**
 * One look at a struck key: one spectrum.
 * @param {Float32Array} sound @param {number} from @param {number} size @param {number} sampleRate @param {number} pitch
 * @param {MeasureOptions} options
 * @param {Float32Array | null} [past]   the spectrum of the sound before the strike, of the same size: then the key must have newly begun to sound
 * @returns {KeyTuning | null}
 */
function lookAt(sound, from, size, sampleRate, pitch, options, past = null) {
  const peaks = peaksOf(spectrumOf(sound, from, size, sampleRate, options), sampleRate / size, options, past);
  if (peaks.length === 0) return null;

  const equal = hertz(pitch);
  const typical = typicalInharmonicity(pitch);
  const count = Math.min(options.partials, Math.floor(options.maxHz / equal));
  if (count < 1) return null;
  /** @param {number} k @param {number} f0 @param {number} B */
  const place = (k, f0, B) => k * f0 * Math.sqrt(1 + B * k * k);

  // The search: where, and with how stiff a string, the most of the key's partials are found,
  // a loud one counting for more than a faint one (40 dB down: a tenth).
  const loudest = Math.max(...peaks.map((peak) => peak.db));
  let bestScore = 0;
  let f0 = equal;
  let B = typical;
  for (const stiff of STIFFNESSES) {
    for (let cents = -options.reachCents; cents <= options.reachCents; cents += options.stepCents) {
      const tried = equal * 2 ** (cents / 1200);
      let score = 0;
      for (let k = 1; k <= count; k += 1) {
        const hz = place(k, tried, stiff * typical);
        if (hz > options.maxHz) break;
        const peak = peakNear(peaks, hz, options.nearCents);
        if (!peak) continue;
        const off = (1200 * Math.log2(peak.hz / hz)) / options.nearCents;
        score += (1 - 0.5 * off * off) * Math.max(0.05, 10 ** ((peak.db - loudest) / 40));
      }
      // Of two places that find as many partials, the one nearer to concert pitch and to a typical string.
      score -= 1e-3 * (Math.abs(cents) / options.reachCents + Math.abs(Math.log(stiff)));
      if (score > bestScore) {
        bestScore = score;
        f0 = tried;
        B = stiff * typical;
      }
    }
  }
  if (!(bestScore > 0)) return null;

  // The partials found there say exactly: (f_k / k)² = f0² · (1 + B·k²) is a line in k².
  /** @type {{ k: number, hz: number, db: number, over: number, rise: number }[]} */
  let found = [];
  for (let round = 0; round < 3; round += 1) {
    found = [];
    for (let k = 1; k <= count; k += 1) {
      const hz = place(k, f0, B);
      if (hz > options.maxHz) break;
      const peak = peakNear(peaks, hz, round === 0 ? options.nearCents : options.holdCents);
      if (peak) found.push({ k, hz: peak.hz, db: peak.db, over: peak.over, rise: peak.rise });
    }
    if (found.length === 0) return null;
    for (let pass = 0; ; pass += 1) {
      const top = Math.max(...found.map((one) => one.db));
      // Too few partials to tell how stiff the string is: the typical string's stiffness stands.
      const fitB = found.length >= options.stiffFrom;
      if (!fitB) B = typical;
      let sw = 0;
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      for (const one of found) {
        // A partial 40 dB down weighs a tenth of the loudest.
        const w = 10 ** ((one.db - top) / 40);
        const x = one.k * one.k;
        const y = fitB ? (one.hz / one.k) ** 2 : (one.hz / one.k) ** 2 / (1 + B * x);
        sw += w;
        sx += w * x;
        sy += w * y;
        sxx += w * x * x;
        sxy += w * x * y;
      }
      if (fitB) {
        const den = sw * sxx - sx * sx;
        const slope = den > 0 ? (sw * sxy - sx * sy) / den : 0;
        const level = (sy - slope * sx) / sw;
        const stiff = level > 0 ? Math.min(options.stiffMost, Math.max(options.stiffLeast, slope / level / typical)) : 1;
        B = stiff * typical;
        // With the stiffness held within its bounds, the fundamental is what the partials then say.
        let sum = 0;
        for (const one of found) sum += 10 ** ((one.db - top) / 40) * ((one.hz / one.k) ** 2 / (1 + B * one.k * one.k));
        f0 = Math.sqrt(sum / sw);
      } else {
        f0 = Math.sqrt(sy / sw);
      }
      if (pass >= 3 || found.length <= 2) break;
      const errors = found.map((one) => Math.abs(1200 * Math.log2(one.hz / place(one.k, f0, B))));
      const worst = errors.indexOf(Math.max(...errors));
      if (/** @type {number} */ (errors[worst]) < options.agreeCents) break;
      found = found.filter((_, i) => i !== worst);
    }
  }

  // Hardly anything but partials that the octave or the twelfth above gives as well: it may be that key that sounds.
  const most = Math.min(options.partials, Math.floor(options.maxHz / place(1, f0, B)));
  const levelDb = Math.max(...found.map((one) => one.db));
  if (most > 1) {
    const amplitude = (/** @type {{ db: number }} */ one) => 10 ** ((one.db - levelDb) / 20);
    const whole = found.reduce((sum, one) => sum + amplitude(one), 0);
    for (const above of [2, 3]) {
      const apart = found.reduce((sum, one) => sum + (one.k % above === 0 ? 0 : amplitude(one)), 0);
      if (apart < options.apartShare * whole) return null;
    }
  }
  // The key an octave below has every partial of this one, and one more between each two. Where
  // those are as loud as this key's own, it is that key that was struck. (A key struck earlier
  // and ringing on under this one is far quieter by now.) Where the sound before is known, three
  // of them that have newly begun say so; of those that were there before, it takes half of all
  // there could be: three are found among the partials of any louder key that rings on, and
  // half of them only where it is the octave below itself that rings, its strings beating.
  if (pitch - 12 >= LOW) {
    const stiff = typicalInharmonicity(pitch - 12);
    let looked = 0;
    let between = 0;
    let begun = 0;
    for (let j = 1; j < 2 * most; j += 2) {
      const hz = place(j, f0 / 2, stiff);
      if (hz > options.maxHz) break;
      looked += 1;
      const peak = peakNear(peaks, hz, options.holdCents);
      const beside = found.filter((one) => one.k === (j - 1) / 2 || one.k === (j + 1) / 2).map((one) => one.db);
      if (!peak || peak.db < (beside.length ? Math.max(...beside) : levelDb) - options.belowDb) continue;
      between += 1;
      if (peak.rise >= options.riseDb) begun += 1;
    }
    const few = Math.min(3, Math.ceil(looked / 2));
    if (looked >= 2 && (past ? begun >= few || between >= Math.ceil(looked / 2) : between >= few)) return null;
  }
  // Something far louder that is no partial of this string: another key, or not a key (unless, where the sound
  // before is known, it was there before).
  for (const peak of peaks) {
    if (peak.db < levelDb + options.ownDb || peak.hz < 0.9 * f0 || peak.rise < options.riseDb) continue;
    const k = Math.max(1, Math.round(peak.hz / f0));
    let own = false;
    for (let j = Math.max(1, k - 2); j <= k + 1 && !own; j += 1) own = Math.abs(1200 * Math.log2(peak.hz / place(j, f0, B))) <= options.holdCents;
    if (!own) return null;
  }

  const overDb = Math.max(...found.map((one) => one.over));
  if (overDb < options.clearDb) return null;
  const cents = 1200 * Math.log2(f0 / equal);
  if (Math.abs(cents) > options.reachCents) return null;
  // How much of what sounds is this string's: of the peaks, each by its amplitude, the share that lies on a partial of
  // it. Where the sound before is known, only what has newly begun counts: a key struck earlier and ringing on, and
  // the room's own hum, were there before.
  let all = 0;
  let own = 0;
  for (const peak of peaks) {
    if (peak.rise < options.riseDb) continue;
    const weight = 10 ** ((peak.db - loudest) / 20);
    all += weight;
    const k = Math.max(1, Math.round(peak.hz / f0));
    for (let j = Math.max(1, k - 2); j <= k + 1; j += 1) {
      if (Math.abs(1200 * Math.log2(peak.hz / place(j, f0, B))) <= options.holdCents) {
        own += weight;
        break;
      }
    }
  }
  const share = all > 0 ? own / all : 0;
  if (past) {
    if (share < options.ownShare) return null;
    // One partial of sixteen is found for any key, somewhere within its reach, in the sound of any other.
    if (found.length < options.foundShare * most) return null;
    // And the key itself was struck now: it does not ring on from before.
    const amplitude = (/** @type {{ db: number }} */ one) => 10 ** ((one.db - levelDb) / 20);
    const begun = found.reduce((sum, one) => sum + (one.rise >= options.riseDb ? amplitude(one) : 0), 0);
    if (begun < options.ownShare * found.reduce((sum, one) => sum + amplitude(one), 0)) return null;
  }
  const spread = Math.sqrt(found.reduce((sum, one) => sum + (1200 * Math.log2(one.hz / place(one.k, f0, B))) ** 2, 0) / found.length);
  return { pitch, cents, stiffness: found.length >= options.stiffFrom ? B : null, partials: found.map((one) => one.k), spreadCents: spread, levelDb, overDb, share };
}

/** @typedef {Pick<KeyTuning, 'pitch' | 'cents' | 'stiffness'> & { partials?: readonly number[] }} Measured   what is kept of a key measured */

/**
 * @typedef {Object} Fitted
 * @property {Tuning} tuning
 * @property {number[]} used   the keys the curve goes through, rising
 * @property {number[]} odd    the keys left out: they did not agree with their neighbours
 */

/**
 * The value at `pitch` of the lines through these points, going on beyond the outermost as
 * their last line does, by at most `beyond`.
 * @param {readonly (readonly [number, number])[]} points   rising in pitch, at least one
 * @param {number} pitch @param {number} beyond
 */
function along(points, pitch, beyond) {
  const first = /** @type {readonly [number, number]} */ (points[0]);
  const last = /** @type {readonly [number, number]} */ (points[points.length - 1]);
  /** @param {readonly [number, number]} a @param {readonly [number, number]} b */
  const line = (a, b) => a[1] + ((b[1] - a[1]) * (pitch - a[0])) / (b[0] - a[0]);
  if (points.length === 1) return first[1];
  if (pitch <= first[0]) return first[1] + Math.max(-beyond, Math.min(beyond, line(first, /** @type {readonly [number, number]} */ (points[1])) - first[1]));
  if (pitch >= last[0]) return last[1] + Math.max(-beyond, Math.min(beyond, line(/** @type {readonly [number, number]} */ (points[points.length - 2]), last) - last[1]));
  for (let i = 1; i < points.length; i += 1) {
    const b = /** @type {readonly [number, number]} */ (points[i]);
    if (pitch <= b[0]) return line(/** @type {readonly [number, number]} */ (points[i - 1]), b);
  }
  return last[1];
}

/**
 * Where a key measured sounds, with the stiffness a curve gives it. A key that did not tell its
 * stiffness was measured from one partial, placed as a typical string would have it. The partial
 * is where it was heard: with another stiffness the fundamental is taken to be so much lower or
 * higher that the partial stays there.
 * @param {Measured} key @param {number} stiffness   by the curve
 * @returns {number} cents against equal temperament
 */
function centsBy(key, stiffness) {
  if (key.stiffness !== null) return key.cents;
  const k = key.partials?.[0] ?? 1;
  return key.cents + 600 * Math.log2((1 + typicalInharmonicity(key.pitch) * k * k) / (1 + stiffness * k * k));
}

/**
 * The curve over all 88 keys from the keys measured.
 *
 * Between two keys the tuning lies on the line between them; beyond the outermost it goes on
 * as the last line does, by at most `beyondCents`. One key alone gives every key its offset.
 * The stiffness is carried as a multiple of the typical string's, in the same way, level
 * beyond the outermost keys that told it; where no key told it, the typical string's stands.
 *
 * A key that lies further from the line between its neighbours than a piano's curve bends is
 * left out, the furthest first: another key was struck for it, or the measurement failed.
 *
 * @param {readonly Measured[]} measured   a key given twice counts as given last
 * @param {Partial<{ [K in keyof typeof CURVE]: number }>} [overrides]
 * @returns {Fitted | null} null: nothing was measured
 */
export function fitTuning(measured, overrides = {}) {
  const options = { ...CURVE, ...overrides };
  /** @type {Map<number, Measured>} */
  const byPitch = new Map();
  for (const one of measured) if (one.pitch >= LOW && one.pitch <= HIGH && Number.isFinite(one.cents)) byPitch.set(one.pitch, one);
  let keys = [...byPitch.values()].sort((a, b) => a.pitch - b.pitch);
  if (keys.length === 0) return null;

  /** @type {number[]} */
  const odd = [];
  while (keys.length >= 3) {
    let worst = -1;
    let most = 1;
    keys.forEach((key, i) => {
      const before = keys[i - 1];
      const after = keys[i + 1];
      // An inner key against the line between its neighbours; an end key against the key beside it.
      const expected = before && after ? before.cents + ((after.cents - before.cents) * (key.pitch - before.pitch)) / (after.pitch - before.pitch) : /** @type {{ cents: number }} */ (before ?? after).cents;
      const share = Math.abs(key.cents - expected) / (before && after ? options.oddCents : options.oddEndCents);
      if (share > most) {
        most = share;
        worst = i;
      }
    });
    if (worst < 0) break;
    odd.push(/** @type {{ pitch: number }} */ (keys[worst]).pitch);
    keys = keys.filter((_, i) => i !== worst);
  }

  const stiffAt = keys.filter((key) => key.stiffness !== null && key.stiffness > 0).map((key) => /** @type {const} */ ([key.pitch, Math.log(/** @type {number} */ (key.stiffness) / typicalInharmonicity(key.pitch))]));
  /** @param {number} pitch @returns {number} the stiffness the curve gives this key */
  const stiffnessAt = (pitch) => typicalInharmonicity(pitch) * (stiffAt.length ? Math.exp(along(stiffAt, pitch, 0)) : 1);
  const centsAt = keys.map((key) => /** @type {const} */ ([key.pitch, centsBy(key, stiffnessAt(key.pitch))]));
  /** @type {Tuning} */
  const tuning = { cents: [], b: [] };
  for (let pitch = LOW; pitch <= HIGH; pitch += 1) {
    tuning.cents.push(along(centsAt, pitch, options.beyondCents));
    tuning.b.push(stiffnessAt(pitch));
  }
  return { tuning, used: keys.map((key) => key.pitch), odd: odd.sort((a, b) => a - b) };
}

/**
 * @param {unknown} value
 * @returns {value is Tuning} a curve as `buildTable` takes it: 88 offsets that are numbers, 88 stiffnesses above zero
 */
export function isTuning(value) {
  if (!value || typeof value !== 'object') return false;
  const { cents, b } = /** @type {{ cents?: unknown, b?: unknown }} */ (value);
  return Array.isArray(cents) && Array.isArray(b) && cents.length === KEYS && b.length === KEYS && cents.every((c) => Number.isFinite(c)) && b.every((x) => Number.isFinite(x) && x > 0);
}

// ── A calibration, and what is kept of it ──────────────────────────────────────────────────────

/** The keys the curve is measured by: the seven Cs from C1 to C7, one in each octave. */
export const RUN_KEYS = Object.freeze([24, 36, 48, 60, 72, 84, 96]);

/** A run's curve is taken when it goes through at least so many keys. */
export const RUN_LEAST = 3;

/**
 * When a key that was played by itself has a place of its own: from `fromCents` off the curve.
 * Nearer than that the ear, which takes partials within 30 cents, hears it where the curve has
 * it. At more than `mostCents` it lies nearer to the key beside it, and is not taken for this one.
 * Two strikes agree within `agreeCents`.
 */
export const OWN = Object.freeze({ fromCents: 25, mostCents: 50, agreeCents: 10 });

/**
 * @param {Tuning} line   the curve
 * @param {Measured} key
 * @returns {number} how far the key sounds from the curve, cents (negative: lower)
 */
export const offLine = (line, key) => centsBy(key, /** @type {number} */ (line.b[key.pitch - LOW])) - /** @type {number} */ (line.cents[key.pitch - LOW]);

/**
 * @typedef {Object} KeptTuning   what is kept of a calibration: the keys as they were measured. The curve is drawn from them anew (`tuningOf`)
 * @property {number} at          when the curve's keys were measured, ms since 1970
 * @property {{ pitch: number, cents: number, stiffness: number | null, partials: number[] }[]} keys   those the curve goes through
 * @property {{ pitch: number, off: number }[]} [single]   the keys played one by one, rising: how far each sounds from the curve, cents. So kept, they stay right when the curve is measured anew
 * @property {true} [off]         the app listens at concert pitch for now, the keys kept to be listened by again; left out: it listens by them
 */

/**
 * @param {unknown} value
 * @returns {value is KeptTuning}
 */
export function isKeptTuning(value) {
  if (typeof value !== 'object' || value === null) return false;
  const { at, keys, off, single = [] } = /** @type {Record<string, unknown>} */ (value);
  if (typeof at !== 'number' || !Number.isFinite(at) || !Array.isArray(keys) || keys.length === 0 || keys.length > KEYS) return false;
  if (off !== undefined && off !== true) return false;
  if (!Array.isArray(single) || single.length > KEYS) return false;
  const placed = single.every((key) => {
    if (typeof key !== 'object' || key === null) return false;
    const { pitch, off: cents } = /** @type {Record<string, unknown>} */ (key);
    return typeof pitch === 'number' && Number.isInteger(pitch) && pitch >= LOW && pitch <= HIGH && typeof cents === 'number' && Math.abs(cents) <= OWN.mostCents;
  });
  if (!placed) return false;
  return keys.every((key) => {
    if (typeof key !== 'object' || key === null) return false;
    const { pitch, cents, stiffness, partials } = /** @type {Record<string, unknown>} */ (key);
    return (
      typeof pitch === 'number' && Number.isInteger(pitch) && pitch >= LOW && pitch <= HIGH &&
      typeof cents === 'number' && Math.abs(cents) <= MEASURE.reachCents &&
      (stiffness === null || (typeof stiffness === 'number' && stiffness > 0 && stiffness < 1)) &&
      Array.isArray(partials) && partials.length <= MEASURE.partials && partials.every((k) => typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= MEASURE.partials)
    );
  });
}

/**
 * @typedef {Object} KeptCurve   what is listened by, drawn from what is kept
 * @property {Tuning} tuning     where each key is listened for: the curve, and the keys with places of their own where they sound
 * @property {Tuning} line       the curve alone
 * @property {number[]} used     the keys the curve goes through
 * @property {number[]} own      the keys with places of their own, rising
 */

/**
 * The curve of what is kept, whether it is listened by or not, with the keys that have places of their own.
 * @param {KeptTuning | null} kept
 * @returns {KeptCurve | null} null: nothing is kept, or too few of the curve's keys agree
 */
export function tuningOf(kept) {
  const fitted = kept ? fitTuning(kept.keys) : null;
  if (!kept || !fitted || fitted.used.length < RUN_LEAST) return null;
  const line = fitted.tuning;
  const apart = (kept.single ?? []).filter((key) => Math.abs(key.off) > OWN.fromCents);
  if (apart.length === 0) return { tuning: line, line, used: fitted.used, own: [] };
  const cents = [...line.cents];
  for (const key of apart) cents[key.pitch - LOW] = /** @type {number} */ (line.cents[key.pitch - LOW]) + key.off;
  return { tuning: { cents, b: line.b }, line, used: fitted.used, own: apart.map((key) => key.pitch) };
}

/** @param {Tuning} tuning @returns {number} where the A above middle C sounds, Hz */
export const pitchOfA = (tuning) => 440 * 2 ** (/** @type {number} */ (tuning.cents[69 - LOW]) / 1200);

/**
 * When keys that sound and are not taken say that the piano is not where the ear listens:
 * of the last `last` such strikes there are at least `least`, their middle lies `offCents` or
 * more from where the ear listens, and `share` of them lie within `withinCents` of it. (They
 * may all be strikes of one key: where nothing is taken the music waits at one note.) A wrong key struck is seldom measured as the right one, and then anywhere; a
 * key more than `mostCents` from where the ear listens is as likely the key beside the one
 * waited for, on a piano that is off the other way, and says nothing.
 */
export const OFF_PITCH = Object.freeze({ last: 8, least: 4, offCents: 20, mostCents: 60, withinCents: 15, share: 0.75 });

/**
 * @param {readonly { pitch: number, cents: number }[]} heard   keys that were waited for, sounded and were not taken, the newest last
 * @param {Tuning | null} tuning   what the ear listens by; null: concert pitch
 * @param {Partial<Record<keyof typeof OFF_PITCH, number>>} [overrides]
 * @returns {number | null} how far the piano lies from where the ear listens, cents (negative: lower); null: nothing says that it does
 */
export function offPitch(heard, tuning, overrides = {}) {
  const rule = { ...OFF_PITCH, ...overrides };
  const lately = heard
    .map((one) => ({ pitch: one.pitch, off: one.cents - (tuning ? /** @type {number} */ (tuning.cents[one.pitch - LOW]) : 0) }))
    .filter((one) => Math.abs(one.off) <= rule.mostCents)
    .slice(-rule.last);
  if (lately.length < rule.least) return null;
  const off = lately.map((one) => one.off).sort((a, b) => a - b);
  const half = off.length >> 1;
  const median = off.length % 2 ? /** @type {number} */ (off[half]) : (/** @type {number} */ (off[half - 1]) + /** @type {number} */ (off[half])) / 2;
  if (Math.abs(median) < rule.offCents) return null;
  return off.filter((one) => Math.abs(one - median) <= rule.withinCents).length >= rule.share * off.length ? median : null;
}
