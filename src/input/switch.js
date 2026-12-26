/**
 * One input at a time: the app listens through the cable (MIDI) or through the microphone,
 * and this is the one `InputSource` the rest of the app sees. It passes on the events and the
 * status of the source in use and nothing of the others, and stops a source when another is
 * taken (a microphone is not left open).
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { createEmitter } from './source.js';

/** @typedef {import('./source.js').InputEvent} InputEvent */
/** @typedef {import('./source.js').InputStatus} InputStatus */
/** @typedef {import('./source.js').InputSource} InputSource */

/**
 * @typedef {Object} SwitchExtras
 * @property {(id: string) => boolean} use            takes the source with this id; false if there is none or it is in use already
 * @property {() => InputSource} current
 * @property {(callback: (source: InputSource) => void) => () => void} onChange   another source was taken
 */

/** @typedef {InputSource & SwitchExtras} InputSwitch */

/**
 * Which input the app takes when the player has not chosen, or has chosen one that is not
 * there: the cable where the browser can read it, the microphone where it cannot (Safari).
 * @param {'auto' | 'midi' | 'sound'} chosen
 * @param {{ midi: boolean }} has   whether this browser has Web MIDI
 * @returns {'midi' | 'sound'}
 */
export function inputFor(chosen, has) {
  if (chosen === 'sound') return 'sound';
  return has.midi ? 'midi' : 'sound';
}

/**
 * @param {readonly InputSource[]} sources   at least one
 * @param {string} [first]                   the id of the one to begin with; the first of the list without it
 * @returns {InputSwitch}
 */
export function createInputSwitch(sources, first) {
  if (sources.length === 0) throw new Error('an input switch needs a source');
  /** @type {import('./source.js').Emitter<InputEvent>} */
  const events = createEmitter();
  /** @type {import('./source.js').Emitter<InputStatus>} */
  const statuses = createEmitter();
  /** @type {import('./source.js').Emitter<InputSource>} */
  const changes = createEmitter();

  let active = sources.find((source) => source.id === first) ?? /** @type {InputSource} */ (sources[0]);
  /** What the engine waits for; a source that is taken is told. */
  let waiting = { pitches: /** @type {readonly number[]} */ ([]), sounding: /** @type {readonly number[]} */ ([]), any: false };

  for (const source of sources) {
    source.onEvent((event) => {
      if (source === active) events.emit(event);
    });
    source.onStatus((status) => {
      if (source === active) statuses.emit(status);
    });
  }

  return {
    get id() {
      return active.id;
    },
    get label() {
      return active.label;
    },
    get caps() {
      return active.caps;
    },
    start: () => active.start(),
    stop: () => active.stop(),
    expect(pitches, sounding = [], any = false) {
      waiting = { pitches, sounding, any };
      active.expect(pitches, sounding, any);
    },
    onEvent: events.on,
    onStatus: statuses.on,
    status: () => active.status(),
    current: () => active,
    onChange: changes.on,
    use(id) {
      const next = sources.find((source) => source.id === id);
      if (!next || next === active) return false;
      const previous = active;
      active = next; // first, so that nothing of the old source's last words is passed on
      previous.stop();
      next.expect(waiting.pitches, waiting.sounding, waiting.any);
      changes.emit(next);
      statuses.emit(next.status());
      return true;
    },
  };
}
