/**
 * A small picture of a piano's 88 keys with one key marked: where the key is that a tuning
 * run asks for (Settings › Technical › Calibration).
 */

const SVG = 'http://www.w3.org/2000/svg';
/** The lowest and the highest key of a piano, MIDI note numbers. */
const LOW = 21;
const HIGH = 108;
/** A white key's width and length and a black key's, in the picture's own units. */
const WHITE = { width: 10, length: 34 };
const BLACK = { width: 6, length: 21 };

/** @param {number} pitch */
const isBlack = (pitch) => [1, 3, 6, 8, 10].includes(pitch % 12);

/**
 * Where each key lies, from the left.
 * @returns {{ pitch: number, black: boolean, x: number }[]} `x`: a key's left edge
 */
export function pictureKeys() {
  /** @type {{ pitch: number, black: boolean, x: number }[]} */
  const keys = [];
  let whites = 0;
  for (let pitch = LOW; pitch <= HIGH; pitch += 1) {
    if (isBlack(pitch)) {
      keys.push({ pitch, black: true, x: whites * WHITE.width - BLACK.width / 2 });
    } else {
      keys.push({ pitch, black: false, x: whites * WHITE.width });
      whites += 1;
    }
  }
  return keys;
}

/**
 * @param {string} name
 * @param {Record<string, string | number>} attrs
 */
function make(name, attrs) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

/**
 * @param {number} marked   the key to mark, MIDI note number
 * @returns {SVGElement}
 */
export function keyPicture(marked) {
  const keys = pictureKeys();
  const whites = keys.filter((key) => !key.black);
  const width = whites.length * WHITE.width;
  const svg = make('svg', { viewBox: `-1 -1 ${width + 2} ${WHITE.length + 2}`, role: 'img', 'aria-hidden': 'true', preserveAspectRatio: 'xMinYMid meet' });
  for (const key of whites) svg.append(make('rect', { class: key.pitch === marked ? 'white marked' : 'white', x: key.x, y: 0, width: WHITE.width, height: WHITE.length }));
  for (const key of keys.filter((one) => one.black)) svg.append(make('rect', { class: key.pitch === marked ? 'black marked' : 'black', x: key.x, y: 0, width: BLACK.width, height: BLACK.length }));
  return svg;
}
