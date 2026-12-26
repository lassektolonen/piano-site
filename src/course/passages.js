/**
 * A long piece learnt in passages (docs/course/PLAN.md §6; docs/TECHNICAL.md §4, *The course*):
 * where each passage of a step's piece lies among its steps, and which one a run in Practice has
 * just come to the end of, with what was wrong in it. The passages are given in the course's data
 * by the printed bars they begin at (`Play.passages`); which of them are played, the course's
 * record keeps (src/course/progress.js, `afterPassage`).
 *
 * Pure module: no DOM, no storage.
 */

/** @typedef {import('../engine/wait.js').Decision | import('../engine/lineup.js').LineDecision} Decision */

/**
 * @typedef {Object} Passage
 * @property {number} which    its place among the piece's passages
 * @property {number} first    its first bar, as printed
 * @property {number} last     its last
 */

/**
 * @typedef {Object} Stretch   a passage as the piece comes to it: once, or again where a repeat leads back
 * @property {number} which
 * @property {number} from     its first step
 * @property {number} until    the step it ends before
 */

/**
 * The passages by their bars.
 * @param {readonly number[]} firsts     the printed bar each begins at, in order
 * @param {readonly number[]} measures   the printed bar of every step of the piece
 * @returns {Passage[]}
 */
export function passagesOf(firsts, measures) {
  const end = measures.reduce((most, bar) => Math.max(most, bar), 0);
  return firsts.map((first, which) => ({ which, first, last: (firsts[which + 1] ?? end + 1) - 1 }));
}

/**
 * Every time the piece comes to a passage, in the order it does. A repeat inside a passage is
 * part of it; one that leads back to before it ends it there, except that the upbeat of its first
 * bar, in the bar in front, is no way out of it.
 * @param {readonly number[]} firsts
 * @param {readonly number[]} measures
 * @returns {Stretch[]}
 */
export function stretchesOf(firsts, measures) {
  /** @type {Stretch[]} */
  const found = [];
  for (const { which, first, last } of passagesOf(firsts, measures)) {
    let at = 0;
    while (at < measures.length) {
      const from = measures.indexOf(first, at);
      if (from < 0) break;
      let until = from;
      while (until < measures.length && /** @type {number} */ (measures[until]) >= first - 1 && /** @type {number} */ (measures[until]) <= last) until += 1;
      found.push({ which, from, until });
      at = until;
    }
  }
  return found.sort((a, b) => a.from - b.from);
}

/**
 * The stretch that ends between a step done and the one asked for after it.
 * @param {{ step: number, next: number }} done
 * @param {readonly Stretch[]} stretches
 * @param {number} end   the step the run ends before: after its last there is none to ask for (`next` is -1)
 */
const endedBy = (done, stretches, end) => stretches.find(({ until }) => done.step < until && (done.next === -1 ? end : done.next) >= until);

/** The last step done among a run's decisions. @param {readonly Decision[]} decisions */
const lastDone = (decisions) => /** @type {{ step: number, next: number } | undefined} */ (decisions.findLast((decision) => decision.type === 'step'));

/**
 * Whether the last step of these decisions came to the end of a passage.
 * @param {readonly Decision[]} decisions   what a key struck was answered with
 * @param {readonly Stretch[]} stretches
 * @param {number} end   the step the run ends before
 */
export function atAnEnd(decisions, stretches, end) {
  const done = lastDone(decisions);
  return done !== undefined && endedBy(done, stretches, end) !== undefined;
}

/**
 * The passage a run in Practice has just come to the end of, having played all of it: the steps it
 * asked for, and those with no wrong key.
 * @param {{ from: number, until?: number, decisions: readonly Decision[] }} run   as far as it has come
 * @param {readonly Stretch[]} stretches
 * @returns {{ which: number, steps: number, clean: number } | null} null in the middle of one, or where the run began inside it
 */
export function passagePlayed(run, stretches) {
  const done = lastDone(run.decisions);
  const ended = done && endedBy(done, stretches, run.until ?? Infinity);
  if (!ended || run.from > ended.from) return null;
  const inside = run.decisions.filter((decision) => decision.type !== 'finished' && decision.step >= ended.from && decision.step < ended.until);
  const strayed = new Set(inside.filter((decision) => decision.type === 'wrong').map((decision) => decision.step));
  const steps = inside.filter((decision) => decision.type === 'step');
  return { which: ended.which, steps: steps.length, clean: steps.filter((decision) => !strayed.has(decision.step)).length };
}
