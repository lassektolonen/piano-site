/**
 * The player's settings, kept in `localStorage` as one JSON value.
 *
 * Storage can be missing or refuse writes (private browsing, a full quota). The settings then
 * live for the session only; nothing here throws.
 */

import { DELAY_MS } from '../engine/calibrate.js';
import { isKeptTuning } from '../input/tuning.js';
import { SIZE_PERCENT } from '../render/box.js';

/** @typedef {import('../score/model.js').Hands} Hands */

/**
 * @typedef {Object} Settings
 * @property {'ivory' | 'white' | 'night'} paper
 * @property {'wait' | 'time' | 'free'} mode
 * @property {Hands} hands
 * @property {number} tempoPercent          share of the piece's own tempo, 40–120
 * @property {string | null} midiDeviceId   `null`: the app chooses
 * @property {string | null} pieceId        the piece on the page (src/storage/library.js, bundled.js); `null`: the first that comes with the app
 * @property {number} notationSize          size of the notation in percent of a printed score's, a step of src/render/box.js
 * @property {'quiet' | 'pencil' | 'tutor'} aids   how much the page marks (docs/UI.md §4)
 * @property {'shown' | 'hidden'} keyboard  the keyboard strip under the page
 * @property {'auto' | 'midi' | 'sound'} input   what the app listens through; `auto`: the cable where the browser can read it, else the microphone
 * @property {string | null} soundDeviceId   the microphone chosen; `null`: the system's
 * @property {'lenient' | 'strict'} hearing   how readily a key counts as struck through the microphone (D5: lenient)
 * @property {'on' | 'off'} metronome   in time: whether the beats click
 * @property {'off' | 'on'} accompany   with one hand practised: whether the app plays the other hand
 * @property {'auto' | 'midi' | 'device'} plays   what the app plays on, when it plays; `auto`: the instrument on the cable where there is one, else the app's own piano sound
 * @property {'suggested' | 'printed' | 'hidden'} fingering   the finger numbers on the page and on the keyboard strip: the file's and those worked out where it has none, the file's only, or none
 * @property {'live' | 'end' | 'hidden'} mistakes   when the page shows wrong keys and notes missed: as they come (on the staff and on the keyboard strip), at the end of a run (on the staff), or never
 * @property {'off' | '5' | '10' | '20'} ramp   in time, with a passage looped: by how many percent of the piece's tempo the tempo goes up after clean passes
 * @property {'1' | '2' | '3'} rampAfter   after how many clean passes, one after the other
 * @property {number} delayMidi   the device's delay on the cable, ms: taken off the time of every key in time (src/engine/calibrate.js); 0: not set
 * @property {number} delaySound  the same through the microphone
 * @property {import('../input/tuning.js').KeptTuning | null} tuning   the piano's own tuning, as its keys were measured (src/input/tuning.js): where the microphone listens for each key; `null`: at concert pitch
 */

/** @type {Readonly<Settings>} */
/** The tempo a player may set, in percent of the piece's own (20 to 200). The page's control keeps to it (`TEMPO_PERCENT` in src/ui/text.js). */
export const TEMPO_RANGE = Object.freeze({ min: 20, max: 200 });

export const DEFAULTS = Object.freeze({ paper: 'ivory', mode: 'wait', hands: 'both', tempoPercent: 100, midiDeviceId: null, pieceId: null, notationSize: SIZE_PERCENT.default, aids: 'pencil', keyboard: 'hidden', input: 'auto', soundDeviceId: null, hearing: 'lenient', metronome: 'on', accompany: 'off', plays: 'auto', fingering: 'suggested', mistakes: 'live', ramp: 'off', rampAfter: '2', delayMidi: 0, delaySound: 0, tuning: null });

const KEY = 'piano.settings.v1';

/** @param {unknown} v */
const aDelay = (v) => typeof v === 'number' && Number.isInteger(v) && v >= DELAY_MS.min && v <= DELAY_MS.max;

