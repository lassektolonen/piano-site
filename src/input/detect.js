/**
 * The judgement of sound input: given what the ear hears (src/input/ear.js) and the keys the
 * app is waiting for, say "they have been struck", or say nothing.
 *
 * It does not name the notes that sound. It asks a narrower question about each expected key,
 * and that is what keeps it small and quick:
 *
 * 1. **Did partials of this key just rise?** A partial has risen when it stands clear and is
 *    `riseDb` louder than it was at any moment between 150 and 50 ms ago. A ringing string
 *    does not rise; a struck one does. As the app listens (`LISTENING`) the rise is counted
 *    from the energy added to the partial, held against what the partial was and a multiple
 *    of its floor (`floorTimes`): `riseOf`.
 * 2. **Are they this key's own?** Partials it shares with the other expected keys are left
 *    out, since those keys account for them. Of the rest, at least two must have risen, and
 *    their numbers must have no common divisor: the 2nd, 4th and 6th partial alone are what
 *    the octave above would give, the 3rd and 6th what the fifth above would.
 * 3. **Do they sit where one string would put them?**
 * 4. **Was it a lower key instead?** Every partial of a key is also a partial of the key an
 *    octave, a twelfth or two octaves below. If that lower key shows partials of its own
 *    that have just risen, it is what was struck.
 *
 * All expected keys must pass within `chordMs` of each other. A key that was expected in the
 * step before counts only once its partials have stopped rising and rise again. Nothing that
 * rose before a question was asked is an answer to it.
 *
 * Several keys are one chord, or, where any one of them will do (`any`), as many questions, each
 * about one key by itself: `struck` tells the key that was heard. A key struck gives some of its
 * partials to many others, and with keys asked for all over the keyboard one of them is nearly
 * always hit. So a key then counts only while no other key has as much new sound where its
 * partials lie (`addedAt`): the keys from the lowest asked for up are held against it.
 *
 * `DETECTOR` is the strict setting, `LENIENT` the lenient one of decision D5: a partial has
 * risen at 2 dB already, and a chord of three or four keys counts when all but one of its keys
 * pass, of five or more when all but two do. A question can be asked by thresholds of its own
 * (`Asking`): the app asks every step by those of its strictness (`strictness.js`).
 *
 * This is the detector of spike S2 (spikes/s2-sound/lib/detector.js), where it was measured on
 * the recording of 2026-12-11 and where its limits are written down. There it is asked about
 * sound that has all been heard; here it is told the question first and given the sound a
 * frame at a time, and keeps only the last quarter of a second. The rules are the same, line
 * for line, and a unit test holds the two to the same answers (tests/detect.test.js).
 *
 * Where another key's partials lie, and how far apart one string's partials should be, is read
 * from the ear's table: concert pitch, or the tuning of the piano listened to (tuning.js).
 *
 * Pure module: no DOM, no AudioContext.
 */

import { HIGH, KEYS, LOW, placeHz } from './ear.js';

/** @type {Readonly<DetectorOptions>} */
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
  unsureNeed: 3, // partials that must have risen together for a key all of whose partials a sounding key shares
  fresh: false, // a partial that was already rising when the question was asked is no answer to it until it has stopped rising
  floorTimes: 0, // the energy added to a partial is held against what the partial was before, and this many times its floor: its lowest level in the last `floorMs`
  floorMs: 2000,
});

/**
 * The lenient setting, laid over `DETECTOR`: `weigh(analysis, LENIENT)`. Fewer steps are
 * missed, more wrong keys are accepted; the README has both in numbers.
 */
/** @type {Readonly<Partial<DetectorOptions>>} */
export const LENIENT = Object.freeze({
  riseDb: 2,
  settleDb: 1,
  spare: 1,
  spareMany: 2,
});

/**
 * The setting for asking as the app asks, where a question brings no thresholds of its own: the
 * lenient setting, and a partial that was rising already when a question was asked is no answer
 * to it. The spike asked for every step from just before it
 * was struck; the app asks for the next step the moment the one before is heard, while that
 * strike is still in the air. (With the keys that sound already, which `expect` is told, this
 * is what keeps one strike from answering two questions. Both rules were shaped on the model
 * piano, tools/follow.js, and are **not measured on the recording or on an instrument**.)
 *
 * And the rise of a partial is held against twenty times its floor as well as against what it
 * was (`riseOf`): set on the drills of the check programme (`docs/TECHNICAL.md` §4, *How
 * strictly a step is judged*).
 */
