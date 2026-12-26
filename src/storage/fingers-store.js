/**
 * The fingers the player set (docs/UI.md §4, *Fingering*), kept in `localStorage` as one JSON
 * value: for every piece, by its id, the noteheads that were given a finger. A notehead is
 * named as the reader names it (`renderRef`, its place in the file), and its key is kept with
 * it: a file that has changed since may have another note at that place, and a finger whose
 * key is not the note's any more is passed over (`fingersFor`). A piece taken off the list
 * keeps its fingers, as it keeps its records: they are there when its file is added again.
 *
 * Pure: the storage is handed in. A storage that is missing, full or unreadable keeps the
 * fingers for the visit.
 */

import { keptValue } from './kept-value.js';

const KEY = 'piano.fingers.v1';

/**
 * @typedef {Record<string, Record<string, [finger: number, pitch: number]>>} KeptFingers
 *   by piece id, then by notehead: the finger (1–5) and the key of the note (MIDI number)
 */

/** @param {unknown} v */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * What of a value is fingers as they are kept: every entry that is one, the others left out.
 * @param {unknown} given
 * @returns {KeptFingers}
 */
export function validFingers(given) {
  /** @type {KeptFingers} */
  const kept = {};
  if (!isObject(given)) return kept;
  for (const [piece, notes] of Object.entries(/** @type {Record<string, unknown>} */ (given))) {
    if (!isObject(notes)) continue;
    /** @type {Record<string, [number, number]>} */
    const valid = {};
    for (const [ref, entry] of Object.entries(/** @type {Record<string, unknown>} */ (notes))) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [finger, pitch] = entry;
      if (!Number.isInteger(finger) || finger < 1 || finger > 5 || !Number.isInteger(pitch) || pitch < 0 || pitch > 127) continue;
      valid[ref] = [finger, pitch];
    }
    if (Object.keys(valid).length > 0) kept[piece] = valid;
  }
  return kept;
}

/**
 * The fingers kept for a piece that still belong to its notes: those whose notehead is struck
 * in the score on the key it was set for.
 * @param {Readonly<Record<string, readonly [number, number]>> | undefined} kept   the piece's, by notehead
 * @param {import('../score/model.js').Score} score
 * @returns {Map<string, number>} by `renderRef`
 */
export function fingersFor(kept, score) {
  /** @type {Map<string, number>} */
  const set = new Map();
  if (!kept) return set;
  for (const step of score.steps) {
    for (const note of step.notes) {
      const entry = note.tiedFrom ? undefined : kept[note.renderRef];
      if (entry && entry[1] === note.pitch) set.set(note.renderRef, entry[0]);
    }
  }
  return set;
}

/**
 * @typedef {Object} FingerStore
 * @property {() => KeptFingers} all                       everything kept, for a backup; a copy
 * @property {(piece: string) => Readonly<Record<string, readonly [number, number]>> | undefined} of   a piece's fingers
 * @property {(piece: string, ref: string, finger: number, pitch: number) => void} set   a finger for a notehead
 * @property {(piece: string, ref: string) => void} unset     the notehead is as it was
 * @property {(kept: KeptFingers) => boolean} take           from a backup: its pieces' fingers in the place of what was kept for those pieces; false where the browser did not keep them
 */

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps the fingers for the visit only
 * @returns {FingerStore}
 */
export function createFingerStore(storage) {
  const kept = keptValue(storage, KEY, validFingers);
  return {
    all: () => validFingers(kept.get()),
    of: (piece) => kept.get()[piece],
    set(piece, ref, finger, pitch) {
      const valid = validFingers({ [piece]: { [ref]: [finger, pitch] } })[piece];
      if (!valid) throw new Error(`Invalid finger ${finger} for the key ${pitch}`);
      kept.change((now) => ({ ...now, [piece]: { ...now[piece], ...valid } }));
    },
    unset(piece, ref) {
      // A piece without a finger is not kept (`validFingers` leaves it out).
      kept.change((now) => validFingers({ ...now, [piece]: Object.fromEntries(Object.entries(now[piece] ?? {}).filter(([one]) => one !== ref)) }));
    },
    take: (given) => kept.change((now) => ({ ...now, ...validFingers(given) })),
  };
}
