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

/**
 * Notation programs write the instrument's name and its abbreviation into every file; the
 * page has no use for either, and the abbreviation would stand before every system.
 * @param {string} xml
 */
const withoutPartNames = (xml) => xml.replace(/<part-name\b[^>]*>[^<]*<\/part-name>/g, '<part-name/>').replace(/<part-abbreviation\b[^>]*>[^<]*<\/part-abbreviation>/g, '<part-abbreviation/>');

/** @param {Answer} answer */
const answer_ = (answer) => self.postMessage(answer);

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

const started = performance.now();
/** @type {any} the toolkit; the library has no types here */
let toolkit = null;
/** The layout the worker is on; a request for a page of another one is not answered. */
let current = 0;
/** @type {{ id: string, n: number }[]} the bars of the piece, in the order of the file */
let measures = [];

const ready = (async () => {
  const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([import(ENGINE), import(TOOLKIT)]);
  toolkit = new VerovioToolkit(await createVerovioModule());
  answer_({ type: 'ready', version: String(toolkit.getVersion()), ms: performance.now() - started });
})();
ready.catch((error) => answer_({ type: 'error', message: `The notation library did not start: ${messageOf(error)}` }));

/** The bars as the library read them: id and printed number. One reading per piece. */
function readMeasures() {
  /** @type {{ id: string, n: number }[]} */
  const found = [];
  for (const [tag] of String(toolkit.getMEI()).matchAll(/<measure\b[^>]*>/g)) {
    const id = /\bxml:id="([^"]+)"/.exec(tag)?.[1];
    if (id) found.push({ id, n: Number(/\bn="([^"]+)"/.exec(tag)?.[1] ?? Number.NaN) });
  }
  return found;
}

/**
 * The first and last bar of every page, as printed, and where each page begins along the file.
 * A bar's page never goes down along the piece, so the first bar of each page is found by
 * halving, with a few questions per page.
 * @param {number} pages
 * @returns {{ bars: [number, number][], starts: number[] }}
 */
function barsOfPages(pages) {
  if (measures.length === 0) return { bars: Array.from({ length: pages }, () => /** @type {[number, number]} */ ([0, 0])), starts: [] };
  const pageOf = (/** @type {number} */ index) => Number(toolkit.getPageWithElement(/** @type {{ id: string }} */ (measures[index]).id));
  const number = (/** @type {number} */ index) => {
    const n = measures[index]?.n;
    return n !== undefined && Number.isFinite(n) ? n : index + 1;
  };
  /** @type {number[]} index of the first bar of each page */
  const starts = [0];
  for (let page = 2; page <= pages; page += 1) {
    let low = /** @type {number} */ (starts.at(-1));
    let high = measures.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (pageOf(middle) >= page) high = middle;
      else low = middle + 1;
    }
    starts.push(low);
  }
  return { bars: starts.map((start, i) => [number(start), number((starts[i + 1] ?? measures.length) - 1)]), starts };
}

/** @param {number} id @param {number} since */
function laid(id, since) {
  const pages = Number(toolkit.getPageCount());
  answer_({ type: 'laid', id, pages, ...barsOfPages(pages), totalBars: measures.length, ms: performance.now() - since });
}

self.addEventListener('message', async (event) => {
  const request = /** @type {Request} */ (event.data);
  try {
    await ready;
    const since = performance.now();
    if (request.type === 'open') {
      current = request.id;
      toolkit.setOptions({ ...FIXED, ...boxOptions(request.box) });
      if (!toolkit.loadData(withoutPartNames(request.xml))) throw new Error(`the file could not be read: ${toolkit.getLog()}`);
      measures = readMeasures();
      laid(request.id, since);
    } else if (request.type === 'layout') {
      current = request.id;
      toolkit.setOptions(boxOptions(request.box));
      toolkit.redoLayout();
      laid(request.id, since);
    } else if (request.id === current) {
      answer_({ type: 'page', id: request.id, page: request.page, svg: String(toolkit.renderToSVG(request.page)), ms: performance.now() - since });
    }
  } catch (error) {
    answer_({ type: 'error', id: request.id, message: messageOf(error) });
  }
});
