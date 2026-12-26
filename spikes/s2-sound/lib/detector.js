/**
 * The detector's judgement: given what `features.js` hears and the keys the app is waiting
 * for, say "they have been struck", or say nothing.
 *
 * It does not name the notes that sound. It asks a narrower question about each expected key,
 * and that is what keeps it small and quick:
 *
 * 1. **Did partials of this key just rise?** A partial has risen when it stands clear and is
 *    `riseDb` louder than it was at any moment between 150 and 50 ms ago. A ringing string
 *    does not rise; a struck one does.
 * 2. **Are they this key's own?** Partials it shares with the other expected keys are left
 *    out, since those keys account for them. Of the rest, at least two must have risen, and
 *    their numbers must have no common divisor: the 2nd, 4th and 6th partial alone are what
 *    the octave above would give, the 3rd and 6th what the fifth above would.
 * 3. **Do they sit where one string would put them?** The partials of the key a whole tone
 *    away come close to this key's 8th to 10th, but they drift across them much faster than
 *    a stiff string's do.
 * 4. **Was it a lower key instead?** Every partial of a key is also a partial of the key an
 *    octave, a twelfth or two octaves below. If that lower key shows partials of its own
 *    that have just risen, it is what was struck.
 *
 * All expected keys must pass within `chordMs` of each other. In a chord the other keys cover
 * or crowd most of a key's partials, so there one partial of its own is enough if a second
 * partial rose with it. A key that was expected in the step before counts only once its
 * partials have stopped rising and rise again: a held note is not a repeated note. Nothing
 * that rose before a question was asked is an answer to it.
 *
 * **How strict it is, is a setting.** `DETECTOR` is the strict one: the numbers above, and every
 * key of a chord. `LENIENT` is the one for sound input where a missed key is worse than a wrong
 * one accepted (decision D5): a partial has risen at 2 dB already, and a chord of three or four
 * keys counts when all but one of its keys pass, of five or more when all but two do. Such a
 * chord is asked for again with each key left out in turn, the keys that are left judged among
 * themselves, and the first yes is taken. A wrong or a missing key in a chord then passes, by
 * intent; a single key and an interval are judged as before.
 *
 * What it cannot do, by construction:
 * - tell an expected key from the overtones of another expected key when all its usable
 *   partials are shared (C4 over C3, or over C2). Such a key is taken on trust once the
 *   others are heard;
 * - hear a key struck again while it still sounds at about the same strength: its partials
 *   then change in phase and hardly in size, and only size is looked at here.
 *
 * The strict setting was shaped on a stand-in piano; the lenient setting was chosen on the
 * recording of 2026-12-11. See the README for what was measured on both. The app's detector
 * is `src/input/detect.js`.
 *
 * Pure.
 */

import { hertz } from './dsp.js';
import { HIGH, KEYS, LOW, partialHz, typicalInharmonicity } from './features.js';

export const DETECTOR = Object.freeze({
  riseDb: 6, // a partial this much louder than before has risen
  settleDb: 2, // under this it has stopped rising
  nearMs: 50, // "before" is the loudest moment between farMs and nearMs ago
  farMs: 150,
  gatherMs: 35, // partials of one strike may rise this far apart
  chordMs: 100, // keys of one chord may be struck this far apart
  confirmMs: 18, // how long a key waits for a lower key's own partials once one of them has shown
  sharedCents: 40, // closer than this to another expected key's partial: shared
  slackCents: 10, // how far two partials of one string may disagree about its tuning
  below: Object.freeze([12, 19, 24]), // semitones down to the keys whose partials cover this one's
  spare: 0, // of a chord of three or four keys, how many may go unheard
  spareMany: 0, // the same of a chord of five or more
});

/**
 * The lenient setting, laid over `DETECTOR`: `weigh(analysis, LENIENT)`. Fewer steps are
 * missed, more wrong keys are accepted; the README has both in numbers.
 */
export const LENIENT = Object.freeze({
  riseDb: 2,
  settleDb: 1,
  spare: 1,
  spareMany: 2,
});

/** @typedef {typeof DETECTOR} DetectorOptions */
/** @typedef {import('./features.js').Analysis} Analysis */

/**
 * @typedef {Object} Evidence   an analysis plus, per frame and key, which partials have risen
 * @property {Analysis} analysis
 * @property {Uint8Array} risen     `count × KEYS`, one bit per slot: clear, and risen by `riseDb`
 * @property {Uint8Array} rising    `count × KEYS`, one bit per slot: still louder than before by `settleDb`
 * @property {DetectorOptions} options
 * @property {number} hopMs
 */

