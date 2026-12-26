/**
 * The page *Reference* (docs/UI.md §8): the user manual, its sections by name, and each on a page
 * of its own with the sections beside it at the foot. A mention of another section leads there,
 * and the way back then leads to the place it was read from. It opens at its list of sections.
 *
 * The text is `docs/USER_MANUAL.md` (src/ui/manual-text.js), fetched when the manual is opened.
 *
 * `drawWords` and `drawBlock` set text read by src/ui/manual-text.js on a page; the texts that
 * come with the app (src/ui/reading.js) and the licences of the page *About* are set with them too.
 */

import { readManual } from './manual-text.js';

/** @typedef {import('./manual-text.js').Inline} Inline */
/** @typedef {import('./manual-text.js').Block} Block */
/** @typedef {import('./manual-text.js').Manual} Manual */

/** A place in the manual: a section, or null for the list of them, and how far down its page. @typedef {{ section: number | null, top: number }} Place */

const FILE = new URL('../../docs/USER_MANUAL.md', import.meta.url);

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [className]
 * @param {readonly (Node | string)[]} [children]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function make(tag, className = '', children = []) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

/**
 * Where the links of a text lead that do not lead to the web: a mention of a section of the
 * manual (`onRef`), and a text that comes with the app, written as a link to `text:<name>` (`onText`).
 * @typedef {{ onRef?: (section: number, heading: string | null) => void, onText?: (name: string) => void }} Ways
 */

/**
 * A line of text on the page: its bold, italic and code, and its links.
 * @param {readonly Inline[]} parts
 * @param {Ways} [ways]
 * @returns {(Node | string)[]}
 */
export function drawWords(parts, ways = {}) {
  return parts.map((one) => {
    if (one.kind === 'text') return one.text;
    if (one.kind === 'link') {
      const link = make('a', 'manual-ref', drawWords(one.parts, ways));
      const text = /^text:(.+)$/.exec(one.href)?.[1];
      if (text === undefined) {
        link.href = one.href;
        link.target = '_blank';
        link.rel = 'noopener';
      } else {
        link.href = `#${text}`;
        link.addEventListener('click', (event) => {
          event.preventDefault();
          ways.onText?.(text);
        });
      }
      return link;
    }
    if (one.kind === 'ref') {
      const { section, heading } = one;
      // An anchor, since a button is a box in the line and does not break with it.
      const link = make('a', 'manual-ref', drawWords(one.parts, ways));
      link.href = `#${section}`;
      link.addEventListener('click', (event) => {
        event.preventDefault();
        ways.onRef?.(section, heading);
      });
      return link;
    }
    return make(one.kind, '', drawWords(one.parts, ways));
  });
}

/**
 * A paragraph, a heading, a list or a table on the page.
 * @param {Block} block
 * @param {Ways} [ways]
 * @returns {HTMLElement}
 */
export function drawBlock(block, ways = {}) {
  const words = (/** @type {readonly Inline[]} */ parts) => drawWords(parts, ways);
  if (block.kind === 'p') return make('p', '', words(block.parts));
  if (block.kind === 'h') {
    const heading = make('h2', '', [block.text]);
    heading.dataset.heading = block.id;
    return heading;
  }
  if (block.kind === 'list') {
    return make(
      block.ordered ? 'ol' : 'ul',
      '',
      // An item of one paragraph is that paragraph.
      block.items.map((item) => make('li', '', item.flatMap((one, i) => (i === 0 && one.kind === 'p' ? words(one.parts) : [drawBlock(one, ways)])))),
    );
  }
  const line = (/** @type {'th' | 'td'} */ cell, /** @type {readonly Inline[][]} */ cells) => make('tr', '', cells.map((one) => make(cell, '', words(one))));
  return make('table', '', [...(block.head.length > 0 ? [make('thead', '', [line('th', block.head)])] : []), make('tbody', '', block.rows.map((row) => line('td', row)))]);
}

