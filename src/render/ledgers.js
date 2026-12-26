/**
 * Where a wrong key is written, so that it is read at a glance and not counted out on a ladder
 * of ledger lines (docs/UI.md §4). Lengths are the page's own units, y grows downwards.
 *
 * Pure module: no DOM.
 */

/** A wrong key keeps to its note's staff with so many ledger lines, and to any staff with so many; further off it is written an octave nearer. */
const LEDGERS = { own: 2, most: 3 };

/** How many ledger lines a note at y needs on a staff. @param {{ top: number, bottom: number, space: number }} staff @param {number} y */
const ledgersAt = ({ top, bottom, space }, y) => Math.max(0, Math.floor((y < top ? top - y : y - bottom) / space + 0.25));

/**
 * Where a wrong key is written: on the staff of its note while it needs two ledger lines there
 * at the most; else on the staff of the system where it needs the fewest; and where that is
 * still more than three, one octave nearer or two, as printed music writes what lies far off
 * the staff.
 * @param {readonly { top: number, bottom: number, space: number, y: number }[]} staves   the staves it can stand on, its note's own first: their lines, and where the key stands on each
 * @returns {{ staff: number, y: number, octaves: number }} which of them, the place, and how many octaves higher it sounds than it is written (lower: negative)
 */
export function wrongPlace(staves) {
  const lines = staves.map((staff) => ledgersAt(staff, staff.y));
  const staff = /** @type {number} */ (lines[0]) <= LEDGERS.own ? 0 : lines.indexOf(Math.min(...lines));
  const on = /** @type {{ top: number, bottom: number, space: number, y: number }} */ (staves[staff]);
  const above = on.y < on.top;
  const octave = (on.space * 7) / 2;
  let { y } = on;
  let octaves = 0;
  while (ledgersAt(on, y) > LEDGERS.most && Math.abs(octaves) < 2) {
    y += above ? octave : -octave;
    octaves += above ? 1 : -1;
  }
  return { staff, y, octaves };
}
