/**
 * Strikes found in the sound alone, when the key is known and the moment is not.
 *
 * The notes of a piano are learned from strikes whose key and moment are known (`notes.js`).
 * Where a cable tells the moment, that is used. Where there is none, the moment is read from
 * the sound, by way of notes that are already in hand: the typical notes of a piano not yet
 * heard (`typicalNotes`), or the learned notes that are to be brought up to date.
 *
 * - `strikesInOrder`: a run of keys played in a known order, every key at an unknown moment
 *   (a person strikes every key from the lowest to the highest). Each key is laid where the
 *   frames best show a rise of its own note, all of them in order and apart from each other.
 * - `strikeNear`: one strike of a known key near a known frame (a step that has just been
 *   accepted).
 *
 * As in spike S4 (`spikes/s4-learned-notes/lib/strikes.js`), where it was measured.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { shapeOf } from './note-ear.js';
import { LOW } from './notes.js';

export const STRIKES = Object.freeze({
  overMs: 70, // a rise is the key's mean pick-up over this long, less the same before it
  apartMs: 180, // two strikes of a run are at least this far apart
  foot: 0.15, // a strike begins where the key's pick-up first passes this share of its peak
  peakMs: 150, // the peak is looked for this long after the rise is seen
  backMs: 120, // and the foot this long before the peak
  lagMs: 27, // the foot is seen this long after the strike begins to sound
  sure: 4, // a strike of a run counts as found when its rise is this many times the room's
});

/**
 * How much of each frame one key's forms pick up: the length of what `judge.project` gives
 * for the key.
 * @param {{ frames: number, bins: number, data: Float32Array }} flux
 * @param {import('./notes.js').Notes} notes
 * @param {number} key
 * @param {number} [from] @param {number} [to]   frames, `to` not included
 * @returns {Float64Array} one number per frame from `from`
 */
export function pickUp(flux, notes, key, from = 0, to = flux.frames) {
  const { bins, forms, data } = notes;
  const out = new Float64Array(Math.max(0, to - from));
  for (let f = Math.max(0, from); f < Math.min(to, flux.frames); f += 1) {
    let sum = 0;
    for (let j = 0; j < forms; j += 1) {
      const row = ((key - LOW) * forms + j) * bins;
      let dot = 0;
      for (let b = 0; b < bins; b += 1) dot += /** @type {number} */ (data[row + b]) * /** @type {number} */ (flux.data[f * bins + b]);
      sum += dot * dot;
    }
    out[f - from] = Math.sqrt(sum);
  }
  return out;
}

/**
 * Where a strike begins, from the key's pick-up around it: back from the peak to its foot.
 * @param {Float64Array} trace   the key's pick-up per frame
 * @param {number} at            a frame in which the strike is already seen, counted in the trace
 * @param {Partial<typeof STRIKES>} [options]
 * @param {Partial<import('./note-ear.js').EarOptions>} [ear]
 * @returns {{ frame: number, peak: number }} the first frame that shows the strike, and the peak of the pick-up
 */
export function footOf(trace, at, options = {}, ear) {
  const { foot, peakMs, backMs } = { ...STRIKES, ...options };
  const shape = shapeOf(ear);
  const frames = (/** @type {number} */ ms) => Math.round(((ms / 1000) * shape.rate) / shape.hop);
  let top = Math.max(0, Math.min(trace.length - 1, at));
  for (let f = top; f <= Math.min(trace.length - 1, at + frames(peakMs)); f += 1) if (/** @type {number} */ (trace[f]) > /** @type {number} */ (trace[top])) top = f;
  const peak = /** @type {number} */ (trace[top]);
  let first = top;
  const floor = Math.max(0, top - frames(backMs));
  while (first > floor && /** @type {number} */ (trace[first - 1]) > foot * peak) first -= 1;
  return { frame: first, peak };
}

/**
 * The sample at which a strike begins to sound, from the first frame that shows it.
 * @param {number} frame @param {Partial<typeof STRIKES>} [options] @param {Partial<import('./note-ear.js').EarOptions>} [ear]
 */
export function sampleOf(frame, options = {}, ear) {
  const { lagMs } = { ...STRIKES, ...options };
  const shape = shapeOf(ear);
  return frame * shape.hop + shape.window - (lagMs / 1000) * shape.rate;
}

/**
 * A run of keys played in a known order.
 *
 * @param {{ frames: number, bins: number, data: Float32Array }} flux
 * @param {readonly number[]} keys            in the order played
 * @param {import('./notes.js').Notes} notes  notes in hand: typical, or learned before
 * @param {ArrayLike<number>} levels          per key: what its forms pick up from the room alone (`levelsOf`)
 * @param {Object} [options]
 * @param {Partial<typeof STRIKES>} [options.strikes]
 * @param {Partial<import('./note-ear.js').EarOptions>} [options.ear]
 * @returns {{ key: number, sample: number, rise: number, found: boolean }[]}
 *   one per key, in order. `rise`: in units of the room; `found`: it is at least `sure`
 */
