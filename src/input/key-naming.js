/**
 * The key that was struck, named without having been asked for: the course's first lesson asks
 * for any key and says which one it heard (docs/TECHNICAL.md §4, *A key named*).
 *
 * Two hearings must agree. The hearing of a run (run-hearing.js, `latest`) says which keys a
 * strike looks like: quick, and unsure where keys share partials. Each of those with a share
 * of at least `share`, the largest first (but a key before those that its partials sound
 * like), is then measured as a key of a calibration is
 * (tuning.js, `measureKey` with a `before`): that refuses noise, a chord and another key. The
 * first that holds is the key. It is measured from two moments of the strike, since one alone
 * can fall on the hammer's noise. Where none holds, nothing is said: a wrong key named is
 * worse than none.
 *
 * On a piano that is off concert pitch a key can be measured as its neighbour. Where the
 * measure lies `farCents` or more from its place, the neighbour on that side is measured too,
 * and the nearer of the two is told. How far it lies is told with the key, so that the page can
 * say that the piano is to be measured (tuning.js, `offPitch`).
 *
 * Pure module: no DOM, no AudioContext.
 *
 * Untested on an acoustic piano, untested on device.
 */

import { HIGH, LOW } from './ear.js';
import { lookLength, measureKey, measureLength } from './tuning.js';

export const KEY_NAMING = Object.freeze({
  share: 0.2, // a key is measured where it explains this share of the strike
  fromMs: Object.freeze([40, 140]), // it is measured from so long after the strike
  beforeMs: 100, // and held against the sound that ends this long before that
  farCents: 30, // a key measured this far from its place may be its neighbour
  most: 3, // strikes looked at at a time; of more, the oldest is let go
});

/** Semitones from a key down to those it is a partial of: two octaves, a twelfth, an octave. */
const UNDER = Object.freeze([24, 19, 12]);

/** @typedef {{ pitch: number, cents: number }} NamedKey   the key, and its fundamental against equal temperament at A 440 */

/**
 * @typedef {Object} KeyNaming
 * @property {(on: boolean) => void} listen   whether keys are to be named; turned on, what was struck before is not
 * @property {(samples: Float32Array, measured: boolean) => NamedKey | null} push
 *   The sound as it comes, after the run's hearing was given it. `measured`: the room has been measured.
 */

/**
 * @param {Object} given
 * @param {number} given.sampleRate   the run's hearing's
 * @param {Pick<import('./run-hearing.js').RunHearing, 'latest'>} given.run
 * @param {import('./ear.js').Tuning | null} [given.tuning]   the piano's own; none: concert pitch
 * @param {Partial<typeof KEY_NAMING>} [given.options]
 * @returns {KeyNaming}
 */
export function createKeyNaming({ sampleRate, run, tuning = null, options: overrides = {} }) {
  const options = { ...KEY_NAMING, ...overrides };
  const samplesOf = (/** @type {number} */ ms) => Math.round((ms / 1000) * sampleRate);
  const gap = samplesOf(options.beforeMs);
  // What the lowest key needs, and as much again as a block or a late look may take.
  const kept = new Float32Array(lookLength(sampleRate, LOW) + gap + measureLength(sampleRate, LOW) + sampleRate);
  let heard = 0;
  let on = false;
  /** @type {{ strike: number, looks: { pitch: number, from: number, end: number }[][] }[]} strikes not yet named; a key's looks left to take */
  let open = [];

  /** @param {number} pitch @param {number} from   the first sample measured @returns {NamedKey | null} */
  const measure = (pitch, from) => {
    const begin = lookLength(sampleRate, pitch) + gap;
    const first = from - begin;
    const sound = new Float32Array(begin + measureLength(sampleRate, pitch));
    if (first < heard - kept.length) return null;
    // Before the first sample of all there was silence.
    for (let i = Math.max(0, -first); i < sound.length; i += 1) sound[i] = /** @type {number} */ (kept[(first + i) % kept.length]);
    const key = measureKey(sound, sampleRate, pitch, { before: 0, from: begin });
    return key && { pitch, cents: key.cents };
  };
  /** How far a key lies from where the piano is known to have it. @param {NamedKey} key */
  const off = (key) => key.cents - (tuning ? /** @type {number} */ (tuning.cents[key.pitch - LOW]) : 0);

  return {
    listen(next) {
      // What was struck before is not named.
      if (next && !on) run.latest({ measured: false });
      on = next;
      open = [];
    },

    push(samples, measured) {
      for (let i = 0; i < samples.length; i += 1) kept[(heard + i) % kept.length] = /** @type {number} */ (samples[i]);
      heard += samples.length;
      if (!on) return null;
      const strike = run.latest({ measured });
      if (strike) {
        const at = heard - strike.ago;
        const likely = strike.keys.filter((key) => key.share >= options.share).map((key) => key.pitch);
        // A key's second partial sounds like the key an octave higher: the lower of the two is measured first.
        const looks = [...new Set(likely.flatMap((pitch) => [...UNDER.map((step) => pitch - step).filter((low) => likely.includes(low)), pitch]))]
          .map((pitch) => options.fromMs.map((ms) => ({ pitch, from: at + samplesOf(ms), end: at + samplesOf(ms) + measureLength(sampleRate, pitch) })));
        open = [...open, { strike: at, looks }].slice(-options.most);
      }
      for (const one of open) {
        // One key after the other; the next only once this one has been looked at from every moment and did not hold.
        while (one.looks.length > 0) {
          const looks = /** @type {{ pitch: number, from: number, end: number }[]} */ (one.looks[0]);
          const look = looks[0];
          if (!look) {
            one.looks.shift();
            continue;
          }
          if (look.end > heard) break;
          looks.shift();
          let key = measure(look.pitch, look.from);
          if (!key) continue;
          const beside = key.pitch + Math.sign(off(key));
          if (Math.abs(off(key)) >= options.farCents && beside >= LOW && beside <= HIGH) {
            const other = measure(beside, look.from);
            if (other && Math.abs(off(other)) < Math.abs(off(key))) key = other;
          }
          // Named: this strike and those before it are done with.
          open = open.slice(open.indexOf(one) + 1);
          return key;
        }
      }
      open = open.filter((one) => one.looks.length > 0);
      return null;
    },
  };
}
