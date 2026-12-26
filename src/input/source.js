/**
 * Input sources: what every input (MIDI, sound, scripted) looks like to the rest of the app.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/**
 * @typedef {Object} NoteEvent
 * @property {'on' | 'off'} type
 * @property {number} pitch          MIDI note number, 0–127
 * @property {number} [velocity]     1–127 on a note-on, if the source reports velocity
 * @property {number} t              ms on the `performance.now()` time base
 * @property {number} [confidence]   0–1; sound input only
 * @property {boolean} [faint]       sound input, a strike found in a finished run: it was far weaker than the run's strikes are
 * @property {boolean} [manual]      put in by the player's tap on the page, not heard (sound input, where a note can go unheard)
 */

/**
 * @typedef {Object} PedalEvent
 * @property {'sustain'} type
 * @property {boolean} down
 * @property {number} t              ms on the `performance.now()` time base
 */

/**
 * One ordered stream carries notes and the pedal, so a recorded session replays exactly.
 * @typedef {NoteEvent | PedalEvent} InputEvent
 */

/**
 * What an input cannot do. The engine adapts to these instead of asking which input it has.
 * @typedef {Object} InputCaps
 * @property {boolean} noteOff                          MIDI true; sound false
 * @property {boolean} velocity                         MIDI true; sound false
 * @property {'exact' | 'heuristic' | 'none'} wrongNotes MIDI exact; sound heuristic at best
 * @property {number} latencyMs                         how long after a key is struck the input says it was, ms: taken off the time of a key where it is held against a click (the course's rhythm drills)
 */

/**
 * @typedef {'idle' | 'starting' | 'ready' | 'no-device' | 'denied' | 'unsupported' | 'error'} InputState
 */

/**
 * @typedef {Object} InputStatus
 * @property {InputState} state
 * @property {string} [device]   name of the device in use (or last in use, when it is gone)
 * @property {string} [detail]   error text, for `error`
 */

/**
 * @typedef {Object} InputSource
 * @property {string} id
 * @property {string} label                              short name of the kind of input, e.g. "MIDI"
 * @property {InputCaps} caps
 * @property {() => Promise<void>} start
 * @property {() => void} stop
 * @property {(pitches: readonly number[], sounding?: readonly number[], any?: boolean) => void} expect  the engine says what is due, and which keys sound already going by the score; `any`: one of the keys, whichever it is, is enough. MIDI ignores it, sound needs it
 * @property {(callback: (event: InputEvent) => void) => () => void} onEvent   returns the unsubscribe function
 * @property {(callback: (status: InputStatus) => void) => () => void} onStatus
 * @property {() => InputStatus} status
 */

/**
 * @template T
 * @typedef {Object} Emitter
 * @property {(callback: (value: T) => void) => () => void} on   returns the unsubscribe function
 * @property {(value: T) => void} emit
 */

/**
 * A minimal typed event emitter.
 * @template T
 * @returns {Emitter<T>}
 */
export function createEmitter() {
  /** @type {Set<(value: T) => void>} */
  const listeners = new Set();
  return {
    on(callback) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    emit(value) {
      for (const callback of [...listeners]) callback(value);
    },
  };
}

/** @param {unknown} value */
const isPitch = (value) => Number.isInteger(value) && /** @type {number} */ (value) >= 0 && /** @type {number} */ (value) <= 127;

/**
 * Checks an event list, as it comes from a replay fixture or a recorder.
 * @param {readonly unknown[]} events
 * @returns {string[]} problems found; empty when the list is valid
 */
export function validateEvents(events) {
  /** @type {string[]} */
  const problems = [];
  let previous = -Infinity;
  events.forEach((raw, i) => {
    const event = /** @type {Record<string, unknown>} */ (raw ?? {});
    if (typeof event.t !== 'number' || !Number.isFinite(event.t)) {
      problems.push(`event ${i}: t is not a finite number`);
    } else {
      if (event.t < previous) problems.push(`event ${i}: t ${event.t} is earlier than the event before it`);
      previous = event.t;
    }
    if (event.type === 'on' || event.type === 'off') {
      if (!isPitch(event.pitch)) problems.push(`event ${i}: pitch ${String(event.pitch)} is not a MIDI note number`);
      if (event.type === 'on' && event.velocity !== undefined) {
        const v = event.velocity;
        if (!Number.isInteger(v) || /** @type {number} */ (v) < 1 || /** @type {number} */ (v) > 127) {
          problems.push(`event ${i}: velocity ${String(v)} is outside 1–127`);
        }
      }
    } else if (event.type === 'sustain') {
      if (typeof event.down !== 'boolean') problems.push(`event ${i}: sustain needs a boolean "down"`);
    } else {
      problems.push(`event ${i}: unknown type ${String(event.type)}`);
    }
  });
  return problems;
}
