/**
 * What the wheel and the trackpad mean on the page (docs/UI.md §8, "Turning and sizing by hand").
 *
 * The same rule as for the keys: sideways turns the page, up and down sizes the notation.
 * A roll or a two-finger stroke sideways turns one page, however long it runs on. A roll up
 * makes the notation larger, a roll down smaller; so do two fingers moved apart or together
 * on a trackpad, which a browser reports as a roll with the Ctrl key held.
 *
 * The page does not scroll (D6: pages), so the wheel has no other work there.
 *
 * This module only reads the rolls. It is told each one and answers with what the page should
 * do; the page (src/app.js) does it, and says when the wheel has come to rest.
 *
 * Untested on device: the distances below are set from what browsers are known to report for
 * a wheel notch and a trackpad, and tried with made-up events only.
 *
 * Pure module: no DOM.
 */

/** The wheel has come to rest when nothing was rolled for this long: a stroke's run-on is slower than this only at its very end. */
export const REST_MS = 180;

/** A stroke has a direction once it has gone this far. */
const AXIS_PX = 6;

/** A stroke sideways turns the page once it has gone this far. */
export const TURN_PX = 50;

/** What a browser means by a line and by a page, in px, where it reports a roll in those. */
const LINE_PX = 16;
const PAGE_PX = 400;

/**
 * How much a roll sizes, as the natural logarithm of the factor per px. A notch of a wheel
 * (100 px in Chrome, three lines in Firefox) is one or two steps of the size.
 */
export const SIZE_PER_PX = 0.0008;
/** Two fingers on a trackpad report far fewer px for the same intent, */
export const PINCH_PER_PX = 0.01;
/** and a wheel turned with Ctrl held, reported the same way, is held to this many px a roll. */
const PINCH_ROLL_PX = 10;

/**
 * @typedef {Object} Roll
 * @property {number} dx       as the browser reports it: positive is towards the next page
 * @property {number} dy       positive is down
 * @property {number} [mode]   0: px (the default), 1: lines, 2: pages
 * @property {boolean} [pinch] two fingers on a trackpad, or the wheel with Ctrl or Cmd held
 */

/**
 * @typedef {{ type: 'turn', by: -1 | 1 }
 *   | { type: 'scale', factor: number }
 *   | { type: 'size', factor: number }} WheelAct
 *   `turn`: the page turns by one.
 *   `scale`: the notation is shown this many times its size, for the time being.
 *   `size`: the wheel is at rest; the notation is to be this many times its size.
 */

export function createWheel() {
  /** @type {'x' | 'y' | null} what this stroke does; decided once, so a stroke that wanders does one thing */
  let axis = null;
  let x = 0;
  let y = 0;
  let turned = false;
  let factor = 1;

  return {
    /**
     * @param {Roll} roll
     * @returns {WheelAct | null} null: nothing to do for this roll
     */
    roll({ dx, dy, mode = 0, pinch = false }) {
      const unit = mode === 1 ? LINE_PX : mode === 2 ? PAGE_PX : 1;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
      if (axis === null) {
        x += dx * unit;
        y += dy * unit;
        if (pinch) axis = 'y';
        else if (Math.max(Math.abs(x), Math.abs(y)) >= AXIS_PX) axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
        else return null;
        // What was rolled before the direction was known counts.
        dx = x;
        dy = y;
        x = 0;
        y = 0;
      } else {
        dx *= unit;
        dy *= unit;
      }

      if (axis === 'x') {
        x += dx;
        if (turned || Math.abs(x) < TURN_PX) return null;
        turned = true;
        return { type: 'turn', by: x > 0 ? 1 : -1 };
      }
      if (dy === 0) return null;
      factor *= pinch ? Math.exp(-Math.sign(dy) * Math.min(Math.abs(dy), PINCH_ROLL_PX) * PINCH_PER_PX) : Math.exp(-dy * SIZE_PER_PX);
      return { type: 'scale', factor };
    },

    /**
     * The wheel has come to rest (nothing rolled for REST_MS).
     * @returns {WheelAct | null} the size to take, if the stroke sized
     */
    rest() {
      const sized = axis === 'y' && factor !== 1 ? /** @type {WheelAct} */ ({ type: 'size', factor }) : null;
      axis = null;
      x = 0;
      y = 0;
      turned = false;
      factor = 1;
      return sized;
    },
  };
}
