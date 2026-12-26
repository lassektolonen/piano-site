/**
 * The marks of practice as they are drawn on a page (docs/UI.md §4): the wash or the caret
 * where the music waits, the names of the notes to play, a wrong key as a hollow notehead
 * beside the right one, what a run in Play came to at a step, the tempo written where it changed, and the bracket over bars that are looped.
 *
 * Everything here is drawn into the page's own SVG, in the page's own units, from where the
 * renderer put the notes and the staff lines, so a mark moves and grows with its page. The
 * marks are pencil: thin strokes drawn here, not glyphs of the music font. Which marks there
 * are is decided elsewhere (src/render/notation.js keeps them, the session says them).
 */

import { wrongPlace } from './ledgers.js';

const SVG = 'http://www.w3.org/2000/svg';

/** The wash behind the notes to play now, in staff spaces: how far it reaches past the noteheads and past the staves. */
export const WASH = { beside: 0.6, beyond: 1.6, corner: 0.35 };

/** The caret over the notes to play now, in staff spaces. */
const CARET = { half: 0.55, height: 0.75, clear: 0.55 };

/** The names of the notes to play now, in staff spaces: the size of the letters, from one line to the next, and the room kept to the music. */
const NAME = { size: 1.9, lead: 2.0, clear: 0.5, sign: 0.6 };

/** A wrong key's notehead, in staff spaces: half its width and height, its tilt in degrees, the room it keeps, and the figure of one that is written octaves nearer. */
const HEAD = { rx: 0.64, ry: 0.42, tilt: -22, gap: 0.5, signGap: 0.22, ledger: 0.38, figure: { size: 1.5, clear: 0.75 } };

/**
 * The signs, drawn with a pencil: strokes in a box whose unit is the staff space, the note's
 * line at y 0, the sign's left edge at x 0. Each: its width, and its strokes with their widths.
 * @type {Record<string, { width: number, strokes: [string, number][] }>}
 */
const SIGNS = {
  sharp: {
    width: 0.98,
    strokes: [
      ['M0.3 -1.3 V1.42 M0.68 -1.42 V1.3', 0.09],
      ['M0.02 -0.34 L0.96 -0.64 M0.02 0.64 L0.96 0.34', 0.27],
    ],
  },
  natural: {
    width: 0.66,
    strokes: [
      ['M0.1 -1.42 V0.62 M0.56 -0.62 V1.42', 0.09],
      ['M0.1 -0.36 L0.56 -0.6 M0.1 0.6 L0.56 0.36', 0.25],
    ],
  },
  flat: {
    width: 0.8,
    strokes: [
      ['M0.1 -1.8 V0.56', 0.09],
      ['M0.1 -0.18 C0.42 -0.62 0.86 -0.46 0.74 -0.04 C0.66 0.24 0.34 0.42 0.1 0.56', 0.14],
    ],
  },
  'double-sharp': {
    width: 0.9,
    strokes: [['M0.06 -0.4 L0.84 0.4 M0.06 0.4 L0.84 -0.4', 0.2]],
  },
  'double-flat': {
    width: 1.42,
    strokes: [
      ['M0.1 -1.8 V0.56 M0.72 -1.8 V0.56', 0.09],
      ['M0.1 -0.18 C0.42 -0.62 0.86 -0.46 0.74 -0.04 C0.66 0.24 0.34 0.42 0.1 0.56 M0.72 -0.18 C1.04 -0.62 1.48 -0.46 1.36 -0.04 C1.28 0.24 0.96 0.42 0.72 0.56', 0.14],
    ],
  },
};

/**
 * @typedef {Object} WrongNote   a wrong key to draw
 * @property {number} step       the step it was struck at: the wrong keys of one step stand together
 * @property {string} beside     the note it is drawn beside, by id
 * @property {readonly string[]} waited   the notes that were waited for at its step, by id
 * @property {number} lines      places on the staff above that note; below it, negative
 * @property {number} line       its own place on the staves, middle C 28
 * @property {string | null} sign
 * @property {boolean} [certain] false: it was only heard
 * @property {number} [pitch]    the key, written on the mark for whoever looks at the page from outside
 */

