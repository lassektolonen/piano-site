/**
 * The player's settings, kept in `localStorage` as one JSON value.
 *
 * Storage can be missing or refuse writes (private browsing, a full quota). The settings then
 * live for the session only; nothing here throws. A tab writes the setting that is changed in
 * it and leaves the others as they are kept: another tab may have changed them. What a tab
 * shows is what it was opened with and what is changed in it.
 */

import { readMode } from '../engine/recorder.js';
import { isKeptTuning } from '../input/tuning.js';
import { SIZE_PERCENT } from '../render/box.js';
import { keptValue } from './kept-value.js';

/** @typedef {import('../score/model.js').Hands} Hands */

/**
 * @typedef {Object} Settings
 * @property {'ivory' | 'white' | 'night'} paper
 * @property {import('../engine/recorder.js').Mode} mode
 * @property {Hands} hands               the hands chosen; those the music is asked of: `handsAsked`
 * @property {number} tempoPercent          share of the piece's own tempo, 40–120
 * @property {string | null} midiDeviceId   `null`: the app chooses
 * @property {string | null} pieceId        the piece on the page (src/storage/library.js, bundled.js); `null`: the first that comes with the app
 * @property {number} notationSize          size of the notation in percent of a printed score's, a step of src/render/box.js
 * @property {'auto' | 'midi' | 'sound'} input   what the app listens through; `auto`: the cable where the browser can read it, else the microphone
 * @property {string | null} soundDeviceId   the microphone chosen; `null`: the system's
 * @property {'off' | 'on'} click   in Play: whether a run is begun with a bar counted in, and the beats click
 * @property {'off' | 'on'} accompany   in Practice, with one hand practised: whether the app plays the other hand
 * @property {'auto' | 'midi' | 'device'} plays   what the app plays on, when it plays; `auto`: the instrument on the cable where there is one, else the app's own piano sound
 * @property {import('../input/tuning.js').KeptTuning | null} tuning   the piano's own tuning, as its keys were measured (src/input/tuning.js): where the microphone listens for each key; `null`: at concert pitch
 * @property {Readonly<Record<string, number>>} putAway   the pieces put away from *Recently played* in the Library, each with the moment it was (ms since 1970): a piece stays away until it is played again
 * @property {'on' | 'off'} readLessons   whether a lesson of the course is read aloud by itself when it is opened for the first time
 */

/**
 * What helps the player on the page and under it. It is not a choice in Settings: *Practice*
 * and *Play* have each their own (`HELPS`), and a lesson lays what its exercise needs
 * (`layered`).
 * @typedef {Object} Helps
 * @property {'quiet' | 'pencil' | 'lettered' | 'tutor'} aids   how much is marked, from the least to the most (docs/UI.md §4): `lettered` has the notes' names on the keys of the strip, `tutor` in the music as well
 * @property {'shown' | 'hidden'} keyboard  the keyboard strip under the page
 * @property {'suggested' | 'printed' | 'hidden'} fingering   the finger numbers on the page and on the keyboard strip: the file's, the player's and those worked out for the other notes; without those worked out; or none
 */

/** @typedef {Settings & Helps} View   everything the page is shown by */

/** The tempo a player may set, in percent of the piece's own (20 to 200). The page's control keeps to it (`TEMPO_PERCENT` in src/ui/text.js). */
export const TEMPO_RANGE = Object.freeze({ min: 20, max: 200 });

/** @type {Readonly<Settings>} */
export const DEFAULTS = Object.freeze({ paper: 'ivory', mode: 'practice', hands: 'both', tempoPercent: 100, midiDeviceId: null, pieceId: null, notationSize: SIZE_PERCENT.default, input: 'auto', soundDeviceId: null, click: 'off', accompany: 'off', plays: 'auto', tuning: null, putAway: Object.freeze({}), readLessons: 'on' });

