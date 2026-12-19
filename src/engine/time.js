/**
 * The in-time engine (play-along): the music runs on a clock and does not wait.
 *
 * Every note the practised hand is to strike has its moment: the step's place in the piece,
 * at the tempo of the run, counted from the moment the run began. A key that is struck is
 * taken for the note of its pitch whose moment lies nearest, if that is within reach, and the
 * engine says how far from the moment it fell: early is negative, late positive. A note whose
 * reach has passed without its key is missed. A key that belongs to no note within reach is a
 * wrong key (or, with one hand practised, a key of the other hand, which is let pass).
 *
 * Like the wait engine it is a function of what it is told, and reads no clock: the events of
 * the input, each with its time, and `advance(now)`, by which the page says what time it is
 * (so that a note can be found missed while nothing is played). Told the same again, it
 * decides the same: a recorded run replays (recorder.js).
 *
 * What the input cannot do, it says in its capabilities. Its `latencyMs` is taken off every
 * time before it is judged. An input without note-offs (sound) gives the keys of a step all at
 * the moment the step was heard; they are matched like any others.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { expectedPitches, nextExpectedStep } from '../score/model.js';
import { EXACT } from './wait.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */
/** @typedef {import('../input/source.js').InputCaps} InputCaps */

/** To a tenth of a millisecond: what a clock tells, without the dust of the arithmetic. @param {number} ms */
const tenth = (ms) => Math.round(ms * 10) / 10 + 0;

/** A note struck within this of its moment is in time, ms. To be tuned at the instrument. */
export const ON_TIME_MS = 60;
/**
 * A key is taken for a note whose moment lies within this, ms; further off it is a wrong key
 * and the note is missed. Where the same key is asked for twice in less than twice this time,
 * each of the two reaches halfway to the other.
 */
export const REACH_MS = 250;

/**
 * @typedef {'on' | 'early' | 'late' | 'missed'} Verdict
 *   of a step: by the mean of its notes that were struck; `missed` when none was.
 */

/**
 * The time of a run: when it began and how fast it goes.
 * @typedef {Object} RunTime
 * @property {number} t0             ms on the clock of the events: the moment of `startQuarter`
 * @property {number} startQuarter   the place in the piece that `t0` is the moment of, in quarter notes from the first step (the count-in lies before the first note: negative from the top)
 * @property {number} msPerQuarter
 * @property {number} [onTimeMs]
 * @property {number} [reachMs]
 */

/**
 * What the engine made of an event or of the passing of time.
 *
 * @typedef {{ type: 'hit', t: number, step: number, pitch: number, ms: number }
 *   | { type: 'step', t: number, step: number, ms: number | null, verdict: Verdict, hit: number, missed: number }
 *   | { type: 'wrong', t: number, step: number, pitch: number, certain: boolean }
 *   | { type: 'other', t: number, step: number, pitch: number }
 *   | { type: 'finished', t: number, steps: number, on: number, early: number, late: number, missed: number, wrong: number }} TimeDecision
 *   `hit`: a key was taken for a note of `step`; `ms` from the note's moment, early negative.
 *   `step`: every note of the step is struck or missed. `ms`: the mean of those struck, null
 *     when none was. `hit` and `missed` count its notes.
 *   `wrong`: a key that is no note's within reach; `step` is the step whose moment is nearest.
 *   `other`: a key of the hand that is not practised, near a moment of its own.
 *   `finished`: the last step is settled; follows its `step`.
 */

/**
 * @typedef {Object} TimedStep   one step of the run, settled
 * @property {number} step
 * @property {number} measure        its bar, as printed
 * @property {number | null} ms      mean of its notes struck; null: none
 * @property {Verdict} verdict
 * @property {number} missed         notes of it that were not struck
 */

/**
 * @typedef {Object} TimeSummary
 * @property {number} steps     settled so far
 * @property {number} on
 * @property {number} early
 * @property {number} late
 * @property {number} missed    steps of which no note was struck
 * @property {number} wrong     wrong keys
 * @property {number | null} meanMs     of the steps struck: how far from the moment on average, early negative
 * @property {number | null} spreadMs   their standard deviation
 * @property {TimedStep[]} log
 */

