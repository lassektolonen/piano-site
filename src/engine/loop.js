/**
 * A passage that is looped: a range of bars played again and again.
 *
 * The range is of bars as they stand in the file. Along the playing it is one stretch of
 * steps: from the first step that stands in the range to the first after it that does not
 * (the bar after the range, or where a repeat sign leads out of it). A pass is that stretch
 * played once; it is clean when no wrong key was struck in it.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { barAround } from './metronome.js';

/** @typedef {import('../score/model.js').Score} Score */

/**
 * @typedef {Object} BarRange   bars counted from 0 along the file, both ends in it
 * @property {number} first
 * @property {number} last
 */

/**
 * @typedef {Object} Span   the steps of a passage
 * @property {number} from    its first step
 * @property {number} until   the first step that is not of it any more; equal to `from` when no step stands in the range
 */

const NEAR = 1e-6;

/**
 * @param {readonly number[]} stepBar   the bar of every step
 * @param {BarRange} range
 * @returns {Span}
 */
export function loopSpan(stepBar, range) {
  const inside = (/** @type {number} */ bar) => bar >= range.first && bar <= range.last;
  const from = stepBar.findIndex(inside);
  if (from === -1) return { from: stepBar.length, until: stepBar.length };
  let until = from;
  while (until < stepBar.length && inside(/** @type {number} */ (stepBar[until]))) until += 1;
  return { from, until };
}

/**
 * Where the passage's last bar ends, in quarter notes from the piece's first step: there the
 * metronome stops. It is the barline, whatever the bar holds (a last note that is
 * short, a rest).
 * @param {Score} score
 * @param {readonly number[]} stepBar
 * @param {BarRange} range
 * @param {Span} span
 * @returns {number | undefined} undefined for a passage without a step
 */
export function loopEnd(score, stepBar, range, span) {
  const last = score.steps[span.until - 1];
  if (!last || span.until <= span.from) return undefined;
  const around = barAround(score, last);
  // Bars of the range in which nothing is struck are counted in whole.
  const bars = Math.max(1, range.last - /** @type {number} */ (stepBar[span.until - 1]) + 1);
  const whole = around.at + bars * around.bar;
  // Where the music goes on after the passage its next bar begins: sooner than a whole bar after a bar that is short.
  const after = score.steps[span.until];
  if (after) {
    const next = barAround(score, after).at;
    if (next > last.tQuarter + NEAR && next < whole - NEAR) return next;
  }
  return whole;
}

/**
 * The passage with one of its ends moved by a bar.
 * @param {BarRange} range
 * @param {'first' | 'last'} end
 * @param {-1 | 1} by
 * @param {number} bars   how many the piece has
 * @returns {BarRange | null} null where the piece has no such bar, or the end would pass the other
 */
export function endMoved(range, end, by, bars) {
  const next = { ...range, [end]: range[end] + by };
  return next.first < 0 || next.last >= bars || next.first > next.last ? null : next;
}

/**
 * The passage sent on to the bars after it, or back to those before: as many bars, and at an
 * end of the piece the last, or the first, that many.
 * @param {BarRange} range
 * @param {-1 | 1} by
 * @param {number} bars   how many the piece has
 * @returns {BarRange | null} null where it stands there already
 */
export function sentOn(range, by, bars) {
  const long = range.last - range.first + 1;
  const first = Math.max(0, Math.min(range.first + by * long, bars - long));
  return first === range.first ? null : { first, last: first + long - 1 };
}

/**
 * @param {{ steps: number, wrong: number }} pass   a pass as the session's view has it at its end
 * @returns {boolean} whether it was clean
 */
export const cleanPass = (pass) => pass.steps > 0 && pass.wrong === 0;