/**
 * The helps of each mode: *Practice* has the keyboard strip with the names on its keys and
 * every finger, and no names in the music, which is there to be read; *Play* the page as it
 * is printed, with the fingers the player set.
 * @type {Readonly<Record<import('../engine/recorder.js').Mode, Readonly<Helps>>>}
 */
export const HELPS = Object.freeze({
  practice: Object.freeze({ aids: 'lettered', keyboard: 'shown', fingering: 'suggested' }),
  play: Object.freeze({ aids: 'pencil', keyboard: 'hidden', fingering: 'printed' }),
});

const KEY = 'piano.settings.v1';


/** What each setting may hold; anything else read from storage is dropped. */
const VALID = {
  paper: (/** @type {unknown} */ v) => v === 'ivory' || v === 'white' || v === 'night',
  mode: (/** @type {unknown} */ v) => v === 'practice' || v === 'play',
  hands: (/** @type {unknown} */ v) => v === 'both' || v === 'R' || v === 'L',
  tempoPercent: (/** @type {unknown} */ v) => typeof v === 'number' && v >= TEMPO_RANGE.min && v <= TEMPO_RANGE.max,
  midiDeviceId: (/** @type {unknown} */ v) => v === null || typeof v === 'string',
  pieceId: (/** @type {unknown} */ v) => v === null || typeof v === 'string',
  notationSize: (/** @type {unknown} */ v) => typeof v === 'number' && v >= SIZE_PERCENT.min && v <= SIZE_PERCENT.max && v % SIZE_PERCENT.step === 0,
  input: (/** @type {unknown} */ v) => v === 'auto' || v === 'midi' || v === 'sound',
  soundDeviceId: (/** @type {unknown} */ v) => v === null || typeof v === 'string',
  click: (/** @type {unknown} */ v) => v === 'off' || v === 'on',
  accompany: (/** @type {unknown} */ v) => v === 'off' || v === 'on',
  plays: (/** @type {unknown} */ v) => v === 'auto' || v === 'midi' || v === 'device',
  tuning: (/** @type {unknown} */ v) => v === null || isKeptTuning(v),
  readLessons: (/** @type {unknown} */ v) => v === 'on' || v === 'off',
  putAway: (/** @type {unknown} */ v) => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((at) => typeof at === 'number' && Number.isFinite(at)),
};

/** What each help may be, in a lesson's view. */
const VALID_HELP = {
  aids: (/** @type {unknown} */ v) => v === 'quiet' || v === 'pencil' || v === 'lettered' || v === 'tutor',
  keyboard: (/** @type {unknown} */ v) => v === 'shown' || v === 'hidden',
  fingering: (/** @type {unknown} */ v) => v === 'suggested' || v === 'printed' || v === 'hidden',
};

/** @param {PropertyKey} key @returns {key is keyof Helps} */
export const isHelp = (key) => Object.hasOwn(VALID_HELP, key);

/**
 * A mode by the name it was kept under: a player who last played in time finds the music
 * waiting, as in Practice.
 * @param {unknown} kept
 */
const keptMode = (kept) => (kept === 'time' ? 'practice' : (readMode(kept) ?? kept));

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
    if (!Object.hasOwn(given, key)) continue;
    const value = key === 'mode' ? keptMode(given[key]) : given[key];
    if (VALID[key](value)) Object.assign(valid, { [key]: value });
  }
  return valid;
}

/** The helps of a lesson's view that hold a value they can take. @param {Record<string, unknown>} given */
function validHelps(given) {
  /** @type {Partial<Helps>} */
  const valid = {};
  for (const key of /** @type {(keyof Helps)[]} */ (Object.keys(VALID_HELP))) if (VALID_HELP[key](given[key])) Object.assign(valid, { [key]: given[key] });
  return valid;
}

/**
 * @typedef {Object} SettingsStore
 * @property {<K extends keyof Settings>(key: K) => Settings[K]} get
 * @property {<K extends keyof Settings>(key: K, value: Settings[K]) => boolean} set   false where the browser did not keep it
 * @property {() => Settings} all
 */

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps the settings in memory only
 * @returns {SettingsStore}
 */