/** What each setting may hold; anything else read from storage is dropped. */
const VALID = {
  paper: (/** @type {unknown} */ v) => v === 'ivory' || v === 'white' || v === 'night',
  mode: (/** @type {unknown} */ v) => v === 'wait' || v === 'time' || v === 'free',
  hands: (/** @type {unknown} */ v) => v === 'both' || v === 'R' || v === 'L',
  tempoPercent: (/** @type {unknown} */ v) => typeof v === 'number' && v >= TEMPO_RANGE.min && v <= TEMPO_RANGE.max,
  midiDeviceId: (/** @type {unknown} */ v) => v === null || typeof v === 'string',
  pieceId: (/** @type {unknown} */ v) => v === null || typeof v === 'string',
  notationSize: (/** @type {unknown} */ v) => typeof v === 'number' && v >= SIZE_PERCENT.min && v <= SIZE_PERCENT.max && v % SIZE_PERCENT.step === 0,
  aids: (/** @type {unknown} */ v) => v === 'quiet' || v === 'pencil' || v === 'tutor',
  keyboard: (/** @type {unknown} */ v) => v === 'shown' || v === 'hidden',
  input: (/** @type {unknown} */ v) => v === 'auto' || v === 'midi' || v === 'sound',
  soundDeviceId: (/** @type {unknown} */ v) => v === null || typeof v === 'string',
  hearing: (/** @type {unknown} */ v) => v === 'lenient' || v === 'strict',
  metronome: (/** @type {unknown} */ v) => v === 'on' || v === 'off',
  accompany: (/** @type {unknown} */ v) => v === 'off' || v === 'on',
  plays: (/** @type {unknown} */ v) => v === 'auto' || v === 'midi' || v === 'device',
  fingering: (/** @type {unknown} */ v) => v === 'suggested' || v === 'printed' || v === 'hidden',
  mistakes: (/** @type {unknown} */ v) => v === 'live' || v === 'end' || v === 'hidden',
  ramp: (/** @type {unknown} */ v) => v === 'off' || v === '5' || v === '10' || v === '20',
  rampAfter: (/** @type {unknown} */ v) => v === '1' || v === '2' || v === '3',
  delayMidi: (/** @type {unknown} */ v) => aDelay(v),
  delaySound: (/** @type {unknown} */ v) => aDelay(v),
  tuning: (/** @type {unknown} */ v) => v === null || isKeptTuning(v),
};

/**
 * Of what is given, the settings this app knows that hold a value it can take: what is read
 * from the browser's storage, or from a backup (backup.js). The rest is passed over.
 * @param {Record<string, unknown>} given
 * @returns {Partial<Settings>}
 */
export function validSettings(given) {
  /** @type {Partial<Settings>} */
  const valid = {};
  for (const key of /** @type {(keyof Settings)[]} */ (Object.keys(DEFAULTS))) {
    if (Object.hasOwn(given, key) && VALID[key](given[key])) Object.assign(valid, { [key]: given[key] });
  }
  return valid;
}

/**
 * @typedef {Object} SettingsStore
 * @property {<K extends keyof Settings>(key: K) => Settings[K]} get
 * @property {<K extends keyof Settings>(key: K, value: Settings[K]) => void} set
 * @property {() => Settings} all
 */

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps the settings in memory only
 * @returns {SettingsStore}
 */
export function createSettings(storage) {
  /** @type {Settings} */
  const values = { ...DEFAULTS };
  try {
    const stored = /** @type {unknown} */ (JSON.parse(storage?.getItem(KEY) ?? '{}'));
    if (typeof stored === 'object' && stored !== null) Object.assign(values, validSettings(/** @type {Record<string, unknown>} */ (stored)));
  } catch {
    // Unreadable or damaged: start from the defaults.
  }

  return {
    get: (key) => values[key],
    set(key, value) {
      if (!VALID[key](value)) throw new Error(`Invalid value for setting "${key}": ${String(value)}`);
      values[key] = value;
      try {
        storage?.setItem(KEY, JSON.stringify(values));
      } catch {
        // Not saved; the value still holds for this session.
      }
    },
    all: () => ({ ...values }),
  };
}

/** @returns {Storage | null} the browser's `localStorage`, or `null` where it is unavailable */
export function browserStorage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
