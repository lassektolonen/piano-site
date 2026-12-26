/**
 * The course's drawings as the page takes them: fetched when a page wants one, kept for the next
 * time, and handed over as SVG text to be put into the page, where they take the paper's colours
 * as a picture behind an `img` could not.
 */

import { PICTURES } from '../course/pictures.js';

/** Asked for before, by name. @type {Map<string, Promise<string | null>>} */
const asked = new Map();

/** @param {string} address @returns {Promise<string | null>} */
async function read(address) {
  try {
    const response = await fetch(address);
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

/**
 * @param {string | undefined} name   of a drawing (src/course/pictures.js)
 * @returns {Promise<string | null>} its SVG text; null where there is none of that name, or it cannot be had now
 */
export function pictureSvg(name) {
  const address = name === undefined ? undefined : PICTURES[name];
  if (name === undefined || address === undefined) return Promise.resolve(null);
  let svg = asked.get(name);
  if (!svg) {
    svg = read(address);
    asked.set(name, svg);
    // One that could not be had is asked for again the next time.
    svg.then((text) => {
      if (text === null) asked.delete(name);
    });
  }
  return svg;
}
