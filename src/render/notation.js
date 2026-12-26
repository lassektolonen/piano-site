/**
 * Draws the score into the page. The rest of the app talks to notation through this module
 * only, so the renderer behind it can be replaced (decision D1). The renderer is Verovio, in
 * a worker of its own (`verovio-worker.js`); this module starts it, tells it the size of the
 * box, and puts the pages it draws into the page.
 *
 * Nothing here waits: a call returns at once, and `onShown` is called when the page that
 * was asked for is on screen. Until then what was there stays.
 *
 * A page can be shown larger or smaller for the time being (`scale`); what the fingers mean is
 * read elsewhere (src/ui/touch.js).
 *
 * The marks of practice (docs/UI.md §4) are put on the page here, since only this module
 * knows how a note is drawn: the notes played recede, a wash lies behind the notes to play
 * now or a caret stands over them, they can be named, and a wrong key stands beside the right
 * one (`mark`; drawn by src/render/marks.js). A note is named by the id the score model has for it (`renderRef`),
 * which is the id of its element. The marks are kept, and put on every page as it is drawn.
 */

import { createBook } from './book.js';
import { boxKey, largerFor, sameBox, staffSpaceFor } from './box.js';
import { stackFingers } from './fingers.js';
import { drawCaret, drawLoop, drawNames, drawStepMark, drawTempo, drawWrong, layWash, placeWrong } from './marks.js';

/** @typedef {import('./box.js').Box} Box */

/**
 * @typedef {Object} PageInfo
 * @property {number} page          the page shown, counted from 0
 * @property {number} pages
 * @property {number} firstBar      bar numbers as printed
 * @property {number} lastBar
 * @property {number} totalBars
 * @property {number | null} firstBarIndex   the page's first bar, counted from 0 along the file; null if the renderer did not say
 * @property {number} staffSpacePx  size of a staff space on screen
 * @property {boolean} larger       a short piece, drawn larger than the size chosen
 * @property {number} systems       systems on the page shown
 * @property {boolean} ahead        the page was drawn before it was asked for
 */

/** A box that is still changing (a window being dragged, full page sliding in) is laid out once it rests. */
const REST_MS = 80;

/**
 * A page that is turned (by a finger, the arrows, a key, the wheel, the playing) comes softly:
 * the page that leaves drifts a little towards the side it leaves by and fades, the page that
 * comes drifts in from the other side and settles. This long in all, ms.
 */
const SOFT_TURN_MS = 280;

/**
 * The box became higher or lower and nothing else (the keyboard strip put away or shown): each
 * line of music goes from where it stood to its new place in this time, ms.
 */
const GLIDE_MS = 280;
/** A line that would go further than this share of the box does not: the page it is on has changed, and it fades. */
const GLIDE_SHARE = 1 / 3;

/** Whether the reader asked the system for less motion. */
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * @typedef {Object} Marks   what practice shows on the page
 * @property {readonly string[]} now        the notes to play now, by id
 * @property {ReadonlySet<string>} played   the notes that lie behind the playing
 * @property {readonly string[]} [kept]      of those, the notes whose keys are still down, going by the score: they keep their ink until they are let go
 * @property {ReadonlySet<string>} [struck]  of the notes to play now, those that recede already: their keys are held, and the music waits for the rest of the chord
 * @property {boolean} [system]             the position mark is as high as the whole system (both hands are played); without it, as the staves its notes stand on
 * @property {'wash' | 'caret'} [position]  how the place of the notes to play now is marked: a wash behind them (the default), or a caret over them
 * @property {readonly import('./marks.js').NoteName[]} [names]   the notes to play now that are named on the page
 * @property {readonly import('./marks.js').WrongNote[]} [wrong]  the wrong keys that are shown; another array whenever they change
 * @property {readonly { above: string, kind: 'missed' | 'paused' | 'early' | 'late' }[]} [steps]  after a run in Play: what the review found at its steps, each above the note named; another array whenever they change
 * @property {{ bars: readonly string[], label: string } | null} [loop]   the bars that are looped, each by a note that stands in it, in their order, and the words at the bracket's beginning; another value whenever it changes
 * @property {readonly { above: string, label: string }[]} [tempos]   after a run in Play: its tempo where it changed, each over the bar of the note named; another array whenever they change
 */

/**
 * @param {HTMLElement} container   the element the page is drawn into; its box sets the size
 * @param {Object} on
 * @param {(info: PageInfo) => void} on.shown       a page has been put on screen
 * @param {(message: string) => void} on.failed     the renderer cannot draw; nothing more will come
 */
