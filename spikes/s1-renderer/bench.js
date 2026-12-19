/**
 * Times both libraries in the page it runs in (bench.html). The boxes are the shell's notation
 * boxes at the two tablet sizes, so the work is the work the app would ask for.
 *
 *   init     import the library and make it ready (once per page load; cold when the page is)
 *   open     load a piece and draw its first page, landscape box
 *   reflow   lay the loaded piece out again for the portrait box and draw its first page
 *   turn     draw the next page
 *   index    find every note of the piece as an element (the adapter's notes())
 *
 * Each is measured to the point where the browser has laid the page out, and again to the next
 * frame, which adds painting. `window.S1_BENCH` holds the numbers for run.js.
 */

const params = new URLSearchParams(location.search);
const libs = params.get('lib') ? [/** @type {string} */ (params.get('lib'))] : ['verovio', 'osmd'];
const runs = Number(params.get('n')) || 20;
const staffSpace = Number(params.get('staff')) || 10;

/** The shell's notation box at 1194 × 834 and 834 × 1194 (run.js checks these against the shell). */
export const BOXES = {
  landscape: { width: 944, height: 671, staffSpace },
  portrait: { width: 770, height: 956, staffSpace },
};
const PIECES = ['menuet-in-g', 'study-in-f'];
/** A long piece, to see how the times grow: the Menuet six times over, 192 bars. Not music, only length. */
const LONG = { name: 'menuet × 6 (192 bars)', of: 'menuet-in-g', times: 6 };

/**
 * @param {string} xml @param {number} times
 * @returns {string} the same part with its bars repeated and renumbered
 */
function lengthen(xml, times) {
  const measures = xml.match(/<measure [\s\S]*?<\/measure>/g) ?? [];
  const head = xml.slice(0, xml.indexOf('<measure '));
  const tail = xml.slice(xml.lastIndexOf('</measure>') + '</measure>'.length);
  let number = 0;
  const all = [];
  for (let pass = 0; pass < times; pass += 1) {
    for (const measure of measures) {
      number += 1;
      // The clefs, key and time are stated once, in the very first bar.
      const body = pass === 0 ? measure : measure.replace(/<attributes>[\s\S]*?<\/attributes>/, '').replace(/<direction placement="above">\s*<direction-type><metronome>[\s\S]*?<\/direction>/, '');
      all.push(body.replace(/<measure number="\d+"/, `<measure number="${number}"`));
    }
  }
  return head + all.join('\n') + tail;
}

const stage = /** @type {HTMLElement} */ (document.getElementById('stage'));
const status = /** @type {HTMLElement} */ (document.getElementById('status'));
const out = /** @type {HTMLElement} */ (document.getElementById('out'));

const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

/** @param {number[]} values */
function summary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (/** @type {number} */ q) => /** @type {number} */ (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]);
  const round = (/** @type {number} */ v) => Math.round(v * 10) / 10;
  return { first: round(/** @type {number} */ (values[0])), median: round(at(0.5)), min: round(/** @type {number} */ (sorted[0])), p90: round(at(0.9)), runs: values.length };
}

/**
 * @param {() => unknown} work
 * @returns {Promise<{ laidOut: number, painted: number }>}
 */
async function time(work) {
  const start = performance.now();
  await work();
  stage.getBoundingClientRect(); // style and layout are done when this returns
  const laidOut = performance.now() - start;
  await frame();
  return { laidOut, painted: performance.now() - start };
}

/** @type {Record<string, any>} */
const results = { userAgent: navigator.userAgent, runs, staffSpace, boxes: BOXES, libs: {} };
Object.assign(window, { S1_BENCH: { done: false, results } });

for (const lib of libs) {
  status.textContent = `${lib}: loading…`;
  await frame();
  const container = document.createElement('div');
  stage.replaceChildren(container);
  const startInit = performance.now();
  const { create } = await import(`./adapters/${lib}.js`);
  const adapter = await create(container, {});
  const init = Math.round(performance.now() - startInit);
  /** @type {Record<string, any>} */
  const perPiece = {};

  for (const piece of [...PIECES, LONG.name]) {
    const source = piece === LONG.name ? LONG.of : piece;
    const fetched = await (await fetch(new URL(`./pieces/${source}.musicxml`, import.meta.url))).text();
    const xml = piece === LONG.name ? lengthen(fetched, LONG.times) : fetched;
    /** @type {Record<string, number[]>} */
    const samples = { open: [], openPainted: [], reflow: [], reflowPainted: [], turn: [], turnPainted: [], index: [] };
    const pages = { landscape: 0, portrait: 0 };
    const count = piece === LONG.name ? Math.min(runs, 5) : runs;
    for (let i = 0; i < count; i += 1) {
      status.textContent = `${lib}, ${piece}: run ${i + 1} of ${count}`;
      const open = await time(async () => {
        pages.landscape = (await adapter.open(xml, BOXES.landscape)).pages;
        adapter.show(1);
      });
      const index = await time(() => adapter.notes());
      const turn = await time(() => adapter.show(Math.min(2, pages.landscape)));
      const reflow = await time(() => {
        pages.portrait = adapter.reflow(BOXES.portrait).pages;
        adapter.show(1);
      });
      samples.open?.push(open.laidOut);
      samples.openPainted?.push(open.painted);
      samples.index?.push(index.laidOut);
      samples.turn?.push(turn.laidOut);
      samples.turnPainted?.push(turn.painted);
      samples.reflow?.push(reflow.laidOut);
      samples.reflowPainted?.push(reflow.painted);
    }
    perPiece[piece] = { pages, ...Object.fromEntries(Object.entries(samples).map(([name, values]) => [name, summary(values)])) };
  }
  results.libs[lib] = { version: adapter.info.version, init, pieces: perPiece };
  adapter.destroy();

  const table = document.createElement('table');
  table.innerHTML =
    `<caption>${adapter.info.label} ${adapter.info.version}: ready after ${init} ms. Milliseconds, median of ${runs} runs, 5 for the long piece (first run in brackets)</caption>` +
    '<tr><th>Piece</th><th>open</th><th>…painted</th><th>reflow</th><th>…painted</th><th>turn</th><th>index</th></tr>' +
    [...PIECES, LONG.name].map((piece) => {
      const p = perPiece[piece];
      const cell = (/** @type {{ median: number, first: number }} */ s) => `<td>${s.median} (${s.first})</td>`;
      return `<tr><td>${piece}</td>${cell(p.open)}${cell(p.openPainted)}${cell(p.reflow)}${cell(p.reflowPainted)}${cell(p.turn)}${cell(p.index)}</tr>`;
    }).join('');
  out.append(table);
}

status.textContent = `Done. ${navigator.userAgent}`;
/** @type {any} */ (window).S1_BENCH.done = true;