/** @type {Readonly<Partial<DetectorOptions>>} */
export const LISTENING = Object.freeze({ ...LENIENT, fresh: true, floorTimes: 20 });

/**
 * @typedef {Object} DetectorOptions
 * @property {number} riseDb
 * @property {number} settleDb
 * @property {number} nearMs
 * @property {number} farMs
 * @property {number} gatherMs
 * @property {number} chordMs
 * @property {number} confirmMs
 * @property {number} sharedCents
 * @property {number} slackCents
 * @property {readonly number[]} below
 * @property {number} spare
 * @property {number} spareMany
 * @property {number} unsureNeed
 * @property {boolean} fresh
 * @property {number} floorTimes
 * @property {number} floorMs
 */
/**
 * What may differ from one question to the next: how readily a partial counts as risen and how
 * many keys of a chord may go unheard. The ear and what is kept of the past are the same for
 * every question.
 * @typedef {Pick<DetectorOptions, 'riseDb' | 'settleDb' | 'spare' | 'spareMany' | 'unsureNeed' | 'fresh'>} Asking
 */
/** @typedef {import('./ear.js').Table} Table */
/** @typedef {import('./ear.js').Frame} Frame */

/**
 * How far a partial has risen, dB: the energy added to it since before, held against what it
 * was before and `floorTimes` its floor, as 10·log10(1 + added / that).
 *
 * With no floor this is how much louder the partial is than before; a partial that is quieter
 * than before has fallen by that much whatever the floor. The floor counts the same added
 * energy for less where the partial lay near it: there a rise of a few dB is chance, and well
 * over it the rise is all but what it is without.
 *
 * @param {number} now      the partial's level, dB
 * @param {number} before   its loudest between `farMs` and `nearMs` ago, dB
 * @param {number} floor    its lowest in the last `floorMs`, dB
 * @param {number} floorTimes
 */
export function riseOf(now, before, floor, floorTimes) {
  if (now <= before || floorTimes === 0) return now - before;
  const was = 10 ** (before / 10);
  return 10 * Math.log10(1 + (10 ** (now / 10) - was) / (was + floorTimes * 10 ** (floor / 10) + 1e-30));
}

/** A partial's floor is its lowest level in the last three to four of this many stretches of `floorMs`. */
const FLOOR_BLOCKS = 4;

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
 * @property {number} sure       of those, the ones no key that sounds already accounts for either
 * @property {number} need       how many of those must have risen
 * @property {number} divisor    the common divisor of their partial numbers: what the risen ones must come down to
 * @property {number[]} numbers  partial number of each slot
 * @property {number[]} stretch  cents each slot's partial lies above its harmonic place, for a string as stiff as the ear's table has the key's
 */

/**
 * @typedef {Object} Question   one set of keys asked for, and what has been heard of it so far
 * @property {(t: number) => boolean} advance   frame `t` has been heard: do the keys count as struck at it?
 * @property {() => boolean} stirs   at the frame last heard, every key that can be heard by itself has shown a partial of its own risen, within `chordMs`: less than struck
 */

/**
 * @typedef {Object} Detector
 * @property {(pitches: readonly number[], previous?: readonly number[], sounding?: readonly number[], how?: Partial<Asking>, any?: boolean) => void} expect
 *   The keys to listen for from the next frame on (MIDI note numbers; none: nothing is asked).
 *   `previous`: what was asked for until now; its keys must be struck anew. Left out, it is
 *   what this detector was last asked for. `sounding`: the keys that sound already, going by
 *   the score (struck earlier and still held); the partials they share with a key that is
 *   asked for are not taken as that key's. `how`: how strictly this question is judged, where
 *   otherwise than the detector was made (`Asking`). `any`: one of the keys, whichever it is, is enough.
 * @property {(frame: Frame) => boolean} push   the next frame of the ear; true when the keys asked for count as struck at it. The question is then closed: nothing more is answered until `expect`.
 * @property {() => boolean} stirs   at the frame last heard, the keys asked for (all but those the setting spares) have each shown a partial of their own risen since they were asked for: not enough for the rules to count them as struck, and more than a ringing string or a room gives
 * @property {() => readonly number[]} struck   the keys the last yes was for: all that were asked for, or the one of them that was enough
 * @property {() => number} frames   frames heard
 * @property {number} hopMs
 */

