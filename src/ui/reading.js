/**
 * A text that comes with the app, on a page of its own (docs/UI.md §8, "About"): the terms of
 * use and the privacy notice, the list of the pieces with their sources, and the texts of the
 * licences. The page *About* leads here, and to the first two the guide's Welcome as well; the
 * way back leads to where the text was asked for.
 *
 * The files are those of the repository, published with the app and kept for use without a
 * network (`FILES` in sw.js). A Markdown file is set as the manual is (src/ui/manual-text.js);
 * any other is shown as it is written, line for line.
 */

import { drawBlock, make } from './manual.js';
import { plain, readManual } from './manual-text.js';

/**
 * The texts, by the name a link gives them (`text:<name>`; src/ui/text.js, `CREDITS`): the
 * page's title, and the files it shows one after the other. Of the list of the pieces the
 * page leaves out the column of the files' names, which are the repository's and not a player's.
 */
const LEFT_OUT = 'File';
export const TEXTS = Object.freeze({
  pieces: { title: 'Where the pieces come from', files: [new URL('../../scores/SOURCES.md', import.meta.url)] },
  app: { title: 'Licence', files: [new URL('../../LICENSE', import.meta.url)] },
  terms: { title: 'Terms of use', files: [new URL('../../docs/TERMS.md', import.meta.url)] },
  privacy: { title: 'Privacy notice', files: [new URL('../../docs/PRIVACY.md', import.meta.url)] },
  lgpl: { title: 'Licence', files: [new URL('../../lib/verovio/COPYING.LESSER', import.meta.url), new URL('../../lib/verovio/COPYING', import.meta.url)] },
  notices: { title: 'Notices', files: [new URL('../../lib/verovio/NOTICES', import.meta.url)] },
  ofl: { title: 'Licence', files: [new URL('../../lib/fonts/old-standard-tt/OFL.txt', import.meta.url)] },
  'cc-by-3': { title: 'Licence', files: [new URL('../../lib/salamander/LICENSE-CC-BY-3.0.txt', import.meta.url)] },
});

/** @param {string} name @returns {name is keyof typeof TEXTS} */
const known = (name) => Object.hasOwn(TEXTS, name);

/** A table without the column that the page leaves out; any other block as it is. @param {import('./manual-text.js').Block} block */
function forReading(block) {
  if (block.kind !== 'table') return block;
  const at = block.head.findIndex((cell) => plain(cell) === LEFT_OUT);
  const without = (/** @type {import('./manual-text.js').Inline[][]} */ cells) => cells.filter((_, i) => i !== at);
  return at < 0 ? block : { ...block, head: without(block.head), rows: block.rows.map(without) };
}

/**
 * @param {Object} given
 * @param {HTMLElement} given.root       the page (`#reading`)
 * @param {() => void} given.onClose     back to the page that led here
 */
export function createReading({ root, onClose }) {
  const part = (/** @type {string} */ name) => /** @type {HTMLElement} */ (root.querySelector(name));
  const title = part('h1');
  const text = part('.manual-text');
  const body = part('.front-body');
  /** Which opening the page waits for: a text that arrives after another was asked for is not shown. */
  let asked = 0;

  part('#reading-back').addEventListener('click', onClose);

  /** @param {string} name   one of `TEXTS` */
  async function open(name) {
    const mine = (asked += 1);
    const what = known(name) ? TEXTS[name] : null;
    title.textContent = what?.title ?? '';
    text.replaceChildren();
    body.scrollTop = 0;
    // The keys that scroll a page scroll this one.
    body.focus({ preventScroll: true });
    try {
      if (!what) throw new Error(`no text is named ${name}`);
      /** @type {HTMLElement[]} */
      const shown = [];
      for (const file of what.files) {
        const answer = await fetch(file);
        if (!answer.ok) throw new Error(`${answer.status}`);
        const said = (await answer.text()).replace(/\r\n?/g, '\n');
        if (file.pathname.endsWith('.md')) shown.push(...readManual(said).intro.map((block) => drawBlock(forReading(block), { onText: (other) => void open(other) })));
        else shown.push(make('pre', '', [said.replace(/^\n+|\s+$/g, '')]));
      }
      if (mine === asked) text.replaceChildren(...shown);
    } catch {
      if (mine === asked) text.replaceChildren(make('p', '', ['The text could not be read. It comes with the app: open this page again when there is a network.']));
    }
  }

  return { open };
}
