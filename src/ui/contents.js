/**
 * The Library (docs/UI.md §3): a list of names at the left, *Recently played*, *Your pieces*
 * and *The collection*, *Suomi* and *Slovensko*, and beside the list (under the name, in
 * portrait) the page of the one that is open: the last four weeks of practice, a dot for each
 * day, over the pieces played in the last thirty days, or over those of the day that is
 * chosen; the player's own pieces with the line that adds one; the pieces that come with the
 * app, whose six levels unfold under their name; and the songs of a country. *Find*, in the
 * corner, lists what is called so in place of them. A piece's name opens its score; where it
 * was played, the dots at the end of its line open its record under the line (record.js).
 *
 * The page opens as it was left. This module builds the lines from what it is told and reports
 * what was touched and what stands open. It keeps nothing beyond the visit and opens nothing:
 * `app.js` does, and tells it what to show.
 */

import { dotsOf, ofDay, recently, weeksOf } from '../progress/diary.js';
import { localDay } from '../progress/runs.js';
import { composerText } from '../storage/bundled.js';
import { found, ownCopy } from '../storage/library.js';
import { dotRow, recordOf, TURN, weekRows } from './record.js';
import { barsText, dayNameText, DOTS_TITLE, dotsLabelText, NONE_RECENTLY, noneFoundText, NOTHING_KEPT, NOTHING_PLAYED, progressKeptText, remarkSentence, YOUR_COPY } from './text.js';
import { writeWord } from './words.js';

/** @typedef {import('../storage/library.js').PieceEntry} PieceEntry */
/** @typedef {import('../storage/bundled.js').BundledPiece} BundledPiece */
/** @typedef {import('../storage/bundled.js').Level} Level */
/** @typedef {import('../storage/bundled.js').Country} Country */
/** @typedef {import('../progress/runs.js').PieceStats} PieceStats */
/** @typedef {import('../progress/runs.js').Day} Day */
/** @typedef {import('../progress/runs.js').RunRecord} RunRecord */

/**
 * @typedef {Object} ContentsState
 * @property {PieceEntry[]} recent           the player's pieces, in the order to list them
 * @property {readonly BundledPiece[]} bundled   those of the course alone among them: once played they are listed as played
 * @property {readonly Level[]} levels       in the order to list them
 * @property {readonly Country[]} countries  each has a name of the list, by its id
 * @property {ReadonlyMap<string, PieceStats>} stats   what was practised, by the piece's id
 * @property {ReadonlyMap<string, RunRecord>} last      the last run of every piece
 * @property {ReadonlyMap<string, RunRecord>} dropped   the runs dropped since the Library was opened, by their piece, which can still be kept
 * @property {Readonly<Record<string, number>>} putAway   the pieces put away from *Recently played*, each with the moment it was
 * @property {string | null} currentId       the piece on the page
 * @property {string[]} remarks              what the reader remarked on the piece on the page
 * @property {boolean} lasting               the browser keeps what is added
 * @property {string} message                what went wrong with the last file, or nothing
 * @property {Day[]} days                    the history, the newest day first
 * @property {boolean} kept                  the browser keeps what is noted
 * @property {number} now                    ms since 1970
 */

/** @typedef {import('../storage/folds-store.js').Shelf} Shelf   a name of the list at the left */
/** @typedef {import('../storage/folds-store.js').Folds} Folds */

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

/** Where the collection has a piece: its country, by its id, or its level, by its number; `course` is no part of it. @param {BundledPiece} piece */
const placeOf = (piece) => piece.list ?? String(piece.level);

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
 * @param {(id: string) => void} on.hide       a piece is to be put away from those played recently
 * @param {(id: string, bar: number) => void} on.bar   a bar to look at was chosen in a piece's record
 * @param {(id: string) => void} on.drop       the last run of a piece is to count no more
 * @param {(id: string) => void} on.keep       the run dropped just now is to be kept after all
 * @param {(open: Pick<Folds, 'shelf' | 'level'>) => void} on.fold   what stands open now
 * @param {Pick<Folds, 'shelf' | 'level'>} left   what stood open when the page was last in sight
 */
