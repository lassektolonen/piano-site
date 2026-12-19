/**
 * MIDI input through the Web MIDI API: device list, selection, hot-plug, and the
 * translation of raw messages into `InputEvent`s.
 *
 * Written against the Web MIDI specification and exercised with a fake `MIDIAccess`
 * (tests/midi.test.js). Run once on a device: on 2026-12-12 a Clavinova CLP-845 was played to
 * the app from a laptop with Fedora, was named in the foot and was followed. Hot-plug, the
 * choice between devices and the release of keys left down are untested on device.
 */

import { createEmitter } from './source.js';

/** @typedef {import('./source.js').InputEvent} InputEvent */
/** @typedef {import('./source.js').InputStatus} InputStatus */
/** @typedef {import('./source.js').InputSource} InputSource */
/** @typedef {import('./source.js').InputCaps} InputCaps */

/**
 * @typedef {Object} MidiDevice
 * @property {string} id
 * @property {string} name
 * @property {string} manufacturer
 * @property {boolean} connected
 */

/**
 * @typedef {Object} MidiExtras
 * @property {() => MidiDevice[]} devices
 * @property {(callback: (devices: MidiDevice[]) => void) => () => void} onDevices
 * @property {(id: string | null) => void} select    `null` lets the source choose
 * @property {() => string | null} selectedId        the device in use, or `null`
 */

/** @typedef {InputSource & MidiExtras} MidiSource */

/** @type {Readonly<InputCaps>} */
export const MIDI_CAPS = Object.freeze({ noteOff: true, velocity: true, wrongNotes: 'exact', latencyMs: 0 });

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;
const CC_SUSTAIN = 64;

/** Ports that only pass MIDI along and are never the instrument, such as ALSA's "Midi Through". */
const PASS_THROUGH = /\b(through|thru|loopback)\b/i;

/**
 * Translates one MIDI message. Returns `null` for everything the app does not use
 * (other controllers, clock, active sensing, system messages).
 *
 * @param {ArrayLike<number> | null | undefined} data
 * @param {number} t   ms on the `performance.now()` time base
 * @returns {InputEvent | null}
 */
export function parseMidiMessage(data, t) {
  if (!data || data.length < 3) return null;
  const kind = /** @type {number} */ (data[0]) & 0xf0;
  const d1 = /** @type {number} */ (data[1]) & 0x7f;
  const d2 = /** @type {number} */ (data[2]) & 0x7f;
  if (kind === NOTE_ON && d2 > 0) return { type: 'on', pitch: d1, velocity: d2, t };
  // A note-on with velocity 0 is a note-off; many instruments send only that form.
  if (kind === NOTE_ON || kind === NOTE_OFF) return { type: 'off', pitch: d1, t };
  if (kind === CONTROL_CHANGE && d1 === CC_SUSTAIN) return { type: 'sustain', down: d2 >= 64, t };
  return null;
}

/**
 * Chooses the device to listen to: the preferred one if it is connected, otherwise the first
 * connected device that is not a pass-through port.
 *
 * @param {readonly MidiDevice[]} devices
 * @param {string | null} preferredId
 * @returns {MidiDevice | null}
 */
export function pickDevice(devices, preferredId) {
  const live = devices.filter((device) => device.connected);
  return (
    live.find((device) => device.id === preferredId) ??
    live.find((device) => !PASS_THROUGH.test(device.name)) ??
    null
  );
}

/** @returns {(() => Promise<MIDIAccess>) | null} `null` where the browser has no Web MIDI (Safari) */
function browserMidiAccess() {
  if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') return null;
  return () => navigator.requestMIDIAccess({ sysex: false });
}

/**
 * @param {Object} [options]
 * @param {(() => Promise<MIDIAccess>) | null} [options.requestAccess]  defaults to the browser's; `null` means "no Web MIDI here"
 * @param {() => number} [options.now]                                   defaults to `performance.now()`
 * @param {string | null} [options.preferredId]                          device chosen in an earlier session
 * @returns {MidiSource}
 */
