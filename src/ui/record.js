/**
 * What the Library draws of the practising (docs/UI.md §3): a piece's row of dots, one for
 * each of the last days; a piece's record, as it opens under the piece's line (*A piece's
 * record*): Practice and Play side by side, each with a pencil line of its last runs, the bars
 * to look at, how long it was practised, and the last run by itself with the word that drops
 * it; and the weeks over the pieces played recently, seven dots to a week. Counted from the run
 * records (src/progress/runs.js, diary.js).
 *
 * This module builds elements from what it is told; it keeps and counts nothing.
 */

import { chartLabelText, dayDotText, NO_TROUBLE, oneRunText, playRemarkText, practiceRemarkText, shareText, timePractisedText, WEEK_NAMES, WEEKDAYS } from './text.js';
import { writeWord } from './words.js';

/** @typedef {import('../progress/runs.js').PieceStats} PieceStats */
/** @typedef {import('../progress/runs.js').Mark} Mark */
/** @typedef {import('../progress/runs.js').RunRecord} RunRecord */
/** @typedef {import('../progress/diary.js').Week} Week */

const SVG = 'http://www.w3.org/2000/svg';
/** A drawing of the last runs needs this many to be one. */
export const CHART_FROM = 3;
/** A day of a piece's row of dots is this wide, in px. */
const DOT_PITCH = 7;
/** The radius of a dot by its size: a faint point where nothing was played, then three sizes. */
const DOT_RADIUS = Object.freeze([0.75, 1.5, 2.25, 3]);
/** The same for a day of a week, which is larger. */
const DAY_RADIUS = Object.freeze([1.5, 3, 4.5, 6]);

