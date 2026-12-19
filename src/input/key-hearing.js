/**
 * One key listened for by itself, in the sound as it comes: the last second is kept, and
 * ten times a second the key is measured from the end of it, held against its beginning
 * (tuning.js, `measureKey` with a `before`). A measure that holds is the answer: the key has
 * just been struck, and this is where it sounds. Nothing has to say when it was struck; the
 * measuring refuses silence, noise, another key, a key that rings on from before, and a key
 * that has only just begun (its looks, 100 ms apart, do not agree yet).
 *
 * This is how the app hears the keys of a tuning run, how it hears where a key sounds that
 * it waits for and does not take, and where a key sounds that it has just taken.
 *
 * Pure module: no DOM, no AudioContext.
 *
 * Untested on an acoustic piano, untested on device.
 */

import { LOW } from './ear.js';
import { lookLength, measureKey, measureLength } from './tuning.js';

/**
 * `everyMs`: how often the key is measured while it is listened for. `settle`: after the
 * first measure that holds, so many more are made and the last that holds is given: the
 * first can have the strike itself in its first look. `beforeMs`: what the sound is held
 * against, to tell what has newly begun, ends this long before the stretch that is measured.
 */
export const KEY_HEARING = Object.freeze({ everyMs: 100, settle: 1, beforeMs: 100 });

/**
 * @typedef {Object} KeyHearing
 * @property {(pitch: number | null) => void} ask   the key to listen for (MIDI note number), or none. Asked again, the same key too, it is listened for anew
 * @property {() => number | null} asked
 * @property {() => void} again   after an answer: the same key is listened for anew, once the strike that was answered has left the sound that is measured, so that it is not answered twice
 * @property {(samples: Float32Array, loud?: boolean) => import('./tuning.js').KeyTuning | null} push
 *   The sound as it comes. `loud`: whether there is anything to hear in it; with false nothing is measured.
 *   The key's measure, once for each asking; null otherwise.
 */

/**
 * @param {number} sampleRate
 * @param {Partial<typeof KEY_HEARING>} [overrides]
 * @returns {KeyHearing}
 */
export function createKeyHearing(sampleRate, overrides = {}) {
  const options = { ...KEY_HEARING, ...overrides };
  const every = Math.max(1, Math.round((options.everyMs / 1000) * sampleRate));
  const gap = Math.round((options.beforeMs / 1000) * sampleRate);
  // What the lowest key needs: a look before, the gap, and the looks; every other key needs less.
  const kept = new Float32Array(lookLength(sampleRate, LOW) + gap + measureLength(sampleRate, LOW));
  const linear = new Float32Array(kept.length);
  let heard = 0;
  /** Samples since the key was last measured. */
  let since = 0;
  /** @type {number | null} */
  let pitch = null;
  /** @type {import('./tuning.js').KeyTuning | null} the measure that held, while more are made */
  let held = null;
  let more = 0;
  let given = false;
  /** Samples still to pass before the key is measured again (`again`). */
  let wait = 0;

  return {
    asked: () => pitch,
    ask(next) {
      pitch = next;
      held = null;
      more = 0;
      given = false;
      since = 0;
      wait = 0;
    },
    again() {
      if (pitch === null || !given) return;
      held = null;
      more = 0;
      given = false;
      wait = lookLength(sampleRate, pitch) + gap + measureLength(sampleRate, pitch);
    },
    push(samples, loud = true) {
      /** @type {import('./tuning.js').KeyTuning | null} */
      let answer = null;
      for (let from = 0; from < samples.length; ) {
        const take = Math.min(samples.length - from, every - since);
        for (let i = 0; i < take; i += 1) kept[(heard + i) % kept.length] = /** @type {number} */ (samples[from + i]);
        heard += take;
        since += take;
        from += take;
        if (since < every) break;
        since = 0;
        if (wait > 0) {
          wait -= every;
          continue;
        }
        if (pitch === null || given || answer) continue;
        const begin = lookLength(sampleRate, pitch) + gap;
        const need = begin + measureLength(sampleRate, pitch);
        if (heard < need) continue;
        /** @type {import('./tuning.js').KeyTuning | null} */
        let one = null;
        if (loud) {
          for (let i = 0; i < need; i += 1) linear[i] = /** @type {number} */ (kept[(heard - need + i) % kept.length]);
          one = measureKey(linear.subarray(0, need), sampleRate, pitch, { before: 0, from: begin });
        }
        if (one) {
          held = one;
          more += 1;
        } else if (held) {
          more = options.settle + 1; // it holds no longer: what held is given
        }
        if (held && more > options.settle) {
          answer = held;
          given = true;
        }
      }
      return answer;
    },
  };
}
