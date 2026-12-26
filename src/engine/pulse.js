/**
 * Whether a run kept a pulse: how many of its notes came when their written length says
 * (docs/TECHNICAL.md §4, *Play*).
 *
 * Every step played after another gives a gap: the time between the two, for the quarter notes
 * between them. A gap is held against the player's own pace just before it, the median of the
 * last `PACE_OF` gaps by the quarter note, and not against a clock: whoever plays slower or
 * faster than was asked, or whose tempo moves, still has a pulse. The note after the gap came
 * in its time when the gap lies within `IN_ITS_TIME` of what the pace makes of its length.
 * The first few gaps have too few before them and are held against those after them.
 *
 * A median and not a mean: a long note cut short, or a stop to think, costs the one note after
 * it and does not move the pace the next ones are held against. Where the page lets the tempo
 * go (a *rit.*, a fermata) the time is the player's, and the gap is not held against anything. Being taken from the gaps
 * between strikes, the count does not depend on how late the input tells of a strike.
 *
 * Nothing here reads a clock: the moments are those of the steps.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** A note came in its time when the gap before it is off by no more than this share of its written length. A first guess, not set on anyone's playing. */
export const IN_ITS_TIME = 0.25;
/** The player's pace is the median of this many gaps. */
export const PACE_OF = 8;
/** And of no fewer than this many, where the run has them. */
export const PACE_FROM = 4;

/**
 * @typedef {Object} PlayedAt   a step as it was played
 * @property {number} t          when, ms
 * @property {number} quarter    where it stands in the music, in quarter notes of the main tempo (`placeOf` in src/score/tempo.js)
 * @property {boolean} goesOn    the playing came to it from the step before in this list, or from a little before it: not from elsewhere
 * @property {boolean} [free]    the page lets the tempo go on the way to it from the step before
 */

/**
 * @typedef {Object} Pulse
 * @property {number} on    notes that came in their time
 * @property {number} of    notes that could be told: those that followed another, in a time that is not the player's own
 */

/** @param {number[]} values @returns {number} */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? /** @type {number} */ (sorted[middle]) : (/** @type {number} */ (sorted[middle - 1]) + /** @type {number} */ (sorted[middle])) / 2;
}

/**
 * @param {readonly PlayedAt[]} played   in the order of the run
 * @returns {Pulse}
 */
export function pulseOf(played) {
  /** @type {number[]} ms a quarter note, gap by gap */
  const gaps = [];
  played.forEach((one, i) => {
    const before = played[i - 1];
    if (!before || !one.goesOn || one.free || one.quarter <= before.quarter) return;
    gaps.push((one.t - before.t) / (one.quarter - before.quarter));
  });
  const on = gaps.filter((gap, i) => {
    const before = gaps.slice(Math.max(0, i - PACE_OF), i);
    const pool = [...before, ...gaps.slice(i + 1, i + 1 + Math.max(0, PACE_FROM - before.length))];
    // A single gap has nothing to be held against.
    if (pool.length === 0) return true;
    const own = median(pool);
    return Math.abs(gap - own) <= IN_ITS_TIME * own;
  }).length;
  return { on, of: gaps.length };
}
