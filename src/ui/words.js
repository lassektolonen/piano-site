/**
 * The words one touches, as they stand on every page (docs/UI.md §2, *Words to touch*): a
 * word in small capitals and its sign before it, the same sign for the same word wherever it
 * is met; and for a word that leads somewhere an arrow, back before it, on after it. A
 * sentence, a title or a number that leads somewhere keeps its own type and has the arrow (`.leads`).
 * The words that never change are written in index.html, with the same drawings.
 */

/** @type {Record<'begin' | 'stop' | 'listen' | 'slower' | 'faster' | 'off' | 'back' | 'on', [number, number, string]>} width, height and strokes */
const SIGNS = {
  begin: [11, 12, 'M1.5 1.5 L9.5 6 L1.5 10.5 Z'],
  stop: [11, 12, 'M1.5 1.5 H9.5 V10.5 H1.5 Z'],
  listen: [14, 12, 'M1 4.2 H3.4 L6.6 1.5 V10.5 L3.4 7.8 H1 Z M9.2 3.8 Q10.8 6 9.2 8.2 M11.2 2.2 Q13.8 6 11.2 9.8'],
  slower: [12, 12, 'M1 6 H11'],
  faster: [12, 12, 'M1 6 H11 M6 1 V11'],
  off: [13, 12, 'M2.5 2 L10.5 10 M10.5 2 L2.5 10'],
  back: [8, 14, 'M7 1 L1 7 L7 13'],
  on: [8, 14, 'M1 1 L7 7 L1 13'],
};

/** @param {keyof typeof SIGNS} name */
function signSvg(name) {
  const [width, height, strokes] = SIGNS[name];
  return `<svg class="ico" aria-hidden="true" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${strokes}"/></svg>`;
}

/**
 * Writes the title over the score. It may take two lines, and the arrow stands by its last word, whichever line that is on.
 * @param {HTMLElement} at
 * @param {string} title
 */
export function writeTitle(at, title) {
  const last = document.createElement('span');
  const from = title.lastIndexOf(' ') + 1;
  last.textContent = title.slice(from);
  last.insertAdjacentHTML('beforeend', signSvg('on'));
  at.replaceChildren(title.slice(0, from), last);
}

/**
 * Writes a word on a control, with its sign.
 * @param {HTMLElement} control
 * @param {string} text     `‹ ` before the word or ` ›` after it stands for the arrow
 * @param {'begin' | 'stop' | 'listen' | 'slower' | 'faster' | 'off'} [sign]
 */
export function writeWord(control, text, sign) {
  const word = document.createElement('span');
  word.textContent = text.replace(/^‹ | ›$/g, '');
  control.replaceChildren(word);
  const before = sign ?? (text.startsWith('‹ ') ? 'back' : null);
  if (before) control.insertAdjacentHTML('afterbegin', signSvg(before));
  if (text.endsWith(' ›')) control.insertAdjacentHTML('beforeend', signSvg('on'));
}
