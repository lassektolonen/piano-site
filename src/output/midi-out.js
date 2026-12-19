/**
 * MIDI out: the app plays keys on the instrument over the cable (decision D3: the instrument's
 * own sound first).
 *
 * The notes of a run are given with their moments on the page's clock. Each is handed to the
 * browser a little ahead of its time with that time on it, so the browser sends it at its
 * moment whatever the page is doing just then. Nothing is handed over further ahead than
 * that: what is with the browser cannot be taken back, and a run can be stopped at any time.
 * Stopped, every key the app has down is let go, after anything that is still on its way.
 *
 * A digital piano as a rule does not send back what it is sent, so the app's own playing
 * does not come in as keys. That has not been seen on the instrument. If it did come back,
 * the keys would be the other hand's near their moments, which the in-time engine lets pass.
 *
 * Written against the Web MIDI specification and exercised with a made-up `MIDIAccess`
 * (tests/accompany.test.js). Untested on device: the app has not played a key of the piano.
 */

/** How far ahead of its moment a note is handed to the browser, ms. */
export const AHEAD_MS = 100;
/** How often the notes to come are looked at, ms. */
const EVERY_MS = 25;
/** A key to press whose moment is longer past than this is left out, ms. */
const TOO_LATE_MS = 60;

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;
const CC_ALL_NOTES_OFF = 123;

/** Ports that only pass MIDI along and are never the instrument, such as ALSA's "Midi Through". */
const PASS_THROUGH = /\b(through|thru|loopback)\b/i;

/**
 * Which output is the instrument: the one named like the input the app listens to, else the
 * first that is connected and not a pass-through port.
 * @param {readonly { id: string, name: string, connected: boolean }[]} outputs
 * @param {string | null} [like]   the name of the input in use
 * @returns {{ id: string, name: string, connected: boolean } | null}
 */
export function pickOutput(outputs, like = null) {
  const there = outputs.filter((output) => output.connected);
  return there.find((output) => like !== null && output.name === like) ?? there.find((output) => !PASS_THROUGH.test(output.name)) ?? null;
}

/**
 * @typedef {Object} TimedNote
 * @property {number} t           its moment, ms on the `performance.now()` time base
 * @property {'on' | 'off'} type
 * @property {number} pitch
 * @property {number} [velocity]
 */

/**
 * @typedef {Object} MidiOut
 * @property {boolean} supported                 the browser has Web MIDI
 * @property {(like?: string | null) => Promise<boolean>} start   asks for the instrument; true when there is one to play on
 * @property {() => string | null} device        the name of the output in use
 * @property {(notes: readonly TimedNote[]) => void} play   the notes of a run, in order; those of a run before are dropped and its keys let go
 * @property {(notes: readonly TimedNote[]) => void} add    more notes of the run that is on (a passage played again): what is still to come of it stays, and its keys are not let go before their time
 * @property {(notes: readonly TimedNote[]) => void} follow   in wait mode, where the app follows the player: these notes take the place of what was still to come. Keys not yet pressed are not pressed any more; a key that is down is let go at its time, or just before it is pressed anew
 * @property {() => void} stop                   nothing more is sent, and every key the app has down is let go
 * @property {() => number} sent                 keys pressed since the last `play`
 * @property {(callback: () => void) => () => void} onChange   an output came or went
 */

/** @returns {(() => Promise<MIDIAccess>) | null} */
function browserMidiAccess() {
  if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') return null;
  return () => navigator.requestMIDIAccess({ sysex: false });
}

/**
 * @param {Object} [options]
 * @param {(() => Promise<MIDIAccess>) | null} [options.requestAccess]   defaults to the browser's; `null`: no Web MIDI here
 * @param {() => number} [options.now]
 * @param {(tick: () => void, ms: number) => () => void} [options.every]   a repeating timer; returns what stops it
 * @returns {MidiOut}
 */
