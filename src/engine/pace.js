/**
 * The tempo of the player's playing, measured from the steps played: in Play from the run
 * lined up afterwards, in Practice from the steps as they are taken (docs/TECHNICAL.md §4,
 * *Play* and *The tempo in Practice*).
 *
 * Every step played gives a moment and its place in the music. Two steps one after the other
 * give a pace: the time between them for the quarter notes between them. A pace more than
 * `PAUSE` times slower than the usual pace of the playing (the median of the last
 * `MEDIAN_OF`) is a pause, a stop to think, and is not tempo; nor is a pace quicker than
 * `QUICKEST_MS` a quarter, which no music is played at. A run's tempo is the quarter notes
 * played over the time they took, and each bar's the same over that bar alone. Where the
 * playing goes elsewhere (back, or ahead past more than a note or two), no pace is taken
 * across (`rest`). Nor is one taken where the page lets the tempo go (a *rit.*, a fermata):
 * how much is the player's own, and says nothing of the tempo they keep.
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
/** The latest playing, for a tempo as it goes: about two bars of four. */
export const RECENT_QUARTERS = 8;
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
 * @property {(t: number, quarter: number, measure: number, barQuarters: number, step?: number, place?: number, free?: boolean) => void} add
 *   A step played: when, where it stands in quarter notes, its bar as printed, how long its
 *   bar is, which step it is (for `pauses`), and its place in quarter notes of the main tempo
 *   (`placeOf` in src/score/tempo.js) where the music has several: every tempo told is then as
 *   it would be at the main one, so that a slow section played as slowly as it is written is no
 *   slower playing. `free`: the page lets the tempo go on the way to it, and that way is no pace.
 * @property {() => void} rest                 the playing goes on elsewhere: no pace from the step before to the next
 * @property {() => number[]} pauses           the steps that were played after a pause, in the order played
 * @property {() => { from: number, step: number, quarters: number, ms: number, pause: boolean }[]} paces
 *   Every pace measured, in the order played: from which step to which, over how many quarter
 *   notes, how long it took (as it was played), and whether it was a pause.
 * @property {() => PaceSummary} summary
 * @property {(quarters?: number) => number | null} recent
 *   The tempo of the latest playing: the paces from the last one back until they hold at least
 *   so many quarter notes (`RECENT_QUARTERS`), pauses left out. Null while fewer than
 *   `MIN_QUARTERS` were measured.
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
  /** @type {{ t: number, quarter: number, measure: number, barQuarters: number, step: number, place: number } | null} the step played last */
  let last = null;
  /** Every pace measured, with the bar of the step it begins at (an occurrence of the bar: a repeat is another). `took` is the time as played, `ms` as it would be at the main tempo. */
  /** @type {{ ms: number, took: number, quarters: number, bar: number, from: number, step: number }[]} */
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
    add(t, quarter, measure, barQuarters, step = -1, place = quarter, free = false) {
      const before = last;
      last = { t, quarter, measure, barQuarters, step, place };
      const newBar = before === null || measure !== before.measure || quarter - before.quarter >= barQuarters;
      if (newBar) bars.push({ measure, quarters: barQuarters });
      if (!before) return;
      const quarters = quarter - before.quarter;
      const took = t - before.t;
      if (!free && quarters > 0 && took >= QUICKEST_MS * quarters) paces.push({ ms: (took * quarters) / (place - before.place), took, quarters, bar: bars.length - (newBar ? 2 : 1), from: before.step, step });
    },

    rest() {
      last = null;
    },

    pauses: () => paces.filter((_, index) => pause(index)).map((one) => one.step),

    paces: () => paces.map(({ from, step, quarters, took }, index) => ({ from, step, quarters, ms: took, pause: pause(index) })),

    recent(enough = RECENT_QUARTERS) {
      let ms = 0;
      let quarters = 0;
      for (let index = paces.length - 1; index >= 0 && quarters < enough; index -= 1) {
        if (pause(index)) continue;
        const one = /** @type {{ ms: number, quarters: number }} */ (paces[index]);
        ms += one.ms;
        quarters += one.quarters;
      }
      return quarters >= MIN_QUARTERS && ms > 0 ? bpmOf(ms, quarters) : null;
    },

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
