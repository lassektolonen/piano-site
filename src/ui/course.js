/**
 * The course's page (docs/UI.md §9, *The course*): the stages one to a line, each its number and
 * its name, and a step apart from them, without a number, *A century of
 * piano*. A touch on a stage opens it, and another folds it: its steps stand beside the list
 * (under their stage in portrait), each its title alone, a chapter of the century with its year
 * before it. One stage is open at a time, so that the
 * page needs no scrolling. A tick before a step or a stage done, a small arrow before the step
 * and the stage the player is at. A stage that is not open (none today) stands by its title
 * alone, locked. At the foot, the way on.
 *
 * This module builds the page from the course's data, from where the player stands and from
 * which stage is open, and reports what was touched. It keeps nothing.
 */

import { STAGES, STEPS } from '../course/course.js';
import { currentStep, doneCount, standing } from '../course/progress.js';
import { writeWord } from './words.js';

/** @typedef {import('../course/course.js').Step} Step */
/** @typedef {import('../course/progress.js').CourseState} CourseState */

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function make(tag, className = '', text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** @param {string} id */
function el(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with the id "${id}"`);
  return element;
}

/** Steps that stand under one another beside the stages; a stage with more has two columns of them. */
const COLUMN = 12;
/** A stage with more steps than this has three columns of them where they stand under it, so that the page needs no scrolling. */
const LONGEST = 16;

const TICK = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path class="s-gr" d="M2.5 10 C4.5 11 5.8 13 6.6 15.2 C8.6 9.8 11.6 5.4 16 2.4" fill="none" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ARROW = '<svg class="here-arrow" aria-hidden="true" width="22" height="10" viewBox="0 0 22 10"><path class="s-gr" d="M1 5 H19 M15 1.5 L20 5 L15 8.5" fill="none" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * @param {Object} on
 * @param {(step: Step) => void} on.open   a step was chosen: it opens where it goes on
 * @param {(stage: number | null) => void} on.fold   a stage was opened, or the open one folded (null)
 */
export function createCourse(on) {
  const list = el('course-stages');

  el('course').addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target).closest('[data-step], [data-stage]');
    if (!(target instanceof HTMLElement)) return;
    if (target.dataset.stage !== undefined) {
      const stage = target.getAttribute('aria-expanded') === 'true' ? null : Number(target.dataset.stage);
      turnTo(stage);
      on.fold(stage);
      return;
    }
    const step = STEPS.find((one) => one.id === target.dataset.step);
    if (step) on.open(step);
  });

  /** Shows the steps of one stage, and of no other; null: of none. @param {number | null} stage */
  function turnTo(stage) {
    for (const head of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll('[data-stage]'))) {
      const open = Number(head.dataset.stage) === stage;
      const item = /** @type {HTMLElement} */ (head.closest('.stage'));
      item.classList.toggle('open', open);
      head.setAttribute('aria-expanded', String(open));
      /** @type {HTMLElement} */ (item.querySelector('.steps')).hidden = !open;
    }
  }

  /** The mark in the margin: a tick for done, the arrow where the player is. @param {'done' | 'current' | 'ahead'} stands */
  const markOf = (stands) => (stands === 'done' ? TICK : stands === 'current' ? ARROW : '');

  /** @param {Step} step @param {'done' | 'current' | 'ahead'} stands */
  function label(step, stands) {
    return `${step.year ? `${step.year}, ` : ''}${step.title}${stands === 'done' ? ', done' : stands === 'current' ? ', where you are' : ''}`;
  }

  /** A step's line. @param {Step} step @param {CourseState} course */
  function stepLine(step, course) {
    const stands = standing(course, step);
    const item = make('li', `step ${stands}`);
    const mark = make('span', 'step-mark');
    mark.innerHTML = markOf(stands);
    const open = make('button', 'step-open');
    open.type = 'button';
    open.dataset.step = step.id;
    if (step.year) open.append(make('span', 'step-year', String(step.year)));
    open.append(make('span', 'step-name', step.title));
    if (stands === 'current') open.setAttribute('aria-current', 'step');
    open.setAttribute('aria-label', label(step, stands));
    const line = make('div', 'step-line');
    line.append(mark, open);
    item.append(line);
    return item;
  }

  return {
    /** The page, with one stage open, or with none (null). @param {CourseState} course @param {number | null} opened */
    show(course, opened) {
      const at = currentStep(course);
      list.replaceChildren(
        ...STAGES.map((stage) => {
          const steps = STEPS.filter((step) => step.stage === stage.stage);
          // A page to look something up on is never done, and its stage is without it.
          const done = stage.open && steps.every((step) => step.aside || standing(course, step) === 'done');
          const here = at?.stage === stage.stage;
          const item = make('li', `stage${stage.open ? '' : ' locked'}${stage.apart ? ' apart' : ''}${here ? ' here' : ''}`);
          const head = make('div', 'stage-head');
          const mark = make('span', 'stage-mark');
          mark.innerHTML = done ? TICK : here ? ARROW : '';
          const name = make('h3', 'stage-name', stage.open ? undefined : stage.name);
          head.append(mark, ...(stage.apart ? [] : [make('span', 'stage-number', String(stage.stage))]), name);
          item.append(head);
          if (stage.open) {
            const open = make('button', 'stage-open', stage.name);
            open.type = 'button';
            open.dataset.stage = String(stage.stage);
            name.append(open);
          } else {
            item.setAttribute('aria-label', `Stage ${stage.stage}, ${stage.name}: locked`);
            return item;
          }
          const lines = make('ol', `steps${steps.length > COLUMN ? ' many' : ''}${steps.length > LONGEST ? ' most' : ''}`);
          lines.append(...steps.map((step) => stepLine(step, course)));
          item.append(lines);
          return item;
        }),
      );
      turnTo(opened);
      const go = /** @type {HTMLButtonElement} */ (el('course-go-on'));
      go.hidden = at === null;
      if (at) {
        go.dataset.step = at.id;
        writeWord(go, `${doneCount(course) === 0 ? 'Begin' : 'Go on'} · ${at.title} ›`);
      }
    },
  };
}
