/**
 * The pages of the piece that is open, as the renderer has drawn them so far, and what to
 * ask it for next.
 *
 * The renderer works in a Web Worker and a page costs it a tenth of a second and more on a
 * tablet (docs/decisions/D1-renderer.md, condition 1). So a page turn must find its page
 * already drawn: after the page that is wanted, the book asks for the next one and then for
 * the one before, one at a time, and keeps what comes back until the music is laid out anew.
 * Every layout has a number; an answer that belongs to an older layout is dropped.
 *
 * The place in the piece is a bar, not a page number: the first bar of the page the player
 * turned to. When the music is laid out anew (the tablet is turned, the notation is made
 * larger or smaller) the page that holds that bar is the one shown, and the place itself
 * stays, so that turning the tablet and turning it back ends on the page it began on
 * (docs/decisions/D6-page-model.md).
 *
 * Pure module: no DOM and no Worker. `post` is the way to the renderer; its answers are
 * handed to `receive`.
 */

/** @typedef {import('./box.js').Box} Box */

/**
 * @typedef {{ type: 'open', id: number, xml: string, box: Box }
 *   | { type: 'layout', id: number, box: Box }
 *   | { type: 'page', id: number, page: number }} Request   pages are counted from 1
 */

/**
 * @typedef {{ type: 'ready', version: string, ms: number }
 *   | { type: 'laid', id: number, pages: number, as?: { height: number, staffSpace: number }, bars: [number, number][], starts?: number[], totalBars: number, ms: number }
 *   | { type: 'page', id: number, page: number, svg: string, ms: number }
 *   | { type: 'error', id?: number, message: string }} Answer
 *   `bars`: the first and last bar number of every page, as printed. `starts`: the first bar of
 *   every page, counted from 0 along the file; without it the place is kept by page number.
 *   `as`: the height and the staff space it was laid out for, px: another than the box's where a short piece was drawn larger (box.js)
 */

/**
 * @typedef {Object} Shown   the page that is wanted, once it is drawn
 * @property {number} page       counted from 1
 * @property {number} pages
 * @property {string} svg
 * @property {number} firstBar
 * @property {number} lastBar
 * @property {number} totalBars
 * @property {number | null} start   its first bar, counted from 0 along the file; null if the renderer did not say
 * @property {boolean} ahead     it was drawn before it was wanted
 */

/**
 * @typedef {Object} Timings   what the renderer said its work took, in ms
 * @property {string | null} version   of the notation library, once it is ready
 * @property {number | null} ready     loading and compiling the library
 * @property {number | null} opened    reading the piece and laying it out the first time
 * @property {number | null} layout    the last laying out, the first included
 * @property {number[]} pages          every page drawn for the current layout, in the order drawn
 * @property {number} turnsAhead       page turns that found their page drawn
 * @property {number} turnsWaited      page turns that had to wait for it
 */

/**
 * @param {(request: Request) => void} post
 */