/**
 * @typedef {Object} NoteName   a note to name
 * @property {string} ref
 * @property {string} letter
 * @property {string | null} sign
 */

/**
 * @param {string} name
 * @param {Record<string, string | number>} attrs
 */
function make(name, attrs) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

/** @param {Element | null | undefined} element @returns {DOMRect | null} its box in the page's units; null for nothing, or for something not drawn */
function boxOf(element) {
  if (!element) return null;
  const box = /** @type {SVGGraphicsElement} */ (element).getBBox();
  return box.width === 0 && box.height === 0 ? null : box;
}

/** The y of a staff line, read from its path ("M0 961 L4452 961"). @param {Element} line */
function lineY(line) {
  const found = /^M\s*-?[\d.]+[\s,]+(-?[\d.]+)/.exec(line.getAttribute('d') ?? '');
  return found ? Number(found[1]) : Number.NaN;
}

/**
 * The lines of staves, top to bottom.
 * @param {readonly (Element | null)[]} staves
 * @returns {{ top: number, bottom: number, space: number } | null}
 */
function linesOf(staves) {
  const lines = staves.flatMap((staff) => [...(staff?.querySelectorAll(':scope > path') ?? [])]).map(lineY).filter(Number.isFinite).sort((a, b) => a - b);
  const top = lines[0];
  const second = lines[1];
  const bottom = lines.at(-1);
  if (top === undefined || second === undefined || bottom === undefined) return null;
  return { top, bottom, space: second - top };
}

/** @param {Element} note @returns {DOMRect} the box of its head */
const headOf = (note) => /** @type {SVGGraphicsElement} */ (note.querySelector('g.notehead') ?? note).getBBox();

/** A note with its stem: a chord's stem belongs to the chord. @param {Element} note */
const wholeOf = (note) => (note.parentElement?.classList.contains('chord') ? note.parentElement : note);

/**
 * How far the music reaches up and down in a column of the page: the notes given with their
 * stems, and the fingerings that stand over or under them.
 * @param {readonly Element[]} notes
 * @param {number} left @param {number} right   the column
 * @returns {{ top: number, bottom: number }}
 */
function reachOf(notes, left, right) {
  const boxes = [...new Set(notes.map(wholeOf))].map(boxOf);
  const measures = new Set(notes.map((note) => note.closest('g.measure')));
  for (const measure of measures) {
    // Fingerings that are put away (src/render/notation.js, `fingering`) are not kept clear of.
    if (measure?.closest('[data-fingering="hidden"]')) continue;
    const seen = measure?.closest('[data-fingering="printed"]') ? 'g.fing:not(.suggested)' : 'g.fing';
    for (const fing of measure?.querySelectorAll(seen) ?? []) {
      const box = boxOf(fing);
      if (box && box.x < right && box.x + box.width > left) boxes.push(box);
    }
  }
  const found = boxes.filter((box) => box !== null);
  return { top: Math.min(...found.map((box) => box.y)), bottom: Math.max(...found.map((box) => box.y + box.height)) };
}

/**
 * A sign, drawn at a size.
 * @param {string} sign
 * @param {number} x      its left edge
 * @param {number} y      the line of its note
 * @param {number} unit   the size of its box's unit, in the page's units
 * @returns {{ element: SVGElement, width: number } | null}
 */
function signAt(sign, x, y, unit) {
  const shape = SIGNS[sign];
  if (!shape) return null;
  const group = make('g', { class: 'sign', transform: `translate(${x} ${y}) scale(${unit})` });
  for (const [d, width] of shape.strokes) group.append(make('path', { d, 'stroke-width': width }));
  return { element: group, width: shape.width * unit };
}

/**
 * Where the music waits: the column of the notes to play now.
 * @param {readonly Element[]} notes   the notes to play now, on one page
 * @param {boolean} system             the mark is as high as the whole system; without it, as the staves the notes stand on
 * @returns {{ margin: Element, left: number, right: number, top: number, bottom: number, space: number } | null}
 */
