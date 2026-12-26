/**
 * What the page *Calibration* works out before it draws (docs/UI.md §8, *Calibration*): where the
 * keys of a stretch of the piano lie, drawn as they are, which of them is under a finger, and how
 * far up and down the picture over them reaches.
 *
 * Pure module: no DOM.
 */

import { HIGHEST, isBlack, LOWEST } from './spectrum-plan.js';

export const PLAN = Object.freeze({
  black: 0.58, // a black key's width, of a white one's
  blackLength: 0.62, // and its length
  reachCents: 30, // the app takes a key's partials so far from their place (ear.js, `toleranceCents`)
  leastCents: 60, // the picture reaches at least so far up and down from concert pitch
  roomCents: 8, // and so far beyond what is in it
  nearPx: 24, // a finger as near as this to a key's dot means it
});

/** @typedef {{ pitch: number, black: boolean, x: number, width: number, mid: number, from: number, to: number }} LaidKey   `x` and `width`: the key; `mid`: its middle; `from` to `to`: its share of the picture over the keys */

/**
 * The keys from one to another across a width, the white ones side by side and the black ones between them.
 * @param {number} low @param {number} high   white keys @param {number} width
 * @returns {LaidKey[]} from the left
 */
export function layKeys(low, high, width) {
  const pitches = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  const white = width / pitches.filter((pitch) => !isBlack(pitch)).length;
  let whites = 0;
  const laid = pitches.map((pitch) => {
    const black = isBlack(pitch);
    const size = black ? white * PLAN.black : white;
    const x = black ? whites * white - size / 2 : whites * white;
    if (!black) whites += 1;
    return { pitch, black, x, width: size, mid: x + size / 2 };
  });
  return laid.map((key, i) => {
    const before = laid[i - 1];
    const after = laid[i + 1];
    return { ...key, from: before ? (before.mid + key.mid) / 2 : 0, to: after ? (key.mid + after.mid) / 2 : width };
  });
}

/** The whole piano. @param {number} width */
export const layPiano = (width) => layKeys(LOWEST, HIGHEST, width);

/**
 * The key a finger means.
 * @param {readonly LaidKey[]} keys
 * @param {{ x: number, y: number }} at   `y`: from the keys' upper edge down, over the keys less than 0
 * @param {number} length   of a white key
 * @param {readonly number[] | null} only   where the keys are small: these alone can be meant, the nearest; null: any
 * @returns {number | null}
 */
export function keyUnder(keys, { x, y }, length, only) {
  const nearest = (/** @type {readonly LaidKey[]} */ of) => of.reduce((/** @type {LaidKey | null} */ best, key) => (best && Math.abs(best.mid - x) <= Math.abs(key.mid - x) ? best : key), null);
  if (only) {
    const near = nearest(keys.filter((key) => only.includes(key.pitch)));
    return near && Math.abs(near.mid - x) <= PLAN.nearPx ? near.pitch : null;
  }
  if (y < 0) return nearest(keys)?.pitch ?? null;
  const under = (/** @type {LaidKey} */ key) => x >= key.x && x < key.x + key.width;
  return (y < length * PLAN.blackLength ? keys.find((key) => key.black && under(key)) : undefined)?.pitch ?? keys.find((key) => !key.black && under(key))?.pitch ?? null;
}

/**
 * How far the picture reaches up and down from concert pitch, so that all of it is in sight.
 * @param {readonly number[]} cents   what is in it @returns {number} cents
 */
export const reachOf = (cents) => Math.max(PLAN.leastCents, Math.ceil((Math.max(0, ...cents.map(Math.abs)) + PLAN.roomCents) / 10) * 10);
