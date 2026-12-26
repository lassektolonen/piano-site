/**
 * What the two pages that show the listening have in common (*Sound spectrum* in spectrum.js,
 * *Calibration* in calibration.js; docs/UI.md §8): the colours they draw with, and what is said
 * over the picture where the microphone does not listen or the sound is too loud for it.
 */

/** How long it is said that the input clips, after the last time it did: long enough to be read. */
const CLIPS_SAID_MS = 2000;

/** @typedef {Record<'paper' | 'desk' | 'ink' | 'graphite' | 'rule' | 'red' | 'heard' | 'white' | 'black' | 'font' | 'name' | 'remark', string>} Colours   `font`: of labels; `name`: larger; `remark`: as large, in italics */

/** The colours of the paper that lies there, and the writing of the pictures. @param {HTMLElement} root @returns {Colours} */
export function coloursOf(root) {
  const style = getComputedStyle(root);
  const token = (/** @type {string} */ name) => style.getPropertyValue(name).trim();
  return { paper: token('--paper'), desk: token('--desk'), ink: token('--ink'), graphite: token('--graphite'), rule: token('--rule'), red: token('--red'), heard: token('--heard'), white: token('--key-white'), black: token('--key-black'), font: `${token('--text-label')} ${token('--serif')}`, name: `${token('--text-small')} ${token('--serif')}`, remark: `italic ${token('--text-small')} ${token('--serif')}` };
}

/**
 * @typedef {Object} Notices
 * @property {(said: { text: string, again: boolean }) => void} status   what stands in the way of listening, empty where nothing does; `again`: it can be asked for again
 * @property {() => void} clipped   the sound is louder than the input can take
 */

/** @param {(name: 'status' | 'trouble' | 'again' | 'clips') => HTMLElement} part @returns {Notices} */
export function createNotices(part) {
  let clipsGo = 0;
  return {
    status({ text, again }) {
      part('status').textContent = text;
      part('trouble').hidden = text === '';
      part('again').hidden = !again;
    },
    clipped() {
      part('clips').hidden = false;
      clearTimeout(clipsGo);
      clipsGo = window.setTimeout(() => (part('clips').hidden = true), CLIPS_SAID_MS);
    },
  };
}
