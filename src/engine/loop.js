/**
 * A passage that is looped: a range of bars played again and again.
 *
 * The range is of bars as they stand in the file. Along the playing it is one stretch of
 * steps: from the first step that stands in the range to the first after it that does not
 * (the bar after the range, or where a repeat sign leads out of it). A pass is that stretch
 * played once; it is clean when no wrong key was struck in it and, in time, every step was
 * in time.
 *
 * The tempo ramp (`rampAfter`): in time, after so many clean passes one after the other, the
 * tempo goes up a step, as far as the piece's own tempo; then the count begins again.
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
 * next pass is counted in. It is the barline, whatever the bar holds (a last note that is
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
 * @param {{ steps: number, wrong: number, timed: import('./time.js').TimeSummary | null }} pass   a pass as the session's view has it at its end
 * @returns {boolean} whether it was clean
 */
export function cleanPass(pass) {
  if (pass.steps === 0 || pass.wrong > 0) return false;
  return pass.timed === null || pass.timed.on === pass.timed.steps;
}

/** The tempo ramp goes no further than the piece's own tempo, in percent of it. */
export const RAMP_GOAL = 100;

/**
 * The tempo after a pass, with the ramp: a clean pass is counted, and when enough have come
 * one after the other the tempo goes up a step and the count begins again. A pass that is not
 * clean begins the count again and leaves the tempo. At the piece's own tempo, or beyond it,
 * nothing is raised.
 * @param {{ percent: number, clean: number }} before   the tempo in percent of the piece's own, and the clean passes counted towards the next step
 * @param {boolean} clean                                whether the pass that ended was clean
 * @param {{ step: number, after: number, goal?: number }} ramp   by how many percent, after how many clean passes; `step` 0: no ramp
 * @returns {{ percent: number, clean: number, raised: boolean }}
 */
export function rampAfter(before, clean, ramp) {
  const goal = ramp.goal ?? RAMP_GOAL;
  if (!(ramp.step > 0) || before.percent >= goal) return { percent: before.percent, clean: 0, raised: false };
  if (!clean) return { percent: before.percent, clean: 0, raised: false };
  const counted = before.clean + 1;
  if (counted < Math.max(1, ramp.after)) return { percent: before.percent, clean: counted, raised: false };
  return { percent: Math.min(goal, before.percent + ramp.step), clean: 0, raised: true };
}