/**
 * @param {Object} given
 * @param {HTMLElement} given.root       the page (`#manual`)
 * @param {() => void} given.onClose     back to where it was opened from, Settings
 */
export function createManual({ root, onClose }) {
  const part = (/** @type {string} */ name) => /** @type {HTMLElement} */ (root.querySelector(name));
  const title = part('h1');
  const text = part('.manual-text');
  const body = part('.front-body');
  const back = part('#manual-back');
  const backWord = part('#manual-back span');
  const mark = part('.manual-mark');

  /** @type {Manual | null} */
  let manual = null;
  /** @type {Place} */
  let here = { section: null, top: 0 };
  /** The places to go back to, the last one first to be gone back to. @type {Place[]} */
  let trail = [];

  /** @param {Block} block @returns {HTMLElement} */
  const drawn = (block) => drawBlock(block, { onRef: (section, heading) => go(section, heading) });

  /** A word of the page's foot that leads to the section beside. @param {number} by @param {string} arrow */
  const beside = (by, arrow) => {
    const next = manual?.sections.find((one) => one.number === (here.section ?? 0) + by);
    if (!next) return make('span');
    const name = make('span', '', [next.title]);
    const sign = make('span', '', [arrow]);
    sign.setAttribute('aria-hidden', 'true');
    const word = make('button', 'label-link', by < 0 ? [sign, name] : [name, sign]);
    word.type = 'button';
    word.dataset.section = String(next.number);
    // Read on: the way back goes on leading to where the reading began.
    word.addEventListener('click', () => show({ section: next.number, top: 0 }));
    return word;
  };

  function paint() {
    if (!manual) return;
    const section = manual.sections.find((one) => one.number === here.section);
    const before = trail.at(-1);
    backWord.textContent = !before ? 'Back to Settings' : before.section === null ? 'Reference' : `Back to §${before.section}`;
    title.textContent = section?.title ?? 'Reference';
    mark.textContent = section ? `§${section.number}` : '';
    if (!section) {
      const list = manual.sections.map((one) => {
        const word = make('button', '', [make('span', '', [String(one.number)]), make('span', '', [one.title])]);
        word.type = 'button';
        word.dataset.section = String(one.number);
        word.addEventListener('click', () => go(one.number, null));
        return make('li', '', [word]);
      });
      text.replaceChildren(...manual.intro.map(drawn), make('ol', 'manual-sections', list));
      return;
    }
    text.replaceChildren(...section.blocks.map(drawn), make('nav', 'manual-foot', [beside(-1, '‹'), beside(1, '›')]));
  }

  /** @param {string} id */
  function toHeading(id) {
    [...(text.querySelectorAll('h2'))].find((one) => one.dataset.heading === id)?.scrollIntoView({ block: 'start' });
  }

  /** @param {Place} place @param {string | null} [heading] */
  function show(place, heading = null) {
    here = place;
    paint();
    body.scrollTop = place.top;
    if (heading) toHeading(heading);
    // The keys that scroll a page scroll this one.
    body.focus({ preventScroll: true });
  }

  /** On to a section, and later back to here. @param {number} section @param {string | null} heading */
  function go(section, heading) {
    trail.push({ section: here.section, top: body.scrollTop });
    show({ section, top: 0 }, heading);
  }

  /** One step back: to the place that led here, and from the list of sections out of the manual. */
  function goBack() {
    const place = trail.pop();
    if (place) show(place);
    else onClose();
  }

  back.addEventListener('click', goBack);

  return {
    /** The list of its sections. */
    async open() {
      trail = [];
      show({ section: null, top: 0 });
      if (manual) return;
      try {
        const answer = await fetch(FILE);
        if (!answer.ok) throw new Error(`${answer.status}`);
        manual = readManual(await answer.text());
        paint();
      } catch {
        text.replaceChildren(make('p', '', ['This page could not be read. It comes with the app: open it again when there is a network.']));
      }
    },
    goBack,
  };
}