/** The small arrow at the end of a line whose record opens: down, and up while it is open (the stylesheet turns it). */
export const TURN = '<svg class="ico fold-sign" aria-hidden="true" width="12" height="8" viewBox="0 0 12 8"><path d="M1 1.5 L6 6.5 L11 1.5"/></svg>';

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function make(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * @param {string} name
 * @param {Record<string, string | number>} attributes
 */
function draw(name, attributes) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

/**
 * A piece's days as a row of dots, the last of them today: in ink where it was played, larger
 * the longer; a faint point where it was not.
 * @param {readonly number[]} sizes   0 to 3 for each day, the oldest first
 */
export function dotRow(sizes) {
  const [width, height] = [DOT_PITCH * sizes.length, 2 * (DOT_RADIUS[3] ?? 0) + 2];
  const svg = draw('svg', { class: 'dots', width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
  sizes.forEach((size, i) => svg.append(draw('circle', { cx: DOT_PITCH * (i + 0.5), cy: height / 2, r: DOT_RADIUS[size] ?? 0, ...(size === 0 ? { class: 'none' } : {}) })));
  return svg;
}

/**
 * The last runs as a pencil line: one point for each, the newest at the right and in ink,
 * between the lowest share (rounded down to a tenth, 50 % at most) and all of the steps, which
 * is the hairline at the top.
 * @param {readonly Mark[]} marks   the oldest first
 */
function chart(marks) {
  const low = Math.min(0.5, Math.floor(Math.min(...marks.map((mark) => mark.share)) * 10) / 10);
  const [left, top, height, step] = [3, 5, 34, 13];
  const width = left + step * (marks.length - 1) + 3;
  const svg = draw('svg', { class: 'run-chart', width, height: top + height + 7, viewBox: `0 0 ${width} ${top + height + 7}`, role: 'img', 'aria-label': chartLabelText(marks) });
  const x = (/** @type {number} */ i) => left + step * i;
  const y = (/** @type {number} */ share) => top + height * (1 - (share - low) / (1 - low));
  svg.append(draw('line', { class: 'all', x1: 0, y1: top, x2: width, y2: top }));
  svg.append(draw('polyline', { points: marks.map((mark, i) => `${x(i)},${y(mark.share).toFixed(1)}`).join(' ') }));
  marks.forEach((mark, i) => svg.append(draw('circle', { cx: x(i), cy: y(mark.share).toFixed(1), r: i === marks.length - 1 ? 2.4 : 1.2, ...(i === marks.length - 1 ? { class: 'last' } : {}) })));
  return svg;
}

/**
 * A mode of the record: its name, the drawing of its last runs when there are enough, and
 * what is said of it.
 * @param {string} name @param {string} text @param {readonly Mark[]} marks
 */
function mode(name, text, marks) {
  const part = make('div', 'record-mode');
  part.append(make('div', 'label', name));
  if (marks.length >= CHART_FROM) part.append(chart(marks));
  part.append(make('div', 'status-text', text));
  return part;
}

/**
 * A line of the record: its name, what is said of it, and what stands at its end.
 * @param {string} name @param {Node} value @param {Node | null} end
 */
function row(name, value, end) {
  const line = make('div', 'record-line');
  line.append(make('span', 'record-name', name), value);
  if (end) line.append(end);
  return line;
}

/**
 * @typedef {Object} RecordState
 * @property {string} piece                  its id
 * @property {PieceStats | null} stats       null: its only run was dropped just now
 * @property {RunRecord | null} last         its last run
 * @property {RunRecord | null} dropped      the run that was dropped just now, which can still be kept
 * @property {number} now
 */

/**
 * The last run in one line, with the word that drops it (`data-drop`, the piece's id); or, once
 * it is dropped, struck out in pencil, with the word that keeps it after all (`data-keep`).
 * @param {RecordState} state
 * @returns {HTMLElement[]}
 */
function lastRun({ piece, last, dropped, now }) {
  const run = dropped ?? last;
  if (!run) return [];
  const words = make(dropped ? 's' : 'span', 'status-text', oneRunText(run, now));
  const link = make('button', 'label-link', dropped ? 'Keep it' : 'Drop it');
  link.type = 'button';
  link.dataset[dropped ? 'keep' : 'drop'] = piece;
  link.setAttribute('aria-label', dropped ? 'Keep this run after all' : 'Drop this run: it counts no more');
  const line = row('Last run', words, link);
  line.classList.add('last-run');
  return [line];
}

/**
 * The record of a piece. Its bars to look at carry `data-bar` and `data-of`.
 * @param {RecordState} state
 */
export function recordOf(state) {
  const { piece, stats } = state;
  const record = make('div', 'record');
  if (!stats) {
    record.append(...lastRun(state));
    return record;
  }
  const bars = make('span', 'record-bars');
  bars.append(
    ...stats.trouble.map((bar) => {
      const link = make('button', 'leads');
      writeWord(link, `${bar.bar} ›`);
      link.type = 'button';
      link.dataset.bar = String(bar.bar);
      link.dataset.of = piece;
      link.setAttribute('aria-label', `Bar ${bar.bar}: ${bar.slips} slips at ${bar.steps} steps. Open the piece there`);
      link.title = `${bar.slips} of ${bar.steps} steps (${shareText(bar.share)})`;
      return link;
    }),
  );
  const modes = make('div', 'record-modes');
  modes.append(mode('Practice', practiceRemarkText(stats.practice), stats.practice?.recent ?? []), mode('Play', playRemarkText(stats.play), stats.play?.recent ?? []));
  record.append(modes, row('Bars to look at', stats.trouble.length > 0 ? bars : make('span', 'status-text', NO_TROUBLE), make('span', 'status-text record-time', timePractisedText(stats))), ...lastRun(state));
  return record;
}

/**
 * The weeks over the pieces played recently: over them the seven days by their letters, then a
 * line for each week, its name and a dot for each day, larger the longer was played. A day's dot
 * carries `data-day`; days after today have none.
 * @param {readonly Week[]} weeks   the newest first
 * @param {number} today
 * @param {number | null} chosen    the day whose pieces are listed
 */
export function weekRows(weeks, today, chosen) {
  const head = make('div', 'week week-head');
  const letters = make('div', 'week-days');
  letters.append(...WEEKDAYS.map((letter) => make('span', 'label', letter)));
  head.append(make('span', 'week-name'), letters);
  head.setAttribute('aria-hidden', 'true');
  const size = 2 * (DAY_RADIUS[3] ?? 0) + 4;
  return [
    head,
    ...weeks.map((week) => {
      const line = make('div', 'week');
      const days = make('div', 'week-days');
      days.append(
        ...week.days.map((day) => {
          if (day.ahead) return make('span', 'day-dot');
          const dot = make('button', 'day-dot');
          dot.type = 'button';
          dot.dataset.day = String(day.day);
          dot.setAttribute('aria-pressed', String(day.day === chosen));
          dot.setAttribute('aria-label', dayDotText(day.day, today, day.ms));
          const svg = draw('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true' });
          svg.append(draw('circle', { cx: size / 2, cy: size / 2, r: DAY_RADIUS[day.size] ?? 0, ...(day.size === 0 ? { class: 'none' } : {}) }));
          if (day.day === chosen) svg.append(draw('circle', { class: 'ring', cx: size / 2, cy: size / 2, r: size / 2 - 0.5 }));
          dot.append(svg);
          return dot;
        }),
      );
      line.append(make('span', 'week-name', WEEK_NAMES[week.ago]), days);
      return line;
    }),
  ];
}
