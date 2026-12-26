/**
 * The waiting engine of *Practice*: the music waits at each note or chord until it is played
 * (docs/TECHNICAL.md §4, *Practice*).
 *
 * The engine is told every event of the input, in order, and says what it made of each. It
 * holds the place in the score as a step, and the rules:
 *  - A step is done when every key it asks for is held at the same moment, each struck since
 *    the step began. A key still down from the step before does not count until it is struck
 *    again; a key struck and let go again does not count either.
 *  - The sustain pedal holds a key for this: struck, let go under the pedal, it still sounds.
 *  - A note that a tie continues is not asked for again, and a step that asks for nothing
 *    (ties only, or only the hand that is not practised) is passed over.
 *  - A key the step does not ask for is wrong. It is counted and the music keeps waiting.
 *    The keys of the hand that is not practised are let pass: a player may play them along.
 *  - An input without note-offs (sound) cannot say what is held: there a step is done when
 *    all its keys were heard within one short window. What such an input cannot tell about
 *    wrong keys (`caps.wrongNotes`) the engine does not claim: 'heuristic' is passed on as
 *    uncertain, 'none' is not counted.
 *
 * Nothing here reads a clock: time is what the events carry, so a recorded session gives the
 * same decisions whenever it is replayed (src/engine/recorder.js).
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { expectedPitches, nextExpectedStep } from '../score/model.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */
/** @typedef {import('../input/source.js').InputCaps} InputCaps */

/** What the engine assumes of an input that does not say: the cable. */
/** @type {Readonly<InputCaps>} */
export const EXACT = Object.freeze({ noteOff: true, velocity: true, wrongNotes: 'exact', latencyMs: 0 });

/**
 * Without note-offs, the keys of a chord must be heard within this time of each other. The
 * detector of sound input asks for the keys of a chord within 100 ms itself (TECHNICAL.md §4);
 * this leaves room for its reports to arrive one after the other.
 */
export const CHORD_WINDOW_MS = 150;

/**
 * What the engine made of an event. `step` is the step that was waited at when it came.
 *
 * @typedef {{ type: 'hit', t: number, step: number, pitch: number }
 *   | { type: 'step', t: number, step: number, next: number, waitedMs: number | null, wrong: number }
 *   | { type: 'wrong', t: number, step: number, pitch: number, certain: boolean }
 *   | { type: 'other', t: number, step: number, pitch: number }
 *   | { type: 'finished', t: number, steps: number, wrong: number }} Decision
 *   `hit`: a key the step asks for, and the step is not done yet.
 *   `step`: the step is done; the music waits at `next` (-1: there is nothing left). `waitedMs`:
 *     from the step before to this one, null for the first of a run. `wrong`: wrong keys
 *     struck while it waited.
 *   `wrong`: a key the step does not ask for; `certain` is false where the input only guesses.
 *   `other`: a key of the hand that is not practised.
 *   `finished`: the last step is done; follows its `step`.
 */

/**
 * @typedef {Object} StepLog   one step that was played
 * @property {number} step
 * @property {number} measure     its bar, as printed
 * @property {number} wrong       wrong keys struck while it waited
 * @property {number | null} waitedMs
 */

/**
 * @typedef {Object} Keys   the state of the instrument, as far as the events told
 * @property {number[]} down        keys that are down, lowest first
 * @property {number[]} sustained   keys let go under the pedal, which sound on
 * @property {boolean} pedal
 */

/**
 * @typedef {Object} WaitEngine
 * @property {(event: InputEvent) => Decision[]} feed
 * @property {() => number} step                  the step waited at; -1 when the piece is through
 * @property {() => number[]} expected            its keys, lowest first; none when the piece is through
 * @property {() => number[]} struck              those of them that count as held now
 * @property {() => Keys} keys                    what is known of the keys and the pedal, for the engine of the next run
 * @property {() => { steps: number, wrong: number, log: StepLog[] }} summary   of the run so far
 */

/**
 * @param {Score} score
 * @param {Object} [options]
 * @param {Hands} [options.hands]
 * @param {Partial<InputCaps>} [options.caps]
 * @param {number} [options.from]            the step the run begins at, or the first after it that asks for something
 * @param {number} [options.chordWindowMs]
 * @param {Keys} [options.keys]              what was down when the run began; nothing, unless said
 * @returns {WaitEngine}
 */
