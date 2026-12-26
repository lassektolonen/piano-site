/**
 * What the notation library is given of a file, and which bars are on which of its pages.
 *
 * The rest of the app counts bars along the file. The pages follow that count only while the
 * library has a bar for every bar of the file: a rest over many bars, where the file asks for
 * it to be drawn as one, is taken in one by the library, and whatever another part plays in
 * those bars is left out with them. So the page has every bar.
 *
 * Pure module: no DOM, and no word of the library's; the worker asks it (`verovio-worker.js`).
 */

/** @typedef {{ id: string, n: number }} Measure   a bar as the library read it: its id and its printed number */

/**
 * A file as the page wants it engraved. Notation programs write the instrument's name and its
 * abbreviation into every file; the page has no use for either, and the abbreviation would
 * stand before every system. A rest of many bars is drawn bar by bar.
 * @param {string} xml
 */
export const engraved = (xml) =>
  xml
    .replace(/<part-name\b[^>]*>[^<]*<\/part-name>/g, '<part-name/>')
    .replace(/<part-abbreviation\b[^>]*>[^<]*<\/part-abbreviation>/g, '<part-abbreviation/>')
    .replace(/<measure-style\b[^>]*>\s*<multiple-rest\b[^>]*>[^<]*<\/multiple-rest>\s*<\/measure-style>/g, '');

/** The bars as the library read them, in the order of the file. @param {string} mei   the piece in the library's own format @returns {Measure[]} */
export function measuresOf(mei) {
  /** @type {Measure[]} */
  const found = [];
  for (const [tag] of mei.matchAll(/<measure\b[^>]*>/g)) {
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
 * @param {readonly Measure[]} measures
 * @param {(id: string) => number} pageOf   the page a bar is on, counted from 1
 * @returns {{ bars: [number, number][], starts: number[] }}
 */
export function barsOfPages(pages, measures, pageOf) {
  if (measures.length === 0) return { bars: Array.from({ length: pages }, () => /** @type {[number, number]} */ ([0, 0])), starts: [] };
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
      if (pageOf(/** @type {Measure} */ (measures[middle]).id) >= page) high = middle;
      else low = middle + 1;
    }
    starts.push(low);
  }
  return { bars: starts.map((start, i) => [number(start), number((starts[i + 1] ?? measures.length) - 1)]), starts };
}
