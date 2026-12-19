/**
 * The progress page: what the records of practising say of one piece (the one on the page,
 * or one chosen from the days), and the history by day (docs/UI.md §8, *Progress, as built*; src/progress/runs.js).
 *
 * This module builds the lines from what it is told and reports what was touched. It keeps
 * nothing and counts nothing: `app.js` reads the records and tells it what to show.
 */

import { chartLabelText, dayPieceText, dayText, durationText, practisedText, PROGRESS_EMPTY, PROGRESS_PIECE_EMPTY, progressKeptText, shareText, freeProgressText, timeProgressText, troubleNoteText, waitProgressText } from './text.js';

/** @typedef {import('../progress/runs.js').PieceStats} PieceStats */
/** @typedef {import('../progress/runs.js').Day} Day */
/** @typedef {import('../progress/runs.js').Mark} Mark */

/**
 * @typedef {Object} ProgressState
 * @property {string | null} title        the piece whose records are shown: the one on the page, or one chosen from a day
 * @property {string | null} currentId    that piece's id
 * @property {PieceStats | null} stats    what its records come to; null: none yet
 * @property {Day[]} days                 the history, the newest day first
 * @property {boolean} lasting            the browser keeps what is noted
 * @property {number} now                 ms since 1970
 */

const SVG = 'http://www.w3.org/2000/svg';
/** A drawing of the last runs needs this many to be one. */
export const CHART_FROM = 3;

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

/** @param {string} id */
function el(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with the id "${id}"`);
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
 * The last runs as a pencil line: one point for each, the newest at the right, between the
 * lowest share (rounded down to a tenth, 50 % at most) and all of the steps, which is the
 * hairline at the top. The two numbers at the left say what the heights are.
 * @param {readonly Mark[]} marks   the oldest first
 */
function chart(marks) {
  const low = Math.min(0.5, Math.floor(Math.min(...marks.map((mark) => mark.share)) * 10) / 10);
  const [left, top, height, step] = [30, 6, 34, 13];
  const width = left + step * (marks.length - 1) + 6;
  const svg = draw('svg', { class: 'run-chart', width, height: top + height + 8, viewBox: `0 0 ${width} ${top + height + 8}`, role: 'img', 'aria-label': chartLabelText(marks) });
  const x = (/** @type {number} */ i) => left + step * i;
  const y = (/** @type {number} */ share) => top + height * (1 - (share - low) / (1 - low));
  svg.append(draw('line', { class: 'all', x1: left - 4, y1: top, x2: width - 2, y2: top }), draw('line', { class: 'floor', x1: left - 4, y1: top + height, x2: width - 2, y2: top + height }));
  for (const [share, at] of /** @type {[number, number][]} */ ([[1, top], [low, top + height]])) {
    const label = draw('text', { x: left - 8, y: at + 3.5, 'text-anchor': 'end' });
    label.textContent = String(Math.round(share * 100));
    svg.append(label);
  }
  svg.append(draw('polyline', { points: marks.map((mark, i) => `${x(i)},${y(mark.share).toFixed(1)}`).join(' ') }));
  marks.forEach((mark, i) => svg.append(draw('circle', { cx: x(i), cy: y(mark.share).toFixed(1), r: i === marks.length - 1 ? 2.4 : 1.7, ...(i === marks.length - 1 ? { class: 'last' } : {}) })));
  return svg;
}

/**
 * @param {Object} on
 * @param {(id: string) => void} on.piece           a piece's line in a day was chosen: its records are to be shown
 * @param {(bar: number) => void} on.bar            a bar to look at was chosen: its number as printed
 */
export function createProgress(on) {
  const page = el('progress');

  page.addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target).closest('[data-piece], [data-bar]');
    if (!(target instanceof HTMLElement)) return;
    if (target.dataset.bar !== undefined) on.bar(Number(target.dataset.bar));
    else if (target.dataset.piece !== undefined) on.piece(target.dataset.piece);
  });

  /**
   * A mode's line, with the drawing of its last runs under it when there are enough.
   * @param {string} id @param {string} text @param {readonly Mark[]} marks
   */
  function mode(id, text, marks) {
    el(id).textContent = text;
    const holder = el(`${id}-chart`);
    holder.replaceChildren(...(marks.length >= CHART_FROM ? [chart(marks)] : []));
    holder.hidden = marks.length < CHART_FROM;
  }

  return {
    /** @param {ProgressState} state */
    show(state) {
      const { stats } = state;
      const nothing = state.days.length === 0;
      el('progress-empty').textContent = nothing ? PROGRESS_EMPTY : '';
      el('progress-empty').hidden = !nothing;
      el('progress-kept').textContent = progressKeptText(state.lasting);
      el('progress-kept').hidden = state.lasting;
      el('progress-piece').hidden = nothing || state.title === null;
      el('progress-days').hidden = nothing;
      el('progress-title').textContent = state.title ?? '';
      el('progress-piece-empty').textContent = stats ? '' : PROGRESS_PIECE_EMPTY;
      el('progress-piece-empty').hidden = stats !== null;
      el('progress-rows').hidden = stats === null;
      if (stats) {
        el('progress-practised').textContent = practisedText(stats, state.now);
        mode('progress-wait', waitProgressText(stats.wait, state.now), stats.wait?.recent ?? []);
        mode('progress-time', timeProgressText(stats.time, state.now), stats.time?.recent ?? []);
        mode('progress-free', freeProgressText(stats.free, state.now), stats.free?.recent ?? []);
        el('progress-bars').replaceChildren(
          ...stats.trouble.flatMap((bar, i) => {
            const link = make('button', 'link', String(bar.bar));
            link.type = 'button';
            link.dataset.bar = String(bar.bar);
            link.setAttribute('aria-label', `Bar ${bar.bar}: ${bar.slips} slips at ${bar.steps} steps. Open the piece there`);
            link.title = `${bar.slips} of ${bar.steps} steps (${shareText(bar.share)})`;
            const dot = make('span', '', '·');
            dot.setAttribute('aria-hidden', 'true');
            return i === 0 ? [link] : [dot, link];
          }),
        );
        el('progress-bars').hidden = stats.trouble.length === 0;
        el('progress-bars-note').textContent = troubleNoteText(stats.trouble.length);
      }
      el('progress-day-list').replaceChildren(
        ...state.days.map((day) => {
          const item = document.createElement('li');
          const head = make('div', 'day-head');
          head.append(make('h3', '', dayText(day.at, state.now)), make('span', 'leader'), make('span', 'day-total', durationText(day.ms)));
          head.children[1]?.setAttribute('aria-hidden', 'true');
          const lines = make('ul', 'pieces');
          lines.append(
            ...day.pieces.map((line) => {
              const row = make('button', 'piece');
              row.type = 'button';
              row.dataset.piece = line.piece;
              if (line.piece === state.currentId) row.setAttribute('aria-current', 'true');
              const leader = make('span', 'leader');
              leader.setAttribute('aria-hidden', 'true');
              row.append(make('span', 'piece-title', line.title), leader, make('span', 'piece-note', dayPieceText(line)));
              const one = document.createElement('li');
              one.append(row);
              return one;
            }),
          );
          item.append(head, lines);
          return item;
        }),
      );
    },
  };
}
