/**
 * The cover: the app's name on a paper label pasted on cloth, over the whole screen while the
 * app opens. It is written into index.html, so it stands from the first frame the page paints,
 * and the music is set under it. The same picture is the iPad's launch image
 * (`tools/launch-images.js`), so the system's picture and the page meet without a seam.
 *
 * It stays until it is touched, clicked or a key is pressed; it never leaves by itself. It
 * leaves as a page does: turned off to the left in `COVER_TURN_MS`, or at once where the
 * system asks for less motion. It is shown only when the page is loaded, not when the app
 * comes back to the screen. What waits for the score to be in sight (the microphone's
 * question) is told once the cover is gone.
 */

/** How long the cover takes to turn away, in ms (the style sheet's `--cover-turn-ms`). */
export const COVER_TURN_MS = 320;

/**
 * @typedef {Object} CoverElement   what of an element the cover uses
 * @property {HTMLElement['hidden']} hidden
 * @property {Pick<DOMTokenList, 'add' | 'remove'>} classList
 * @property {Pick<CSSStyleDeclaration, 'setProperty'>} style
 * @property {EventTarget['addEventListener']} addEventListener
 * @property {EventTarget['removeEventListener']} removeEventListener
 */

/**
 * @param {CoverElement} element   the cover in index.html
 * @param {Object} [how]
 * @param {Pick<EventTarget, 'addEventListener' | 'removeEventListener'>} [how.keys]   where keys are heard: the document
 * @param {() => boolean} [how.stillWanted] whether the system asks for less motion
 */
export function createCover(element, { keys = document, stillWanted = () => matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  let gone = element.hidden !== false;
  /** Whether it is out of sight: hidden, not only on its way. */
  let away = gone;
  /** @type {(() => void)[]} told once it is out of sight */
  const waiting = [];

  const hide = () => {
    if (away) return;
    away = true;
    element.hidden = true;
    element.classList.remove('leaving');
    for (const told of waiting.splice(0)) told();
  };

  const lift = () => {
    if (gone) return;
    gone = true;
    element.removeEventListener('pointerup', lift);
    keys.removeEventListener('keydown', lift, { capture: true });
    if (stillWanted()) return hide();
    element.style.setProperty('--cover-turn-ms', `${COVER_TURN_MS}ms`);
    element.classList.add('leaving');
    // Hidden once it has turned away; the timer stands in for a transition that never ends (a tab in the background).
    element.addEventListener('transitionend', hide, { once: true });
    setTimeout(hide, COVER_TURN_MS + 100);
  };

  if (!gone) {
    // A touch is taken when it ends, so that what comes up under the finger gets nothing of it.
    element.addEventListener('pointerup', lift);
    // A key goes on to do what it does as well.
    keys.addEventListener('keydown', lift, { capture: true });
  }

  return {
    /** Takes the cover away now. */
    lift,
    /** Whether the cover is still up (it may be turning away). */
    up: () => !gone,
    /**
     * Calls back once the cover is out of sight: at once if it is already.
     * @param {() => void} callback
     */
    whenGone(callback) {
      if (away) callback();
      else waiting.push(callback);
    },
  };
}
