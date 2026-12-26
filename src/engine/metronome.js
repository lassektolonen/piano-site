/**
 * Where the metronome clicks: the beats of the piece from where a run begins, with one bar
 * counted in before it.
 *
 * The score model says of every step where in its bar it stands (`beat`) and when it comes
 * (`tQuarter`); from that the beginnings of the bars are known, and the bars in which nothing
 * is struck are filled in between them. A bar's first click is accented. In a compound time
 * (6/8, 9/8, 12/8) the click is the dotted beat.
 *
 * A piece that begins with an upbeat is counted in with one whole bar and then the part of
 * the upbeat's bar that lies before its first note.
 *
 * Pure module: no DOM, no AudioContext.
 */

/** @typedef {import('../score/model.js').Score} Score */

/**
 * @typedef {Object} Click
 * @property {number} quarter    when, in quarter notes from the piece's first step (negative: before it)
 * @property {boolean} accent    the first of its bar
 * @property {boolean} countIn   before the bar the run begins in
 * @property {number} beat       its number in the bar, from 1
 */

/**
 * @typedef {Object} ClickPlan
 * @property {number} startQuarter   the first click of the count-in
 * @property {number} endQuarter     where the last bar ends
 * @property {Click[]} clicks        in order
 */

const NEAR = 1e-6;

/** @param {readonly [number, number]} sig @returns {{ bar: number, every: number, unit: number }} in quarter notes */
export function measureOf(sig) {
  const unit = 4 / sig[1];
  const compound = sig[1] === 8 && sig[0] > 3 && sig[0] % 3 === 0;
  return { unit, bar: sig[0] * unit, every: compound ? 3 * unit : unit };
}

/**
 * Where the bar of a step begins, and how long a whole bar is there.
 * @param {Score} score
 * @param {import('../score/model.js').Step} step
 * @returns {{ at: number, bar: number }} in quarter notes
 */
export function barAround(score, step) {
  const measure = measureOf(step.timeSig ?? score.meta.timeSig);
  return { at: step.tQuarter - (step.beat - 1) * measure.unit, bar: measure.bar };
}

/**
 * @param {Score} score
 * @param {number} [from]   the step the run begins at
 * @param {number} [to]     where the last bar ends, in quarter notes: for a passage that is looped,
 *   whose last bar is clicked to its barline whatever stands in it; without it the piece ends with its last note
 * @returns {ClickPlan}
 */
export function clickPlan(score, from = 0, to = undefined) {
  const steps = score.steps.slice(Math.max(0, from));
  const first = steps[0];
  if (!first) return { startQuarter: 0, endQuarter: 0, clicks: [] };

  // The beginnings of the bars that have a step, with their time.
  /** @type {{ at: number, sig: readonly [number, number] }[]} */
  const anchors = [];
  let end = first.tQuarter;
  for (const step of steps) {
    const sig = step.timeSig ?? score.meta.timeSig;
    const at = step.tQuarter - (step.beat - 1) * measureOf(sig).unit;
    const before = anchors.at(-1);
    if (!before || at > before.at + NEAR) anchors.push({ at, sig });
    for (const note of step.notes) end = Math.max(end, step.tQuarter + note.durQuarter);
  }
  if (to !== undefined) end = to;

  /** @type {Click[]} */
  const clicks = [];
  const lead = /** @type {{ at: number, sig: readonly [number, number] }} */ (anchors[0]);
  const counted = measureOf(lead.sig);
  for (let beat = 0; beat * counted.every < counted.bar - NEAR; beat += 1) {
    clicks.push({ quarter: lead.at - counted.bar + beat * counted.every, accent: beat === 0, countIn: true, beat: beat + 1 });
  }

  anchors.forEach((anchor, i) => {
    const measure = measureOf(anchor.sig);
    const until = anchors[i + 1]?.at ?? end;
    for (let bar = anchor.at; bar < until - NEAR; bar += measure.bar) {
      for (let beat = 0; beat * measure.every < measure.bar - NEAR && bar + beat * measure.every < until - NEAR; beat += 1) {
        clicks.push({ quarter: bar + beat * measure.every, accent: beat === 0, countIn: false, beat: beat + 1 });
      }
    }
  });

  const last = /** @type {Click} */ (clicks.at(-1));
  return { startQuarter: lead.at - counted.bar, endQuarter: to ?? Math.max(end, last.quarter), clicks };
}
