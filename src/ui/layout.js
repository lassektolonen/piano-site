/**
 * Which of the three page layouts applies (docs/UI.md §3). CSS keys off the result through the
 * `data-layout` attribute, so the stylesheet and the script cannot disagree about it.
 *
 * Pure module: no DOM.
 */

/** @typedef {'tablet-landscape' | 'tablet-portrait' | 'laptop'} LayoutKind */

/** A window at least this wide, on a device with a mouse or trackpad, shows the page on a desk. */
export const LAPTOP_MIN_WIDTH = 1200;

/**
 * @param {Object} view
 * @param {number} view.width         px
 * @param {number} view.height        px
 * @param {boolean} view.finePointer  the primary pointer is a mouse or trackpad
 * @returns {LayoutKind}
 */
export function layoutKind({ width, height, finePointer }) {
  if (width <= height) return 'tablet-portrait';
  return finePointer && width >= LAPTOP_MIN_WIDTH ? 'laptop' : 'tablet-landscape';
}
