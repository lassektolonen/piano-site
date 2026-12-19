/**
 * The contents page, which is the app's library (docs/UI.md §3): a field that finds a piece
 * by its title or composer, the pieces played lately, the player's own pieces, the one opened
 * last first, the pieces that come with the app, level by level in the order to take them,
 * and the line by which a file from the device is added.
 *
 * This module builds the lines from what it is told and reports what was touched. It keeps
 * nothing and opens nothing: `app.js` does, and tells it what to show.
 */

import { found, lately } from '../storage/library.js';
import { addNoteText, noneFoundText, pieceNoteText, playedText, remarkSentence, whenText } from './text.js';

/** @typedef {import('../storage/library.js').PieceEntry} PieceEntry */
/** @typedef {import('../storage/bundled.js').BundledPiece} BundledPiece */
/** @typedef {import('../storage/bundled.js').Level} Level */
/** @typedef {import('../progress/runs.js').PieceStats} PieceStats */

/**
 * @typedef {Object} ContentsState
 * @property {PieceEntry[]} recent           the player's pieces, in the order to list them
 * @property {readonly BundledPiece[]} bundled
 * @property {readonly Level[]} levels       in the order to list them
 * @property {ReadonlyMap<string, PieceStats>} stats   what was practised, by the piece's id
 * @property {string | null} currentId       the piece on the page
 * @property {string[]} remarks              what the reader remarked on the piece on the page
 * @property {boolean} lasting               the browser keeps what is added
 * @property {string} message                what went wrong with the last file, or nothing
 * @property {number} now                    ms since 1970
 */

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
 * @param {Object} on
 * @param {(id: string) => void} on.open       a piece's line was chosen
 * @param {(file: File) => void} on.add        a file was picked from the device
 * @param {(id: string) => void} on.remove     a piece is to be forgotten
 */