export function createSettings(storage) {
  const kept = keptValue(storage, KEY, (given) => /** @type {Settings} */ ({ ...DEFAULTS, ...validSettings(typeof given === 'object' && given !== null ? /** @type {Record<string, unknown>} */ (given) : {}) }));
  const values = { ...kept.get() };

  return {
    get: (key) => values[key],
    set(key, value) {
      if (!VALID[key](value)) throw new Error(`Invalid value for setting "${key}": ${String(value)}`);
      values[key] = value;
      return kept.change((now) => ({ ...now, [key]: value }));
    },
    all: () => ({ ...values }),
  };
}

/**
 * @typedef {Object} LayeredSettings   the settings in effect: a layer laid over the player's own
 * @property {<K extends keyof View>(key: K) => View[K]} get   the layer's value where it has one, else the player's; a help the layer has none for is the mode's
 * @property {<K extends keyof Settings>(key: K, value: Settings[K]) => void} set   into the layer where it holds the key, else into the player's own
 * @property {() => View} all           as in effect
 * @property {SettingsStore} own        the player's own settings, as kept: what a backup holds
 * @property {(values: Partial<View>) => void} lay   a layer in the place of the one laid, if any
 * @property {() => void} lift          the layer taken off: the player's own settings in effect again
 * @property {() => Partial<View>} laid   the layer, empty when none is laid
 */

/**
 * Settings with a layer that can be laid over them: the course's view of a step's piece
 * (src/course/progress.js, `viewFor`). While a layer is laid its keys are read from it, and a
 * change to one of them changes the layer only; the player's own settings are not touched, and
 * hold again when the layer is lifted. The layer is not kept: whoever lays it lays it again.
 *
 * What helps the player (`Helps`) comes from the layer or from the mode. The layer's helps are
 * for the mode it was laid with: where the player goes to the other mode, that mode's own hold,
 * and back in the first the layer's again.
 * @param {SettingsStore} own
 * @returns {LayeredSettings}
 */
export function layered(own) {
  /** @type {Partial<Settings>} */
  let layer = {};
  /** @type {Partial<Helps>} */
  let helps = {};
  /** The mode the layer's helps are for; null: whichever is chosen. @type {Settings['mode'] | null} */
  let helpsFor = null;
  /** @returns {Helps} */
  const helpsNow = () => {
    const mode = layer.mode ?? own.get('mode');
    return { ...HELPS[mode], ...(helpsFor === null || helpsFor === mode ? helps : {}) };
  };
  return {
    get(key) {
      const from = isHelp(key) ? helpsNow() : Object.hasOwn(layer, key) ? layer : { [key]: own.get(/** @type {keyof Settings} */ (key)) };
      return /** @type {any} */ (from)[key];
    },
    set(key, value) {
      if (!Object.hasOwn(layer, key)) {
        own.set(key, value);
        return;
      }
      if (!VALID[key](value)) throw new Error(`Invalid value for setting "${key}": ${String(value)}`);
      layer = { ...layer, [key]: value };
    },
    all: () => ({ ...own.all(), ...layer, ...helpsNow() }),
    own,
    lay(values) {
      layer = validSettings(values);
      helps = validHelps(values);
      helpsFor = layer.mode ?? null;
    },
    lift() {
      layer = {};
      helps = {};
      helpsFor = null;
    },
    laid: () => ({ ...layer, ...helps }),
  };
}

/**
 * The hands the music is asked of. One hand chosen belongs to Practice, where the page shows
 * whose turn it is: in Play, which shows nothing while one plays, it waits and both hands are
 * asked. A lesson asks for its own hands in either mode.
 * @param {Pick<LayeredSettings, 'get' | 'laid'>} settings
 * @returns {Hands}
 */
export const handsAsked = (settings) => (settings.get('mode') === 'play' && settings.laid().hands === undefined ? 'both' : settings.get('hands'));

/** @returns {Storage | null} the browser's `localStorage`, or `null` where it is unavailable */
export function browserStorage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
