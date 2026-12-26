/**
 * A scripted input: plays a fixed list of events. Used by tests and replays, and to run the
 * app without an instrument.
 *
 * Two ways to drive it:
 *  - `advanceTo(t)` / `flush()` emit events at once, with their timestamps untouched. Tests
 *    and replays use this; nothing depends on a clock.
 *  - `start()` plays the list in real time and stamps each event with the real time it was due.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { createEmitter, validateEvents } from './source.js';

/** @typedef {import('./source.js').InputEvent} InputEvent */
/** @typedef {import('./source.js').InputStatus} InputStatus */
/** @typedef {import('./source.js').InputSource} InputSource */
/** @typedef {import('./source.js').InputCaps} InputCaps */

/**
 * @typedef {Object} ScriptedExtras
 * @property {(t: number) => void} advanceTo     emit every event with `t` up to and including this time
 * @property {() => void} flush                  emit every event that is left
 * @property {() => number} remaining            events not yet emitted
 * @property {() => number[][]} expectations     every list passed to `expect()`, in order
 */

/** @typedef {InputSource & ScriptedExtras} ScriptedSource */

/**
 * @param {readonly InputEvent[]} script   events with `t` in ms from the start of the script, in time order
 * @param {Object} [options]
 * @param {Partial<InputCaps>} [options.caps]   e.g. `{ noteOff: false }` to stand in for sound input
 * @param {string} [options.label]
 * @param {string} [options.device]
 * @param {() => number} [options.now]          clock for real-time playback; defaults to `performance.now()`
 * @param {(callback: () => void, ms: number) => unknown} [options.setTimer]
 * @param {(handle: any) => void} [options.clearTimer]
 * @returns {ScriptedSource}
 */
export function createScriptedSource(script, options = {}) {
  const problems = validateEvents(script);
  if (problems.length) throw new Error(`Invalid script: ${problems.join('; ')}`);

  /** @type {InputCaps} */
  const caps = { noteOff: true, velocity: true, wrongNotes: 'exact', latencyMs: 0, ...options.caps };
  // The one place a pure module reaches for a clock, and only for real-time playback.
  const now = options.now ?? (() => globalThis.performance.now());
  /** @type {(callback: () => void, ms: number) => unknown} */
  const setTimer = options.setTimer ?? setTimeout;
  /** @type {(handle: any) => void} */
  const clearTimer = options.clearTimer ?? clearTimeout;

  /** @type {import('./source.js').Emitter<InputEvent>} */
  const events = createEmitter();
  /** @type {import('./source.js').Emitter<InputStatus>} */
  const statuses = createEmitter();

  /** @type {InputStatus} */
  let status = { state: 'idle' };
  /** @type {number[][]} */
  const expected = [];
  let next = 0;
  /**
   * Real time at which the script's t = 0 falls; `null` while not playing in real time.
   * @type {number | null}
   */
  let origin = null;
  /** @type {unknown} */
  let timer = null;

  /** @param {InputStatus} value */
  function setStatus(value) {
    status = value;
    statuses.emit(status);
  }

  /** @param {number} t  on the script's own clock */
  function advanceTo(t) {
    while (next < script.length) {
      const event = /** @type {InputEvent} */ (script[next]);
      if (event.t > t) break;
      next += 1;
      events.emit(origin === null ? event : { ...event, t: origin + event.t });
    }
  }

  function schedule() {
    const event = script[next];
    if (origin === null || !event) return;
    const start = origin;
    timer = setTimer(() => {
      advanceTo(now() - start);
      schedule();
    }, Math.max(0, start + event.t - now()));
  }

  return {
    id: 'scripted',
    label: options.label ?? 'script',
    caps,
    start() {
      if (origin === null) {
        origin = now();
        setStatus({ state: 'ready', device: options.device ?? 'Scripted input' });
        schedule();
      }
      return Promise.resolve();
    },
    stop() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      origin = null;
      setStatus({ state: 'idle' });
    },
    expect(pitches) {
      expected.push([...pitches]);
    },
    onEvent: events.on,
    onStatus: statuses.on,
    status: () => status,
    advanceTo,
    flush() {
      advanceTo(Infinity);
    },
    remaining: () => script.length - next,
    expectations: () => expected.map((list) => [...list]),
  };
}
