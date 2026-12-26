/**
 * The finger numbers of a chord, one above the other.
 *
 * The notation library sets the numbers of a chord in a column, but where a second has moved
 * a head aside it sets that head's number beside the column, on the row nearest the notes.
 * Two numbers side by side read as one of two figures ("15"). Here every number of a chord is
 * put in the one column, in the order of the notes: over the staff the lowest note's number
 * nearest the notes, under it the highest note's.
 *
 * Works on the drawing as text (the library's SVG), before it is put on a page or taken apart
 * into a figure, so that the page and the course's engraved bars agree. A number says which
 * note it belongs to (`data-startid`, asked of the library by `svgAdditionalAttribute`).
 *
 * Pure module: text in, text out.
 */

const TAGS = /<g\b([^>]*)>|<\/g>|<use\b[^>]*\btransform="translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/g;
const FING = /(<g\b[^>]*\bclass="fing[^"]*"[^>]*\bdata-startid="#([^"]+)"[^>]*>\s*<text\b[^>]*?\bx=")(-?[\d.]+)("\s+y=")(-?[\d.]+)(")/g;
/** A row of numbers stands this far from the next, in the number's own size, where the drawing has only one row to go by. */
const ROW = 1.04;

/**
 * @param {string} svg   a page or a line as the notation library draws it
 * @returns {string} the same with the numbers of each chord in one column
 */
export function stackFingers(svg) {
  if (!svg.includes('class="fing')) return svg;

  // Which chord each note is of, and how high its head stands.
  /** @type {Map<string, { chord: string, y: number }>} */
  const notes = new Map();
  /** @type {{ chord: string | null, note: string | null }[]} */
  const open = [];
  let chords = 0;
  for (const tag of svg.matchAll(TAGS)) {
    if (tag[0] === '</g>') open.pop();
    else if (tag[0].startsWith('<use')) {
      const note = open.findLast((group) => group.note !== null)?.note;
      const chord = open.findLast((group) => group.chord !== null)?.chord;
      if (note && chord && !notes.has(note)) notes.set(note, { chord, y: Number(tag[3]) });
    } else {
      const attrs = tag[1] ?? '';
      const cls = /\bclass="([^"]*)"/.exec(attrs)?.[1].split(/\s+/) ?? [];
      const group = { chord: cls.includes('chord') ? `chord-${(chords += 1)}` : null, note: cls.includes('note') ? (/\bid="([^"]*)"/.exec(attrs)?.[1] ?? null) : null };
      if (!attrs.trimEnd().endsWith('/')) open.push(group);
    }
  }

  // The numbers, by chord.
  /** @type {Map<string, { at: number, before: string, x: number, between: string, y: number, after: string, whole: string, head: number, size: number }[]>} */
  const byChord = new Map();
  for (const fing of svg.matchAll(FING)) {
    const note = notes.get(fing[2] ?? '');
    if (!note) continue;
    const size = Number(/font-size="([1-9][\d.]*)px"/.exec(svg.slice(fing.index, fing.index + 400))?.[1] ?? 0);
    const one = { at: fing.index, before: fing[1] ?? '', x: Number(fing[3]), between: fing[4] ?? '', y: Number(fing[5]), after: fing[6] ?? '', whole: fing[0], head: note.y, size };
    byChord.set(note.chord, [...(byChord.get(note.chord) ?? []), one]);
  }

  /** @type {{ at: number, whole: string, put: string }[]} */
  const moves = [];
  for (const numbers of byChord.values()) {
    const columns = new Map();
    for (const one of numbers) columns.set(one.x, (columns.get(one.x) ?? 0) + 1);
    if (columns.size < 2) continue;
    // The column most of them stand in; of two alike, the left one.
    const x = [...columns].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
    const rows = [...new Set(numbers.map((one) => one.y))].sort((a, b) => a - b);
    const gaps = rows.slice(1).map((y, index) => y - /** @type {number} */ (rows[index]));
    const size = Math.max(...numbers.map((one) => one.size));
    // The number set aside may stand a hair off the rows of the column: that is no row of its own.
    const whole = gaps.filter((gap) => gap >= size * 0.9);
    const step = whole.length > 0 ? Math.min(...whole) : size * ROW;
    if (!(step > 0)) continue;
    const mean = (/** @type {number[]} */ values) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const above = mean(numbers.map((one) => one.y)) < mean(numbers.map((one) => one.head));
    // From the notes outwards: over the staff the lowest note first, under it the highest.
    const outwards = [...numbers].sort((a, b) => (above ? b.head - a.head : a.head - b.head));
    // The column stands clear of the notes; a number set aside may stand lower, beside the highest head.
    const column = numbers.filter((one) => one.x === x || columns.get(x) === 1).map((one) => one.y);
    const nearest = above ? Math.max(...column) : Math.min(...column);
    outwards.forEach((one, place) => {
      const y = nearest + (above ? -1 : 1) * place * step;
      if (one.x !== x || one.y !== y) moves.push({ at: one.at, whole: one.whole, put: `${one.before}${x}${one.between}${y}${one.after}` });
    });
  }
  if (moves.length === 0) return svg;

  let out = '';
  let from = 0;
  for (const move of moves.sort((a, b) => a.at - b.at)) {
    out += svg.slice(from, move.at) + move.put;
    from = move.at + move.whole.length;
  }
  return out + svg.slice(from);
}
