/**
 * The course's questions, found by their names: those a *choose* drill asks as new, and those
 * of earlier steps that it asks again (src/course/course.js, *Question*).
 *
 * Pure module: data and lookups, no DOM.
 */

import { STEPS } from './course.js';

/** @typedef {import('./course.js').Drill} Drill */
/** @typedef {import('./course.js').Question} Question */
/** @typedef {import('./course.js').Step} Step */

/** A step's drills, however its data writes them: none, one or a list. @param {Step} step @returns {readonly Drill[]} */
const drillsIn = (step) => (step.drill ? [step.drill].flat() : []);

/** @type {ReadonlyMap<string, Question>} every question of the course, by its id */
export const QUESTIONS = new Map(STEPS.flatMap((step) => drillsIn(step).flatMap((drill) => drill.questions ?? []).map((question) => [question.id, question])));

/** @type {ReadonlyMap<string, string>} the step each question is new in, by the question's id */
const HOME = new Map(STEPS.flatMap((step) => drillsIn(step).flatMap((drill) => drill.questions ?? []).map((question) => [question.id, step.id])));

/**
 * What a *choose* drill asks: its own questions, and the earlier ones that come back.
 * @param {Drill} drill
 * @param {(step: string) => boolean} [met]   whether a step is behind the player: an earlier question comes back only from such a step. Without it, every one comes back.
 * @returns {{ fresh: readonly Question[], earlier: Question[] }}
 */
export function askedIn(drill, met) {
  return {
    fresh: drill.questions ?? [],
    earlier: (drill.again ?? []).flatMap((id) => {
      const question = QUESTIONS.get(id);
      return question && (!met || met(HOME.get(id) ?? '')) ? [question] : [];
    }),
  };
}
