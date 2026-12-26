/**
 * A figure of the course's later stages: real bars of music, engraved by the notation library
 * beforehand (tools/course-figures.js) and kept in parts (engravings.js), put together here as
 * SVG text in the page's colours, like the drawings of figures.js.
 *
 * Pure module: strings only, no DOM.
 */

import { ENGRAVINGS, OUTLINES } from './engravings.js';

/**
 * An engraving in parts. Its units: a staff space is 18.
 * @typedef {Object} Engraving
 * @property {[number, number]} size      width and height
 * @property {[number, number]} at        where the music begins: the margin
 * @property {string} signs               every sign, `|` between them: its code point, x, y, its size, and for a turned one the angle and the point it turns about
 * @property {Record<string, string>} lines   paths drawn as lines, by their thickness and, after a space, their dashes
 * @property {string} shapes              one path of everything filled: beams, slurs, dots
 * @property {[number, number, number, string, string, string][]} words   x, y, size, `it` or `b` or nothing, anchor, the words
 */

/** A staff space of an engraving to that of the staves in figures.js, as they are shown. */
const SCALE = 0.62;

/** @param {string} text */
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Whether there is an engraving of that name. @param {string} name */
export const isEngraved = (name) => name in ENGRAVINGS;

/**
 * @param {string} name    of an engraving
 * @param {string} title   what it shows, in words, for a screen reader
 * @returns {string} SVG text; nothing for a name that has no engraving
 */
export function engravedSvg(name, title) {
  const one = ENGRAVINGS[name];
  if (!one) return '';
  const [width, height] = one.size;
  const signs = one.signs.split('|').filter(Boolean).map((sign) => {
    const [code = '', x, y, size, angle, aboutX, aboutY] = sign.split(' ');
    const turn = angle === undefined ? '' : `rotate(${angle} ${aboutX} ${aboutY}) `;
    const scale = Number(size) / 10;
    return `<path d="${OUTLINES[code]}" transform="${turn}translate(${x} ${y}) scale(${scale} ${-scale})"/>`;
  });
  const lines = Object.entries(one.lines).map(([key, d]) => {
    const [thick, dashes] = key.split(' ');
    return `<path class="s-ink" stroke-width="${thick}"${dashes ? ` stroke-dasharray="${dashes}"` : ''} d="${d}"/>`;
  });
  const words = one.words.map(([x, y, size, style, anchor, text]) => `<text${style ? ` class="${style}"` : ''} x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}">${esc(text)}</text>`);
  return `<svg class="fig engraved" viewBox="0 0 ${width} ${height}" width="${Math.round(width * SCALE)}" height="${Math.round(height * SCALE)}" role="img" aria-label="${esc(title)}"><g class="f-ink" transform="translate(${one.at.join(' ')})">${lines.join('')}<path d="${one.shapes}"/>${signs.join('')}${words.join('')}</g></svg>`;
}
