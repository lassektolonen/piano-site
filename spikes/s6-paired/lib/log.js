/**
 * The log of keys that the page of spike S6 keeps on the computer, and the app's run of seven
 * keys found in it.
 *
 * The page keeps every channel message the piano reports, as it comes, with the time it came
 * at: `[ms, status, data1, data2]`, ms from the moment Record was pressed. Nothing is sent to
 * the piano. The tablet's recording of the same playing is lined up with the log afterwards
 * (`pair.js`).
 *
 * Pure.
 */

import { strikesOf } from '../../../src/engine/lineup.js';
import { RUN_KEYS } from '../../../src/input/tuning.js';

/** Raise when the log's form changes. */
export const KEYS_VERSION = 1;

/**
 * @typedef {Object} KeysLog
 * @property {'s6-keys'} kind
 * @property {number} version
 * @property {string} started      when Record was pressed, ISO time
 * @property {string} input        the name of the MIDI input
 * @property {string} [device]     the browser's own description of itself
 * @property {number[][]} events   `[ms, status, data1, data2]` (two bytes for a message that has one data byte)
 */

/**
 * A new log.
 * @param {{ started: Date, input: string, device?: string }} facts
 * @returns {KeysLog}
 */
export function createKeysLog({ started, input, device }) {
  return { kind: 's6-keys', version: KEYS_VERSION, started: started.toISOString(), input, ...(device ? { device } : {}), events: [] };
}

/**
 * Whether a message is kept: channel messages (keys, pedals, controllers) are; the clock, the
 * piano's "still here" every 300 ms and system messages are not.
 * @param {ArrayLike<number>} bytes
 */
export const kept = (bytes) => bytes.length >= 2 && /** @type {number} */ (bytes[0]) >= 0x80 && /** @type {number} */ (bytes[0]) < 0xf0;

/**
 * A message as the log keeps it.
 * @param {number} ms   from the start of the log
 * @param {ArrayLike<number>} bytes
 * @returns {number[]}
 */
export const entryOf = (ms, bytes) => [Math.round(ms * 10) / 10, ...Array.from(bytes).slice(0, 3)];

/**
 * A log read from its file.
 * @param {unknown} json
 * @returns {KeysLog}
 */
export function readKeysLog(json) {
  const log = /** @type {Partial<KeysLog>} */ (json);
  if (!log || log.kind !== 's6-keys') throw new Error('not a log of keys from the paired recording page (spike S6)');
  if (log.version !== KEYS_VERSION) throw new Error(`version ${log.version} of the log of keys; this reads version ${KEYS_VERSION}`);
  if (!Array.isArray(log.events)) throw new Error('the log has no events');
  return /** @type {KeysLog} */ (log);
}

/**
 * The keys struck, as input events, in time order.
 * @param {readonly (readonly number[])[]} events   `[ms, status, data1, data2]`
 * @returns {{ type: 'on', t: number, pitch: number, velocity: number }[]}
 */
export function keysOf(events) {
  /** @type {{ type: 'on', t: number, pitch: number, velocity: number }[]} */
  const out = [];
  for (const [t = 0, status = 0, pitch = 0, velocity = 0] of events) if ((status & 0xf0) === 0x90 && velocity > 0) out.push({ type: 'on', t, pitch, velocity });
  return out.sort((a, b) => a.t - b.t);
}

export const RUN = Object.freeze({
  chordMs: 70, // keys struck within this of each other are one strike
  gapMs: 15_000, // the keys of a run follow each other within this
  least: 4, // a run has at least this many of the seven keys
});

/**
 * @typedef {Object} Run   the app's run of seven keys as a player played it
 * @property {{ pitch: number, t: number }[]} strikes   each key's first strike, from the lowest
 * @property {number} from   the first strike, ms
 * @property {number} to     the last strike of the run, the key struck again included, ms
 */

/**
 * Every run in a log: strikes of one key each, keys of the run (`keys`) from the lowest up,
 * any left out, none between them; a key struck again counts once.
 * @param {readonly (readonly number[])[]} events
 * @param {readonly number[]} [keys]
 * @param {Partial<typeof RUN>} [options]
 * @returns {Run[]}
 */
export function runsOf(events, keys = RUN_KEYS, options = {}) {
  const { chordMs, gapMs } = { ...RUN, ...options };
  /** @type {Run[]} */
  const runs = [];
  /** @type {Run | null} */
  let run = null;
  for (const strike of strikesOf(keysOf(events), chordMs)) {
    const struck = [...strike.keys.keys()];
    const pitch = struck.length === 1 ? /** @type {number} */ (struck[0]) : -1;
    const last = run?.strikes.at(-1);
    if (run && last && strike.t - run.to <= gapMs && pitch === last.pitch) {
      run.to = strike.t;
      continue;
    }
    if (run && last && strike.t - run.to <= gapMs && pitch > last.pitch && keys.includes(pitch)) {
      run.strikes.push({ pitch, t: strike.t });
      run.to = strike.t;
      continue;
    }
    if (run) runs.push(run);
    run = keys.includes(pitch) ? { strikes: [{ pitch, t: strike.t }], from: strike.t, to: strike.t } : null;
  }
  if (run) runs.push(run);
  return runs;
}

/**
 * The first run in a log with at least `least` keys, or null.
 * @param {readonly (readonly number[])[]} events
 * @param {readonly number[]} [keys]
 * @param {Partial<typeof RUN>} [options]
 */
export function findRun(events, keys = RUN_KEYS, options = {}) {
  const { least } = { ...RUN, ...options };
  return runsOf(events, keys, options).find((run) => run.strikes.length >= least) ?? null;
}

/**
 * The part of a file's name that says when: local time, `YYYYMMDD-HHMM`.
 * @param {Date} date
 */
export function stampOf(date) {
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`;
}

/**
 * What a recording holds besides a person's playing: a programme of spike S4 that the piano
 * plays by itself from a USB stick (`spikes/s4-learned-notes/midi-file.js`), scored by its
 * slates (`tools/notes-bench.js --program`), each with about how long it plays.
 */
export const PROGRAMS = Object.freeze({ check: { minutes: 20 }, pieces: { minutes: 10 } });

/** @typedef {keyof typeof PROGRAMS} Program */

/**
 * The name of a file the page saves: `s6-keys-<stamp>.json` or `s6-sound-<stamp>.wav`, with the
 * programme the piano played after the stamp (`s6-sound-<stamp>-check.wav`).
 * @param {'keys' | 'sound'} kind @param {string} stamp @param {Program | null} [program]
 */
export function fileName(kind, stamp, program = null) {
  return `s6-${kind}-${stamp}${program ? `-${program}` : ''}.${kind === 'keys' ? 'json' : 'wav'}`;
}

/**
 * The programme a file's name says the piano played (`fileName`), or null: a person played.
 * @param {string} path
 * @returns {Program | null}
 */
export function programOfName(path) {
  // A browser that saves a second file of the same name adds " (1)" or "-1" to it.
  const found = /s6-(?:keys|sound)-\d{8}-\d{4}-([a-z]+)(?:[ -]?\(?\d+\)?)?\.(?:json|wav)$/.exec(path.split(/[\\/]/).pop() ?? '');
  const name = found?.[1] ?? '';
  return Object.hasOwn(PROGRAMS, name) ? /** @type {Program} */ (name) : null;
}
