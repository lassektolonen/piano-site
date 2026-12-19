/**
 * How large the staff is drawn (docs/UI.md §8, "Staff size").
 *
 * The size of the notation is the player's choice, as a share of the size of a printed piano
 * score, and it is the same in every layout: a smaller staff or a larger box holds more
 * systems, as a larger sheet of paper would. The renderer breaks the music into systems and
 * pages for the box itself (docs/decisions/D6-page-model.md).
 *
 * Pure module: no DOM.
 */

/**
 * The staff space at 100 %, in px: a staff 32 px high. A tablet's px is about 0.19 mm (132 to
 * the inch on an iPad), so that is a staff of 6.2 mm; printed piano music has 6 to 7 mm.
 */
export const STAFF_SPACE_PX = 8;

/** The sizes there are to choose from, in percent of that. */
export const SIZE_PERCENT = Object.freeze({ min: 70, max: 150, step: 5, default: 100 });

/** Height of one system of piano music with the room around it, in staff spaces. */
export const SYSTEM_SPACES = 20.3;

/** A line narrower than this many staff spaces cannot hold a full bar of dense music. */
export const MIN_LINE_SPACES = 48;

/**
 * @typedef {Object} Box   what the renderer lays the music out for
 * @property {number} width        px
 * @property {number} height       px
 * @property {number} staffSpace   px between two lines of the staff
 */

/**
 * The staff space for a box: the size chosen, held to what the box can carry (one system in
 * its height, one line of MIN_LINE_SPACES in its width).
 * @param {Object} room
 * @param {number} room.width     px
 * @param {number} room.height    px
 * @param {number} room.percent   the size chosen
 * @returns {number} px, rounded to a hundredth
 */
export function staffSpaceFor({ width, height, percent }) {
  const size = Math.min((STAFF_SPACE_PX * percent) / 100, height / SYSTEM_SPACES, width / MIN_LINE_SPACES);
  return Math.round(Math.max(size, 1) * 100) / 100;
}

/**
 * A size on the list of those there are: the nearest step, held to the range.
 * @param {number} percent
 */
export function sizeStep(percent) {
  const { min, max, step } = SIZE_PERCENT;
  if (!Number.isFinite(percent)) return SIZE_PERCENT.default;
  return Math.min(max, Math.max(min, Math.round(percent / step) * step));
}

/**
 * The size after a roll of the wheel that asked for `factor` times the size: the nearest step,
 * and the next step in that direction where the nearest is the size there was. A roll that was
 * meant (more than a hundredth) is not answered with nothing.
 * @param {number} percent   the size there is
 * @param {number} factor
 */
export function sizeRolled(percent, factor) {
  const from = sizeStep(percent);
  const to = sizeStep(percent * factor);
  if (to !== from || !Number.isFinite(factor) || factor <= 0 || Math.abs(Math.log(factor)) < 0.01) return to;
  return sizeStep(from + Math.sign(factor - 1) * SIZE_PERCENT.step);
}
