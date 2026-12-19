/**
 * The tempo of free playing, measured from the steps played (docs/TECHNICAL.md §4, *Free*).
 *
 * Every step played gives a moment and its place in the music. Two steps one after the other
 * give a pace: the time between them for the quarter notes between them. A pace more than
 * `PAUSE` times slower than the usual pace of the playing (the median of the last
 * `MEDIAN_OF`) is a pause, a stop to think, and is not tempo; nor is a pace quicker than
 * `QUICKEST_MS` a quarter, which no music is played at. A run's tempo is the quarter notes
 * played over the time they took, and each bar's the same over that bar alone. Where the
 * playing goes elsewhere (back, or ahead past more than a note or two), no pace is taken
 * across (`rest`).
 *
 * Nothing here reads a clock: the moments are those of the steps.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** A pace quicker than this, ms a quarter note (600 to the minute), is no tempo: keys struck together that the music writes apart. */
export const QUICKEST_MS = 100;
/** A pace this many times slower than the usual one is a pause. */
export const PAUSE = 2;
/** The usual pace is the median of this many paces, the last of them the one judged. */
export const MEDIAN_OF = 16;
/** A tempo is given once at least this many quarter notes were measured. */
export const MIN_QUARTERS = 2;
/** A bar has a tempo of its own in a run's range once at least this share of it was measured. */
export const BAR_SHARE = 0.5;

/**
 * @typedef {Object} BarPace   a bar's tempo
 * @property {number} measure   as printed
 * @property {number} bpm       quarter notes to the minute
 */

/**
 * @typedef {Object} PaceSummary
 * @property {number | null} bpm       the run's tempo, quarter notes to the minute; null while too little was measured
 * @property {BarPace | null} slowest  of the bars measured; null with fewer than two
 * @property {BarPace | null} fastest
 * @property {number} bars             bars measured
 */

/**
 * @typedef {Object} Pace
 * @property {(t: number, quarter: number, measure: number, barQuarters: number, step?: number) => void} add
 *   A step played: when, where it stands in quarter notes, its bar as printed, how long its
 *   bar is, and which step it is (for `pauses`).
 * @property {() => void} rest                 the playing goes on elsewhere: no pace from the step before to the next
 * @property {() => number[]} pauses           the steps that were played after a pause, in the order played
 * @property {() => PaceSummary} summary
 */

/** @param {number[]} values @returns {number} */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? /** @type {number} */ (sorted[middle]) : (/** @type {number} */ (sorted[middle - 1]) + /** @type {number} */ (sorted[middle])) / 2;
}

/** @param {number} ms @param {number} quarters */
const bpmOf = (ms, quarters) => (60_000 * quarters) / ms;

/** @returns {Pace} */
export function createPace() {
  /** @type {{ t: number, quarter: number, measure: number, barQuarters: number } | null} the step played last */
  let last = null;
  /** Every pace measured, with the bar of the step it begins at (an occurrence of the bar: a repeat is another). */
  /** @type {{ ms: number, quarters: number, bar: number, step: number }[]} */
  const paces = [];
  /** The bars played, in order: as printed, and how long. */
  /** @type {{ measure: number, quarters: number }[]} */
  const bars = [];
  /** Whether a pace is a pause, against the usual pace about it. @param {number} index */
  const pause = (index) => {
    const pool = paces.slice(Math.max(0, index - MEDIAN_OF + 1), Math.max(index + 1, 3));
    const one = /** @type {{ ms: number, quarters: number }} */ (paces[index]);
    return pool.length >= 3 && one.ms / one.quarters > PAUSE * median(pool.map((other) => other.ms / other.quarters));
  };

  return {
    add(t, quarter, measure, barQuarters, step = -1) {
      const before = last;
      last = { t, quarter, measure, barQuarters };
      const newBar = before === null || measure !== before.measure || quarter - before.quarter >= barQuarters;
      if (newBar) bars.push({ measure, quarters: barQuarters });
      if (!before) return;
      const quarters = quarter - before.quarter;
      const ms = t - before.t;
      if (quarters > 0 && ms >= QUICKEST_MS * quarters) paces.push({ ms, quarters, bar: bars.length - (newBar ? 2 : 1), step });
    },

    rest() {
      last = null;
    },

    pauses: () => paces.filter((_, index) => pause(index)).map((one) => one.step),

    summary() {
      let ms = 0;
      let quarters = 0;
      /** @type {Map<number, { ms: number, quarters: number }>} by the bar's place among the bars played */
      const byBar = new Map();
      paces.forEach((one, index) => {
        if (pause(index)) return;
        ms += one.ms;
        quarters += one.quarters;
        const sum = byBar.get(one.bar) ?? { ms: 0, quarters: 0 };
        byBar.set(one.bar, { ms: sum.ms + one.ms, quarters: sum.quarters + one.quarters });
      });
      /** @type {BarPace[]} */
      const measured = [];
      for (const [index, sum] of byBar) {
        const bar = bars[index];
        if (bar && sum.quarters >= bar.quarters * BAR_SHARE) measured.push({ measure: bar.measure, bpm: bpmOf(sum.ms, sum.quarters) });
      }
      const ranged = measured.length >= 2;
      // Of two bars alike, the first.
      const slowest = ranged ? measured.reduce((a, b) => (b.bpm < a.bpm ? b : a)) : null;
      const fastest = ranged ? measured.reduce((a, b) => (b.bpm > a.bpm ? b : a)) : null;
      return { bpm: quarters >= MIN_QUARTERS && ms > 0 ? bpmOf(ms, quarters) : null, slowest, fastest, bars: measured.length };
    },
  };
}