/**
 * @typedef {Object} TimeEngine
 * @property {(event: InputEvent) => TimeDecision[]} feed
 * @property {(now: number) => TimeDecision[]} advance      the time it is: notes whose reach has passed are missed
 * @property {(now: number) => number} at                   the step to play now: the first whose moment is not yet past by more than "in time"; -1 after the last
 * @property {(now: number) => { step: number, pitches: number[] }} asking   for an input that must be told what to listen for: the earliest unsettled step within reach, with its keys still to come; step -1 and no keys when there is none
 * @property {(step: number) => number} due                 the moment of a step, ms
 * @property {() => number} first                           the first step the run asks for; -1: none
 * @property {() => boolean} finished
 * @property {() => TimeSummary} summary
 */

/**
 * @param {Score} score
 * @param {RunTime & { hands?: Hands, caps?: Partial<InputCaps>, from?: number }} options
 *   `from`: the step the run begins at, or the first after it that asks for something
 * @returns {TimeEngine}
 */
export function createTimeEngine(score, options) {
  const hands = options.hands ?? 'both';
  /** @type {InputCaps} */
  const caps = { ...EXACT, ...options.caps };
  const onTimeMs = options.onTimeMs ?? ON_TIME_MS;
  const reachMs = options.reachMs ?? REACH_MS;
  const { t0, startQuarter, msPerQuarter } = options;
  if (!(msPerQuarter > 0) || !Number.isFinite(t0) || !Number.isFinite(startQuarter)) throw new RangeError('time engine: the run needs a beginning and a tempo');

  const due = (/** @type {number} */ step) => t0 + ((score.steps[step]?.tQuarter ?? 0) - startQuarter) * msPerQuarter;

  /**
   * A note to strike. `reach`: how far from its moment its key is still taken for it.
   * @typedef {{ pitch: number, reach: number, ms: number | null, missed: boolean }} Note
   * @typedef {{ step: number, due: number, notes: Note[], settled: boolean }} Entry
   */
  /** @type {Entry[]} */
  const entries = [];
  /** Where the same key was last asked for. */
  /** @type {Map<number, { note: Note, due: number }>} */
  const last = new Map();
  for (let step = nextExpectedStep(score, options.from ?? 0, hands); step !== -1; step = nextExpectedStep(score, step + 1, hands)) {
    /** @type {Entry} */
    const entry = { step, due: due(step), notes: [], settled: false };
    for (const pitch of expectedPitches(score, step, hands)) {
      /** @type {Note} */
      const note = { pitch, reach: reachMs, ms: null, missed: false };
      const before = last.get(pitch);
      if (before) {
        const half = (entry.due - before.due) / 2;
        note.reach = Math.min(note.reach, half);
        before.note.reach = Math.min(before.note.reach, half);
      }
      last.set(pitch, { note, due: entry.due });
      entry.notes.push(note);
    }
    entries.push(entry);
  }
  const firstStep = entries[0]?.step ?? -1;
  const from = options.from ?? 0;

  /** The moments of the other hand's keys, by key: they are let pass. */
  /** @type {Map<number, number[]>} */
  const passing = new Map();
  if (hands !== 'both') {
    for (let step = from; step < score.steps.length; step += 1) {
      for (const note of score.steps[step]?.notes ?? []) {
        if (note.hand === hands || note.tiedFrom) continue;
        const moments = passing.get(note.pitch) ?? [];
        moments.push(due(step));
        passing.set(note.pitch, moments);
      }
    }
  }

  /** Entries before this one are settled. */
  let open = 0;
  let wrong = 0;
  let done = false;
  /** @type {TimedStep[]} */
  const log = [];

  /**
   * The step is settled if all its notes are: said once.
   * @param {Entry} entry @param {number} t
   * @returns {TimeDecision[]}
   */
  function settle(entry, t) {
    if (entry.settled || entry.notes.some((note) => note.ms === null && !note.missed)) return [];
    entry.settled = true;
    const struck = entry.notes.flatMap((note) => (note.ms === null ? [] : [note.ms]));
    const ms = struck.length === 0 ? null : tenth(struck.reduce((sum, one) => sum + one, 0) / struck.length);
    /** @type {Verdict} */
    const verdict = ms === null ? 'missed' : ms < -onTimeMs ? 'early' : ms > onTimeMs ? 'late' : 'on';
    const missed = entry.notes.length - struck.length;
    log.push({ step: entry.step, measure: /** @type {import('../score/model.js').Step} */ (score.steps[entry.step]).measure, ms, verdict, missed });
    while (open < entries.length && /** @type {Entry} */ (entries[open]).settled) open += 1;
    /** @type {TimeDecision[]} */
    const decisions = [{ type: 'step', t, step: entry.step, ms, verdict, hit: struck.length, missed }];
    if (open === entries.length && !done) {
      done = true;
      const count = (/** @type {Verdict} */ which) => log.filter((one) => one.verdict === which).length;
      decisions.push({ type: 'finished', t, steps: log.length, on: count('on'), early: count('early'), late: count('late'), missed: count('missed'), wrong });
    }
    return decisions;
  }

  /**
   * Notes whose reach has passed are missed.
   * @param {number} t      the time it is, on the clock of the events
   * @returns {TimeDecision[]}
   */
  function pass(t) {
    const played = t - caps.latencyMs;
    /** @type {TimeDecision[]} */
    const decisions = [];
    for (let i = open; i < entries.length; i += 1) {
      const entry = /** @type {Entry} */ (entries[i]);
      // No note reaches further than `reachMs`: from here on nothing has passed yet.
      if (entry.due - reachMs > played) break;
      if (entry.settled) continue;
      for (const note of entry.notes) {
        if (note.ms === null && !note.missed && entry.due + note.reach < played) note.missed = true;
      }
      decisions.push(...settle(entry, t));
    }
    return decisions;
  }

  /** @param {number} played @returns {number} the step whose moment is nearest; -1 when the run asks for nothing */
  function nearest(played) {
    let best = -1;
    let distance = Infinity;
    for (const entry of entries) {
      const off = Math.abs(entry.due - played);
      if (off < distance) {
        distance = off;
        best = entry.step;
      } else if (entry.due > played) break;
    }
    return best;
  }

  return {
    feed(event) {
      if (done || entries.length === 0) return [];
      const decisions = pass(event.t);
      if (event.type !== 'on' || done) return decisions;
      const { pitch, t } = event;
      const played = t - caps.latencyMs;

      /** @type {{ entry: Entry, note: Note, off: number } | null} */
      let found = null;
      for (let i = open; i < entries.length; i += 1) {
        const entry = /** @type {Entry} */ (entries[i]);
        if (entry.due - reachMs > played) break;
        if (entry.settled) continue;
        const note = entry.notes.find((one) => one.pitch === pitch && one.ms === null && !one.missed);
        const off = Math.abs(played - entry.due);
        if (note && off <= note.reach && (!found || off < found.off)) found = { entry, note, off };
      }
      if (found) {
        found.note.ms = tenth(played - found.entry.due);
        decisions.push({ type: 'hit', t, step: found.entry.step, pitch, ms: found.note.ms }, ...settle(found.entry, t));
        return decisions;
      }

      // Before the music begins a key is nobody's business: the hands find their place.
      if (played < /** @type {Entry} */ (entries[0]).due - reachMs) return decisions;
      const step = nearest(played);
      if (passing.get(pitch)?.some((moment) => Math.abs(moment - played) <= reachMs)) {
        decisions.push({ type: 'other', t, step, pitch });
        return decisions;
      }
      if (caps.wrongNotes === 'none') return decisions;
      wrong += 1;
      decisions.push({ type: 'wrong', t, step, pitch, certain: caps.wrongNotes === 'exact' });
      return decisions;
    },

    advance: (now) => (done ? [] : pass(now)),

    at(now) {
      for (const entry of entries) if (entry.due + onTimeMs >= now) return entry.step;
      return -1;
    },

    asking(now) {
      const played = now - caps.latencyMs;
      for (let i = open; i < entries.length; i += 1) {
        const entry = /** @type {Entry} */ (entries[i]);
        if (entry.due - reachMs > played) break;
        if (entry.settled) continue;
        return { step: entry.step, pitches: entry.notes.filter((note) => note.ms === null && !note.missed).map((note) => note.pitch) };
      }
      return { step: -1, pitches: [] };
    },

    due,
    first: () => firstStep,
    finished: () => done,

    summary() {
      const struck = log.flatMap((one) => (one.ms === null ? [] : [one.ms]));
      const meanMs = struck.length === 0 ? null : struck.reduce((sum, one) => sum + one, 0) / struck.length;
      const spreadMs = meanMs === null ? null : Math.sqrt(struck.reduce((sum, one) => sum + (one - meanMs) ** 2, 0) / struck.length);
      const count = (/** @type {Verdict} */ which) => log.filter((one) => one.verdict === which).length;
      return { steps: log.length, on: count('on'), early: count('early'), late: count('late'), missed: count('missed'), wrong, meanMs, spreadMs, log: log.map((one) => ({ ...one })) };
    },
  };
}
