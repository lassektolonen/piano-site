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
 *
 * The touch that takes it away does nothing else. A browser sends a click once a touch has
 * ended, to whatever lies under the finger by then: `takeClick` takes that click.
 */

/** How long the cover takes to turn away, in ms (the style sheet's `--cover-turn-ms`). */
export const COVER_TURN_MS = 320;

/** How long after the end of a touch its click may come, in ms. */
export const CLICK_FOLLOWS_MS = 400;

/**
 * Takes the click that follows the end of a touch, before anything on the page hears it, so
 * that what the touch brought into sight gets nothing of it. A touch that moved sends no
 * click: the wait ends by itself.
 * @param {Pick<EventTarget, 'addEventListener' | 'removeEventListener'>} [clicks]   where a click is heard first: the window
 */
export function takeClick(clicks = window) {
  /** @param {Event} event */
  const take = (event) => {
    event.stopPropagation();
    event.preventDefault();
    over();
  };
  clicks.addEventListener('click', take, { capture: true });
  const timer = setTimeout(over, CLICK_FOLLOWS_MS);
  /** The click has come, or the time for it has passed. */
  function over() {
    clearTimeout(timer);
    clicks.removeEventListener('click', take, { capture: true });
  }
}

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
 * @param {Pick<EventTarget, 'addEventListener' | 'removeEventListener'>} [how.clicks]   where a click is heard first: the window
 * @param {() => boolean} [how.stillWanted] whether the system asks for less motion
 */
export function createCover(element, { keys = document, clicks = window, stillWanted = () => matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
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
    element.removeEventListener('pointerup', touched);
    keys.removeEventListener('keydown', lift, { capture: true });
    if (stillWanted()) return hide();
    element.style.setProperty('--cover-turn-ms', `${COVER_TURN_MS}ms`);
    element.classList.add('leaving');
    // Hidden once it has turned away; the timer stands in for a transition that never ends (a tab in the background).
    element.addEventListener('transitionend', hide, { once: true });
    setTimeout(hide, COVER_TURN_MS + 100);
  };

  /** A touch on the cover ended: its click is taken with it. */
  function touched() {
    takeClick(clicks);
    lift();
  }

  if (!gone) {
    // A touch is taken when it ends, and its click with it, so that what comes up under the finger gets nothing of it.
    element.addEventListener('pointerup', touched);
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
