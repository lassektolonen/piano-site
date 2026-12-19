/**
 * Draws the score into the page. The rest of the app talks to notation through this module
 * only, so the renderer behind it can be replaced (decision D1). The renderer is Verovio, in
 * a worker of its own (`verovio-worker.js`); this module starts it, tells it the size of the
 * box, and puts the pages it draws into the page.
 *
 * Nothing here waits: a call returns at once, and `onShown` is called when the page that
 * was asked for is on screen. Until then what was there stays.
 *
 * A page can be taken along by a finger (`slide`, `release`) and shown larger or smaller for
 * the time being (`scale`); what the fingers mean is read elsewhere (src/ui/touch.js).
 *
 * The marks of practice (docs/UI.md §4) are put on the page here, since only this module
 * knows how a note is drawn: the notes played recede, a wash lies behind the notes to play
 * now or a caret stands over them, they can be named, and a wrong key stands beside the right
 * one (`mark`; drawn by src/render/marks.js). A note is named by the id the score model has for it (`renderRef`),
 * which is the id of its element. The marks are kept, and put on every page as it is drawn.
 */

import { createBook } from './book.js';
import { staffSpaceFor } from './box.js';
import { drawCaret, drawLoop, drawNames, drawTiming, drawWrong, layWash } from './marks.js';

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
 * @property {number} systems       systems on the page shown
 * @property {boolean} ahead        the page was drawn before it was asked for
 */

/** A box that is still changing (a window being dragged, full page sliding in) is laid out once it rests. */
const REST_MS = 80;

/** A page that was let go travels the rest of its way in this time. */
const TURN_MS = 180;

/**
 * A page turned without a finger on it (the arrows, a key, the wheel, the playing) comes
 * softly: the page that leaves drifts a little towards the side it leaves by and fades, the
 * page that comes drifts in from the other side and settles. This long in all, ms.
 */
const SOFT_TURN_MS = 280;

/** Paper between two pages while one is taken along, in px. */
const GUTTER_PX = 32;

/** Past the first and the last page the paper follows the finger by this share: there is nothing to turn to. */
const RESIST = 0.3;