export function createMidiSource(options = {}) {
  const requestAccess = options.requestAccess === undefined ? browserMidiAccess() : options.requestAccess;
  const now = options.now ?? (() => performance.now());

  /** @type {import('./source.js').Emitter<InputEvent>} */
  const events = createEmitter();
  /** @type {import('./source.js').Emitter<InputStatus>} */
  const statuses = createEmitter();
  /** @type {import('./source.js').Emitter<MidiDevice[]>} */
  const deviceLists = createEmitter();

  let preferredId = options.preferredId ?? null;
  /** @type {MIDIAccess | null} */
  let access = null;
  /** @type {MIDIInput | null} */
  let port = null;
  /** @type {Promise<void> | null} */
  let starting = null;
  /** False once `stop()` was called, so a connection still being made is dropped when it arrives. */
  let wanted = false;
  /** @type {InputStatus} */
  let status = { state: 'idle' };
  let lastDeviceName = '';

  /** Keys and pedal currently down, so they can be released if the device goes away. */
  const held = new Set();
  let sustainDown = false;

  /** @param {InputStatus} next */
  function setStatus(next) {
    status = next;
    statuses.emit(status);
  }

  /** @returns {MidiDevice[]} */
  function devices() {
    if (!access) return [];
    return [...access.inputs.values()].map((input) => ({
      id: input.id,
      name: input.name ?? 'MIDI input',
      manufacturer: input.manufacturer ?? '',
      connected: input.state === 'connected',
    }));
  }

  /** @param {InputEvent} event */
  function forward(event) {
    if (event.type === 'sustain') {
      if (event.down === sustainDown) return; // a half-pedal sends a stream of values; report changes only
      sustainDown = event.down;
    } else if (event.type === 'on') {
      held.add(event.pitch);
    } else {
      held.delete(event.pitch);
    }
    events.emit(event);
  }

  /** @param {MIDIMessageEvent} message */
  function onMessage(message) {
    const t = message.timeStamp > 0 ? message.timeStamp : now();
    const event = parseMidiMessage(message.data, t);
    if (event) forward(event);
  }

  /** A device that vanishes cannot send its note-offs. Release what it left down. */
  function releaseAll() {
    const t = now();
    for (const pitch of [...held]) forward({ type: 'off', pitch, t });
    if (sustainDown) forward({ type: 'sustain', down: false, t });
  }

  function detach() {
    if (!port) return;
    port.onmidimessage = null;
    port = null;
    releaseAll();
  }

  /** Re-reads the device list and makes sure the right device is the one being listened to. */
  function refresh() {
    if (!access) return;
    const list = devices();
    deviceLists.emit(list);
    const target = pickDevice(list, preferredId);
    if (target?.id !== port?.id) {
      detach();
      const input = target ? access.inputs.get(target.id) : undefined;
      if (input) {
        port = input;
        port.onmidimessage = onMessage; // assigning the handler opens the port
        lastDeviceName = target?.name ?? '';
      }
    }
    if (port) setStatus({ state: 'ready', device: lastDeviceName });
    else setStatus(lastDeviceName ? { state: 'no-device', device: lastDeviceName } : { state: 'no-device' });
  }

  async function connect() {
    if (!requestAccess) {
      setStatus({ state: 'unsupported' });
      return;
    }
    setStatus({ state: 'starting' });
    let granted;
    try {
      granted = await requestAccess();
    } catch (error) {
      if (!wanted) return;
      const name = error instanceof Error ? error.name : '';
      const refused = name === 'SecurityError' || name === 'NotAllowedError';
      setStatus(refused ? { state: 'denied' } : { state: 'error', detail: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (!wanted) return;
    access = granted;
    access.addEventListener('statechange', refresh);
    refresh();
  }

  return {
    id: 'midi',
    label: 'MIDI',
    caps: { ...MIDI_CAPS },
    start() {
      wanted = true;
      if (access) return Promise.resolve();
      starting ??= connect().finally(() => {
        starting = null;
      });
      return starting;
    },
    stop() {
      wanted = false;
      detach();
      access?.removeEventListener('statechange', refresh);
      access = null;
      setStatus({ state: 'idle' });
    },
    expect() {
      // MIDI reports every key by itself; it does not need to know what is due.
    },
    onEvent: events.on,
    onStatus: statuses.on,
    status: () => status,
    devices,
    onDevices: deviceLists.on,
    select(id) {
      preferredId = id;
      refresh();
    },
    selectedId: () => port?.id ?? null,
  };
}