/**
 * @param {Analysis} analysis
 * @param {Partial<DetectorOptions>} [overrides]
 * @returns {Evidence}
 */
export function weigh(analysis, overrides = {}) {
  const options = { ...DETECTOR, ...overrides };
  const { table, count, level, clear } = analysis;
  const { slots } = table;
  const per = KEYS * slots;
  const hopMs = (table.hop / table.sampleRate) * 1000;
  const near = Math.max(1, Math.round(options.nearMs / hopMs));
  const far = Math.max(near + 1, Math.round(options.farMs / hopMs));
  const risen = new Uint8Array(count * KEYS);
  const rising = new Uint8Array(count * KEYS);
  const queue = new Int32Array(far + 2); // frames, their levels falling: the front is the loudest in the window
  for (let key = 0; key < KEYS; key += 1) {
    const used = /** @type {unknown[]} */ (table.keys[key]).length;
    for (let s = 0; s < used; s += 1) {
      const at = key * slots + s;
      let head = 0;
      let tail = 0;
      for (let t = near; t < count; t += 1) {
        // The frame that enters the window "between far and near ago" is t − near.
        const entering = t - near;
        const value = /** @type {number} */ (level[entering * per + at]);
        while (tail > head && /** @type {number} */ (level[/** @type {number} */ (queue[tail - 1]) * per + at]) <= value) tail -= 1;
        queue[tail] = entering;
        tail += 1;
        if (/** @type {number} */ (queue[head]) < t - far) head += 1;
        if (tail > far) {
          // Keep the queue at the front of its buffer.
          queue.copyWithin(0, head, tail);
          tail -= head;
          head = 0;
        }
        const rise = /** @type {number} */ (level[t * per + at]) - /** @type {number} */ (level[/** @type {number} */ (queue[head]) * per + at]);
        if (rise >= options.settleDb) rising[t * KEYS + key] = /** @type {number} */ (rising[t * KEYS + key]) | (1 << s);
        if (rise >= options.riseDb && /** @type {number} */ (clear[t * KEYS + key]) & (1 << s)) {
          risen[t * KEYS + key] = /** @type {number} */ (risen[t * KEYS + key]) | (1 << s);
        }
      }
    }
  }
  return { analysis, risen, rising, options, hopMs };
}

/** @param {number} a @param {number} b @returns {number} */
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** @param {number} bits @returns {number} */
function countBits(bits) {
  let count = 0;
  for (let rest = bits; rest; rest &= rest - 1) count += 1;
  return count;
}

/**
 * @typedef {Object} Suspect   a key to look for, and which of its partials tell
 * @property {number} key        index from A0
 * @property {number} own        bits of the slots no other expected key accounts for
 * @property {number} need       how many of those must have risen
 * @property {number} divisor    the common divisor of their partial numbers: what the risen ones must come down to
 * @property {number[]} numbers  partial number of each slot
 * @property {number[]} stretch  cents each slot's partial lies above its harmonic place, for a typical string
 */

/**
 * @param {Evidence} evidence
 * @returns {{ firstAccept: (expected: readonly number[], previous: readonly number[], from: number, to: number) => number | null, frameAt: (sample: number) => number }}
 */
