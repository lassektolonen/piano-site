/**
 * The session recorder: every event of the input and what the engine made of it, as one value
 * that can be saved to a file and replayed (ROADMAP, Quality bar: "the engine is tested by
 * replaying recorded sessions, so a misfire found once stays fixed").
 *
 * A recording says which piece it was played on, with which hands and from where, and what
 * the input could tell. `replay` plays its events to a fresh engine; the decisions it gets
 * must be the recorded ones, to the last digit: the engine reads no clock, and a number
 * written to JSON is read back as the same number. A run in free mode has no engine while it
 * is played: its decisions are the line-up of the whole run (src/engine/lineup.js), each with
 * the event it answers, and `replay` makes the line-up again.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { validateEvents } from '../input/source.js';
import { lineUpRun } from './lineup.js';
import { createTimeEngine } from './time.js';
import { createWaitEngine } from './wait.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */
/** @typedef {import('../input/source.js').InputCaps} InputCaps */
/** @typedef {import('./wait.js').Decision} Decision */
/** @typedef {import('./lineup.js').LineDecision} LineDecision */
/** @typedef {import('./time.js').TimeDecision} TimeDecision */
/** @typedef {import('./time.js').RunTime} RunTime */
/**
 * A moment at which the page said what time it was and the engine settled something by it
 * (a note missed): recorded among the events of a run in time, so that the run replays.
 * @typedef {{ type: 'tick', t: number }} Tick
 */
/** @typedef {import('./wait.js').Keys} Keys */

export const FORMAT = 'piano-session';
export const FORMAT_VERSION = 1;

/**
 * @typedef {Object} Recording
 * @property {typeof FORMAT} format
 * @property {number} version           of this format
 * @property {string} app               the app's version that recorded it
 * @property {'wait' | 'time' | 'free'} mode
 * @property {Required<RunTime>} [time]   in time: when the run began and how fast it went, and what counted as in time and within reach
 * @property {{ id: string, title: string, steps: number, notes: number }} piece
 *   `id` as the library knows it; `steps` and `notes` of the score as it was read, so that a
 *   recording is not replayed on another reading of the piece without a word
 * @property {Hands} hands
 * @property {number} from              the step the run began at
 * @property {number} [until]           a passage that was looped: the step it ended before; without it the run went to the end of the piece
 * @property {number} [since]           free mode, a passage that was looped: the step it began at; without it the piece's first
 * @property {InputCaps} caps
 * @property {Keys} [keys]              what was down when the run began, if anything was
 * @property {string} [input]           what the input called itself: "Digital Piano · MIDI"
 * @property {string} [note]            a person's words on what the recording shows
 * @property {(InputEvent | Tick)[]} events   as they came, `t` in ms on the clock of the page that recorded them; in time, also the moments at which the passing of time settled something
 * @property {((Decision | TimeDecision | LineDecision) & { event: number })[]} decisions   each with the index of the event it answers
 */

/** @param {Score} score */
const sizeOf = (score) => ({ steps: score.steps.length, notes: score.steps.reduce((sum, step) => sum + step.notes.length, 0) });

/**
 * @param {Object} run
 * @param {string} run.app
 * @param {{ id: string, title: string }} run.piece
 * @param {Score} run.score
 * @param {Hands} run.hands
 * @param {number} run.from
 * @param {InputCaps} run.caps
 * @param {Keys} [run.keys]
 * @param {string} [run.input]
 * @param {Required<RunTime>} [run.time]   a run in time
 * @param {number} [run.until]             a passage: the step the run ends before
 * @param {boolean} [run.free]              a run in free mode
 * @param {number} [run.since]             free mode, a passage: the step it begins at
 */
export function createRecorder(run) {
  /** @type {(InputEvent | Tick)[]} */
  const events = [];
  /** @type {((Decision | TimeDecision | LineDecision) & { event: number })[]} */
  const decisions = [];

  return {
    /**
     * @param {InputEvent | Tick} event
     * @param {readonly (Decision | TimeDecision | LineDecision)[]} made   what the engine answered, or in free mode the line-up of the run
     */
    record(event, made) {
      const index = events.push({ ...event }) - 1;
      for (const decision of made) decisions.push({ ...decision, event: index });
    },

    /** How many events were recorded. */
    length: () => events.length,

    /** @returns {Recording} a copy; the recorder can go on */
    recording() {
      return {
        format: FORMAT,
        version: FORMAT_VERSION,
        app: run.app,
        mode: run.time ? 'time' : run.free ? 'free' : 'wait',
        ...(run.time ? { time: { ...run.time } } : {}),
        piece: { id: run.piece.id, title: run.piece.title, ...sizeOf(run.score) },
        hands: run.hands,
        from: run.from,
        ...(run.until === undefined ? {} : { until: run.until }),
        ...(run.since === undefined ? {} : { since: run.since }),
        caps: { ...run.caps },
        ...(run.keys && (run.keys.pedal || run.keys.down.length > 0 || run.keys.sustained.length > 0) ? { keys: run.keys } : {}),
        ...(run.input === undefined ? {} : { input: run.input }),
        events: events.map((event) => ({ ...event })),
        decisions: decisions.map((decision) => ({ ...decision })),
      };
    },
  };
}