export function createMidiOut(options = {}) {
  const requestAccess = options.requestAccess === undefined ? browserMidiAccess() : options.requestAccess;
  const now = options.now ?? (() => performance.now());
  const every =
    options.every ??
    ((tick, ms) => {
      const timer = setInterval(tick, ms);
      return () => clearInterval(timer);
    });

  /** @type {MIDIAccess | null} */
  let access = null;
  /** @type {MIDIOutput | null} */
  let port = null;
  /** @type {string | null} */
  let like = null;
  /** @type {Set<() => void>} */
  const listeners = new Set();

  /** @type {readonly TimedNote[]} */
  let queue = [];
  let next = 0;
  let pressed = 0;
  /** @type {(() => void) | null} */
  let stopTimer = null;
  /** Keys the app has pressed and not yet let go, by what was handed to the browser. */
  const down = new Set();
  /** The latest moment anything was handed over for: a release must come after it. */
  let latest = 0;

  function choose() {
    const outputs = access ? [...access.outputs.values()] : [];
    const picked = pickOutput(outputs.map((output) => ({ id: output.id, name: output.name ?? 'MIDI output', connected: output.state === 'connected' })), like);
    const chosen = picked ? (outputs.find((output) => output.id === picked.id) ?? null) : null;
    if (chosen?.id === port?.id) return;
    if (port) halt();
    port = chosen;
    listeners.forEach((listener) => listener());
  }

  /** @param {number[]} bytes @param {number} at */
  function send(bytes, at) {
    try {
      port?.send(bytes, at);
      latest = Math.max(latest, at);
    } catch {
      // The port went away under the note: the next look at the outputs drops it.
    }
  }

  function pump() {
    const t = now();
    while (next < queue.length && /** @type {TimedNote} */ (queue[next]).t <= t + AHEAD_MS) {
      const note = /** @type {TimedNote} */ (queue[next]);
      next += 1;
      if (note.type === 'on') {
        if (note.t < t - TOO_LATE_MS) continue;
        send([NOTE_ON, note.pitch & 0x7f, Math.min(127, Math.max(1, note.velocity ?? 64))], Math.max(note.t, t));
        down.add(note.pitch);
        pressed += 1;
      } else if (down.has(note.pitch)) {
        send([NOTE_OFF, note.pitch & 0x7f, 0], Math.max(note.t, t));
        down.delete(note.pitch);
      }
    }
    if (next >= queue.length && stopTimer) {
      stopTimer();
      stopTimer = null;
    }
  }

  /** Nothing more of the run is sent, and its keys are let go once what is on its way has gone. */
  function halt() {
    stopTimer?.();
    stopTimer = null;
    queue = [];
    next = 0;
    const at = Math.max(now(), latest + 1);
    for (const pitch of down) send([NOTE_OFF, pitch & 0x7f, 0], at);
    if (down.size > 0) send([CONTROL_CHANGE, CC_ALL_NOTES_OFF, 0], at);
    down.clear();
  }

  return {
    supported: requestAccess !== null,
    async start(name = null) {
      like = name;
      if (!requestAccess) return false;
      if (!access) {
        try {
          access = await requestAccess();
        } catch {
          return false;
        }
        access.addEventListener('statechange', choose);
      }
      choose();
      return port !== null;
    },
    device: () => port?.name ?? null,
    play(notes) {
      halt();
      if (!port) return;
      queue = notes;
      pressed = 0;
      stopTimer = every(pump, EVERY_MS);
      pump();
    },
    add(notes) {
      if (!port || notes.length === 0) return;
      // What is left of the pass before (the letting go of its last keys) keeps its place in time.
      queue = [...queue.slice(next), ...notes].sort((a, b) => a.t - b.t);
      next = 0;
      stopTimer ??= every(pump, EVERY_MS);
      pump();
    },
    follow(notes) {
      if (!port) return;
      // Of what was to come, the letting go of the keys that are down is kept: the first for each key.
      /** @type {Map<number, TimedNote>} */
      const releases = new Map();
      for (const note of queue.slice(next)) if (note.type === 'off' && down.has(note.pitch) && !releases.has(note.pitch)) releases.set(note.pitch, note);
      /** @type {Map<number, number>} when each key is first pressed among the new notes */
      const pressedAt = new Map();
      for (const note of notes) if (note.type === 'on' && !pressedAt.has(note.pitch)) pressedAt.set(note.pitch, note.t);
      const kept = [...releases.values()].map((release) => {
        const again = pressedAt.get(release.pitch);
        return again !== undefined && again < release.t ? { ...release, t: again } : release;
      });
      queue = [...kept, ...notes].sort((a, b) => a.t - b.t || Number(a.type === 'on') - Number(b.type === 'on'));
      next = 0;
      stopTimer ??= every(pump, EVERY_MS);
      pump();
    },
    stop: halt,
    sent: () => pressed,
    onChange(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
}
