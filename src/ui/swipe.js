/**
 * A finger moved sideways across a page that is not the score (docs/UI.md §9, *Sideways*, and
 * §3, *The menu*): read as the score reads one (src/ui/touch.js), it goes on or back when it
 * went far enough or fast enough. Up and down the page scrolls: the page has
 * `touch-action: pan-y`. The mouse does not swipe: it has the words, and the keyboard its
 * arrow keys.
 *
 * Untested on device: run in headless Chrome only.
 */

import { createTouch } from './touch.js';

/**
 * @param {HTMLElement} page
 * @param {string} not                a selector: a touch that begins there is not a swipe
 * @param {(by: -1 | 1) => void} go   on (1, the finger moved to the left) or back
 */
export function readSwipes(page, not, go) {
  const touch = createTouch({ width: () => page.clientWidth });
  /** @param {PointerEvent} event */
  const finger = (event) => event.pointerType !== 'mouse';
  /** @param {PointerEvent} event */
  const point = (event) => ({ id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp });
  page.addEventListener('pointerdown', (event) => {
    if (!finger(event) || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest(not)) return;
    touch.down(point(event));
  });
  page.addEventListener('pointermove', (event) => {
    if (finger(event)) touch.move(point(event));
  });
  page.addEventListener('pointerup', (event) => {
    if (!finger(event)) return;
    const done = touch.up(point(event));
    if (done?.type === 'turn') go(done.by);
  });
  page.addEventListener('pointercancel', (event) => {
    if (finger(event)) touch.cancel();
  });
}
