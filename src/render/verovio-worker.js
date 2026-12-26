/**
 * Verovio in a Web Worker: lays the piece out for a box and draws its pages as SVG text.
 *
 * This file and `notation.js`, which starts it, are the only ones that know the notation
 * library (CLAUDE.md, Architecture). The library is the two files in /lib/verovio, unchanged;
 * its 7.4 MB are loaded and compiled here, off the page's own thread, after the page has
 * painted. What is asked and answered is described in `book.js` (Request, Answer).
 *
 * Untested on device as a worker: run in headless Chrome only (tools/smoke.js).
 */

import { largestThat } from './box.js';
import { barsOfPages, engraved, measuresOf } from './pages.js';

/** @typedef {import('./book.js').Request} Request */
/** @typedef {import('./book.js').Answer} Answer */
/** @typedef {import('./box.js').Box} Box */

/* Addressed beside this file and imported when the worker starts: the type checker does not
   follow them into the library, and the service worker's test finds them here. */
const ENGINE = new URL('../../lib/verovio/verovio-module.mjs', import.meta.url).href;
const TOOLKIT = new URL('../../lib/verovio/verovio.mjs', import.meta.url).href;

/** Verovio's unit: half a staff space, in page units at scale 100. */
const UNIT = 9;

/** The brace stands left of the staves; the page's title block is indented by as much (style.css). */
const BRACE_MARGIN_PX = 22;

/** A bar number stands over the first staff of a page and grows with the staff: room for it, in staff spaces. */
const NUMBER_MARGIN_SPACES = 1.75;

/**
 * What the page wants whatever its size (found in spike S1, docs/decisions/D1-renderer.md).
 * The two spacings are the widest at which three systems of a dense piece fit tablet landscape.
 */
const FIXED = {
  font: 'Bravura',
  header: 'none', // the page sets title and composer itself
  footer: 'none',
  pageMarginRight: 0,
  pageMarginBottom: 0,
  adjustPageHeight: false,
  breaks: 'auto', // systems and pages are broken for the box, not as the file has them
  breaksNoWidow: true, // no single bar alone on the last system
  spacingStaff: 7, // least distance between the two staves, in half staff spaces (default 12)
  spacingSystem: 3, // and between systems (default 4)
  justifyVertically: true, // spread the systems over the height of the page ...
  justificationBraceGroup: 0, // ... without pulling the two hands apart
  svgViewBox: true, // the SVG scales with the element it is put in
  xmlIdSeed: 1, // the same file gets the same ids every time it is loaded
  svgAdditionalAttribute: ['fing@startid'], // a finger's number says which note it belongs to (`data-startid`)
};

/** @param {Box} box */
function boxOptions({ width, height, staffSpace }) {
  const scale = Math.max(1, Math.round((staffSpace / (2 * UNIT)) * 100));
  const units = (/** @type {number} */ px) => Math.round((px * 100) / scale);
  return { scale, pageWidth: units(width), pageHeight: units(height), pageMarginLeft: units(BRACE_MARGIN_PX), pageMarginTop: units(NUMBER_MARGIN_SPACES * staffSpace) };
}

/** @param {Answer} answer */
const answer_ = (answer) => self.postMessage(answer);

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

const started = performance.now();
/** @type {any} the toolkit; the library has no types here */
let toolkit = null;
/** The layout the worker is on; a request for a page of another one is not answered. */
let current = 0;
/** @type {import('./pages.js').Measure[]} the bars of the piece, in the order of the file */
let measures = [];

const ready = (async () => {
  const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([import(ENGINE), import(TOOLKIT)]);
  toolkit = new VerovioToolkit(await createVerovioModule());
  answer_({ type: 'ready', version: String(toolkit.getVersion()), ms: performance.now() - started });
})();
ready.catch((error) => answer_({ type: 'error', message: `The notation library did not start: ${messageOf(error)}` }));

/**
 * A piece that leaves its one page partly empty takes the largest of the sizes offered that still has one page, and is
 * laid out for the height they are offered for: it is the same page then with the keyboard strip and without.
 * @param {Box} box   as the piece is laid out now
 * @returns {{ height: number, staffSpace: number }} what it is laid out for in the end, px
 */
function enlarged({ larger, ...box }) {
  const { height, staffSpace } = box;
  if (!larger || larger.spaces.length === 0 || Number(toolkit.getPageCount()) !== 1) return { height, staffSpace };
  /** The size it is laid out at now. */
  let at = staffSpace;
  const layFor = (/** @type {Box} */ next) => {
    toolkit.setOptions(boxOptions(next));
    toolkit.redoLayout();
    at = next.staffSpace;
  };
  const found = largestThat(larger.spaces, (space) => {
    layFor({ ...box, height: larger.height, staffSpace: space });
    return Number(toolkit.getPageCount()) === 1;
  });
  const end = found === null ? { height, staffSpace } : { height: larger.height, staffSpace: found };
  if (at !== end.staffSpace) layFor({ ...box, ...end });
  return end;
}

/** @param {number} id @param {number} since @param {Box} box */
function laid(id, since, box) {
  const as = enlarged(box);
  const pages = Number(toolkit.getPageCount());
  answer_({ type: 'laid', id, pages, as, ...barsOfPages(pages, measures, (bar) => Number(toolkit.getPageWithElement(bar))), totalBars: measures.length, ms: performance.now() - since });
}

self.addEventListener('message', async (event) => {
  const request = /** @type {Request} */ (event.data);
  try {
    await ready;
    const since = performance.now();
    if (request.type === 'open') {
      current = request.id;
      toolkit.setOptions({ ...FIXED, ...boxOptions(request.box) });
      if (!toolkit.loadData(engraved(request.xml))) throw new Error(`the file could not be read: ${toolkit.getLog()}`);
      measures = measuresOf(String(toolkit.getMEI()));
      laid(request.id, since, request.box);
    } else if (request.type === 'layout') {
      current = request.id;
      toolkit.setOptions(boxOptions(request.box));
      toolkit.redoLayout();
      laid(request.id, since, request.box);
    } else if (request.id === current) {
      answer_({ type: 'page', id: request.id, page: request.page, svg: String(toolkit.renderToSVG(request.page)), ms: performance.now() - since });
    }
  } catch (error) {
    answer_({ type: 'error', id: request.id, message: messageOf(error) });
  }
});