/**
 * @typedef {Object} Marks   what practice shows on the page
 * @property {readonly string[]} now        the notes to play now, by id
 * @property {ReadonlySet<string>} played   the notes that lie behind the playing
 * @property {readonly string[]} [kept]      of those, the notes whose keys are still down, going by the score: they keep their ink until they are let go
 * @property {boolean} [system]             the position mark is as high as the whole system (both hands are played); without it, as the staves its notes stand on
 * @property {'wash' | 'caret'} [position]  how the place of the notes to play now is marked: a wash behind them (the default), or a caret over them
 * @property {readonly import('./marks.js').NoteName[]} [names]   the notes to play now that are named on the page
 * @property {readonly import('./marks.js').WrongNote[]} [wrong]  the wrong keys that are shown; another array whenever they change
 * @property {readonly (import('./marks.js').Timing & { above: string })[]} [timing]  in time: how the steps fell, each above the note named; another array whenever they change
 * @property {{ bars: readonly string[], label: string } | null} [loop]   the bars that are looped, each by a note that stands in it, in their order, and the words at the bracket's beginning; another value whenever it changes
 * @property {{ bars: readonly string[], label: string } | null} [slow]   after a run in free mode: its slowest bar, by a note of it (of each part of a divided bar), and the words at the bracket; another value whenever it changes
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
  /** The layout the leaves were drawn for. */
  let leavesOf = '';
  let lastTurnMs = 0;
  let lastTurnToPaintMs = 0;
  /** @type {number[]} what putting each page's SVG into the document took, in ms */
  let built = [];
  /** A page that was let go and is on its way: where to, and how the wait for it is ended. */
  /** @type {{ by: number, timer: ReturnType<typeof setTimeout> } | null} */
  let travelling = null;
  /** Whether a leaf is out of its place (taken along, or shown at another size). */
  let moved = false;
  /** The page asked for by a turn that may come softly, until it is shown; 0: none. */
  let softTo = 0;
  /** @type {ReturnType<typeof setTimeout> | null} ends a soft turn */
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
  /** The timing marks as drawn, by the mark they were drawn for. */
  /** @type {Map<object, Element>} */
  let timingDrawn = new Map();
  /** @type {Element[]} the bracket over the bars that are looped, as drawn */
  let loopDrawn = [];
  /** @type {Element[]} the bracket over a run's slowest bar, as drawn */
  let slowDrawn = [];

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

  /** Every note of a leaf as the marks have it. @param {HTMLElement} leaf */
  function dress(leaf) {
    for (const [id, note] of notesOf.get(leaf) ?? []) {
      const played = marks.played.has(id) && !keptDown.has(id);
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
   * Draws the wrong keys beside the notes they were struck for: those of one step that stand
   * on one staff together. A wrong key whose note is not on a page in the document is not
   * drawn; `stock` comes back here when its page is.
   */
  function layWrong() {
    for (const element of wrongDrawn) element.remove();
    wrongDrawn = [];
    /** @type {Map<number, Map<Element | null, { note: Element, mark: import('./marks.js').WrongNote }[]>>} */
    const groups = new Map();
    for (const mark of marks.wrong ?? []) {
      const note = noteIn(mark.beside);
      if (!note) continue;
      const ofStep = groups.get(mark.step) ?? new Map();
      groups.set(mark.step, ofStep);
      const staff = note.closest('g.staff');
      ofStep.set(staff, [...(ofStep.get(staff) ?? []), { note, mark }]);
    }
    for (const ofStep of groups.values()) {
      for (const wrong of ofStep.values()) {
        const waited = /** @type {{ mark: import('./marks.js').WrongNote }} */ (wrong[0]).mark.waited.map(noteIn).filter((note) => note !== null);
        const drawn = drawWrong(wrong, waited);
        if (drawn) wrongDrawn.push(drawn);
      }
    }
  }

  /**
   * Draws the timing marks over their steps. A mark that stands already is left alone: in a
   * run they come one by one. A mark whose note is not on a page in the document is not
   * drawn; `stock` comes back here when its page is.
   */
  function layTiming() {
    /** @type {Map<object, Element>} */
    const kept = new Map();
    for (const mark of marks.timing ?? []) {
      const standing = timingDrawn.get(mark);
      if (standing?.isConnected) {
        kept.set(mark, standing);
        continue;
      }
      const note = noteIn(mark.above);
      const drawn = note && drawTiming(note, mark, marks.system ?? false);
      if (drawn) kept.set(mark, drawn);
    }
    for (const [mark, element] of timingDrawn) if (kept.get(mark) !== element) element.remove();
    timingDrawn = kept;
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

  /** Draws the bracket over a run's slowest bar, as `layLoop` draws the loop's. */
  function laySlow() {
    for (const element of slowDrawn) element.remove();
    slowDrawn = [];
    const slow = marks.slow;
    if (!slow || slow.bars.length === 0) return;
    for (const leaf of leaves.values()) {
      const notes = notesOf.get(leaf);
      const here = slow.bars.flatMap((id) => notes?.get(id) ?? []);
      if (here.length === 0) continue;
      slowDrawn.push(...drawLoop(here, { begins: notes?.has(/** @type {string} */ (slow.bars[0])) ?? false, ends: notes?.has(/** @type {string} */ (slow.bars.at(-1))) ?? false, label: slow.label, kind: 'slow' }));
    }
  }

  /** @param {string} message */
  function fail(message) {
    worker?.terminate();
    worker = null;
    on.failed(message);
  }

  const book = createBook((request) => worker?.postMessage(request));
  container.style.setProperty('--turn-ms', `${TURN_MS}ms`);
  container.style.setProperty('--soft-turn-ms', `${SOFT_TURN_MS}ms`);

  /** @param {Box} a @param {Box} b */
  const same = (a, b) => a.width === b.width && a.height === b.height && a.staffSpace === b.staffSpace;

  /** @param {Box} of */
  const layoutOf = (of) => `${of.width}x${of.height}@${of.staffSpace}`;

  /** @param {Box} of @param {number} page */
  const keyOf = (of, page) => `${layoutOf(of)}/${page}`;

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

    if (leavesOf !== layoutOf(told)) {
      container.replaceChildren();
      leaves.clear();
      leavesOf = layoutOf(told);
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
      leaf.innerHTML = svg;
      // A finger's number that was worked out for its note is told apart from the file's own.
      for (const fing of leaf.querySelectorAll('g.fing[data-startid]')) fing.classList.toggle('suggested', suggested.has((fing.getAttribute('data-startid') ?? '').replace(/^#/, '')));
      leaf.addEventListener('transitionend', (event) => event.target === leaf && leaf === leaves.get(book.wanted()) && arrive());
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
      layTiming();
      layLoop();
      laySlow();
    }

    if (painted === keyOf(told, want)) return;
    const since = performance.now();
    const before = [...leaves].find(([, leaf]) => leaf.classList.contains('shown'))?.[0] ?? null;
    for (const [page, leaf] of leaves) leaf.classList.toggle('shown', page === want);
    settle();
    // The same music, another page, asked for without a finger: it comes softly.
    if (softTo === want && before !== null && before !== want && painted.startsWith(`${layoutOf(told)}/`)) comeSoftly(before, want);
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
      staffSpacePx: told.staffSpace,
      systems: leaves.get(want)?.querySelectorAll('g.system').length ?? 0,
      ahead: shown.ahead,
    });
  }

  /** A soft turn is over, or is cut short by what comes next: the pages are as they stand. */
  function settle() {
    if (softTimer === null) return;
    clearTimeout(softTimer);
    softTimer = null;
    delete container.dataset.turn;
    for (const leaf of container.querySelectorAll('.leaf.leaving, .leaf.arriving')) leaf.classList.remove('leaving', 'arriving');
  }

  /** @param {number} from @param {number} to   pages, both in the same layout */
  function comeSoftly(from, to) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    container.dataset.turn = to > from ? 'next' : 'previous';
    // A page further away than the next is out of the document already: then only the new one comes.
    leaves.get(from)?.classList.add('leaving');
    leaves.get(to)?.classList.add('arriving');
    softTimer = setTimeout(settle, SOFT_TURN_MS + 40);
  }

  /** Every leaf back in its place, at its size, the neighbours hidden. */
  function atRest() {
    if (!moved) return;
    moved = false;
    delete container.dataset.sizing;
    for (const leaf of leaves.values()) {
      leaf.classList.remove('beside', 'travelling');
      leaf.style.transform = '';
    }
  }

  /** Ends a page's travel at once: it is where it was going. */
  function arrive() {
    if (!travelling) return;
    const { by, timer } = travelling;
    travelling = null;
    clearTimeout(timer);
    atRest();
    if (by !== 0) {
      book.turnTo(book.wanted() + by);
      stock();
    }
  }

  /**
   * Puts the page shown `x` px from its place and the page beside it next to it.
   * @param {number} x   negative is towards the next page
   * @param {number} [beside]   the page that comes along; by default the one `x` uncovers
   */
  function place(x, beside = book.wanted() + (x < 0 ? 1 : -1)) {
    const want = book.wanted();
    const pitch = container.clientWidth + GUTTER_PX;
    for (const [page, leaf] of leaves) {
      const along = page === beside && page !== want;
      leaf.classList.toggle('beside', along);
      if (page === want) leaf.style.transform = `translateX(${x}px)`;
      else if (along) leaf.style.transform = `translateX(${x + (page > want ? pitch : -pitch)}px)`;
      else leaf.style.transform = '';
    }
    moved = true;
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
    if (told && same(told, box) && opened) {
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
        container.replaceChildren();
        leaves.clear();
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
     * @returns {boolean} whether the box is another than before, so that the music is laid out anew
     */
    fit({ percent }) {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) return false;
      const next = { width, height, staffSpace: staffSpaceFor({ width, height, percent }) };
      if (box && same(box, next)) return false;
      box = next;
      if (resting !== null) clearTimeout(resting);
      if (told) resting = setTimeout(tell, REST_MS);
      else tell();
      return true;
    },

    /** @param {number} page   counted from 0; held to the pages there are */
    turnTo(page) {
      arrive();
      atRest();
      book.turnTo(page + 1);
      softTo = book.wanted();
      stock();
    },

    /**
     * The page is taken along by a finger: it lies `dx` px from its place, and the page it
     * uncovers comes along beside it. Past the first and the last page it follows reluctantly.
     * @param {number} dx   negative is towards the next page
     */
    slide(dx) {
      arrive();
      const to = book.wanted() + (dx < 0 ? 1 : -1);
      const pages = book.shown()?.pages ?? 0;
      place(to >= 1 && to <= pages ? dx : dx * RESIST);
    },

    /**
     * The finger let go: the page travels on to the next (`by` 1) or the one before (-1), or
     * back to its place (0). A turn to a page there is not, goes back. Nothing travels for a
     * reader who asked the system for less motion.
     * @param {-1 | 0 | 1} by
     * @returns {boolean} whether the page turns
     */
    release(by) {
      arrive();
      const to = book.wanted() + by;
      const turns = by !== 0 && to >= 1 && to <= (book.shown()?.pages ?? 0);
      // Nothing travels either when the page to turn to is not drawn yet: what is there stays until it is.
      const still = !moved || (turns && !leaves.has(to)) || matchMedia('(prefers-reduced-motion: reduce)').matches;
      // The page that comes along is fixed before anything moves, also for a turn asked for without a slide.
      if (!still) {
        const want = book.wanted();
        const beside = [...leaves].find(([page, leaf]) => page !== want && leaf.classList.contains('beside'))?.[0];
        for (const leaf of leaves.values()) leaf.classList.add('travelling');
        place(turns ? -by * (container.clientWidth + GUTTER_PX) : 0, turns ? to : beside);
      }
      travelling = { by: turns ? by : 0, timer: setTimeout(arrive, still ? 0 : TURN_MS + 60) };
      if (still) arrive();
      return turns;
    },

    /**
     * Shows the page at `factor` times its size for the time being, from its upper left
     * corner, where a page begins. 1 puts it back. The next layout that is drawn replaces it.
     * While it is so shown the container says so (`data-sizing`), and the stylesheet keeps the
     * music to its box: a page shown larger does not run under what lies below the box.
     * @param {number} factor
     */
    scale(factor) {
      arrive();
      atRest();
      const leaf = leaves.get(book.wanted());
      if (!leaf || factor === 1) return;
      leaf.style.transform = `scale(${factor})`;
      container.dataset.sizing = '';
      moved = true;
    },

    /**
     * The page that holds a bar is shown, now and after every new layout: this is how the
     * playing turns the page. Nothing travels: the page is there when the eye arrives.
     * @param {number} bar   counted from 0 along the file
     */
    showBar(bar) {
      const to = book.pageOfBar(bar);
      if (to !== null && to !== book.wanted()) {
        arrive();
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
      const wrongBefore = marks.wrong;
      const timingBefore = marks.timing;
      const loopBefore = marks.loop;
      const slowBefore = marks.slow;
      marks = next;
      const keptBefore = keptDown;
      keptDown = new Set(next.kept ?? []);
      if (added) {
        // A note played recedes, unless its key stays down; one whose key was down recedes when it is let go.
        for (const id of [...added, ...keptBefore, ...keptDown]) {
          const note = noteIn(id);
          if (note) recede(note, next.played.has(id) && !keptDown.has(id));
        }
      } else {
        for (const leaf of leaves.values()) dress(leaf);
      }
      layNow();
      if (next.wrong !== wrongBefore) layWrong();
      if (next.timing !== timingBefore) layTiming();
      if (next.loop !== loopBefore) layLoop();
      if (next.slow !== slowBefore) laySlow();
    },

    /**
     * The marks laid again where they are measured off the page: for a page that was out of
     * sight while they changed (another view was up), where nothing could be measured.
     */
    layMarks() {
      layNow();
      layWrong();
      layTiming();
      layLoop();
      laySlow();
    },

    /**
     * Whether the finger numbers the file gives are shown. Put away, they keep their room on
     * the page (the music is not laid out anew) and the marks no longer keep clear of them.
     * @param {boolean} shown
     */
    fingering(shown) {
      const value = shown ? 'shown' : 'hidden';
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
    settled: () => resting === null && told !== null && box === told && painted === keyOf(told, book.wanted()) && !travelling && !moved,

    /** What the renderer's work took, for the checks and for a look from the tablet. */
    timings: () => ({ ...book.timings(), turn: lastTurnMs, turnToPaint: lastTurnToPaintMs, built: [...built] }),
  };
}
