/**
 * The session recorder: every event of the input and what the engine made of it, as one value
 * that can be saved to a file and replayed (ROADMAP, Quality bar: "the engine is tested by
 * replaying recorded sessions, so a misfire found once stays fixed").
 *
 * A recording says which piece it was played on, with which hands and from where, and what
 * the input could tell. `replay` plays its events to a fresh engine; the decisions it gets
 * must be the recorded ones, to the last digit: the engine reads no clock, and a number
 * written to JSON is read back as the same number. A run in Play has no engine while it
 * is played: its decisions are the line-up of the whole run (src/engine/lineup.js), each with
 * the event it answers, and `replay` makes the line-up again.
 *
 * The two modes were once called `wait` and `free`: a file that says so is read as what they
 * are called now (`readMode`). A run in time (`time`), which was a third mode, is not read.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { validateEvents } from '../input/source.js';
import { lineUpRun } from './lineup.js';
import { createWaitEngine } from './wait.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */
/** @typedef {import('../input/source.js').InputCaps} InputCaps */
/** @typedef {import('./wait.js').Decision} Decision */
/** @typedef {import('./lineup.js').LineDecision} LineDecision */
/** @typedef {import('./wait.js').Keys} Keys */

export const FORMAT = 'piano-session';
export const FORMAT_VERSION = 1;

/** @typedef {'practice' | 'play'} Mode */

/**
 * A mode as it is kept, by the name it has now.
 * @param {unknown} kept
 * @returns {Mode | null} null for anything else
 */
export function readMode(kept) {
  if (kept === 'practice' || kept === 'wait') return 'practice';
  if (kept === 'play' || kept === 'free') return 'play';
  return null;
}

/**
 * @typedef {Object} Recording
 * @property {typeof FORMAT} format
 * @property {number} version           of this format
 * @property {string} app               the app's version that recorded it
 * @property {Mode} mode
 * @property {{ id: string, title: string, steps: number, notes: number }} piece
 *   `id` as the library knows it; `steps` and `notes` of the score as it was read, so that a
 *   recording is not replayed on another reading of the piece without a word
 * @property {Hands} hands
 * @property {number} from              the step the run began at
 * @property {number} [until]           a passage that was looped: the step it ended before; without it the run went to the end of the piece
 * @property {number} [since]           Play, a passage that was looped: the step it began at; without it the piece's first
 * @property {import('./beat.js').RunClick} [click]   Play, a run whose click went on through it: its beats (src/engine/beat.js)
 * @property {InputCaps} caps
 * @property {Keys} [keys]              what was down when the run began, if anything was
 * @property {string} [input]           what the input called itself: "Digital Piano · MIDI"
 * @property {string} [note]            a person's words on what the recording shows
 * @property {InputEvent[]} events   as they came, `t` in ms on the clock of the page that recorded them
 * @property {((Decision | LineDecision) & { event: number })[]} decisions   each with the index of the event it answers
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
 * @param {number} [run.until]             a passage: the step the run ends before
 * @param {Mode} [run.mode]                Practice without it
 * @param {number} [run.since]             Play, a passage: the step it begins at
 * @param {import('./beat.js').RunClick} [run.click]   Play: the click of the run
 */
export function createRecorder(run) {
  /** @type {InputEvent[]} */
  const events = [];
  /** @type {((Decision | LineDecision) & { event: number })[]} */
  const decisions = [];

  return {
    /**
     * @param {InputEvent} event
     * @param {readonly (Decision | LineDecision)[]} made   what the engine answered, or in Play the line-up of the run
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
        mode: run.mode ?? 'practice',
        piece: { id: run.piece.id, title: run.piece.title, ...sizeOf(run.score) },
        hands: run.hands,
        from: run.from,
        ...(run.until === undefined ? {} : { until: run.until }),
        ...(run.since === undefined ? {} : { since: run.since }),
        ...(run.click === undefined ? {} : { click: { ...run.click } }),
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
  const mode = readMode(recording.mode);
  if (mode === null) problems.push(recording.mode === 'time' ? 'a run in time, which this app no longer reads' : `mode ${String(recording.mode)}`);
  if (!['both', 'R', 'L'].includes(recording.hands)) problems.push(`hands ${String(recording.hands)}`);
  if (!Number.isInteger(recording.from) || recording.from < 0) problems.push(`from ${String(recording.from)}`);
  if (recording.until !== undefined && !(Number.isInteger(recording.until) && recording.until > recording.from)) problems.push(`until ${String(recording.until)}`);
  if (recording.since !== undefined && !(mode === 'play' && Number.isInteger(recording.since) && recording.since >= 0 && recording.since <= recording.from)) problems.push(`since ${String(recording.since)}`);
  if (recording.click !== undefined && !(mode === 'play' && ['t0', 'startQuarter', 'msPerQuarter', 'until'].every((name) => Number.isFinite(recording.click?.[name])) && recording.click.msPerQuarter > 0)) problems.push('a click that says no beats');
  if (typeof recording.piece?.id !== 'string') problems.push('no piece');
  if (typeof recording.caps?.noteOff !== 'boolean') problems.push('no capabilities of the input');
  if (!Array.isArray(recording.events)) problems.push('no events');
  else if (mode !== null) problems.push(...validateEvents(recording.events));
  if (!Array.isArray(recording.decisions)) problems.push('no decisions');
  return problems;
}

/**
 * Plays a recording's events to a fresh engine.
 * @param {Score} score          the piece the recording names, as it is read now
 * @param {Recording} recording
 * @returns {((Decision | LineDecision) & { event: number })[]} what the engine decides now
 * @throws {Error} when the score is not the reading the recording was made on
 */
export function replay(score, recording) {
  const size = sizeOf(score);
  if (size.steps !== recording.piece.steps || size.notes !== recording.piece.notes) {
    throw new Error(`"${recording.piece.title}" is read as ${size.steps} steps and ${size.notes} notes now; the recording was made on ${recording.piece.steps} and ${recording.piece.notes}`);
  }
  /** @type {((Decision | LineDecision) & { event: number })[]} */
  const decisions = [];
  // A passage that was looped: for the engine the piece ended where the passage did.
  const played = recording.until === undefined ? score : { ...score, steps: score.steps.slice(0, recording.until) };
  // A run in Play was lined up with the music when it was over: the same line-up, made again.
  if (readMode(recording.mode) === 'play') return lineUpRun(recording.events, played, { hands: recording.hands, since: recording.since, from: recording.from, certain: recording.caps.wrongNotes === 'exact' }).decisions;
  const engine = createWaitEngine(played, { hands: recording.hands, caps: recording.caps, from: recording.from, keys: recording.keys });
  recording.events.forEach((event, index) => {
    for (const decision of engine.feed(event)) decisions.push({ ...decision, event: index });
  });
  return decisions;
}