export function createNotation(container, on) {
  /** @type {Worker | null} */
  let worker = null;
  /** @type {string | null} */
  let xml = null;
  let opened = false;
  /** Whether the piece handed over last is the one that was open, written anew: its place stays. */
  let keepPlace = false;
  /** @type {ReadonlySet<string>} the notes whose finger in the file was worked out for them */
  let suggested = new Set();
  /** @type {Box | null} */
  let box = null;
  /** @type {Box | null} the box the worker was last told */
  let told = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let resting = null;
  /** What is on screen: layout and page, so the same page is not shown twice. */
  let painted = '';
  /** The pages that are in the document: the one shown and its neighbours, hidden. By page, from 1. */
  /** @type {Map<number, HTMLElement>} */
  const leaves = new Map();
  /** The layout the leaves were drawn for, its box, and the height and staff space it came to (a short piece is drawn larger). */
  let leavesOf = '';
  /** @type {Box | null} */
  let leavesBox = null;
  let leavesFor = { height: 0, staffSpace: 0 };
  let lastTurnMs = 0;
  let lastTurnToPaintMs = 0;
  /** @type {number[]} what putting each page's SVG into the document took, in ms */
  let built = [];
  /** The lines on their way to their new places, and what of the page before fades meanwhile. */
  /** @type {{ moves: Animation[], before: HTMLElement } | null} */
  let gliding = null;
  /** Whether the page is shown at another size than it was drawn at. */
  let moved = false;
  /** The page asked for by a turn that may come softly, until it is shown; 0: none. */
  let softTo = 0;
  /** @type {ReturnType<typeof setTimeout> | null} ends a soft turn, or the lines' way to their places */
  let softTimer = null;
  /** @type {Marks} */
  let marks = { now: [], played: new Set() };
  /** The notes played whose keys are still down (`marks.kept`): not receded yet. @type {ReadonlySet<string>} */
  let keptDown = new Set();
  /** The notes of every leaf in the document, by id. */
  /** @type {WeakMap<HTMLElement, Map<string, Element>>} */
  const notesOf = new WeakMap();
  /** @type {Element[]} what marks the notes to play now: the wash or the caret, and the names */
  let nowDrawn = [];
  /** @type {Element[]} the wrong keys, as drawn */
  let wrongDrawn = [];
  /** The marks over the steps as drawn, by the mark they were drawn for. */
  /** @type {Map<object, Element>} */
  let stepsDrawn = new Map();
  /** @type {Element[]} the bracket over the bars that are looped, as drawn */
  let loopDrawn = [];
  /** @type {Element[]} the tempos of a run where they changed, as drawn */
  let temposDrawn = [];

  /** @param {string} id @returns {Element | null} the note's element, if its page is in the document */
  function noteIn(id) {
    for (const leaf of leaves.values()) {
      const note = notesOf.get(leaf)?.get(id);
      if (note) return note;
    }
    return null;
  }

  /**
   * A note recedes, or is as printed again. A chord's stem recedes with its last note.
   * @param {Element} note @param {boolean} played
   */
  function recede(note, played) {
    note.classList.toggle('played', played);
    const chord = note.parentElement;
    if (chord?.classList.contains('chord')) chord.classList.toggle('played', played && [...chord.children].every((child) => !child.classList.contains('note') || child.classList.contains('played')));
  }

  /** Whether a note has receded, as the marks have it. @param {string} id */
  const receded = (id) => (marks.played.has(id) && !keptDown.has(id)) || (marks.struck?.has(id) ?? false);

  /** Every note of a leaf as the marks have it. @param {HTMLElement} leaf */
  function dress(leaf) {
    for (const [id, note] of notesOf.get(leaf) ?? []) {
      const played = receded(id);
      if (played !== note.classList.contains('played')) recede(note, played);
    }
  }

  /**
   * Marks the notes to play now: the wash behind them or the caret over them, and their
   * names where they are asked for (src/render/marks.js). Nothing is drawn while the notes'
   * page is not in the document; `stock` comes back here when it is.
   */
  function layNow() {
    for (const element of nowDrawn) element.remove();
    const notes = marks.now.map(noteIn).filter((note) => note !== null);
    const named = (marks.names ?? []).flatMap((name) => {
      const note = noteIn(name.ref);
      return note ? [{ note, name }] : [];
    });
    nowDrawn = [marks.position === 'caret' ? drawCaret(notes, marks.system ?? false) : layWash(notes, marks.system ?? false), drawNames(named)].filter((element) => element !== null);
  }

  /**
   * Draws the wrong keys beside the notes they were struck for, each on the staff where it is
   * read best (`placeWrong`): those of one step that stand on one staff together. A wrong key whose note is not on a page in the document is not
   * drawn; `stock` comes back here when its page is.
   */
  function layWrong() {
    for (const element of wrongDrawn) element.remove();
    wrongDrawn = [];
    /** @type {Map<number, Map<Element, { note: Element, mark: import('./marks.js').WrongNote, y: number, octaves: number }[]>>} */
    const groups = new Map();
    for (const mark of marks.wrong ?? []) {
      const note = noteIn(mark.beside);
      const written = note && placeWrong(note, mark);
      if (!written) continue;
      const { staff, y, octaves } = written;
      const ofStep = groups.get(mark.step) ?? new Map();
      groups.set(mark.step, ofStep);
      ofStep.set(staff, [...(ofStep.get(staff) ?? []), { note, mark, y, octaves }]);
    }
    for (const ofStep of groups.values()) {
      for (const [staff, wrong] of ofStep) {
        const waited = /** @type {{ mark: import('./marks.js').WrongNote }} */ (wrong[0]).mark.waited.map(noteIn).filter((note) => note !== null);
        const drawn = drawWrong(staff, wrong, waited);
        if (drawn) wrongDrawn.push(drawn);
      }
    }
  }

  /**
   * Draws the marks over their steps. A mark that stands already is left alone. A mark whose
   * note is not on a page in the document is not drawn; `stock` comes back here when its page
   * is.
   */
  function laySteps() {
    /** @type {Map<object, Element>} */
    const kept = new Map();
    for (const mark of marks.steps ?? []) {
      const standing = stepsDrawn.get(mark);
      if (standing?.isConnected) {
        kept.set(mark, standing);
        continue;
      }
      const note = noteIn(mark.above);
      const drawn = note && drawStepMark(note, mark.kind, marks.system ?? false);
      if (drawn) kept.set(mark, drawn);
    }
    for (const [mark, element] of stepsDrawn) if (kept.get(mark) !== element) element.remove();
    stepsDrawn = kept;
  }

  /**
   * Draws the bracket over the bars that are looped, on every page in the document that has
   * some of them; `stock` comes back here when a page comes.
   */
  function layLoop() {
    for (const element of loopDrawn) element.remove();
    loopDrawn = [];
    const loop = marks.loop;
    if (!loop || loop.bars.length === 0) return;
    for (const leaf of leaves.values()) {
      const notes = notesOf.get(leaf);
      const here = loop.bars.flatMap((id) => notes?.get(id) ?? []);
      if (here.length === 0) continue;
      loopDrawn.push(...drawLoop(here, { begins: notes?.has(/** @type {string} */ (loop.bars[0])) ?? false, ends: notes?.has(/** @type {string} */ (loop.bars.at(-1))) ?? false, label: loop.label }));
    }
  }

  /** Writes the tempo of a run where it changed. */
  function layTempos() {
    for (const element of temposDrawn) element.remove();
    temposDrawn = [];
    for (const { above, label } of marks.tempos ?? []) {
      const note = noteIn(above);
      const drawn = note && drawTempo(note, label);
      if (drawn) temposDrawn.push(drawn);
    }
  }

  /** @param {string} message */
  function fail(message) {
    worker?.terminate();
    worker = null;
    delete container.dataset.fitting;
    on.failed(message);
  }

  const book = createBook((request) => worker?.postMessage(request));
  container.style.setProperty('--soft-turn-ms', `${SOFT_TURN_MS}ms`);

  /** @param {Box} of @param {number} page */
  const keyOf = (of, page) => `${boxKey(of)}/${page}`;

  /**
   * Brings the document up to what the book has: the page that is wanted is shown, the pages
   * next to it are in the document already, hidden, so that a turn has nothing to build
   * (docs/decisions/D1-renderer.md, condition 1). While the wanted page is not drawn, what is
   * on screen stays, also across a new layout.
   */
  function stock() {
    const failure = book.failure();
    if (failure !== null) return fail(failure);
    if (!told) return;
    const want = book.wanted();
    if (book.drawn(want) === null) return;

    /** @type {ReturnType<typeof linesOf> | null} the page before this layout, where its lines go to their new places */
    let before = null;
    const laidFor = book.laidFor() ?? told;
    if (leavesOf !== boxKey(told)) {
      settle();
      before = onlyHeight(told) && leavesFor.staffSpace === laidFor.staffSpace && !moved && !still() ? linesOf([...leaves.values()].find((leaf) => leaf.classList.contains('shown'))) : null;
      container.replaceChildren();
      leaves.clear();
      leavesOf = boxKey(told);
      leavesBox = told;
      leavesFor = laidFor;
      delete container.dataset.fitting;
      built = [];
      moved = false;
      delete container.dataset.sizing;
    }
    let changed = false;
    for (const page of [want, want + 1, want - 1]) {
      const svg = book.drawn(page);
      if (svg === null || leaves.has(page)) continue;
      const since = performance.now();
      const leaf = document.createElement('div');
      leaf.className = 'leaf';
      leaf.dataset.page = String(page);
      if (laidFor.height !== told.height) leaf.style.height = `${laidFor.height}px`;
      // The finger numbers of a chord in one column, also where a second sets a head aside.
      leaf.innerHTML = stackFingers(svg);
      // A finger's number that was worked out for its note is told apart from the file's own.
      for (const fing of leaf.querySelectorAll('g.fing[data-startid]')) fing.classList.toggle('suggested', suggested.has((fing.getAttribute('data-startid') ?? '').replace(/^#/, '')));
      container.append(leaf);
      leaves.set(page, leaf);
      built.push(performance.now() - since);
      // The page takes the marks of practice as it comes: what was played has receded on it.
      notesOf.set(leaf, new Map([...leaf.querySelectorAll('g.note')].map((note) => [note.id, note])));
      dress(leaf);
      changed = true;
    }
    for (const [page, leaf] of leaves) {
      if (Math.abs(page - want) <= 1) continue;
      leaf.remove();
      leaves.delete(page);
      changed = true;
    }
    // The notes to play now, and the wrong keys, may stand on a page that has just come, or gone.
    if (changed) {
      layNow();
      layWrong();
      laySteps();
      layLoop();
      layTempos();
    }

    if (painted === keyOf(told, want)) return;
    const since = performance.now();
    const from = [...leaves].find(([, leaf]) => leaf.classList.contains('shown'))?.[0] ?? null;
    for (const [page, leaf] of leaves) leaf.classList.toggle('shown', page === want);
    settle();
    // The same music, another page: it comes softly.
    if (softTo === want && from !== null && from !== want && painted.startsWith(`${boxKey(told)}/`)) comeSoftly(from, want);
    softTo = 0;
    lastTurnMs = performance.now() - since;
    // What the browser then does to show it (style, layout, paint) ends with the next frame.
    requestAnimationFrame(() => setTimeout(() => void (lastTurnToPaintMs = performance.now() - since), 0));
    painted = keyOf(told, want);
    const shown = book.shown();
    if (!shown) return;
    on.shown({
      page: shown.page - 1,
      pages: shown.pages,
      firstBar: shown.firstBar,
      lastBar: shown.lastBar,
      totalBars: shown.totalBars,
      firstBarIndex: shown.start,
      staffSpacePx: laidFor.staffSpace,
      larger: laidFor.staffSpace > told.staffSpace,
      systems: leaves.get(want)?.querySelectorAll('g.system').length ?? 0,
      ahead: shown.ahead,
    });
    // Last, since the marks are measured off a page whose lines stand still.
    const now = leaves.get(want);
    if (before && now) glide(before, now);
  }

  /** Whether a box differs from the one the pages in the document were drawn for in its height only. @param {Box} other */
  const onlyHeight = (other) => leavesBox !== null && leavesBox.width === other.width && leavesBox.staffSpace === other.staffSpace && leavesBox.height !== other.height;

  /**
   * The page on screen stays at its size and in its place while the music is laid out for a
   * box that is only higher or lower; fitted to that box it would jump twice. The container
   * says so meanwhile (`data-fitting`), and the stylesheet keeps the keyboard strip back.
   */
  function hold() {
    const holds = box !== null && leaves.size > 0 && onlyHeight(box);
    for (const leaf of leaves.values()) leaf.style.height = holds ? `${leavesFor.height}px` : '';
    if (holds) container.dataset.fitting = '';
    else delete container.dataset.fitting;
  }

  /** The lines of a page by the first note of each, with where they stand. @param {HTMLElement | undefined} leaf */
  function linesOf(leaf) {
    if (!leaf) return null;
    /** @type {Map<string, { line: SVGGElement, top: number }>} */
    const lines = new Map();
    for (const line of /** @type {NodeListOf<SVGGElement>} */ (leaf.querySelectorAll('g.system'))) {
      lines.set(line.querySelector('g.note')?.id ?? line.id, { line, top: topOf(line) });
    }
    return { leaf, lines };
  }

  /** Where a line of music stands: its uppermost staff line, px. @param {SVGGElement} line */
  const topOf = (line) => (line.querySelector('g.staff > path') ?? line).getBoundingClientRect().top;
  /** @param {Element} part */
  const middleOf = (part) => {
    const { top, bottom } = part.getBoundingClientRect();
    return (top + bottom) / 2;
  };

  /**
   * The music laid out anew for a higher or lower box: a line that both pages have goes from
   * where it stood to its place, one that only the new page has comes, and one that only the
   * page before had fades. A mark goes with the line it stands at.
   * @param {NonNullable<ReturnType<typeof linesOf>>} was
   * @param {HTMLElement} leaf
   */
  function glide(was, leaf) {
    const far = (leavesBox?.height ?? 0) * GLIDE_SHARE;
    /** @type {Set<Element>} the lines of the page before that the new one has too */
    const stay = new Set();
    const ways = [...(linesOf(leaf)?.lines ?? [])].map(([name, { line, top }]) => {
      const old = was.lines.get(name);
      const by = old ? old.top - top : Infinity;
      if (!old || Math.abs(by) > far) return { line, middle: middleOf(line), frames: [{ opacity: 0 }, { opacity: 1 }], easing: 'ease-in' };
      stay.add(old.line);
      // The way in the units of the drawing.
      const from = Math.abs(by) < 0.5 ? 0 : by / (line.getScreenCTM()?.d || 1);
      return { line, middle: middleOf(line), frames: [{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], easing: 'cubic-bezier(0.3, 0, 0.2, 1)' };
    });
    if (ways.length === 0) return;
    // Everything is measured before anything moves.
    const parts = [...leaf.querySelectorAll('g.page-margin > *')].map((part) => {
      const middle = middleOf(part);
      const way = ways.find(({ line }) => line === part) ?? ways.reduce((a, b) => (Math.abs(b.middle - middle) < Math.abs(a.middle - middle) ? b : a));
      return { part, way };
    });
    const moves = parts.map(({ part, way }) => part.animate(way.frames, { duration: GLIDE_MS, easing: way.easing }));
    // Of the page before only the lines that are nowhere on the new one are still seen, and fade.
    for (const part of was.leaf.querySelectorAll('g.page-margin > *')) if (!part.matches('g.system') || stay.has(part)) /** @type {SVGElement} */ (part).style.visibility = 'hidden';
    was.leaf.classList.remove('shown');
    was.leaf.classList.add('before');
    container.append(was.leaf);
    moves.push(was.leaf.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GLIDE_MS / 2, fill: 'forwards' }));
    gliding = { moves, before: was.leaf };
    container.dataset.gliding = '';
    softTimer = setTimeout(settle, GLIDE_MS + 40);
  }

  /** A soft turn is over, or the lines are in their places; or it is cut short by what comes next: the pages are as they stand. */
  function settle() {
    if (softTimer === null) return;
    clearTimeout(softTimer);
    softTimer = null;
    if (gliding) {
      for (const move of gliding.moves) move.cancel();
      gliding.before.remove();
      gliding = null;
      delete container.dataset.gliding;
    }
    delete container.dataset.turn;
    for (const leaf of container.querySelectorAll('.leaf.leaving, .leaf.arriving')) leaf.classList.remove('leaving', 'arriving');
  }

  /** @param {number} from @param {number} to   pages, both in the same layout */
  function comeSoftly(from, to) {
    if (still()) return;
    container.dataset.turn = to > from ? 'next' : 'previous';
    // A page further away than the next is out of the document already: then only the new one comes.
    leaves.get(from)?.classList.add('leaving');
    leaves.get(to)?.classList.add('arriving');
    softTimer = setTimeout(settle, SOFT_TURN_MS + 40);
  }

  /** The page back at its size. */
  function atRest() {
    if (!moved) return;
    moved = false;
    delete container.dataset.sizing;
    for (const leaf of leaves.values()) leaf.style.transform = '';
  }

  function start() {
    try {
      worker = new Worker(new URL('./verovio-worker.js', import.meta.url), { type: 'module' });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
    worker.addEventListener('message', (event) => {
      if (book.receive(event.data) !== null) stock();
    });
    // A worker that cannot be loaded at all: a browser without module workers, a file missing.
    worker.addEventListener('error', (event) => fail(event.message || 'the notation worker could not be started'));
  }

  /** Tells the worker the piece or the new box, whichever it has not heard of. */
  function tell() {
    resting = null;
    if (!worker || xml === null || !box) return;
    if (told && sameBox(told, box) && opened) {
      box = told;
      return;
    }
    told = box;
    if (opened) book.layout(box);
    else book.open(xml, box, keepPlace);
    opened = true;
  }

  start();

  return {
    /**
     * The piece to show, as MusicXML. Its first page is drawn as soon as the box is known.
     * Called again, it puts another piece in the place of the one shown; or, with `how.same`,
     * the same piece written anew (its notes are the same, with the same ids): the place in
     * it and the marks of practice stay.
     * @param {string} text
     * @param {Object} [how]
     * @param {ReadonlySet<string>} [how.suggested]   the notes whose finger in the file was worked out for them, by id: their numbers are drawn apart from the file's own
     * @param {boolean} [how.same]   the piece that is open, written anew
     */
    open(text, how = {}) {
      xml = text;
      suggested = how.suggested ?? new Set();
      opened = false;
      keepPlace = how.same ?? false;
      leavesOf = '';
      painted = '';
      if (!keepPlace) {
        // The pages of the piece before are not this piece's: the box is empty until the first
        // page of the new one is drawn. The marks were the other piece's.
        settle();
        container.replaceChildren();
        leaves.clear();
        leavesBox = null;
        delete container.dataset.fitting;
        built = [];
        moved = false;
        delete container.dataset.sizing;
        marks = { now: [], played: new Set() };
        keptDown = new Set();
        nowDrawn = [];
        wrongDrawn = [];
      }
      // The same piece written anew: its pages stay on screen until the new page is drawn (`stock`).
      // A renderer that gave up on the piece before is started again for this one.
      if (!worker) start();
      tell();
    },

    /**
     * Fits the music to the container as it is now. Called whenever its size may have changed.
     * @param {Object} room
     * @param {number} room.percent   the size of the notation the player chose (src/render/box.js)
     * @param {number} [room.keyboard]   px, the height the keyboard strip leaves to the music, there or not: a piece that does not fill its one page is drawn larger, as far as it has the room there (`largerFor`). Without it no piece is
     * @param {boolean} [room.now]   the box is as it is to be: the music is laid out at once, and not when the box has rested
     * @returns {boolean} whether the box is another than before, so that the music is laid out anew
     */
    fit({ percent, keyboard, now = false }) {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) return false;
      const next = { width, height, staffSpace: staffSpaceFor({ width, height, percent }), ...(keyboard === undefined ? {} : { larger: largerFor({ width, height: keyboard, percent }) }) };
      if (box && sameBox(box, next)) return false;
      box = next;
      hold();
      if (resting !== null) clearTimeout(resting);
      if (told && !now) resting = setTimeout(tell, REST_MS);
      else tell();
      return true;
    },

    /** @param {number} page   counted from 0; held to the pages there are */
    turnTo(page) {
      atRest();
      book.turnTo(page + 1);
      softTo = book.wanted();
      stock();
    },

    /**
     * Shows the page at `factor` times its size for the time being, from its upper left
     * corner, where a page begins. 1 puts it back. The next layout that is drawn replaces it.
     * While it is so shown the container says so (`data-sizing`), and the stylesheet keeps the
     * music to its box: a page shown larger does not run under what lies below the box.
     * @param {number} factor
     */
    scale(factor) {
      atRest();
      const leaf = leaves.get(book.wanted());
      if (!leaf || factor === 1) return;
      leaf.style.transform = `scale(${factor})`;
      container.dataset.sizing = '';
      moved = true;
    },

    /**
     * The page that holds a bar is shown, now and after every new layout: this is how the
     * playing turns the page.
     * @param {number} bar   counted from 0 along the file
     */
    showBar(bar) {
      const to = book.pageOfBar(bar);
      if (to !== null && to !== book.wanted()) {
        atRest();
        softTo = to;
      }
      book.goToBar(bar);
      stock();
    },

    /**
     * The marks of practice: the notes to play now get the wash behind them, the notes played
     * recede. Kept until told otherwise, and put on every page as it is drawn.
     * @param {Marks} next
     * @param {readonly string[]} [added]   the notes that joined `played` since the marks were
     *   last told, when nothing else changed about them: only these are touched
     */
    mark(next, added) {
      // The marks are measured off lines that stand still.
      if (gliding) settle();
      const wrongBefore = marks.wrong;
      const stepsBefore = marks.steps;
      const loopBefore = marks.loop;
      const temposBefore = marks.tempos;
      const struckBefore = marks.struck ?? [];
      marks = next;
      const keptBefore = keptDown;
      keptDown = new Set(next.kept ?? []);
      if (added) {
        // A note played recedes, unless its key stays down; one whose key was down recedes when it is let go.
        for (const id of [...added, ...keptBefore, ...keptDown, ...struckBefore, ...(next.struck ?? [])]) {
          const note = noteIn(id);
          if (note) recede(note, receded(id));
        }
      } else {
        for (const leaf of leaves.values()) dress(leaf);
      }
      layNow();
      if (next.wrong !== wrongBefore) layWrong();
      if (next.steps !== stepsBefore) laySteps();
      if (next.loop !== loopBefore) layLoop();
      if (next.tempos !== temposBefore) layTempos();
    },

    /**
     * The marks laid again where they are measured off the page: for a page that was out of
     * sight while they changed (another view was up), where nothing could be measured.
     */
    layMarks() {
      if (gliding) settle();
      layNow();
      layWrong();
      laySteps();
      layLoop();
      layTempos();
    },

    /**
     * Which finger numbers are seen: all of them, all but those worked out for the notes
     * (`printed`), or none. Those put away keep their room on the page (the music is not laid
     * out anew), and the marks no longer keep clear of them.
     * @param {'suggested' | 'printed' | 'hidden'} value
     */
    fingering(value) {
      if (container.dataset.fingering === value) return;
      container.dataset.fingering = value;
      layNow();
      layWrong();
    },

    /**
     * Whether a point of the screen lies on the mark of where the music waits (the pencil): on
     * the wash or the caret, on the notes it marks, or within a finger's breadth of them.
     * @param {number} x   px in the window
     * @param {number} y
     * @param {number} [around]   px
     */
    onNow(x, y, around = 22) {
      const parts = [...nowDrawn.slice(0, 1), ...marks.now.map(noteIn).filter((note) => note !== null)];
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (const part of parts) {
        const rect = part.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        left = Math.min(left, rect.left);
        top = Math.min(top, rect.top);
        right = Math.max(right, rect.right);
        bottom = Math.max(bottom, rect.bottom);
      }
      return x >= left - around && x <= right + around && y >= top - around && y <= bottom + around;
    },

    /**
     * The note of the page shown that a point of the screen is nearest to: in the line (the
     * system) the point lies in or nearest to, the note nearest it sideways.
     * @param {number} x   px in the window
     * @param {number} y
     * @param {{ has(id: string): boolean }} among   the notes to choose from, by id
     * @returns {string | null} null when none of them is on the page shown
     */
    noteAt(x, y, among) {
      const leaf = leaves.get(book.wanted());
      const notes = leaf ? notesOf.get(leaf) : undefined;
      if (!notes) return null;
      /** @type {Map<Element, { top: number, bottom: number, notes: { id: string, x: number }[] }>} */
      const lines = new Map();
      for (const [id, note] of notes) {
        if (!among.has(id)) continue;
        const system = note.closest('g.system');
        if (!system) continue;
        let line = lines.get(system);
        if (!line) {
          // As high as its staves: a slur or a pedal mark that reaches further does not make the line taller.
          const staves = [...system.querySelectorAll('g.staff')].map((staff) => staff.getBoundingClientRect());
          line = { top: Math.min(...staves.map((rect) => rect.top)), bottom: Math.max(...staves.map((rect) => rect.bottom)), notes: [] };
          lines.set(system, line);
        }
        const head = (note.querySelector('g.notehead') ?? note).getBoundingClientRect();
        line.notes.push({ id, x: head.left + head.width / 2 });
      }
      /** @type {{ id: string, x: number }[] | null} */
      let near = null;
      let off = Infinity;
      for (const line of lines.values()) {
        const away = y < line.top ? line.top - y : y > line.bottom ? y - line.bottom : 0;
        if (away < off) {
          off = away;
          near = line.notes;
        }
      }
      if (!near) return null;
      return near.reduce((best, other) => (Math.abs(other.x - x) < Math.abs(best.x - x) ? other : best)).id;
    },

    /**
     * From a note of the page shown, the line (the system) above or below it: the note there
     * nearest to it sideways, and the notes of its own line.
     * @param {string} id   a note of the page shown
     * @param {-1 | 1} by   the line above, or below
     * @param {{ has(id: string): boolean }} among   the notes to choose from, by id
     * @returns {{ to: string | null, line: string[] } | null} `to` null where the page has no
     *   such line; null when the note is not on the page shown
     */
    lineFrom(id, by, among) {
      const leaf = leaves.get(book.wanted());
      const notes = leaf ? notesOf.get(leaf) : undefined;
      const from = notes?.get(id)?.closest('g.system');
      if (!leaf || !notes || !from) return null;
      const order = [...leaf.querySelectorAll('g.system')];
      const target = order[order.indexOf(from) + by] ?? null;
      const centre = (/** @type {Element} */ note) => {
        const head = (note.querySelector('g.notehead') ?? note).getBoundingClientRect();
        return head.left + head.width / 2;
      };
      const x = centre(/** @type {Element} */ (notes.get(id)));
      /** @type {string[]} */
      const line = [];
      /** @type {{ id: string, off: number } | null} */
      let near = null;
      for (const [other, note] of notes) {
        if (!among.has(other)) continue;
        const system = note.closest('g.system');
        if (system === from) line.push(other);
        else if (target && system === target) {
          const off = Math.abs(centre(note) - x);
          if (!near || off < near.off) near = { id: other, off };
        }
      }
      return { to: near?.id ?? null, line };
    },

    /**
     * Whether a point of the screen lies on an end of the bracket over the bars that are
     * looped, on the page shown: on the hook at its beginning or at its end, or within a
     * finger's breadth of it. Where the passage has one short bar, the nearer end.
     * @param {number} x   px in the window
     * @param {number} y
     * @param {number} [around]   px
     * @returns {'first' | 'last' | null}
     */
    loopEndAt(x, y, around = 22) {
      const leaf = leaves.get(book.wanted());
      /** @type {{ end: 'first' | 'last', off: number } | null} */
      let near = null;
      for (const group of loopDrawn) {
        if (!leaf?.contains(group)) continue;
        const line = group.querySelector('path')?.getBoundingClientRect();
        if (!line || y < line.top - around || y > line.bottom + around / 2) continue;
        for (const end of /** @type {const} */ (['first', 'last'])) {
          const has = group.getAttribute('data-end');
          if (has !== end && has !== 'both') continue;
          const off = Math.abs(x - (end === 'first' ? line.left : line.right));
          if (off <= around && (!near || off < near.off)) near = { end, off };
        }
      }
      return near?.end ?? null;
    },

    /**
     * Whether a point of the screen lies in the margin at a corner where the music goes on to
     * another page: right of the last line's end, or left of the first line's beginning.
     * @param {number} x   px in the window
     * @param {number} y
     * @param {number} [clear]   px past the staff: a finger on the barline there is on the music
     * @returns {-1 | 0 | 1}
     */
    pastAt(x, y, clear = 12) {
      const measures = [...(leaves.get(book.wanted())?.querySelectorAll('g.measure') ?? [])];
      const [first, last] = [measures[0], measures.at(-1)];
      if (!first || !last) return 0;
      const systemOf = (/** @type {Element} */ measure) => measure.closest('g.system');
      /** As wide and as high as the bar's staff lines. @param {Element} measure */
      const staves = (measure) => {
        const lines = [...measure.querySelectorAll(':scope > g.staff > path')].map((line) => line.getBoundingClientRect());
        return { left: Math.min(...lines.map((line) => line.left)), right: Math.max(...lines.map((line) => line.right)), top: Math.min(...lines.map((line) => line.top)), bottom: Math.max(...lines.map((line) => line.bottom)) };
      };
      // The corner is as high as its line: up to the middle between it and the line beside it.
      const end = staves(last);
      const over = measures.findLast((measure) => systemOf(measure) !== systemOf(last));
      if (x > end.right + clear && (!over || y > (staves(over).bottom + end.top) / 2)) return 1;
      const beginning = staves(first);
      const under = measures.find((measure) => systemOf(measure) !== systemOf(first));
      if (x < beginning.left - clear && (!under || y < (beginning.bottom + staves(under).top) / 2)) return -1;
      return 0;
    },

    /**
     * The bar of the page shown that a point of the screen lies in: in the line (the system)
     * the point lies in or nearest to, the bar it is over, or the nearest one.
     * @param {number} x   px in the window
     * @param {number} y
     * @param {{ has(id: string): boolean }} among   a note of every bar to choose from, by id
     * @returns {string | null} the note of that bar; null when none of them is on the page shown
     */
    barAt(x, y, among) {
      const leaf = leaves.get(book.wanted());
      const notes = leaf ? notesOf.get(leaf) : undefined;
      if (!notes) return null;
      /** @type {Map<Element, { top: number, bottom: number, bars: { id: string, left: number, right: number }[] }>} */
      const lines = new Map();
      for (const [id, note] of notes) {
        if (!among.has(id)) continue;
        const measure = note.closest('g.measure');
        const system = measure?.closest('g.system');
        // As wide and as high as the bar's staves: what reaches further (a slur, a number) does not count.
        const staves = [...(measure?.querySelectorAll(':scope > g.staff') ?? [])].map((staff) => staff.getBoundingClientRect());
        if (!system || staves.length === 0) continue;
        const top = Math.min(...staves.map((rect) => rect.top));
        const bottom = Math.max(...staves.map((rect) => rect.bottom));
        const line = lines.get(system) ?? { top, bottom, bars: [] };
        lines.set(system, line);
        line.top = Math.min(line.top, top);
        line.bottom = Math.max(line.bottom, bottom);
        line.bars.push({ id, left: Math.min(...staves.map((rect) => rect.left)), right: Math.max(...staves.map((rect) => rect.right)) });
      }
      /** @type {{ id: string, left: number, right: number }[] | null} */
      let near = null;
      let off = Infinity;
      for (const line of lines.values()) {
        const away = y < line.top ? line.top - y : y > line.bottom ? y - line.bottom : 0;
        if (away < off) {
          off = away;
          near = line.bars;
        }
      }
      if (!near) return null;
      const away = (/** @type {{ left: number, right: number }} */ bar) => (x < bar.left ? bar.left - x : x > bar.right ? x - bar.right : 0);
      return near.reduce((best, other) => (away(other) < away(best) ? other : best)).id;
    },

    /** The page wanted, counted from 0, drawn or not. */
    page: () => book.wanted() - 1,

    /** @param {number} bar   counted from 0 along the file @returns {number | null} the page that holds it as the music is laid out, counted from 0; null while that is not known */
    pageOf(bar) {
      const page = book.pageOfBar(bar);
      return page === null ? null : page - 1;
    },

    /** Whether the page wanted is on screen, laid out for the box as it is now, and at rest. */
    settled: () => resting === null && told !== null && box === told && painted === keyOf(told, book.wanted()) && !gliding && !moved,

    /** What the renderer's work took, for the checks and for a look from the tablet. */
    timings: () => ({ ...book.timings(), turn: lastTurnMs, turnToPaint: lastTurnToPaintMs, built: [...built] }),
  };
}