/**
 * @param {Table} table   of the ear whose frames it is given
 * @param {Partial<DetectorOptions>} [overrides]   `LENIENT` for sound input
 * @returns {Detector}
 */
export function createDetector(table, overrides = {}) {
  const options = { ...DETECTOR, ...overrides };
  const { slots } = table;
  const per = KEYS * slots;
  const hopMs = (table.hop / table.sampleRate) * 1000;
  const near = Math.max(1, Math.round(options.nearMs / hopMs));
  const far = Math.max(near + 1, Math.round(options.farMs / hopMs));
  const gather = Math.max(1, Math.round(options.gatherMs / hopMs));
  const chord = Math.max(1, Math.round(options.chordMs / hopMs));
  const memory = Math.max(1, Math.round(options.farMs / hopMs)); // as long as a strike keeps its partials "risen"
  const confirm = Math.max(1, Math.round(options.confirmMs / hopMs));

  // What is kept of the past: the levels a rise is measured against, and the risen partials a
  // question may still look back at when it is asked.
  let kept = 8;
  while (kept < far + gather + 4) kept *= 2;
  const mask = kept - 1;
  const level = new Float32Array(kept * per);
  const cents = new Int8Array(kept * per);
  // How far each partial stands over its loudest moment between `farMs` and `nearMs` ago, dB, and which stand clear:
  // a question reads off them which partials have risen, by its own `riseDb`.
  const rise = new Float32Array(kept * per);
  const clear = new Uint8Array(kept * KEYS);
  let count = 0;
  // Each partial's floor: its lowest level in the stretch that is on and the three before it.
  const floorFrames = Math.max(1, Math.round(options.floorMs / FLOOR_BLOCKS / hopMs));
  const lowest = new Float32Array(options.floorTimes > 0 ? FLOOR_BLOCKS * per : 0).fill(Infinity);
  const floor = new Float32Array(per).fill(-200);

  /**
   * The partials of a key that have risen in frame `f`: clear, and at least `riseDb` over what they were.
   * @param {number} f @param {number} key @param {number} riseDb
   */
  const risenAt = (f, key, riseDb) => {
    const row = f & mask;
    const bits = /** @type {number} */ (clear[row * KEYS + key]);
    if (!bits) return 0;
    let up = 0;
    const at = row * per + key * slots;
    for (let s = 0; s < slots; s += 1) if (bits & (1 << s) && /** @type {number} */ (rise[at + s]) >= riseDb) up |= 1 << s;
    return up;
  };
  /**
   * The partials of a key that are still rising in frame `f`: at least `settleDb` over what they were, clear or not.
   * @param {number} f @param {number} key @param {number} settleDb
   */
  const risingAt = (f, key, settleDb) => {
    let still = 0;
    const at = (f & mask) * per + key * slots;
    for (let s = 0; s < slots; s += 1) if (/** @type {number} */ (rise[at + s]) >= settleDb) still |= 1 << s;
    return still;
  };

  /** @param {Frame} frame   becomes frame number `count` */
  const take = (frame) => {
    const t = count;
    const row = t & mask;
    level.set(frame.level, row * per);
    cents.set(frame.cents, row * per);
    rise.fill(-Infinity, row * per, (row + 1) * per);
    clear.set(frame.clear, row * KEYS);
    if (t >= near) {
      const first = Math.max(0, t - far);
      const last = t - near;
      for (let key = 0; key < KEYS; key += 1) {
        const used = /** @type {unknown[]} */ (table.keys[key]).length;
        for (let s = 0; s < used; s += 1) {
          const at = key * slots + s;
          // The loudest moment between `farMs` and `nearMs` ago.
          let before = -Infinity;
          for (let f = first; f <= last; f += 1) {
            const value = /** @type {number} */ (level[(f & mask) * per + at]);
            if (value > before) before = value;
          }
          rise[row * per + at] = riseOf(/** @type {number} */ (frame.level[at]), before, /** @type {number} */ (floor[at]), options.floorTimes);
        }
      }
    }
    if (lowest.length) {
      const block = Math.floor(t / floorFrames) % FLOOR_BLOCKS;
      if (t % floorFrames === 0) {
        // A stretch begins: the floor is the lowest of the three before it, and this one starts anew.
        for (let at = 0; at < per; at += 1) {
          let low = Infinity;
          for (let other = 0; other < FLOOR_BLOCKS; other += 1) if (other !== block) low = Math.min(low, /** @type {number} */ (lowest[other * per + at]));
          floor[at] = low < Infinity ? low : -200;
          lowest[block * per + at] = Infinity;
        }
      }
      for (let at = 0; at < per; at += 1) {
        const value = /** @type {number} */ (frame.level[at]);
        if (value < /** @type {number} */ (lowest[block * per + at])) lowest[block * per + at] = value;
      }
    }
    count += 1;
    return t;
  };

  /**
   * @param {number} pitch @param {readonly number[]} others   the keys that are expected besides
   * @param {readonly number[]} [sounding]   the keys that sound already
   * @returns {Suspect}
   */
  const suspect = (pitch, others, sounding = []) => {
    const key = pitch - LOW;
    const list = /** @type {import('./ear.js').Slot[]} */ (table.keys[key]);
    let own = 0;
    let sure = 0;
    /** @param {import('./ear.js').Slot} slot @param {readonly number[]} keys   whether one of these keys has a partial where this one lies */
    const sharedWith = (slot, keys) =>
      keys.some((other) => {
        if (other === pitch) return false;
        const ratio = slot.hz / /** @type {number} */ (table.f0[other - LOW]);
        for (let j = Math.max(1, Math.floor(ratio) - 2); j <= Math.ceil(ratio) + 1; j += 1) {
          if (Math.abs(1200 * Math.log2(slot.hz / placeHz(table, other, j))) <= options.sharedCents) return true;
        }
        return false;
      });
    list.forEach((slot, s) => {
      if (sharedWith(slot, others)) return;
      own |= 1 << s;
      if (!sharedWith(slot, sounding)) sure |= 1 << s;
    });
    const numbers = list.map((slot) => slot.k);
    let divisor = 0;
    numbers.forEach((k, s) => {
      if (own & (1 << s)) divisor = gcd(divisor, k);
    });
    const B = /** @type {number} */ (table.b[key]);
    return { key, own, sure, need: Math.min(2, countBits(own)), divisor, numbers, stretch: numbers.map((k) => 600 * Math.log2(1 + B * k * k)) };
  };

  /** @type {Map<string, { suspects: Suspect[], lower: Suspect[][] }>} */
  const plans = new Map();
  /**
   * @param {readonly number[]} pitches    sorted, each once, on the keyboard
   * @param {readonly number[]} sounding   the same, of the keys that sound already
   */
  const planFor = (pitches, sounding) => {
    const name = `${pitches.join(' ')}|${sounding.join(' ')}`;
    let plan = plans.get(name);
    if (!plan) {
      plan = {
        suspects: pitches.map((pitch) => suspect(pitch, pitches, sounding)),
        lower: pitches.map((pitch) =>
          options.below
            .map((down) => pitch - down)
            .filter((low) => low >= LOW && !pitches.includes(low))
            .map((low) => suspect(low, pitches))
            .filter((low) => low.need > 0),
        ),
      };
      if (plans.size > 400) plans.clear(); // a piece asks for the same chords again and again; an endless one does not fill the memory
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
   * @param {Asking} how        how strictly
   * @param {number} [spent]    bits of the partials that do not count: they belong to an earlier strike
   * @returns {boolean}
   */
  const struck = (who, t, inChord, since, how, spent = 0) => {
    if (!who.need) return false;
    let bits = 0;
    let any = 0;
    const first = Math.max(0, t - gather, since);
    for (let f = t; f >= first; f -= 1) {
      const all = risenAt(f, who.key, how.riseDb) & ~spent;
      any |= all;
      const now = all & who.own & ~bits;
      if (!now) continue;
      for (let s = 0; s < slots; s += 1) {
        if (now & (1 << s)) found[s] = /** @type {number} */ (cents[(f & mask) * per + who.key * slots + s]);
      }
      bits |= now;
    }
    if (!bits) return false;
    if (who.sure !== who.own) {
      // A key that sounds already has partials where some of this key's lie, and a ringing
      // string's partials swell and fade by themselves. So one of the risen partials must be
      // this key's alone; where it has none of those (the octave over a held key), more of
      // them must have risen together than a ringing string gives.
      if (who.sure ? !(bits & who.sure) : countBits(bits) < Math.min(how.unsureNeed, countBits(who.own))) return false;
    }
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
   * @param {Suspect} who @param {number} t @param {Asking} how
   */
  const stirring = (who, t, how) => {
    for (let f = t; f >= Math.max(0, t - gather); f -= 1) if (risenAt(f, who.key, how.riseDb) & who.own) return true;
    return false;
  };

  /**
   * These keys, asked for from frame `from` on.
   * @param {readonly number[]} pitches   sorted, each once, on the keyboard
   * @param {readonly number[]} previous
   * @param {number} from
   * @param {readonly number[]} sounding
   * @param {Asking} how
   * @returns {Question | null} null: none of these keys has a partial of its own to be heard by
   */
  const ask = (pitches, previous, from, sounding, how) => {
    const { suspects, lower } = planFor(pitches, sounding);
    if (!suspects.some((who) => who.need > 0)) return null;
    const inChord = suspects.length > 1;
    const armed = suspects.map((who) => !previous.includes(who.key + LOW));
    const since = suspects.map(() => from); // what rose before the question was asked, or before the key was let be, is not an answer to it
    const last = suspects.map(() => -1);
    const passing = suspects.map(() => -1); // since which frame the key has been passing its own test
    const lowerAt = suspects.map(() => -Infinity); // when a lower key was last heard to be struck
    // The partials that were rising when the question was asked: an earlier strike's, until they have stopped rising.
    const spent = suspects.map((who) => (how.fresh && from > 0 ? risingAt(from - 1, who.key, how.settleDb) : 0));
    const stirred = suspects.map(() => -Infinity); // when a partial of the key's own last showed risen
    let heardTo = from - 1;
    /** @param {number} t */
    const lowerHeard = (t) => {
      for (let i = 0; i < suspects.length; i += 1) {
        if (!(/** @type {Suspect} */ (suspects[i]).need)) continue;
        if (/** @type {Suspect[]} */ (lower[i]).some((low) => struck(low, t, false, 0, how))) lowerAt[i] = t;
      }
    };
    // A lower key struck shortly before `from` still explains partials that are rising now.
    for (let t = Math.max(0, from - memory); t < from; t += 1) lowerHeard(t);
    return {
      stirs: () => suspects.every((who, i) => !who.need || heardTo - /** @type {number} */ (stirred[i]) <= chord),
      advance(t) {
        lowerHeard(t);
        heardTo = t;
        let all = true;
        for (let i = 0; i < suspects.length; i += 1) {
          const who = /** @type {Suspect} */ (suspects[i]);
          if (!who.need) continue; // taken on trust: every usable partial is shared
          const lows = /** @type {Suspect[]} */ (lower[i]);
          if (spent[i]) spent[i] = /** @type {number} */ (spent[i]) & risingAt(t, who.key, how.settleDb);
          if (!armed[i]) {
            if (risingAt(t, who.key, how.settleDb) === 0) {
              armed[i] = true;
              since[i] = t;
            }
          }
          if (armed[i] && t >= /** @type {number} */ (since[i]) && risenAt(t, who.key, how.riseDb) & who.own & ~(/** @type {number} */ (spent[i]))) stirred[i] = t;
          if (!armed[i]) {
            // not yet let be
          } else if (struck(who, t, inChord, /** @type {number} */ (since[i]), how, spent[i])) {
            if (/** @type {number} */ (passing[i]) < 0) passing[i] = t;
            const explained = t - /** @type {number} */ (lowerAt[i]) <= memory;
            const inDoubt = t - /** @type {number} */ (passing[i]) < confirm && lows.some((low) => stirring(low, t, how));
            if (explained) last[i] = -1;
            else if (!inDoubt) last[i] = t;
          } else {
            passing[i] = -1;
          }
          if (/** @type {number} */ (last[i]) < 0 || t - /** @type {number} */ (last[i]) > chord) all = false;
        }
        return all;
      },
    };
  };

  /** @param {readonly number[]} pitches @returns {number[]} */
  const onKeyboard = (pitches) => [...new Set(pitches)].filter((pitch) => pitch >= LOW && pitch <= HIGH).sort((a, b) => a - b);

  /**
   * How much sound has come new where a key's partials lie, by frame `t`: the energy added to them since before
   * (`riseOf`), the most in any frame of the last `gatherMs`.
   * @param {number} key @param {number} t
   */
  const addedAt = (key, t) => {
    const used = /** @type {unknown[]} */ (table.keys[key]).length;
    let most = 0;
    for (let f = Math.max(near, t - gather); f <= t; f += 1) {
      let sum = 0;
      for (let at = key * slots; at < key * slots + used; at += 1) {
        let before = -Infinity;
        for (let g = Math.max(0, f - far); g <= f - near; g += 1) before = Math.max(before, /** @type {number} */ (level[(g & mask) * per + at]));
        const now = /** @type {number} */ (level[(f & mask) * per + at]);
        if (now > before) sum += 10 ** (now / 10) - 10 ** (before / 10);
      }
      if (sum > most) most = sum;
    }
    return most;
  };

  /**
   * One of several keys any of which is enough: it counts while it is struck and no key that was not asked for has more
   * new sound.
   * @param {Question} question @param {number} pitch @param {readonly number[]} pitches   all that are asked for, the lowest first
   * @returns {Question}
   */
  const amongAll = (question, pitch, pitches) => {
    const others = Array.from({ length: HIGH - /** @type {number} */ (pitches[0]) }, (_, i) => HIGH - i).filter((other) => !pitches.includes(other));
    return {
      stirs: question.stirs,
      advance(t) {
        if (!question.advance(t)) return false;
        const own = addedAt(pitch - LOW, t);
        return others.every((other) => addedAt(other - LOW, t) <= own);
      },
    };
  };

  /** @type {Question[]} the keys asked for, and the same with one or two of them left out where the setting spares them; or a question for each key by itself */
  let open = [];
  /** @type {(readonly number[])[]} what each open question's yes says was struck */
  let tells = [];
  /** @type {readonly number[]} */
  let told = [];
  /** @type {readonly number[]} */
  let asked = [];

  return {
    hopMs,
    frames: () => count,

    struck: () => told,

    expect(wanted, previous = asked, sounding = [], how = {}, any = false) {
      const asking = { ...options, ...how };
      const pitches = onKeyboard(wanted);
      const before = [...previous];
      const ringing = onKeyboard(sounding).filter((pitch) => !pitches.includes(pitch));
      asked = pitches;
      open = [];
      tells = [];
      if (pitches.length === 0) return;
      const spare = Math.min(pitches.length - 2, pitches.length >= 5 ? asking.spareMany : pitches.length >= 3 ? asking.spare : 0);
      const parts = any ? pitches.map((pitch) => [pitch]) : spare > 0 ? [pitches, ...leavingOut(pitches, spare)] : [pitches];
      for (const part of parts) {
        const question = ask(part, before, count, ringing, asking);
        if (!question) continue;
        open.push(any ? amongAll(question, /** @type {number} */ (part[0]), pitches) : question);
        tells.push(any ? part : pitches);
      }
    },

    push(frame) {
      const t = take(frame);
      let yes = false;
      // Every question hears every frame, also after another has said yes: there is none after that.
      open.forEach((question, i) => {
        if (!question.advance(t) || yes) return;
        yes = true;
        told = /** @type {readonly number[]} */ (tells[i]);
      });
      if (yes) open = [];
      return yes;
    },

    stirs: () => open.some((question) => question.stirs()),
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