/**
 * Checks a value read from a file before it is replayed.
 * @param {unknown} value
 * @returns {string[]} problems found; empty when it is a recording this version reads
 */
export function validateRecording(value) {
  const recording = /** @type {Record<string, any>} */ (value ?? {});
  if (recording.format !== FORMAT) return ['not a recorded session'];
  if (recording.version !== FORMAT_VERSION) return [`a recording of format ${String(recording.version)}; this app reads ${FORMAT_VERSION}`];
  /** @type {string[]} */
  const problems = [];
  if (recording.mode !== 'wait' && recording.mode !== 'time' && recording.mode !== 'free') problems.push(`mode ${String(recording.mode)}`);
  if (recording.mode === 'time' && !['t0', 'startQuarter', 'msPerQuarter', 'onTimeMs', 'reachMs'].every((name) => Number.isFinite(recording.time?.[name]))) problems.push('a run in time without its time');
  if (!['both', 'R', 'L'].includes(recording.hands)) problems.push(`hands ${String(recording.hands)}`);
  if (!Number.isInteger(recording.from) || recording.from < 0) problems.push(`from ${String(recording.from)}`);
  if (recording.until !== undefined && !(Number.isInteger(recording.until) && recording.until > recording.from)) problems.push(`until ${String(recording.until)}`);
  if (recording.since !== undefined && !(recording.mode === 'free' && Number.isInteger(recording.since) && recording.since >= 0 && recording.since <= recording.from)) problems.push(`since ${String(recording.since)}`);
  if (typeof recording.piece?.id !== 'string') problems.push('no piece');
  if (typeof recording.caps?.noteOff !== 'boolean') problems.push('no capabilities of the input');
  if (!Array.isArray(recording.events)) problems.push('no events');
  else {
    // The moments at which time settled something stand among the events, and in their order.
    const ticks = recording.events.filter((/** @type {any} */ event) => event?.type === 'tick');
    if (ticks.length > 0 && recording.mode !== 'time') problems.push('moments of the clock in a run that is not in time');
    problems.push(...validateEvents(recording.events.map((/** @type {any} */ event) => (event?.type === 'tick' ? { type: 'sustain', down: false, t: event.t } : event))));
  }
  if (!Array.isArray(recording.decisions)) problems.push('no decisions');
  return problems;
}

/**
 * Plays a recording's events to a fresh engine.
 * @param {Score} score          the piece the recording names, as it is read now
 * @param {Recording} recording
 * @returns {((Decision | TimeDecision | LineDecision) & { event: number })[]} what the engine decides now
 * @throws {Error} when the score is not the reading the recording was made on
 */
export function replay(score, recording) {
  const size = sizeOf(score);
  if (size.steps !== recording.piece.steps || size.notes !== recording.piece.notes) {
    throw new Error(`"${recording.piece.title}" is read as ${size.steps} steps and ${size.notes} notes now; the recording was made on ${recording.piece.steps} and ${recording.piece.notes}`);
  }
  /** @type {((Decision | TimeDecision | LineDecision) & { event: number })[]} */
  const decisions = [];
  // A passage that was looped: for the engine the piece ended where the passage did.
  const played = recording.until === undefined ? score : { ...score, steps: score.steps.slice(0, recording.until) };
  if (recording.mode === 'time') {
    const engine = createTimeEngine(played, { .../** @type {Required<RunTime>} */ (recording.time), hands: recording.hands, caps: recording.caps, from: recording.from });
    recording.events.forEach((event, index) => {
      for (const decision of event.type === 'tick' ? engine.advance(event.t) : engine.feed(event)) decisions.push({ ...decision, event: index });
    });
    return decisions;
  }
  // A run in free mode was lined up with the music when it was over: the same line-up, made again.
  if (recording.mode === 'free') return lineUpRun(recording.events, played, { hands: recording.hands, since: recording.since, from: recording.from, certain: recording.caps.wrongNotes === 'exact' }).decisions;
  const engine = createWaitEngine(played, { hands: recording.hands, caps: recording.caps, from: recording.from, keys: recording.keys });
  recording.events.forEach((event, index) => {
    if (event.type === 'tick') return;
    for (const decision of engine.feed(event)) decisions.push({ ...decision, event: index });
  });
  return decisions;
}
