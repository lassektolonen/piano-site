/**
 * What the pages of a step are built from (src/ui/lesson.js, src/ui/lesson-drills.js): an
 * element, a word that acts, the marks of a round, and the two sides of a drill's page.
 */

import { roundDone, roundEnd, roundText } from '../course/drill.js';
import { writeWord } from './words.js';

/** @typedef {import('../course/drill.js').Round} Round */

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function make(tag, className = '', text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * A word that acts: a button with the look of a link or a label.
 * @param {string} className @param {string} text @param {Record<string, string>} [data]
 */
export function act(className, text, data = {}) {
  const word = make('button', className, text);
  word.type = 'button';
  Object.assign(word.dataset, data);
  return word;
}

/**
 * A word in small capitals with its sign (src/ui/words.js).
 * @param {string} className @param {string} text @param {Parameters<typeof writeWord>[2]} [sign] @param {Record<string, string>} [data]
 */
export function touchWord(className, text, sign, data = {}) {
  const word = act(`label-link ${className}`.trim(), '', data);
  writeWord(word, text, sign);
  return word;
}

/** The marks of a round: a tick for right, a short stroke for wrong, a dot for still to come. */
export const TICK = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 18 18"><path class="s-gr" d="M2.5 10 C4.5 11 5.8 13 6.6 15.2 C8.6 9.8 11.6 5.4 16 2.4" fill="none" stroke-width="1.7" stroke-linecap="round"/></svg>';
export const STROKE = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path class="s-red" d="M3 9.6 C7 8.6 11 9.4 15 8.4" fill="none" stroke-width="1.8" stroke-linecap="round"/></svg>';
export const DOT = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><circle class="f-gr" cx="9" cy="9" r="2"/></svg>';

/**
 * The words at the left of a drill's page.
 * @param {import('../course/course.js').Drill} drill
 * @param {string} label     `Drill`, and which one of how many where the step has several
 * @param {string} [how]     what to do, after what the step says
 */
export function drillText(drill, label, how) {
  const text = make('div', 'drill-text');
  text.append(make('p', 'label step-label', label), make('h1', 'step-title', drill.title), ...[...drill.say, ...(how ? [how] : [])].map((said) => make('p', 'said', said)));
  return text;
}

/**
 * The round at the right of a drill's page: which one is asked, a mark for each, what the round came to, and the word that goes on.
 * @param {(word: string, go: () => void) => void} [tell]   told the word that begins the next round, and what does it, while a round is over and the drill not passed by it; an empty word otherwise
 */
export function roundPane(tell) {
  const pane = make('div', 'drill-tally');
  const count = make('p', 'drill-count');
  const marks = make('div', 'drill-marks');
  const end = make('p', 'drill-end');
  end.setAttribute('aria-live', 'polite');
  const again = touchWord('drill-again', '');
  pane.append(count, marks, end, again);
  return {
    pane,
    again,
    /**
     * @param {Round} round @param {import('../course/drill.js').RoundKind} kind
     * @param {boolean} answered   what is asked is answered: it keeps its number until the next is asked
     * @param {string} word        the word that goes on, or nothing
     */
    paint(round, kind, answered, word) {
      const done = roundDone(round);
      count.textContent = `${Math.min(round.marks.length + (done || answered ? 0 : 1), round.of)} of ${round.of}`;
      marks.innerHTML = Array.from({ length: round.of }, (_, index) => (round.marks[index] === true ? `<span class="right">${TICK}</span>` : round.marks[index] === false ? `<span class="wrong">${STROKE}</span>` : `<span>${DOT}</span>`)).join('');
      end.textContent = done ? roundText(round, kind) : '';
      again.hidden = word === '';
      writeWord(again, word);
      tell?.(done && !roundEnd(round).passed ? word : '', () => again.click());
    },
  };
}

/** The stretch of keys drawn: around what is asked, whole octaves from a C. @param {readonly number[]} pitches @returns {[number, number]} */
export function stretchOf(pitches) {
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  return [low - (((low % 12) + 12) % 12), high + (11 - (((high % 12) + 12) % 12))];
}

/** @param {string} text */
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
