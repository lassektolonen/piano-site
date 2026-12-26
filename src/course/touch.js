/**
 * How the keys of a lesson's piece were played, as far as the cable tells it: struck together,
 * held to the end of the note, louder where the page says loud, the pedal changed after the hand
 * (docs/TECHNICAL.md §4, *The course*).
 *
 * It is asked in the lessons whose subject it is, of the run in Practice, where the music waits.
 * So nothing is held against a clock but the keys of one chord against each other: a long note was
 * held when its key was still down as the last note under it was struck, however slowly.
 *
 * Every limit is a first guess and a wide one: half pass. Not set on anyone's playing.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { expectedNotes, HELD_BEYOND, writtenEnd } from '../score/model.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../engine/recorder.js').Recording} Recording */

/**
 * @typedef {Object} TouchAsked
 * @property {'together' | 'held' | 'loud' | 'pedal'} kind
 * @property {[number, number][]} [loud]   loud: the bars, as printed, that are to be louder
 * @property {[number, number][]} [soft]   than these
 */

/**
 * @typedef {Object} TouchPlayed
 * @property {TouchAsked['kind']} kind
 * @property {number} right   how many were played so; loud: 1 where the loud bars were louder
 * @property {number} of      of so many
 * @property {boolean} enough
 * @property {boolean} [none]   pedal: it never came down
 */

/** This share of them passes. */
export const ENOUGH = 0.5;
/** The keys of a chord, the first to the last, ms. */
export const TOGETHER_MS = 100;
/** The loud bars over the soft ones, in steps of the 127 that the cable tells of a key. */
export const LOUDER = 8;
/** With fewer to look at nothing is said. */
const LEAST = 3;

/** @param {number[]} values @returns {number} */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? /** @type {number} */ (sorted[middle]) : (/** @type {number} */ (sorted[middle - 1]) + /** @type {number} */ (sorted[middle])) / 2;
}

/**
 * The steps of the run in the order played: for each the strikes that made it, and its place among the events.
 * @param {Score} score @param {Recording} run
 */
function stepsOf(score, run) {
  /** @type {Map<number, { t: number, velocity: number | undefined }>} by key, its last strike so far */
  const struck = new Map();
  /** @type {{ step: number, at: number, strikes: { t: number, velocity: number | undefined }[] }[]} */
  const steps = [];
  const answers = run.decisions.filter((decision) => decision.type === 'step').values();
  let next = answers.next();
  run.events.forEach((event, at) => {
    if (event.type === 'on') struck.set(event.pitch, { t: event.t, velocity: event.velocity });
    while (!next.done && next.value.event === at) {
      const { step } = next.value;
      const pitches = new Set(expectedNotes(score, step, run.hands).map((note) => note.pitch));
      steps.push({ step, at, strikes: [...pitches].flatMap((pitch) => struck.get(pitch) ?? []) });
      next = answers.next();
    }
  });
  return steps;
}

/**
 * @param {TouchAsked} asked
 * @param {Score} score   the piece, whole
 * @param {Recording} run   in Practice
 * @returns {TouchPlayed | null} null where the input cannot tell it, or there is too little to say it of
 */
export function touchPlayed(asked, score, run) {
  const { kind } = asked;
  // What the microphone does not hear is not asked of it: when a key was let go, how hard it was struck, the pedal.
  if (run.mode !== 'practice' || !run.caps.noteOff || !run.caps.velocity) return null;
  const steps = stepsOf(score, run);
  /** @param {boolean[]} each @returns {TouchPlayed | null} */
  const counted = (each) => {
    const right = each.filter(Boolean).length;
    return each.length < LEAST ? null : { kind, right, of: each.length, enough: right >= ENOUGH * each.length };
  };

  if (kind === 'together') {
    return counted(steps.filter(({ strikes }) => strikes.length > 1).map(({ strikes }) => Math.max(...strikes.map(({ t }) => t)) - Math.min(...strikes.map(({ t }) => t)) <= TOGETHER_MS));
  }

  if (kind === 'loud') {
    const all = steps.flatMap(({ strikes }) => strikes.flatMap(({ velocity }) => velocity ?? []));
    // Keys that are always as loud, however they are struck, tell nothing.
    if (new Set(all).size < 2) return null;
    /** @param {readonly [number, number][]} [bars] */
    const within = (bars = []) => steps.filter(({ step }) => bars.some(([first, last]) => (score.steps[step]?.measure ?? -1) >= first && (score.steps[step]?.measure ?? -1) <= last)).flatMap(({ strikes }) => strikes.flatMap(({ velocity }) => velocity ?? []));
    const [loud, soft] = [within(asked.loud), within(asked.soft)];
    if (loud.length === 0 || soft.length === 0) return null;
    const enough = median(loud) - median(soft) >= LOUDER;
    return { kind, right: Number(enough), of: 1, enough };
  }

  // What is down as each event has come: the keys, and the pedal with the moment it came down.
  /** @type {{ keys: ReadonlySet<number>, pedal: number | null }[]} */
  const down = [];
  /** @type {Set<number>} */
  let keys = new Set(run.keys?.down);
  /** @type {number | null} */
  let pedal = run.keys?.pedal ? -Infinity : null;
  for (const event of run.events) {
    if (event.type === 'sustain') pedal = event.down ? (pedal ?? event.t) : null;
    else {
      keys = new Set(keys);
      if (event.type === 'on') keys.add(event.pitch);
      else keys.delete(event.pitch);
    }
    down.push({ keys, pedal });
  }

  if (kind === 'held') {
    return counted(
      steps.flatMap(({ step }, i) => {
        return expectedNotes(score, step, run.hands).flatMap((note) => {
          const end = writtenEnd(score, step, note);
          // The last step played while the note lasts, on the way straight on.
          const after = steps.slice(i + 1);
          const past = after.findIndex((later) => later.step <= step || /** @type {import('../score/model.js').Step} */ (score.steps[later.step]).tQuarter >= end - HELD_BEYOND);
          const last = (past === -1 ? after : after.slice(0, past)).at(-1);
          const then = last && down[last.at];
          // A pedal that is down holds it too.
          return then ? [then.keys.has(note.pitch) || then.pedal !== null] : [];
        });
      }),
    );
  }

  // The pedal, changed in every bar: down again soon after its first chord, in the first half of the way
  // to the next bar's, and still down as that one comes.
  const bars = steps.filter(({ step }, i) => i === 0 || score.steps[step]?.measure !== score.steps[/** @type {{ step: number }} */ (steps[i - 1]).step]?.measure);
  const changed = counted(
    bars.slice(0, -1).map(({ strikes }, i) => {
      const next = /** @type {typeof bars[number]} */ (bars[i + 1]);
      const then = down[next.at]?.pedal ?? null;
      const struck = Math.min(...strikes.map(({ t }) => t));
      return then !== null && then >= struck - TOGETHER_MS && then <= (struck + Math.min(...next.strikes.map(({ t }) => t))) / 2;
    }),
  );
  return changed && (down.some((then) => then.pedal !== null) ? changed : { ...changed, none: true });
}