export function createWaitEngine(score, options = {}) {
  const hands = options.hands ?? 'both';
  /** @type {InputCaps} */
  const caps = { ...EXACT, ...options.caps };
  const chordWindowMs = options.chordWindowMs ?? CHORD_WINDOW_MS;

  /** Keys that are down. */
  /** @type {Set<number>} */
  const down = new Set(options.keys?.down);
  /** Keys let go under the pedal: they sound on until it is lifted. */
  /** @type {Set<number>} */
  const sustained = new Set(options.keys?.sustained);
  let pedal = options.keys?.pedal ?? false;

  let current = -1;
  /** @type {number[]} */
  let expected = [];
  /** Keys of the step struck since it began and still held, with the time of the blow. */
  /** @type {Map<number, number>} */
  const struck = new Map();
  /** Keys of the other hand between the step last done and this one. */
  /** @type {Set<number>} */
  let passing = new Set();
  /** @type {number | null} when the step before was done */
  let since = null;
  let wrongHere = 0;
  let wrongTotal = 0;
  /** @type {StepLog[]} */
  const log = [];

  /**
   * @param {number} to     the step to wait at
   * @param {number} done   the step last done, from which the other hand's keys are let pass
   */
  function waitAt(to, done) {
    current = to;
    expected = to === -1 ? [] : expectedPitches(score, to, hands);
    struck.clear();
    wrongHere = 0;
    passing = new Set();
    if (hands === 'both' || to === -1) return;
    for (let index = Math.max(0, done); index <= to; index += 1) {
      for (const note of score.steps[index]?.notes ?? []) {
        if (note.hand !== hands && !note.tiedFrom) passing.add(note.pitch);
      }
    }
  }


  /** @param {number} t */
  function complete(t) {
    if (expected.length === 0) return false;
    for (const pitch of expected) {
      const at = struck.get(pitch);
      if (at === undefined) return false;
      // Nothing says what is held: what was heard longer ago than the window has passed.
      if (!caps.noteOff && t - at > chordWindowMs) return false;
    }
    return true;
  }

  /**
   * @param {number} t
   * @returns {Decision[]}
   */
  function advance(t) {
    const step = current;
    const wrong = wrongHere;
    const waitedMs = since === null ? null : t - since;
    log.push({ step, measure: /** @type {import('../score/model.js').Step} */ (score.steps[step]).measure, wrong, waitedMs });
    since = t;
    const next = nextExpectedStep(score, step + 1, hands);
    waitAt(next, step);
    /** @type {Decision[]} */
    const decisions = [{ type: 'step', t, step, next, waitedMs, wrong }];
    if (next === -1) decisions.push({ type: 'finished', t, steps: log.length, wrong: wrongTotal });
    return decisions;
  }

  const first = nextExpectedStep(score, options.from ?? 0, hands);
  waitAt(first, options.from ?? 0);

  return {
    feed(event) {
      if (event.type === 'sustain') {
        if (!caps.noteOff) return [];
        pedal = event.down;
        if (!pedal) {
          for (const pitch of sustained) struck.delete(pitch);
          sustained.clear();
        }
        return [];
      }
      if (event.type === 'off') {
        if (!caps.noteOff) return [];
        down.delete(event.pitch);
        if (pedal) sustained.add(event.pitch);
        else struck.delete(event.pitch);
        return [];
      }
      const { pitch, t } = event;
      if (caps.noteOff) {
        down.add(pitch);
        sustained.delete(pitch);
      }
      if (current === -1) return [];
      if (expected.includes(pitch)) {
        struck.set(pitch, t);
        return complete(t) ? advance(t) : [{ type: 'hit', t, step: current, pitch }];
      }
      if (passing.has(pitch)) return [{ type: 'other', t, step: current, pitch }];
      if (caps.wrongNotes === 'none') return [];
      wrongHere += 1;
      wrongTotal += 1;
      return [{ type: 'wrong', t, step: current, pitch, certain: caps.wrongNotes === 'exact' }];
    },
    step: () => current,
    expected: () => [...expected],
    struck: () => expected.filter((pitch) => struck.has(pitch)),
    keys: () => ({ down: [...down].sort((a, b) => a - b), sustained: [...sustained].sort((a, b) => a - b), pedal }),
    summary: () => ({ steps: log.length, wrong: wrongTotal, log: log.map((entry) => ({ ...entry })) }),
  };
}
