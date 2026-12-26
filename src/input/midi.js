/**
 * MIDI input through the Web MIDI API: device list, selection, hot-plug, and the
 * translation of raw messages into `InputEvent`s, the sixteen channels read as one keyboard
 * and channel 10 (drums) left out.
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

/**
 * By the cable a key is known about as soon as it is struck: the instrument's scan of its keys,
 * the USB frame and the browser's way to the page come to a few milliseconds, less than the
 * page can show. So no delay is taken off.
 * @type {Readonly<InputCaps>}
 */
export const MIDI_CAPS = Object.freeze({ noteOff: true, velocity: true, wrongNotes: 'exact', latencyMs: 0 });

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;
const CC_SUSTAIN = 64;

/** Ports that only pass MIDI along and are never the instrument, such as ALSA's "Midi Through". */
const PASS_THROUGH = /\b(through|thru|loopback)\b/i;

/** Channel 10 as counted from 0: the drums of General MIDI, whose notes are pads and not keys. */
const DRUMS = 9;

/**
 * Translates one MIDI message. Returns `null` for everything the app does not use
 * (other controllers, clock, active sensing, system messages, the notes of channel 10).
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
  const drums = (/** @type {number} */ (data[0]) & 0x0f) === DRUMS;
  if (drums && (kind === NOTE_ON || kind === NOTE_OFF)) return null;
  if (kind === NOTE_ON && d2 > 0) return { type: 'on', pitch: d1, velocity: d2, t };
  // A note-on with velocity 0 is a note-off; many instruments send only that form.
  if (kind === NOTE_ON || kind === NOTE_OFF) return { type: 'off', pitch: d1, t };
  if (kind === CONTROL_CHANGE && d1 === CC_SUSTAIN) return { type: 'sustain', down: d2 >= 64, t };
  return null;
}

/**
 * @typedef {Object} ChannelMerge
 * @property {(data: ArrayLike<number> | null | undefined, t: number) => InputEvent | null} read   one message: the event it makes, or null
 * @property {() => void} clear   nothing is down any more (the device went away)
 */

/**
 * The sixteen channels read as one keyboard. An instrument with two voices layered sends
 * every key on two channels, a moment apart; one split sends each part on its own. A key is
 * down from the first channel that strikes it to the last that lets it go, and the pedal
 * while any channel holds it: one key struck is one stroke, whichever channels carry it.
 *
 * @returns {ChannelMerge}
 */
export function createChannelMerge() {
  /** The channels that hold each key down. */
  /** @type {Map<number, Set<number>>} */
  const keys = new Map();
  /** The channels that hold the pedal down. */
  /** @type {Set<number>} */
  const pedal = new Set();
  return {
    read(data, t) {
      const event = parseMidiMessage(data, t);
      if (!event || !data) return event;
      const channel = /** @type {number} */ (data[0]) & 0x0f;
      if (event.type === 'sustain') {
        const was = pedal.size > 0;
        if (event.down) pedal.add(channel);
        else pedal.delete(channel);
        return pedal.size > 0 === was ? null : { ...event, down: pedal.size > 0 };
      }
      const holding = keys.get(event.pitch) ?? new Set();
      const was = holding.size > 0;
      // A channel that strikes again a key it holds struck it anew.
      const again = event.type === 'on' && holding.has(channel);
      if (event.type === 'on') holding.add(channel);
      else holding.delete(channel);
      keys.set(event.pitch, holding);
      // A channel that strikes a key held by another is the same key; one that lets go of it while another holds it leaves it down.
      if (event.type === 'on') return was && !again ? null : event;
      return was && holding.size === 0 ? event : null;
    },
    clear() {
      keys.clear();
      pedal.clear();
    },
  };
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
  const channels = createChannelMerge();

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
    const event = channels.read(message.data, t);
    if (event) forward(event);
  }

  /** A device that vanishes cannot send its note-offs. Release what it left down. */
  function releaseAll() {
    channels.clear();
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
