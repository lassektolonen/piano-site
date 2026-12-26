/**
 * How large the staff is drawn (docs/UI.md §8, "Staff size").
 *
 * The size of the notation is the player's choice, as a share of the size of a printed piano
 * score, and it is the same in every layout: a smaller staff or a larger box holds more
 * systems, as a larger sheet of paper would. The renderer breaks the music into systems and
 * pages for the box itself (docs/decisions/D6-page-model.md). A piece that leaves its one page
 * partly empty is drawn larger, as a short piece is engraved in a book, as long as it stays on
 * the page (`largerFor`, `largestThat`; the renderer tries which).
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

/** How much larger than the size chosen a piece is drawn that has the room on its one page, at most. */
export const MOST_LARGER = 1.4;

/** Height of one system of piano music with the room around it, in staff spaces. */
export const SYSTEM_SPACES = 20.3;

/** A line narrower than this many staff spaces cannot hold a full bar of dense music. */
export const MIN_LINE_SPACES = 48;

/**
 * @typedef {Object} Box   what the renderer lays the music out for
 * @property {number} width        px
 * @property {number} height       px
 * @property {number} staffSpace   px between two lines of the staff
 * @property {Larger} [larger]     the sizes a piece may take that has one page only; without it the size is as it is
 */

/**
 * @typedef {Object} Larger
 * @property {number} height            px, the height the piece is to have room in: the box with the keyboard strip under it, there or not, so that a piece has one size in both modes
 * @property {readonly number[]} spaces   staff spaces, from the smallest to the largest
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
 * The sizes a piece may take that leaves its one page partly empty: each step over the size
 * chosen, up to `MOST_LARGER` times it and to the largest there is.
 * @param {Object} room
 * @param {number} room.width     px
 * @param {number} room.height    px, what `Larger` says
 * @param {number} room.percent   the size chosen
 * @returns {Larger}
 */
export function largerFor({ width, height, percent }) {
  const { max, step } = SIZE_PERCENT;
  const spaces = [];
  for (let to = percent + step; to <= Math.min(max, percent * MOST_LARGER); to += step) {
    const space = staffSpaceFor({ width, height, percent: to });
    // What the box holds no larger is not tried twice.
    if (space > (spaces.at(-1) ?? staffSpaceFor({ width, height, percent }))) spaces.push(space);
  }
  return { height, spaces };
}

/**
 * The largest size that fits, of sizes that fit up to one of them: found in few tries, since each is a layout,
 * and in one where none does.
 * @param {readonly number[]} spaces   from the smallest to the largest
 * @param {(space: number) => boolean} fits
 * @returns {number | null} null when none does
 */
export function largestThat(spaces, fits) {
  let from = 0;
  let to = spaces.length;
  while (from < to) {
    // The next size first: a page that is full stays as it is, and one try tells that.
    const middle = to === spaces.length && from === 0 ? 0 : (from + to) >> 1;
    if (fits(/** @type {number} */ (spaces[middle]))) from = middle + 1;
    else to = middle;
  }
  return spaces[from - 1] ?? null;
}

/** Whether two boxes ask for one layout. @param {Box} a @param {Box} b */
export const sameBox = (a, b) => boxKey(a) === boxKey(b);

/** A box by name: what is laid out for one name is laid out alike. @param {Box} box */
export const boxKey = ({ width, height, staffSpace, larger }) => `${width}x${height}@${staffSpace}${larger ? `+${larger.spaces.length}/${larger.height}` : ''}`;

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