function columnOf(notes, system) {
  const first = notes[0];
  const margin = first?.closest('g.page-margin');
  if (!first || !margin) return null;
  const staves = system ? [...(first.closest('g.measure')?.querySelectorAll(':scope > g.staff') ?? [])] : [...new Set(notes.map((note) => note.closest('g.staff')))];
  const lines = linesOf(staves);
  if (!lines) return null;
  const heads = notes.map(headOf);
  return { margin, left: Math.min(...heads.map((head) => head.x)), right: Math.max(...heads.map((head) => head.x + head.width)), ...lines };
}

/**
 * The wash behind the notes to play now: as wide as their noteheads and a little more, as
 * high as the system they stand in, or as the staves they stand on where one hand is
 * practised alone. It lies under the music.
 * @param {readonly Element[]} notes
 * @param {boolean} system
 * @returns {SVGElement | null} the mark, in the page; null when there is nothing to lay it behind
 */
export function layWash(notes, system) {
  const column = columnOf(notes, system);
  if (!column) return null;
  const { margin, left, right, top, bottom, space } = column;
  const rect = make('rect', {
    class: 'wash',
    x: left - WASH.beside * space,
    y: top - WASH.beyond * space,
    width: right - left + 2 * WASH.beside * space,
    height: bottom - top + 2 * WASH.beyond * space,
    rx: WASH.corner * space,
  });
  margin.prepend(rect);
  return rect;
}

/**
 * The caret over the notes to play now: a small pencil wedge that points down at them, above
 * the staff and above whatever of them reaches higher.
 * @param {readonly Element[]} notes
 * @param {boolean} system
 * @returns {SVGElement | null}
 */
export function drawCaret(notes, system) {
  const column = columnOf(notes, system);
  if (!column) return null;
  const { margin, left, right, top, space } = column;
  const x = (left + right) / 2;
  // It stands over the uppermost staff of its column: what stands on that staff lifts it, the notes of a staff below do not.
  const upper = notes.filter((note) => linesOf([note.closest('g.staff')])?.top === top);
  const reach = upper.length > 0 ? reachOf(upper, left, right) : { top };
  const tip = Math.min(top - 1.1 * space, reach.top - CARET.clear * space);
  const caret = make('path', { class: 'caret', d: `M${x - CARET.half * space} ${tip - CARET.height * space} L${x} ${tip} L${x + CARET.half * space} ${tip - CARET.height * space}`, 'stroke-width': 0.16 * space });
  margin.append(caret);
  return caret;
}

/**
 * The names of the notes to play now: over the upper staff, under a lower one, one above the
 * other as the notes of a chord stand, clear of the wash, the stems and the fingerings.
 * @param {readonly { note: Element, name: NoteName }[]} named   on one page, lowest first
 * @returns {SVGElement | null}
 */
export function drawNames(named) {
  const margin = named[0]?.note.closest('g.page-margin');
  if (!margin) return null;
  const group = make('g', { class: 'names' });
  margin.append(group);
  /** @type {Map<Element, { note: Element, name: NoteName }[]>} */
  const byStaff = new Map();
  for (const entry of named) {
    const staff = entry.note.closest('g.staff');
    if (staff) byStaff.set(staff, [...(byStaff.get(staff) ?? []), entry]);
  }
  for (const [staff, entries] of byStaff) {
    const lines = linesOf([staff]);
    if (!lines) continue;
    const { top, bottom, space } = lines;
    const notes = entries.map((entry) => entry.note);
    const heads = notes.map(headOf);
    const left = Math.min(...heads.map((head) => head.x));
    const right = Math.max(...heads.map((head) => head.x + head.width));
    const x = (left + right) / 2;
    const reach = reachOf(notes, left - space, right + space);
    // The first staff of its bar has its names above it; a staff under another has them below.
    const above = staff === staff.parentElement?.querySelector(':scope > g.staff');
    const size = NAME.size * space;
    const from = above ? Math.min(top - WASH.beyond * space, reach.top) - NAME.clear * space : Math.max(bottom + WASH.beyond * space, reach.bottom) + NAME.clear * space + 0.72 * size;
    // Lowest first: above the staff the lowest name is the nearest, below it the highest is.
    const order = above ? entries : entries.toReversed();
    order.forEach(({ name }, index) => {
      const y = from + (above ? -1 : 1) * index * NAME.lead * space;
      const letter = make('text', { x, y, 'font-size': size, 'text-anchor': 'middle' });
      letter.textContent = name.letter;
      group.append(letter);
      if (name.sign === null) return;
      const width = /** @type {SVGTextElement} */ (letter).getComputedTextLength();
      const sign = signAt(name.sign, x + width / 2 + 0.12 * space, y - 0.3 * size, NAME.sign * space);
      if (!sign) return;
      // Letter and sign are centred over the note as one.
      const shift = (sign.width + 0.12 * space) / 2;
      letter.setAttribute('x', String(x - shift));
      sign.element.setAttribute('transform', `translate(${x + width / 2 + 0.12 * space - shift} ${y - 0.3 * size}) scale(${NAME.sign * space})`);
      group.append(sign.element);
    });
  }
  return group;
}

