/**
 * A piece that was played through in *Practice* begins again when its first notes are struck
 * (docs/UI.md §8, *After a run*). Until then whatever is played after the end is let pass.
 *
 * Whether the first notes are there is asked of the engine that waits (src/engine/wait.js),
 * so the rules are those of every other step: all keys of a chord held at the same moment,
 * or heard within its window.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { createWaitEngine } from './wait.js';

/**
 * A key of the last notes struck once more so soon after them belongs to the ending, ms: a last
 * chord repeated, or heard twice. It counts only where the piece begins with that key too.
 * A guess, untested on device.
 */
export const ENDING_MS = 1000;

/**
 * @param {import('../score/model.js').Score} score
 * @param {Object} end
 * @param {number} end.t                      when the last notes were struck
 * @param {readonly number[]} end.pitches     their keys
 * @param {import('../score/model.js').Hands} [end.hands]
 * @param {Partial<import('../input/source.js').InputCaps>} [end.caps]
 */
export function createAgain(score, { t, pitches, hands, caps }) {
  const engine = createWaitEngine(score, { hands, caps });
  const first = engine.expected();
  /** Of the first notes, how each was last struck. @type {Map<number, import('../input/source.js').InputEvent>} */
  const strikes = new Map();
  /** From when on they count. */
  const opens = first.some((pitch) => pitches.includes(pitch)) ? t + ENDING_MS : t;
  return {
    /** The keys the piece begins with, lowest first. */
    pitches: first,
    opens,
    /**
     * @param {import('../input/source.js').InputEvent} event
     * @returns {import('../input/source.js').InputEvent[] | null} the strikes of the first notes once they are all there, for the new run; null until then
     */
    feed(event) {
      if (event.type === 'on') {
        if (event.t < opens) return null;
        if (first.includes(event.pitch)) strikes.set(event.pitch, event);
      }
      if (!engine.feed(event).some((decision) => decision.type === 'step')) return null;
      return [...strikes.values()].sort((a, b) => a.t - b.t);
    },
  };
}