export function strikesInOrder(flux, keys, notes, levels, options = {}) {
  const settings = { ...STRIKES, ...options.strikes };
  const shape = shapeOf(options.ear);
  const frames = (/** @type {number} */ ms) => Math.max(1, Math.round(((ms / 1000) * shape.rate) / shape.hop));
  const over = frames(settings.overMs);
  const apart = frames(settings.apartMs);
  const count = flux.frames;
  /** @type {Map<number, { trace: Float64Array, rise: Float64Array }>} */
  const seen = new Map();
  for (const key of new Set(keys)) {
    const trace = pickUp(flux, notes, key);
    const sums = new Float64Array(count + 1);
    for (let f = 0; f < count; f += 1) sums[f + 1] = /** @type {number} */ (sums[f]) + /** @type {number} */ (trace[f]);
    const mean = (/** @type {number} */ a, /** @type {number} */ b) => (/** @type {number} */ (sums[Math.min(count, Math.max(0, b))]) - /** @type {number} */ (sums[Math.min(count, Math.max(0, a))])) / over;
    const rise = new Float64Array(count);
    for (let f = 0; f < count; f += 1) rise[f] = (mean(f, f + over) - mean(f - over, f)) / /** @type {number} */ (levels[key - LOW]);
    seen.set(key, { trace, rise });
  }
  // best[i][f]: the most that the keys up to i can show with key i laid at or before frame f.
  const n = keys.length;
  /** @type {Float64Array[]} */
  const best = [];
  /** @type {Int32Array[]} */
  const where = [];
  for (let i = 0; i < n; i += 1) {
    const { rise } = /** @type {{ rise: Float64Array }} */ (seen.get(/** @type {number} */ (keys[i])));
    const row = new Float64Array(count).fill(-Infinity);
    const from = new Int32Array(count).fill(-1);
    const before = best[i - 1];
    for (let f = 0; f < count; f += 1) {
      const lead = i === 0 ? 0 : f >= apart ? /** @type {number} */ (/** @type {Float64Array} */ (before)[f - apart]) : -Infinity;
      const here = lead + /** @type {number} */ (rise[f]);
      if (f > 0 && /** @type {number} */ (row[f - 1]) >= here) {
        row[f] = /** @type {number} */ (row[f - 1]);
        from[f] = /** @type {number} */ (from[f - 1]);
      } else {
        row[f] = here;
        from[f] = f;
      }
    }
    best.push(row);
    where.push(from);
  }
  /** @type {{ key: number, sample: number, rise: number, found: boolean }[]} */
  const out = [];
  let f = count - 1;
  for (let i = n - 1; i >= 0; i -= 1) {
    const at = f >= 0 ? /** @type {number} */ (/** @type {Int32Array} */ (where[i])[f]) : -1;
    const key = /** @type {number} */ (keys[i]);
    const { trace, rise } = /** @type {{ trace: Float64Array, rise: Float64Array }} */ (seen.get(key));
    if (at < 0) out.push({ key, sample: 0, rise: 0, found: false });
    else {
      const { frame } = footOf(trace, at, settings, options.ear);
      const height = /** @type {number} */ (rise[at]);
      out.push({ key, sample: sampleOf(frame, settings, options.ear), rise: height, found: height >= settings.sure });
    }
    f = at - apart;
  }
  return out.reverse();
}

/**
 * One strike of a known key near a known frame.
 *
 * @param {{ frames: number, bins: number, data: Float32Array }} flux
 * @param {import('./notes.js').Notes} notes
 * @param {number} key
 * @param {number} frame   a frame in which the strike is already seen (that of the yes)
 * @param {Object} [options]
 * @param {Partial<typeof STRIKES>} [options.strikes]
 * @param {Partial<import('./note-ear.js').EarOptions>} [options.ear]
 * @returns {{ sample: number, peak: number }}
 */
export function strikeNear(flux, notes, key, frame, options = {}) {
  const settings = { ...STRIKES, ...options.strikes };
  const shape = shapeOf(options.ear);
  const frames = (/** @type {number} */ ms) => Math.round(((ms / 1000) * shape.rate) / shape.hop);
  const from = Math.max(0, frame - frames(settings.backMs) - 2);
  const trace = pickUp(flux, notes, key, from, Math.min(flux.frames, frame + frames(settings.peakMs) + 2));
  const { frame: first, peak } = footOf(trace, frame - from, settings, options.ear);
  return { sample: sampleOf(first + from, settings, options.ear), peak };
}
