/**
 * The tempo of a run by its sections (docs/TECHNICAL.md §4, *Play*): where in the music the
 * tempo of the playing was another, and what it was on either side.
 *
 * The run is given bar by bar, in the order of the page: how many quarter notes were measured
 * there and how long they took. The bars are cut into sections so that within each the tempo
 * is as much one as it can be: the cut of the least cost, where a bar costs the square of how
 * far (as a ratio) its tempo lies from its section's, by the quarter notes measured, and every
 * section costs the same (`SECTION`, more where the tempo moves from bar to bar anyway, so
 * that uneven playing is not cut into pieces). Two sections beside each other that lie within
 * a tenth (`ANOTHER`) are one, and a single bar whose tempo lies between those of the longer
 * sections about it is the bar the tempo changed in, and belongs to neither. So a run at one tempo is one section, a slow bar in the middle
 * of a steady run a section of its own, and a tempo that sinks slowly is a few steps down.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** What a section costs at least: about that of one bar of four quarter notes played an eighth slower than those about it. A first guess. */
export const SECTION = 0.06;
/** And how much more by the unevenness of the tempo from bar to bar. */
export const UNEVEN = 15;
/** Two tempos closer than this are one. */
export const ANOTHER = 0.1;

/**
 * @typedef {Object} BarPlayed
 * @property {number} bar        its place on the page, from 0
 * @property {number} quarters   quarter notes measured there
 * @property {number} ms         and how long they took
 */

/**
 * @typedef {Object} Section
 * @property {number} first   its first bar and
 * @property {number} last    its last, of those that were measured
 * @property {number} bpm     quarter notes to the minute
 */

/**
 * @param {readonly BarPlayed[]} bars   in the order of the page
 * @returns {Section[]} one where the tempo was one; none of no bars
 */
export function sectionsOf(bars) {
  const n = bars.length;
  if (n === 0) return [];
  const pace = bars.map((bar) => Math.log(bar.ms / bar.quarters));
  // Sums from the beginning, so that the cost of any stretch is found at once.
  const weight = [0];
  const sum = [0];
  const square = [0];
  bars.forEach((bar, i) => {
    const x = /** @type {number} */ (pace[i]);
    weight.push(/** @type {number} */ (weight[i]) + bar.quarters);
    sum.push(/** @type {number} */ (sum[i]) + bar.quarters * x);
    square.push(/** @type {number} */ (square[i]) + bar.quarters * x * x);
  });
  /** @param {readonly number[]} from @param {number} a @param {number} b */
  const over = (from, a, b) => /** @type {number} */ (from[b]) - /** @type {number} */ (from[a]);
  /** @param {number} a @param {number} b   the bars from a, before b */
  const cost = (a, b) => over(square, a, b) - over(sum, a, b) ** 2 / over(weight, a, b);
  // How much the tempo moves from a bar to the next: the middle of those moves, not their mean, so that a change of tempo is none.
  const moves = bars.slice(1).map((bar, i) => (Math.min(bar.quarters, /** @type {BarPlayed} */ (bars[i]).quarters) * (/** @type {number} */ (pace[i + 1]) - /** @type {number} */ (pace[i])) ** 2) / 2);
  const uneven = moves.length ? /** @type {number} */ (moves.toSorted((a, b) => a - b)[Math.floor(moves.length / 2)]) : 0;
  const each = Math.max(SECTION, UNEVEN * uneven);

  /** @type {number[]} the least cost of the first so many bars */
  const least = [0];
  /** @type {number[]} and where their last section begins */
  const begins = [0];
  for (let b = 1; b <= n; b += 1) {
    let best = Infinity;
    let at = 0;
    for (let a = 0; a < b; a += 1) {
      const value = /** @type {number} */ (least[a]) + cost(a, b) + each;
      if (value < best) {
        best = value;
        at = a;
      }
    }
    least.push(best);
    begins.push(at);
  }
  /** @type {[number, number][]} */
  const cut = [];
  for (let b = n; b > 0; b = /** @type {number} */ (begins[b])) cut.unshift([/** @type {number} */ (begins[b]), b]);

  /** @param {[number, number]} part */
  const paceOf = ([a, b]) => bars.slice(a, b).reduce((ms, bar) => ms + bar.ms, 0) / over(weight, a, b);
  // A tempo that changed within a bar gives that bar one between the two.
  for (let i = cut.length - 2; i > 0; i -= 1) {
    const three = /** @type {[number, number][]} */ (cut.slice(i - 1, i + 2));
    const [before, here, after] = /** @type {[number, number, number]} */ (three.map(paceOf));
    const [longBefore, long, longAfter] = /** @type {[number, number, number]} */ (three.map(([a, b]) => b - a));
    if (long === 1 && longBefore > 1 && longAfter > 1 && (here - before) * (after - here) > 0) cut.splice(i, 1);
  }
  // The two nearest in tempo first, until all that lie side by side are apart.
  for (;;) {
    let near = ANOTHER;
    let at = -1;
    for (let i = 1; i < cut.length; i += 1) {
      const [x, y] = [paceOf(/** @type {[number, number]} */ (cut[i - 1])), paceOf(/** @type {[number, number]} */ (cut[i]))];
      const apart = 1 - Math.min(x, y) / Math.max(x, y);
      if (apart < near) {
        near = apart;
        at = i;
      }
    }
    if (at === -1) break;
    cut.splice(at - 1, 2, [/** @type {[number, number]} */ (cut[at - 1])[0], /** @type {[number, number]} */ (cut[at])[1]]);
  }
  return cut.map((part) => ({ first: /** @type {BarPlayed} */ (bars[part[0]]).bar, last: /** @type {BarPlayed} */ (bars[part[1] - 1]).bar, bpm: 60_000 / paceOf(part) }));
}