export function createContents(on) {
  const latelyList = el('contents-lately');
  const recentList = el('contents-recent');
  const bundledLists = el('contents-bundled');
  const levelRow = el('contents-levels');
  const edit = /** @type {HTMLButtonElement} */ (el('contents-edit'));
  const field = /** @type {HTMLInputElement} */ (el('piece-file'));
  const find = /** @type {HTMLInputElement} */ (el('contents-find'));
  let editing = false;
  /** @type {ContentsState | null} */
  let shown = null;

  /**
   * @param {{ id: string, title: string, composer: string, teaches?: string }} piece
   * @param {string} note
   * @param {ContentsState} state
   * @param {{ removable?: boolean, remarks?: boolean }} [how]
   */
  function line(piece, note, state, { removable = false, remarks = true } = {}) {
    const item = document.createElement('li');
    const current = piece.id === state.currentId;
    const words = [make('span', 'piece-title', piece.title), make('span', 'piece-composer', piece.composer), make('span', 'leader')];
    words[2]?.setAttribute('aria-hidden', 'true');
    if (removable && editing) {
      const row = make('div', 'piece');
      const remove = make('button', 'link', 'Remove');
      remove.type = 'button';
      remove.dataset.remove = piece.id;
      remove.setAttribute('aria-label', `Remove ${piece.title}`);
      row.append(...words, remove);
      item.append(row);
    } else {
      const row = make('button', 'piece');
      row.type = 'button';
      row.dataset.piece = piece.id;
      if (current) row.setAttribute('aria-current', 'true');
      row.append(...words, make('span', 'piece-note', note));
      // In the first levels a piece says what is new in it, as a method book does under a title.
      if (piece.teaches) row.append(make('span', 'piece-teaches', piece.teaches));
      item.append(row);
    }
    if (remarks && current && state.remarks.length > 0) {
      const list = make('ul', 'remarks');
      list.append(make('li', 'remarks-label', 'Remarks on the reading'), ...state.remarks.map((remark) => make('li', '', remarkSentence(remark))));
      item.append(list);
    }
    return item;
  }

  /**
   * What stands at the end of a line: the bars, and when the piece was played last and how
   * that went; for a piece of the player's that was not played yet, when it was opened.
   * @param {{ id: string, bars: number, openedAt?: number }} piece
   * @param {ContentsState} state
   */
  function noteOf(piece, state) {
    const stats = state.stats.get(piece.id);
    if (stats) return pieceNoteText(piece.bars, playedText(stats, state.now));
    return pieceNoteText(piece.bars, piece.openedAt === undefined ? undefined : whenText(piece.openedAt, state.now));
  }

  function paint() {
    if (!shown) return;
    const state = shown;
    const typed = find.value;
    const looking = typed.trim() !== '';
    const recent = state.recent.filter((piece) => found(piece, typed));
    const bundled = state.bundled.filter((piece) => found(piece, typed));
    if (state.recent.length === 0) editing = false;
    edit.hidden = state.recent.length === 0 || looking;
    edit.textContent = editing ? 'Done' : 'Edit';

    // Nothing found: one sentence, and the lists put away.
    const none = looking && recent.length === 0 && bundled.length === 0;
    el('contents-none').hidden = !none;
    el('contents-none').textContent = none ? noneFoundText(typed) : '';

    // Lately: the way back to what is being practised. Put away while a piece is looked for.
    const played = looking ? [] : lately([...state.recent, ...state.bundled], state.stats);
    el('contents-lately-section').hidden = played.length === 0;
    latelyList.replaceChildren(...played.map((piece) => line(piece, noteOf(piece, state), state, { remarks: false })));

    el('contents-yours-section').hidden = looking && recent.length === 0;
    recentList.replaceChildren(
      ...(recent.length > 0
        ? recent.map((entry) => line(entry, noteOf(entry, state), state, { removable: true }))
        : [make('li', 'pieces-empty', 'None yet. A piece added from a file is listed here.')]),
    );

    // The app's pieces, level by level; a level of which nothing is found is left out.
    el('contents-app-section').hidden = bundled.length === 0;
    /** @type {HTMLElement[]} */
    const parts = [];
    /** @type {HTMLElement[]} */
    const jumps = [];
    for (const level of state.levels) {
      const pieces = bundled.filter((piece) => piece.level === level.level);
      if (pieces.length === 0) continue;
      const part = make('section', 'grade');
      part.id = `contents-level-${level.level}`;
      const head = make('div', 'grade-head');
      const name = make('h3', 'grade-name');
      if (level.numeral) name.append(make('span', 'grade-numeral', level.numeral));
      name.append(make('span', '', level.name));
      head.append(name, make('p', 'grade-note', level.note));
      const list = make('ul', 'pieces');
      list.append(...pieces.map((piece) => line(piece, noteOf(piece, state), state)));
      part.append(head, list);
      parts.push(part);
      if (level.numeral) {
        const jump = make('button', 'grade-jump', level.numeral);
        jump.type = 'button';
        jump.dataset.level = String(level.level);
        jump.setAttribute('aria-label', `Level ${level.numeral}, ${level.name}`);
        jumps.push(jump);
      }
    }
    bundledLists.replaceChildren(...parts);
    levelRow.replaceChildren(...jumps);
    levelRow.hidden = jumps.length < 2;

    el('add-note').textContent = addNoteText(state.lasting);
    el('contents-message').textContent = state.message;
  }

  /** @param {Event} event */
  function touched(event) {
    const target = /** @type {Element} */ (event.target).closest('[data-piece], [data-remove]');
    if (!(target instanceof HTMLElement)) return;
    if (target.dataset.remove !== undefined) on.remove(target.dataset.remove);
    else if (target.dataset.piece !== undefined) on.open(target.dataset.piece);
  }
  latelyList.addEventListener('click', touched);
  recentList.addEventListener('click', touched);
  bundledLists.addEventListener('click', touched);

  // A numeral brings its level to the head of the page.
  levelRow.addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target).closest('[data-level]');
    if (!(target instanceof HTMLElement)) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(`contents-level-${target.dataset.level}`)?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  });

  edit.addEventListener('click', () => {
    editing = !editing;
    paint();
  });

  find.addEventListener('input', () => {
    editing = false;
    paint();
  });
  // Escape empties the field first; from an empty field it leads back to the score, as everywhere on this page.
  find.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || find.value === '') return;
    event.stopPropagation();
    find.value = '';
    paint();
  });

  field.addEventListener('change', () => {
    const file = field.files?.[0];
    // Emptied, so that the same file can be picked again after it was corrected.
    field.value = '';
    if (file) on.add(file);
  });

  return {
    /** @param {ContentsState} state */
    show(state) {
      shown = state;
      paint();
    },
    /** Leaves the editing of the list and the finding, as when the page is left. */
    rest() {
      editing = false;
      find.value = '';
    },
  };
}