export function createContents(on, left) {
  const shelves = el('contents-shelves');
  const field = /** @type {HTMLInputElement} */ (el('piece-file'));
  const find = /** @type {HTMLInputElement} */ (el('contents-find'));
  const edits = { lately: el('contents-lately-edit'), yours: el('contents-edit') };
  const allPieces = el('contents-lately-all');
  writeWord(allPieces, '‹ All pieces');
  el('contents-dots-title').replaceChildren(...DOTS_TITLE.map((word) => make('span', '', word)));

  /** @type {ContentsState | null} */
  let shown = null;
  /** The name that is open; null: none; undefined, before the page was ever in sight: the one that holds the piece on the page. */
  let open = left.shelf;
  /** The level that is open under *The collection*, by its number; null: none; undefined, as above: that of the piece on the page. */
  let part = left.level;
  /** Whether the open page's lines end in the word that takes them off it. */
  let editing = false;
  /** The record open under a line: `<where the line is>:<the piece's id>`. One at a time. */
  /** @type {string | null} */
  let openRecord = null;
  /** The day whose pieces alone are listed under the weeks; null: all that were played recently. @type {number | null} */
  let chosenDay = null;

  /** Whether a piece has a record to open: it was played, if only in the run dropped just now. @param {string} id @param {ContentsState} state */
  const practised = (id, state) => state.stats.has(id) || state.dropped.has(id);

  /**
   * The record of a piece, if it is the one open under this line.
   * @param {string} key @param {string} id
   */
  function recordUnder(key, id) {
    if (!shown || key !== openRecord) return null;
    return practised(id, shown) ? recordOf({ piece: id, stats: shown.stats.get(id) ?? null, last: shown.last.get(id) ?? null, dropped: shown.dropped.get(id) ?? null, now: shown.now }) : null;
  }

  /**
   * A piece's line: its title and composer, and in the lists to choose from how long it is, which
   * open it, and where it was played the end of the line, which opens its record under it: its
   * row of dots and a small arrow.
   * While a list is edited the line is not a control; the word at its end is.
   * @param {{ id: string, title: string, composer: string, bars?: number }} piece
   * @param {ContentsState} state
   * @param {Object} how
   * @param {string} how.where              the list the line is in
   * @param {'Remove' | 'Hide'} [how.edit]  the word that takes the line off its list, while that is edited
   * @param {boolean} [how.long]            whether its bars are told
   * @param {boolean} [how.remarks]         whether the reader's remarks stand under the piece on the page
   * @param {boolean} [how.kept]            whether the library has the piece; one that it has no more cannot be opened
   * @param {boolean} [how.copy]            whether a copy of the player's own of one of the app's pieces is said to be one: where both stand in one list
   */
  function line(piece, state, { where, edit, long = false, remarks = false, kept = true, copy = false }) {
    const item = document.createElement('li');
    const current = piece.id === state.currentId;
    // A file of the player's own may name no composer; a copy of theirs of one of the app's pieces is said to be one.
    const by = [composerText(piece.composer), copy && ownCopy(piece, state.bundled) ? YOUR_COPY : ''].filter(Boolean).join(', ');
    const words = [make('span', 'piece-title', piece.title), ...(by ? [make('span', 'piece-composer', by)] : [])];
    if (long && piece.bars) words.push(make('span', 'piece-bars', `${by ? '· ' : ''}${barsText(piece.bars)}`));
    const leader = make('span', 'leader');
    leader.setAttribute('aria-hidden', 'true');
    const row = make('div', 'piece-line');
    if (edit) {
      const name = make('div', 'piece');
      name.append(...words);
      const off = make('button', 'label-link', edit);
      off.type = 'button';
      off.dataset[edit === 'Remove' ? 'remove' : 'hide'] = piece.id;
      off.setAttribute('aria-label', edit === 'Remove' ? `Remove ${piece.title}` : `Hide ${piece.title} from the pieces played recently`);
      row.append(name, leader, off);
      item.append(row);
    } else {
      const key = `${where}:${piece.id}`;
      const record = recordUnder(key, piece.id);
      const name = make(kept ? 'button' : 'div', 'piece');
      if (kept) {
        /** @type {HTMLButtonElement} */ (name).type = 'button';
        name.dataset.piece = piece.id;
        if (current) name.setAttribute('aria-current', 'true');
      }
      name.append(...words);
      row.append(name);
      if (practised(piece.id, state)) {
        const dots = dotsOf(state.days, piece.id, localDay(state.now));
        const end = make('button', 'record-toggle');
        end.type = 'button';
        end.dataset.record = key;
        end.setAttribute('aria-expanded', String(record !== null));
        end.setAttribute('aria-label', `${record ? 'Close' : 'Open'} the record of ${piece.title}: ${dotsLabelText(dots)}`);
        end.append(dotRow(dots));
        end.insertAdjacentHTML('beforeend', TURN);
        row.append(end);
      }
      item.append(row);
      if (record) item.append(record);
    }
    if (remarks && current && state.remarks.length > 0) {
      const list = make('ul', 'remarks');
      list.append(make('li', 'remarks-label', 'Remarks on the reading'), ...state.remarks.map((remark) => make('li', '', remarkSentence(remark))));
      item.append(list);
    }
    return item;
  }

  function paint() {
    if (!shown) return;
    const state = shown;
    const today = localDay(state.now);
    const typed = find.value;
    const looking = typed.trim() !== '';
    const all = [...state.recent, ...state.bundled];
    // The parts of the collection: the six levels.
    const parts = state.levels.filter((one) => one.level > 0).map((one) => ({ id: String(one.level), numeral: one.numeral, name: one.name, says: `Level ${one.numeral}, ${one.name}` }));

    // The pieces played recently. A piece whose last run was dropped keeps its place, so that the list does not change under the finger.
    const when = new Map([...state.stats, ...[...state.dropped].map(([id, run]) => /** @type {const} */ ([id, { last: Math.max(run.at, state.stats.get(id)?.last ?? 0) }]))]);
    const played = recently(all, when, state.putAway, today, localDay);
    const everPlayed = when.size > 0;

    // Before the page was ever in sight it opens at the name that holds the piece on the page, and at its level.
    if (open === undefined || part === undefined) {
      const ofApp = state.bundled.find((piece) => piece.id === state.currentId);
      const partOf = parts.find((one) => ofApp && one.id === placeOf(ofApp))?.id;
      const country = state.countries.find((one) => one.id === ofApp?.list)?.id;
      /** @type {Shelf | null} */
      const holder = played.some((piece) => piece.id === state.currentId) ? 'lately' : state.recent.some((piece) => piece.id === state.currentId) ? 'yours' : partOf !== undefined ? 'app' : (country ?? null);
      if (open === undefined) open = holder ?? (played.length > 0 ? 'lately' : 'app');
      if (part === undefined) part = partOf ?? parts[0]?.id ?? null;
      on.fold({ shelf: open, level: part });
    }
    if (!everPlayed && open === 'lately') open = 'app';
    const turned = looking ? null : open;
    if (turned !== 'lately' && turned !== 'yours') editing = false;

    // The names: the open one underlined, its page shown.
    for (const head of /** @type {NodeListOf<HTMLElement>} */ (shelves.querySelectorAll('[data-shelf]'))) {
      const is = head.dataset.shelf === turned;
      head.setAttribute('aria-expanded', String(is));
      head.closest('.shelf')?.classList.toggle('open', is);
      el(head.getAttribute('aria-controls') ?? '').hidden = !is;
    }
    el('contents-lately-section').hidden = !everPlayed;

    // Find: what is called so, the app's pieces under their levels and countries and then the player's own, in place of the pages.
    /** By what its line says and by what its file has. @param {{ title: string, composer: string }} piece */
    const called = ({ title, composer }) => found({ title, composer: `${composerText(composer)} ${composer}` }, typed);
    const ownFound = looking ? state.recent.filter(called) : [];
    const appFound = looking ? state.bundled.filter(called) : [];
    /** @type {HTMLElement[]} */
    const hits = [];
    for (const one of [...state.levels.map(({ level, numeral, name }) => ({ id: String(level), numeral, name })), ...state.countries.map(({ id, name }) => ({ id, numeral: '', name }))]) {
      const pieces = appFound.filter((piece) => placeOf(piece) === one.id);
      if (pieces.length === 0) continue;
      const list = make('ul', 'pieces');
      list.append(...pieces.map((piece) => line(piece, state, { where: 'found', long: true, remarks: true })));
      hits.push(make('h3', 'label found-head', one.numeral ? `${one.numeral} · ${one.name}` : one.name), list);
    }
    if (ownFound.length > 0) {
      const list = make('ul', 'pieces');
      list.append(...ownFound.map((piece) => line(piece, state, { where: 'found', long: true, remarks: true })));
      hits.push(make('h3', 'label found-head', 'Your pieces'), list);
    }
    el('contents-found-section').hidden = !looking;
    el('contents-found').replaceChildren(...hits);
    el('contents-none').hidden = !looking || hits.length > 0;
    el('contents-none').textContent = looking && hits.length === 0 ? noneFoundText(typed) : '';

    // Recently played: the weeks, and under them the pieces, beneath the title of their dots; those of the day that is chosen under its name. Edited, the lines end in *Hide*.
    const weeks = weeksOf(state.days, today);
    if (chosenDay !== null && !weeks.some((week) => week.days.some((one) => one.day === chosenDay && !one.ahead))) chosenDay = null;
    const day = chosenDay;
    /** @type {HTMLElement[]} */
    let lines;
    if (day === null) {
      const hiding = editing && turned === 'lately';
      lines = played.map((piece) => line(piece, state, { where: 'lately', copy: true, ...(hiding ? { edit: /** @type {const} */ ('Hide') } : {}) }));
      edits.lately.textContent = hiding ? 'Done' : 'Edit';
      el('contents-dots-title').classList.toggle('away', hiding);
    } else {
      // A run dropped just now keeps its piece in the day's list too.
      const ofIt = [
        ...(state.days.find((one) => one.day === day)?.pieces ?? []).map((one) => ({ id: one.piece, title: one.title })),
        ...[...state.dropped].filter(([, run]) => localDay(run.at) === day).map(([id, run]) => ({ id, title: run.title })),
      ];
      const { listed, others } = ofDay(played, ofIt);
      lines = [
        ...listed.map((piece) => line(piece, state, { where: 'lately', copy: true })),
        ...others.map((id) => {
          const piece = all.find((kept) => kept.id === id);
          return line(piece ?? { id, title: ofIt.find((one) => one.id === id)?.title ?? '', composer: '' }, state, { where: 'lately', kept: piece !== undefined, copy: true });
        }),
      ];
      el('contents-dots-title').classList.remove('away');
    }
    el('contents-weeks').replaceChildren(...weekRows(weeks, today, day));
    el('contents-day-name').hidden = day === null;
    el('contents-day-name').textContent = day === null ? '' : dayNameText(day, today);
    el('contents-dots-title').hidden = lines.length === 0;
    el('contents-lately-head').hidden = day === null && lines.length === 0;
    el('contents-lately').replaceChildren(...lines);
    el('contents-lately-none').hidden = lines.length > 0;
    el('contents-lately-none').textContent = lines.length > 0 ? '' : day === null ? NONE_RECENTLY : NOTHING_PLAYED;
    edits.lately.hidden = day !== null || played.length === 0;
    allPieces.hidden = day === null;
    el('contents-kept').textContent = progressKeptText(state.kept);
    el('contents-kept').hidden = state.kept;

    // Your pieces, the one opened last first. Edited, its lines end in *Remove*.
    const removing = editing && turned === 'yours';
    el('contents-recent').replaceChildren(...state.recent.map((piece) => line(piece, state, { where: 'yours', long: true, remarks: true, ...(removing ? { edit: /** @type {const} */ ('Remove') } : {}) })));
    edits.yours.hidden = state.recent.length === 0;
    edits.yours.textContent = removing ? 'Done' : 'Edit';
    // Said only where a piece would be lost: what can be added is said in the manual, and by a file that is refused.
    el('add-note').textContent = state.lasting ? '' : NOTHING_KEPT;
    el('contents-message').textContent = state.message;

    // The songs of a country, under its name.
    for (const country of state.countries) {
      el(`contents-${country.id}`).replaceChildren(...state.bundled.filter((piece) => piece.list === country.id).map((piece) => line(piece, state, { where: country.id, long: true, remarks: true })));
    }

    // The collection: its levels under its name, and the pieces of the one that is open. The app's own studies are found by *Find* only, the pieces of the course alone not at all.
    // The list of a level is written anew and scrolls by itself: it stays where it was.
    const scrolled = shelves.querySelector('.grade.open > .pieces');
    const [scrolledId, scrolledTo] = [scrolled?.id, scrolled?.scrollTop ?? 0];
    el('contents-bundled').replaceChildren(
      ...parts.map((one) => {
        const is = turned === 'app' && one.id === part;
        const item = make('li', is ? 'grade open' : 'grade');
        item.id = `contents-level-${one.id}`;
        const name = make('button', 'grade-open');
        name.type = 'button';
        name.dataset.level = one.id;
        name.setAttribute('aria-expanded', String(is));
        name.setAttribute('aria-controls', `contents-level-${one.id}-page`);
        name.setAttribute('aria-label', one.says);
        name.append(make('span', 'grade-numeral', one.numeral), make('span', 'grade-name', one.name));
        const list = make('ul', 'pieces shelf-page');
        list.id = `contents-level-${one.id}-page`;
        list.hidden = !is;
        list.append(...state.bundled.filter((piece) => placeOf(piece) === one.id).map((piece) => line(piece, state, { where: 'app', long: true, remarks: true })));
        item.append(name, list);
        return item;
      }),
    );
    if (scrolledId) el(scrolledId).scrollTop = scrolledTo;
  }

  // What was touched on the page: a name of the list, a level, a piece's name, a record, a bar in it, a day (once more: all days again).
  el('contents').addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target).closest('[data-piece], [data-remove], [data-hide], [data-record], [data-bar], [data-drop], [data-keep], [data-shelf], [data-level], [data-day]');
    if (!(target instanceof HTMLElement)) return;
    const { remove, hide, piece, record, bar, of, drop, keep, shelf, level: chosen, day } = target.dataset;
    if (remove !== undefined) on.remove(remove);
    else if (hide !== undefined) on.hide(hide);
    else if (drop !== undefined) on.drop(drop);
    else if (keep !== undefined) on.keep(keep);
    else if (piece !== undefined) on.open(piece);
    else if (bar !== undefined && of !== undefined) on.bar(of, Number(bar));
    else {
      if (record !== undefined) openRecord = openRecord === record ? null : record;
      else {
        openRecord = null;
        // A name opens its page and folds it at the second touch; from what was found it leads back to the list.
        if (shelf !== undefined) {
          open = shelf === open && find.value.trim() === '' ? null : /** @type {Shelf} */ (shelf);
          editing = false;
          find.value = '';
        } else if (chosen !== undefined) part = chosen === part ? null : chosen;
        else if (day !== undefined) {
          chosenDay = Number(day) === chosenDay ? null : Number(day);
          editing = false;
        }
        if (day === undefined) on.fold({ shelf: open ?? null, level: part ?? null });
      }
      paint();
    }
  });

  for (const edit of Object.values(edits)) {
    edit.addEventListener('click', () => {
      editing = !editing;
      openRecord = null;
      paint();
    });
  }

  allPieces.addEventListener('click', () => {
    chosenDay = null;
    openRecord = null;
    paint();
  });

  find.addEventListener('input', () => {
    editing = false;
    openRecord = null;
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
    /** As the page comes in sight, its lists written: each at its top, and further down only where the piece on the page stands in the open one out of sight. */
    place() {
      for (const page of shelves.querySelectorAll('.shelf.open > .shelf-page, .grade.open > .shelf-page')) {
        page.scrollTop = 0;
        page.querySelector('.piece[aria-current]')?.scrollIntoView({ block: 'nearest' });
      }
    },
    /** As when the page is left: nothing edited, nothing looked for. What stands open stays so, the record under a line and the day chosen too. */
    rest() {
      editing = false;
      find.value = '';
    },
  };
}