export function createBook(post) {
  let id = 0;
  let laid = false;
  let pages = 0;
  /** @type {[number, number][]} */
  let bars = [];
  let totalBars = 0;
  /** @type {{ height: number, staffSpace: number } | null} */
  let as = null;
  /** @type {number[]} the first bar of every page, counted from 0; empty if the renderer did not say */
  let starts = [];
  let want = 1;
  /** The bar the player is at, counted from 0: the first of the page turned to. Null: the page wanted was named before its bars were known. */
  /** @type {number | null} */
  let place = 0;
  /** @type {number | null} */
  let asked = null;
  /** @type {Map<number, string>} */
  const drawn = new Map();
  /** @type {Set<number>} */
  const drawnBeforeWanted = new Set();
  /** @type {string | null} */
  let failure = null;
  /** What the piece was handed over as: the answer to it says how long the opening took. */
  let openedAs = -1;
  /** @type {Timings} */
  const timings = { version: null, ready: null, opened: null, layout: null, pages: [], turnsAhead: 0, turnsWaited: 0 };

  function startOver() {
    id += 1;
    laid = false;
    asked = null;
    drawn.clear();
    drawnBeforeWanted.clear();
    timings.pages = [];
    failure = null;
  }

  /** Asks for the one page that is most needed and not there, if the renderer is free. */
  function askNext() {
    if (!laid || asked !== null) return;
    for (const page of [want, want + 1, want - 1]) {
      if (page < 1 || page > pages || drawn.has(page)) continue;
      asked = page;
      post({ type: 'page', id, page });
      return;
    }
  }

  /** @param {number} bar */
  function pageOfBar(bar) {
    if (!laid || starts.length === 0) return null;
    // The last page that begins at or before the bar.
    return Math.max(1, starts.findLastIndex((start) => start <= bar) + 1);
  }

  return {
    /**
     * A piece, from its first page; or, with `keep`, the piece that is open written anew: the
     * place stays, and the page that holds its bar is wanted once the pages are known.
     * @param {string} xml @param {Box} box @param {boolean} [keep]
     */
    open(xml, box, keep = false) {
      startOver();
      if (!keep) {
        want = 1;
        place = 0;
      }
      openedAs = id;
      post({ type: 'open', id, xml, box });
    },

    /** The same piece for another box. The place stays: the page that holds its bar is wanted once the pages are known. @param {Box} box */
    layout(box) {
      startOver();
      post({ type: 'layout', id, box });
    },

    /**
     * Which page is to be shown. Out of range is held to the pages there are.
     * @param {number} page   counted from 1
     */
    turnTo(page) {
      const to = laid ? Math.min(Math.max(1, page), Math.max(1, pages)) : Math.max(1, page);
      if (to !== want && laid) {
        if (drawn.has(to)) timings.turnsAhead += 1;
        else timings.turnsWaited += 1;
      }
      want = to;
      place = laid ? (starts[to - 1] ?? null) : null;
      askNext();
    },

    /**
     * The page that holds a bar, counted from 1; null while the pages are not known.
     * @param {number} bar   counted from 0 along the file
     */
    pageOfBar,

    /**
     * The place is this bar: the page that holds it is wanted, now and after every new layout.
     * This is how the playing turns the page (docs/decisions/D6-page-model.md).
     * @param {number} bar   counted from 0 along the file
     */
    goToBar(bar) {
      place = Math.max(0, bar);
      const to = pageOfBar(place);
      if (to === null || to === want) return;
      if (drawn.has(to)) timings.turnsAhead += 1;
      else timings.turnsWaited += 1;
      want = to;
      askNext();
    },

    /**
     * An answer of the renderer.
     * @param {Answer} answer
     * @returns {'wanted' | 'ahead' | 'failed' | null} what it brought: the page that is wanted,
     *   a page next to it, the end of the renderer, or nothing the page needs to act on
     */
    receive(answer) {
      if (answer.type === 'ready') {
        timings.ready = answer.ms;
        timings.version = answer.version;
        return null;
      }
      if (answer.type === 'error') {
        if (answer.id !== undefined && answer.id !== id) return null;
        failure = answer.message;
        asked = null;
        return 'failed';
      }
      // What the opening took is noted also where the pages were asked for again meanwhile, for another box.
      if (answer.type === 'laid' && answer.id === openedAs) timings.opened = answer.ms;
      if (answer.id !== id) return null;
      if (answer.type === 'laid') {
        laid = true;
        ({ pages, bars, totalBars } = answer);
        starts = answer.starts ?? [];
        as = answer.as ?? null;
        timings.layout = answer.ms;
        if (place !== null && starts.length > 0) {
          want = pageOfBar(place) ?? want;
        }
        want = Math.min(Math.max(1, want), Math.max(1, pages));
        place ??= starts[want - 1] ?? null;
        askNext();
        return null;
      }
      drawn.set(answer.page, answer.svg);
      if (answer.page !== want) drawnBeforeWanted.add(answer.page);
      timings.pages.push(answer.ms);
      asked = null;
      askNext();
      return answer.page === want ? 'wanted' : 'ahead';
    },

    /**
     * A page of the current layout as the renderer drew it, or null while it has not.
     * @param {number} page   counted from 1
     */
    drawn: (page) => (laid ? (drawn.get(page) ?? null) : null),

    /** @returns {Shown | null} null while the page that is wanted is not drawn */
    shown() {
      const svg = drawn.get(want);
      if (!laid || svg === undefined) return null;
      const [firstBar, lastBar] = bars[want - 1] ?? [0, 0];
      return { page: want, pages, svg, firstBar, lastBar, totalBars, start: starts[want - 1] ?? null, ahead: drawnBeforeWanted.has(want) };
    },

    /** The height and the staff space the current layout is for, px; null while it is not known, or where the renderer did not say. */
    laidFor: () => (laid ? as : null),
    /** The page wanted, counted from 1, whether drawn or not. */
    wanted: () => want,
    /** Why nothing can be shown, if the renderer failed. */
    failure: () => failure,
    /** @returns {Timings} */
    timings: () => ({ ...timings, pages: [...timings.pages] }),
  };
}