/** The clefs by the first letters of their glyph's name (SMuFL): the place of the line they stand on, middle C 28. Clefs with an octave sign are not among them. */
/** @type {Readonly<Record<string, number>>} */
const CLEF_LINES = Object.freeze({ E050: 32, E07A: 32, E062: 24, E07C: 24, E05C: 28, E07B: 28 });

/**
 * Where a place on the staves lies on a staff, by the clef that holds at a point of its system.
 * @param {Element} staff
 * @param {number} line     the place, middle C 28
 * @param {number} x        the point
 * @param {number} space    from one staff line to the next
 * @returns {number | null} null where the clef is none of those known, or something in the system is written an octave off
 */
function placeOnStaff(staff, line, x, space) {
  const system = staff.closest('g.system');
  if (!system || system.querySelector('g.octave')) return null;
  const number = [.../** @type {Element} */ (staff.parentElement).querySelectorAll(':scope > g.staff')].indexOf(staff);
  /** @type {number | null} */
  let y = null;
  let last = -Infinity;
  for (const measure of system.querySelectorAll('g.measure')) {
    for (const use of measure.querySelectorAll(':scope > g.staff')[number]?.querySelectorAll('g.clef use') ?? []) {
      const at = /translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/.exec(use.getAttribute('transform') ?? '');
      if (!at || Number(at[1]) > x || Number(at[1]) <= last) continue;
      last = Number(at[1]);
      const own = CLEF_LINES[/#(E[0-9A-F]{3})/.exec(use.getAttribute('xlink:href') ?? use.getAttribute('href') ?? '')?.[1] ?? ''];
      y = own === undefined ? null : Number(at[2]) - ((line - own) * space) / 2;
    }
  }
  return y;
}

/**
 * The staff a wrong key is written on, and where (`wrongPlace`).
 * @param {Element} note   the note it is counted from
 * @param {WrongNote} mark
 * @returns {{ staff: Element, y: number, octaves: number } | null}
 */
export function placeWrong(note, mark) {
  const own = note.closest('g.staff');
  const lines = linesOf([own]);
  if (!own || !lines) return null;
  const head = headOf(note);
  const staves = [{ element: own, ...lines, y: head.y + head.height / 2 - (mark.lines * lines.space) / 2 }];
  for (const element of own.parentElement?.querySelectorAll(':scope > g.staff') ?? []) {
    const theirs = element === own ? null : linesOf([element]);
    const y = theirs && placeOnStaff(element, mark.line, head.x, theirs.space);
    if (theirs && y !== null) staves.push({ element, ...theirs, y });
  }
  const { staff, y, octaves } = wrongPlace(staves);
  return { staff: /** @type {{ element: Element }} */ (staves[staff]).element, y, octaves };
}

/**
 * The wrong keys of one step on one staff: hollow noteheads at the pitches that were struck,
 * to the right of the notes that were waited for, each with the sign it needs and with ledger
 * lines where it stands off the staff. They stand in one column where they have room, and in
 * a further one where they would touch. One that is written an octave nearer than it sounds,
 * or two, has a small *8* or *15* on its outer side.
 * @param {Element} staff
 * @param {readonly { note: Element, mark: WrongNote, y: number, octaves: number }[]} wrong   in the order they were struck, each with the note it is counted from and its place on the staff (`placeWrong`)
 * @param {readonly Element[]} waited            the notes waited for at that step, on this page
 * @returns {SVGElement | null}
 */
export function drawWrong(staff, wrong, waited) {
  const margin = staff.closest('g.page-margin');
  const lines = linesOf([staff]);
  if (!margin || !lines) return null;
  const { top, bottom, space } = lines;
  // To the right of everything of the step that stands on this staff (heads, and the dots after them), and of the notes it is counted from.
  const beside = [...wrong.map(({ note }) => note), ...waited.filter((note) => note.closest('g.staff') === staff)];
  const edge = Math.max(...beside.flatMap((note) => [headOf(note), boxOf(note.querySelector('g.dots'))]).map((box) => (box ? box.x + box.width : -Infinity)));

  const group = make('g', { class: 'wrong' });
  const rx = HEAD.rx * space;
  /** The columns so far: whether it keeps room for signs, and the places taken in it, each with the room it needs over and under it. */
  /** @type {{ signs: boolean, taken: { y: number, room: number }[] }[]} */
  const columns = [];
  let x = edge + HEAD.gap * space;
  /** @type {number[]} where each column's heads are centred */
  const centres = [];
  const signRoom = Math.max(...Object.values(SIGNS).map((shape) => shape.width)) * space + HEAD.signGap * space;

  for (const { mark, y, octaves } of wrong) {
    const signed = mark.sign !== null;
    // The first column where it touches nothing: a space from every head, clear of every sign and figure, and with room for its own.
    const room = (signed || octaves !== 0 ? 2.9 : 0.9) * space;
    let at = columns.findIndex((column) => column.signs === signed && column.taken.every((other) => Math.abs(other.y - y) >= Math.max(other.room, room)));
    if (at === -1) {
      at = columns.length;
      columns.push({ signs: signed, taken: [] });
      centres.push(x + (signed ? signRoom : 0) + rx);
      x += (signed ? signRoom : 0) + 2 * rx + HEAD.signGap * space;
    }
    /** @type {{ taken: { y: number, room: number }[] }} */ (columns[at]).taken.push({ y, room });
    const cx = /** @type {number} */ (centres[at]);
    const one = make('g', { class: 'wrong-note', 'data-pitch': mark.pitch ?? '' });
    // Ledger lines, from the staff out to the head.
    for (let line = top - space; line >= y - space / 4; line -= space) one.append(make('path', { class: 'ledger', d: `M${cx - rx - HEAD.ledger * space} ${line} H${cx + rx + HEAD.ledger * space}`, 'stroke-width': 0.1 * space }));
    for (let line = bottom + space; line <= y + space / 4; line += space) one.append(make('path', { class: 'ledger', d: `M${cx - rx - HEAD.ledger * space} ${line} H${cx + rx + HEAD.ledger * space}`, 'stroke-width': 0.1 * space }));
    one.append(make('ellipse', { class: 'head', cx, cy: y, rx, ry: HEAD.ry * space, transform: `rotate(${HEAD.tilt} ${cx} ${y})`, 'stroke-width': 0.15 * space }));
    if (mark.sign !== null) {
      const shape = SIGNS[mark.sign];
      const sign = shape && signAt(mark.sign, cx - rx - HEAD.signGap * space - shape.width * space, y, space);
      if (sign) one.append(sign.element);
    }
    if (octaves !== 0) {
      const figure = make('text', { class: 'octaves', x: cx, y: octaves > 0 ? y - HEAD.figure.clear * space : y + (HEAD.figure.clear + 0.68 * HEAD.figure.size) * space, 'font-size': HEAD.figure.size * space, 'text-anchor': 'middle' });
      figure.textContent = Math.abs(octaves) === 1 ? '8' : '15';
      one.append(figure);
    }
    group.append(one);
  }
  margin.append(group);
  return group;
}

/** A mark over a step, in staff spaces: how far over the staff and over what stands on it, its height, how far to either side the page is kept clear, its ring, and the dot of a note early or late: how large, and how far from the tick. */
const STEP = { above: 1.1, clear: 0.7, tick: 0.9, span: 1.7, ring: 0.26, dot: 0.27, off: 0.75 };

/** The comma of a pause, in staff spaces: how far before the note's head it stands. */
const COMMA = { before: 1.5 };

/**
 * What the review of a run in Play found at a step, over the staff at the step: a tick with a
 * ring on it where the step was not played whole or was left out; a tick, where the click
 * came, with a dot before it or after it where the step was early or late; a comma, the breath mark of
 * printed music, a little before a step that the playing paused at. It stands above everything
 * the step has there (stems, fingerings). With both hands played the marks stand in one row
 * over the system's upper staff, whichever hand the step is in.
 * @param {Element} note      the step's highest note
 * @param {'missed' | 'paused' | 'early' | 'late'} kind
 * @param {boolean} [system]  over the system's upper staff; without it, over the staff the note stands on
 * @returns {SVGElement | null}
 */
export function drawStepMark(note, kind, system = false) {
  const margin = note.closest('g.page-margin');
  const own = note.closest('g.staff');
  const upper = system ? (note.closest('g.measure')?.querySelector(':scope > g.staff') ?? own) : own;
  const lines = linesOf([upper]);
  if (!margin || !lines) return null;
  const { top, space } = lines;
  const head = headOf(note);
  const cx = head.x + head.width / 2;
  // Over the staff, and over whatever the step has above it there.
  const reach = upper === own ? reachOf([note], cx - STEP.span * space, cx + STEP.span * space) : { top };
  const foot = Math.min(top - STEP.above * space, reach.top - STEP.clear * space);
  const middle = foot - (STEP.tick * space) / 2;
  const group = make('g', { class: `step-mark ${kind}` });
  if (kind === 'paused') {
    const x = head.x - COMMA.before * space;
    const y = middle - 0.15 * space;
    group.append(make('circle', { class: 'dot', cx: x, cy: y, r: 0.21 * space }));
    group.append(make('path', { class: 'tick', d: `M${x + 0.2 * space} ${y} C${x + 0.24 * space} ${y + 0.42 * space} ${x + 0.02 * space} ${y + 0.66 * space} ${x - 0.24 * space} ${y + 0.78 * space}`, 'stroke-width': 0.1 * space }));
    margin.append(group);
    return group;
  }
  group.append(make('path', { class: 'tick', d: `M${cx} ${foot} V${foot - STEP.tick * space}`, 'stroke-width': 0.1 * space }));
  if (kind === 'missed') group.append(make('circle', { class: 'ring', cx, cy: middle, r: STEP.ring * space, 'stroke-width': 0.1 * space }));
  else group.append(make('circle', { class: 'dot', cx: cx + (kind === 'early' ? -1 : 1) * STEP.off * space, cy: middle, r: STEP.dot * space }));
  margin.append(group);
  return group;
}

/** The bracket over bars that are looped, in staff spaces: how far over the staff and over what stands on it, its hooks, how far inside the barlines, its words. */
const LOOP = { above: 3.1, clear: 2.1, hook: 0.9, inset: 0.35, size: 1.5, lift: 0.4 };

/** Where a bar's staff lines begin and end, read from the first ("M0 961 L4452 961"). @param {Element | null} staff @returns {{ left: number, right: number } | null} */
function widthOf(staff) {
  const found = /^M\s*(-?[\d.]+)[\s,]+-?[\d.]+\s*L\s*(-?[\d.]+)/.exec(staff?.querySelector(':scope > path')?.getAttribute('d') ?? '');
  return found ? { left: Math.min(Number(found[1]), Number(found[2])), right: Math.max(Number(found[1]), Number(found[2])) } : null;
}

/**
 * Where what is written over bars of one system stands: over the staff, over what the bars
 * have above it, with room for the marks over the steps under it, and over the bar number.
 * @param {readonly Element[]} measures
 * @returns {{ left: number, right: number, y: number, space: number } | null}
 */
function overBars(measures) {
  const uppers = measures.map((measure) => measure.querySelector(':scope > g.staff'));
  const lines = linesOf([uppers[0] ?? null]);
  const widths = uppers.map(widthOf).filter((width) => width !== null);
  if (!lines || widths.length === 0) return null;
  const { top, space } = lines;
  const reach = Math.min(top, ...uppers.map((upper) => boxOf(upper)?.y ?? top));
  const numbers = measures.map((measure) => boxOf(measure.querySelector('g.mNum'))?.y ?? top);
  return {
    left: Math.min(...widths.map((width) => width.left)) + LOOP.inset * space,
    right: Math.max(...widths.map((width) => width.right)) - LOOP.inset * space,
    y: Math.min(top - LOOP.above * space, reach - LOOP.clear * space, Math.min(...numbers) - 0.5 * space),
    space,
  };
}

/**
 * The bracket over the bars that are looped: a pencil line over the upper staff, like the
 * bracket of a first ending, with a hook down where the passage begins and where it ends.
 * Over every system the passage has bars in; where it goes on in the next system, or on the
 * next page, the line is left open. Words at its beginning say which time through it is.
 * @param {readonly Element[]} notes   a note of every bar of the passage that is on this page
 * @param {Object} how
 * @param {boolean} how.begins   the passage's first bar is among them
 * @param {boolean} how.ends     its last bar is
 * @param {string} how.label     the words; none while it is played for the first time
 * @returns {SVGElement[]} one for each system
 */
export function drawLoop(notes, { begins, ends, label }) {
  /** @type {Map<Element, Element[]>} the passage's bars, by system, in the order of the page */
  const bySystem = new Map();
  for (const measure of new Set(notes.map((note) => note.closest('g.measure')))) {
    const system = measure?.closest('g.system');
    if (measure && system) bySystem.set(system, [...(bySystem.get(system) ?? []), measure]);
  }
  const systems = [...bySystem.entries()];
  /** @type {SVGElement[]} */
  const drawn = [];
  systems.forEach(([system, measures], index) => {
    const margin = system.closest('g.page-margin');
    const over = overBars(measures);
    if (!margin || !over) return;
    const { left, right, y, space } = over;
    const first = begins && index === 0;
    const last = ends && index === systems.length - 1;
    // Which ends of the passage this line's bracket has: the page lets a finger take them (src/render/notation.js, `loopEndAt`).
    const group = make('g', { class: 'loop', 'data-end': first && last ? 'both' : first ? 'first' : last ? 'last' : 'none' });
    group.append(make('path', { d: `${first ? `M${left} ${y + LOOP.hook * space} V${y}` : `M${left} ${y}`} H${right}${last ? ` V${y + LOOP.hook * space}` : ''}`, 'stroke-width': 0.11 * space }));
    if (first && label !== '') {
      const words = make('text', { x: left + 0.1 * space, y: y - LOOP.lift * space, 'font-size': LOOP.size * space });
      words.textContent = label;
      group.append(words);
    }
    margin.append(group);
    drawn.push(group);
  });
  return drawn;
}

/**
 * The tempo of a run in Play where it changed: words over the bar it was played at from there
 * on, as a score has its own.
 * @param {Element} note    a note of the bar
 * @param {string} label
 * @returns {SVGElement | null}
 */
export function drawTempo(note, label) {
  const measure = note.closest('g.measure');
  const margin = note.closest('g.page-margin');
  const over = measure && overBars([measure]);
  if (!margin || !over) return null;
  const group = make('g', { class: 'played-tempo' });
  const words = make('text', { x: over.left + 0.1 * over.space, y: over.y - LOOP.lift * over.space, 'font-size': LOOP.size * over.space });
  words.textContent = label;
  group.append(words);
  margin.append(group);
  return group;
}