export function createListener(evidence) {
  const { analysis, risen, rising, options, hopMs } = evidence;
  const { table, count, cents, ends } = analysis;
  const { slots } = table;
  const gather = Math.max(1, Math.round(options.gatherMs / hopMs));
  const chord = Math.max(1, Math.round(options.chordMs / hopMs));
  const memory = Math.max(1, Math.round(options.farMs / hopMs)); // as long as a strike keeps its partials "risen"
  const confirm = Math.max(1, Math.round(options.confirmMs / hopMs));

  /**
   * @param {number} pitch @param {readonly number[]} others   the keys that are expected besides
   * @returns {Suspect}
   */
  const suspect = (pitch, others) => {
    const key = pitch - LOW;
    const list = /** @type {import('./features.js').Slot[]} */ (table.keys[key]);
    let own = 0;
    list.forEach((slot, s) => {
      const shared = others.some((other) => {
        if (other === pitch) return false;
        const ratio = slot.hz / hertz(other, table.options.a4);
        for (let j = Math.max(1, Math.floor(ratio) - 2); j <= Math.ceil(ratio) + 1; j += 1) {
          if (Math.abs(1200 * Math.log2(slot.hz / partialHz(other, j, table.options.a4))) <= options.sharedCents) return true;
        }
        return false;
      });
      if (!shared) own |= 1 << s;
    });
    const numbers = list.map((slot) => slot.k);
    let divisor = 0;
    numbers.forEach((k, s) => {
      if (own & (1 << s)) divisor = gcd(divisor, k);
    });
    const B = typicalInharmonicity(pitch);
    return { key, own, need: Math.min(2, countBits(own)), divisor, numbers, stretch: numbers.map((k) => 600 * Math.log2(1 + B * k * k)) };
  };

  /** @type {Map<string, { suspects: Suspect[], lower: Suspect[][] }>} */
  const plans = new Map();
  /** @param {readonly number[]} expected */
  const planFor = (expected) => {
    const pitches = [...new Set(expected)].filter((pitch) => pitch >= LOW && pitch <= HIGH).sort((a, b) => a - b);
    const name = pitches.join(' ');
    let plan = plans.get(name);
    if (!plan) {
      plan = {
        suspects: pitches.map((pitch) => suspect(pitch, pitches)),
        lower: pitches.map((pitch) =>
          options.below
            .map((down) => pitch - down)
            .filter((low) => low >= LOW && !pitches.includes(low))
            .map((low) => suspect(low, pitches))
            .filter((low) => low.need > 0),
        ),
      };
      plans.set(name, plan);
    }
    return plan;
  };

  const found = new Int16Array(slots);
  /**
   * Has this key just been struck, going by its own partials?
   * @param {Suspect} who @param {number} t   frame
   * @param {boolean} inChord   other keys are expected with it
   * @param {number} since      no frame before this one counts
   * @returns {boolean}
   */
  const struck = (who, t, inChord, since) => {
    if (!who.need) return false;
    let bits = 0;
    let any = 0;
    const first = Math.max(0, t - gather, since);
    for (let f = t; f >= first; f -= 1) {
      const all = /** @type {number} */ (risen[f * KEYS + who.key]);
      any |= all;
      const now = all & who.own & ~bits;
      if (!now) continue;
      for (let s = 0; s < slots; s += 1) {
        if (now & (1 << s)) found[s] = /** @type {number} */ (cents[f * KEYS * slots + who.key * slots + s]);
      }
      bits |= now;
    }
    if (!bits) return false;
    if (inChord && countBits(bits) < who.need) {
      // In a chord the other keys cover or crowd most of a key's partials, and two of its own
      // seldom stand clear in time. One is taken, if a second partial rose with it and the one
      // is not what the octave or the twelfth above would give as well.
      let divisor = 0;
      for (let s = 0; s < slots; s += 1) if (bits & (1 << s)) divisor = gcd(divisor, /** @type {number} */ (who.numbers[s]));
      if (divisor % 2 === 0 && who.divisor % 2 !== 0) return false;
      if (divisor % 3 === 0 && who.divisor % 3 !== 0) return false;
      return countBits(any) >= 2;
    }
    if (countBits(bits) < who.need) return false;
    // The longest run of risen partials that agree about the string's tuning.
    for (let start = 0; start < slots; start += 1) {
      if (!(bits & (1 << start))) continue;
      let last = start;
      let size = 1;
      let divisor = /** @type {number} */ (who.numbers[start]);
      for (let s = start + 1; s < slots; s += 1) {
        if (!(bits & (1 << s))) continue;
        const expected = /** @type {number} */ (who.stretch[s]) - /** @type {number} */ (who.stretch[last]);
        const measured = /** @type {number} */ (found[s]) - /** @type {number} */ (found[last]);
        if (measured < 0.3 * expected - options.slackCents || measured > 3 * expected + options.slackCents) continue;
        last = s;
        size += 1;
        divisor = gcd(divisor, /** @type {number} */ (who.numbers[s]));
      }
      if (size >= who.need && divisor === who.divisor) return true;
    }
    return false;
  };

  /**
   * Has one of this key's own partials risen? Less than `struck`, and sooner.
   * @param {Suspect} who @param {number} t
   */
  const stirring = (who, t) => {
    for (let f = t; f >= Math.max(0, t - gather); f -= 1) if (/** @type {number} */ (risen[f * KEYS + who.key]) & who.own) return true;
    return false;
  };

  /**
   * The first frame in `from ≤ t < to` at which every one of these keys counts as struck.
   * @param {readonly number[]} expected @param {readonly number[]} previous
   * @param {number} from @param {number} to
   * @returns {number | null}
   */
  const allStruck = (expected, previous, from, to) => {
    const plan = planFor(expected);
    const { suspects, lower } = plan;
    if (!suspects.some((who) => who.need > 0)) return null;
    const inChord = suspects.length > 1;
    const armed = suspects.map((who) => !previous.includes(who.key + LOW));
    const since = suspects.map(() => Math.max(0, from)); // what rose before the question was asked, or before the key was let be, is not an answer to it
    const last = suspects.map(() => -1);
    const passing = suspects.map(() => -1); // since which frame the key has been passing its own test
    const lowerAt = suspects.map(() => -Infinity); // when a lower key was last heard to be struck
    const start = Math.max(0, from);
    const end = Math.min(to, count);
    // A lower key struck shortly before `from` still explains partials that are rising now.
    for (let t = Math.max(0, start - memory); t < end; t += 1) {
      let all = t >= start;
      for (let i = 0; i < suspects.length; i += 1) {
        const who = /** @type {Suspect} */ (suspects[i]);
        if (!who.need) continue; // taken on trust: every usable partial is shared
        const lows = /** @type {Suspect[]} */ (lower[i]);
        if (lows.some((low) => struck(low, t, false, 0))) lowerAt[i] = t;
        if (t < start) continue;
        if (!armed[i]) {
          if (/** @type {number} */ (rising[t * KEYS + who.key]) === 0) {
            armed[i] = true;
            since[i] = t;
          }
        } else if (struck(who, t, inChord, /** @type {number} */ (since[i]))) {
          if (/** @type {number} */ (passing[i]) < 0) passing[i] = t;
          const explained = t - /** @type {number} */ (lowerAt[i]) <= memory;
          const inDoubt = t - /** @type {number} */ (passing[i]) < confirm && lows.some((low) => stirring(low, t));
          if (explained) last[i] = -1;
          else if (!inDoubt) last[i] = t;
        } else {
          passing[i] = -1;
        }
        if (/** @type {number} */ (last[i]) < 0 || t - /** @type {number} */ (last[i]) > chord) all = false;
      }
      if (all) return t;
    }
    return null;
  };

  return {
    /** @param {number} sample @returns {number} the first frame whose window has heard this sample */
    frameAt(sample) {
      if (!count) return 0;
      const first = /** @type {number} */ (ends[0]);
      return Math.max(0, Math.min(count, Math.ceil((sample - first) / table.hop)));
    },

    /**
     * The first frame in `from ≤ t < to` at which the expected keys count as struck. With
     * `spare` or `spareMany` set, a chord also counts when all but that many of its keys do.
     * @param {readonly number[]} expected   MIDI note numbers
     * @param {readonly number[]} previous   what was expected until `from`: its keys must be struck anew
     * @param {number} from @param {number} to   frames
     * @returns {number | null}
     */
    firstAccept(expected, previous, from, to) {
      let first = allStruck(expected, previous, from, to);
      const pitches = [...new Set(expected)].filter((pitch) => pitch >= LOW && pitch <= HIGH).sort((a, b) => a - b);
      const spare = Math.min(pitches.length - 2, pitches.length >= 5 ? options.spareMany : pitches.length >= 3 ? options.spare : 0);
      if (spare > 0) {
        // Only a yes before the one already found is of interest.
        for (const part of leavingOut(pitches, spare)) first = allStruck(part, previous, from, first ?? to) ?? first;
      }
      return first;
    },
  };
}

/**
 * Every way to leave `count` of these keys out.
 * @param {readonly number[]} keys @param {number} count
 * @returns {number[][]}
 */
function leavingOut(keys, count) {
  if (count <= 0) return [[...keys]];
  /** @type {number[][]} */
  const parts = [];
  // The first key that is left out is chosen in rising order, so no part comes twice.
  /** @param {number} from @param {number[]} kept @param {number} left */
  const choose = (from, kept, left) => {
    if (left === 0) {
      parts.push([...kept, ...keys.slice(from)]);
      return;
    }
    for (let i = from; i <= keys.length - left; i += 1) choose(i + 1, [...kept, ...keys.slice(from, i)], left - 1);
  };
  choose(0, [], count);
  return parts;
}
