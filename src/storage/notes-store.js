/**
 * What the device has learned of the piano's notes (src/input/notes.js, `Learned`), kept in
 * `localStorage` as one JSON value: only the keys that were learned, each key's sums as
 * base64 of their bytes (little-endian 32-bit floats, as every browser the app runs in keeps
 * them).
 *
 * The notes belong to the piano and the device that heard it, not to the player: they are
 * not part of a backup and are not carried to another device. A value that cannot be read, or
 * that was learned by an ear of another shape, is no notes.
 *
 * Pure module but for `createNotesStore`, which is given its storage.
 */

import { fromBase64, toBase64 } from './backup.js';

const KEY = 'piano.notes.v1';
const KEYS = 88;

/**
 * @param {import('../input/notes.js').Learned} learned
 * @returns {string}
 */
export function notesText(learned) {
  const size = learned.forms * learned.bins;
  const keys = [];
  for (let i = 0; i < KEYS; i += 1) {
    const strikes = /** @type {number} */ (learned.strikes[i]);
    if (strikes === 0) continue;
    const sums = learned.sums.slice(i * size, (i + 1) * size);
    keys.push({ key: i, strikes, run: learned.run[i] === 1, sums: toBase64(new Uint8Array(sums.buffer)) });
  }
  return JSON.stringify({ bins: learned.bins, forms: learned.forms, keys });
}

/**
 * @param {string | null} text
 * @param {number} bins   the ear's, as it is now: notes of another shape are no notes
 * @returns {import('../input/notes.js').Learned | null}
 */
export function notesFromText(text, bins) {
  if (!text) return null;
  try {
    const stored = /** @type {unknown} */ (JSON.parse(text));
    if (typeof stored !== 'object' || stored === null) return null;
    const { bins: storedBins, forms, keys } = /** @type {Record<string, unknown>} */ (stored);
    if (storedBins !== bins || typeof forms !== 'number' || !Number.isInteger(forms) || forms < 1 || forms > 8 || !Array.isArray(keys)) return null;
    const size = forms * bins;
    /** @type {import('../input/notes.js').Learned} */
    const learned = { bins, forms, sums: new Float32Array(KEYS * size), strikes: new Uint16Array(KEYS), run: new Uint8Array(KEYS) };
    for (const one of keys) {
      if (typeof one !== 'object' || one === null) return null;
      const { key, strikes, run, sums } = /** @type {Record<string, unknown>} */ (one);
      if (typeof key !== 'number' || !Number.isInteger(key) || key < 0 || key >= KEYS) return null;
      if (typeof strikes !== 'number' || !Number.isInteger(strikes) || strikes < 1 || strikes > 65_535 || typeof run !== 'boolean' || typeof sums !== 'string') return null;
      const bytes = fromBase64(sums);
      if (!bytes || bytes.length !== size * 4) return null;
      const values = new Float32Array(bytes.buffer, bytes.byteOffset, size);
      if (values.some((value) => !Number.isFinite(value) || value < 0)) return null;
      learned.sums.set(values, key * size);
      learned.strikes[key] = strikes;
      learned.run[key] = run ? 1 : 0;
    }
    return learned;
  } catch {
    return null;
  }
}

/**
 * @typedef {Object} NotesStore
 * @property {() => import('../input/notes.js').Learned | null} get
 * @property {(learned: import('../input/notes.js').Learned | null) => void} set   null forgets them
 */

/**
 * @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null} storage   `null` keeps the notes for the visit only
 * @param {number} bins   the ear's
 * @returns {NotesStore}
 */
export function createNotesStore(storage, bins) {
  /** @type {import('../input/notes.js').Learned | null} */
  let learned = null;
  try {
    learned = notesFromText(storage?.getItem(KEY) ?? null, bins);
  } catch {
    // Unreadable storage: nothing learned.
  }
  return {
    get: () => learned,
    set(next) {
      learned = next;
      try {
        if (next) storage?.setItem(KEY, notesText(next));
        else storage?.removeItem(KEY);
      } catch {
        // Not saved (the storage may be full); the notes still hold for this visit.
      }
    },
  };
}
