/**
 * The course's own drawings (src/course/course.js, *Figure*), as SVG text: the keys, a staff
 * with notes, the values of notes, a rhythm on one line. Drawn in lines in the paper's colours
 * (style.css, `.fig`), the music signs from Bravura (glyphs.js), so that they look like the
 * page the app prints. Where a drawing in lines would not be honest (a person, a hand) the
 * course keeps a place for a picture instead; that is not drawn here.
 *
 * The shorthand of a staff figure: `w h. h q. q e s` set the length that holds until the next;
 * a note is `C4`, `F#4`, `Bb4`, a chord `C4+E4+G4`; `:w` after a note of a chord gives that one
 * its own length (a held note under moving ones); `/b` and `/t` put a note on the lower or upper
 * staff of a grand staff; `.` after a note marks it short, `~` ties it to the next, `(` and `)`
 * begin and end a slur; `qr` is a rest of that length (`qr/b` on the lower staff); `R` a rest
 * for the whole bar; `|` a bar line. With `//` between them, what each hand has by itself: the
 * upper staff's bars, then the lower staff's, as many of each.
 *
 * The shorthand of a values or rhythm figure: each token is one note or rest, `w h q e s` with
 * a dot or `r` after it, or `3e` for three eighths in the time of two (src/course/drill.js);
 * `?h` is a place that long with a question mark in it.
 *
 * A drawing may name its own parts (`point`): words above or below it, each with a thin line to
 * what it names. So a sign is met beside its name, where it stands on a page.
 *
 * Pure module: strings only, no DOM.
 */

import { engravedSvg } from './engraved.js';
import { GLYPHS } from './glyphs.js';
import { keyAlter, staffStep } from '../score/pitch.js';

/** @typedef {import('../course/course.js').Figure} Figure */
/** @typedef {import('../score/pitch.js').StepName} StepName */

/** A staff space, in the drawing's units. */
const S = 10;
/** Glyph units to drawing units: a staff space is 250 units in the face. */
const G = S / 250;

/** Glyph widths, in staff spaces (their outlines measured). */
const WIDTH = { gClef: 2.68, fClef: 2.74, noteheadWhole: 1.69, noteheadHalf: 1.18, noteheadBlack: 1.18, accidentalSharp: 1.0, accidentalFlat: 0.9, accidentalNatural: 0.67, restWhole: 1.13, restHalf: 1.13, restQuarter: 1.08, rest8th: 0.99, rest16th: 1.28 };

/** @param {string} text */
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** @param {number} n */
const r1 = (n) => Math.round(n * 100) / 100;

/**
 * A music sign at a place: its origin at x, y (y down, as the SVG has it).
 * @param {keyof typeof GLYPHS | string} name @param {number} x @param {number} y @param {string} [cls]
 */
const glyph = (name, x, y, cls = 'f-ink', size = 1) => `<path class="${cls}" d="${GLYPHS[name]}" transform="translate(${r1(x)} ${r1(y)}) scale(${r1(G * size * 1e4) / 1e4} ${-r1(G * size * 1e4) / 1e4})"/>`;

/** @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {string} [cls] @param {number} [w] */
const line = (x1, y1, x2, y2, cls = 's-ink', w = 1) => `<path class="${cls}" d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}" stroke-width="${w}"/>`;

/** @param {number} x @param {number} y @param {string} text @param {string} [cls] @param {string} [anchor] @param {number} [size] */
const label = (x, y, text, cls = 'f-gr it', anchor = 'middle', size = 13) => `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" font-size="${size}">${esc(text)}</text>`;

/**
 * The SVG around a drawing: its own size in units, shown at `scale` times that.
 * @param {number} width @param {number} height @param {string} body @param {string} title @param {number} [scale] @param {string} [extra]
 */
const svg = (width, height, body, title, scale = 1.6, extra = '') => `<svg class="fig" viewBox="0 0 ${r1(width)} ${r1(height)}" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}" role="img" aria-label="${esc(title)}"${extra}>${body}</svg>`;

/** About how wide a word is, in units, at a size. @param {string} text @param {number} size */
const wordWidth = (text, size) => text.length * size * 0.47;

/** The size of the words that name a drawing's parts, and how far their rows stand apart. */
const NAME_SIZE = 12;
const NAME_ROW = 1.5 * S;

/**
 * Words with a thin line to what they name, in rows like stairs: a word begins over its own
 * line, and one that would run into the next line stands a row further off, so that no line
 * crosses a word.
 * @param {{ x: number, y: number, text: string }[]} names   where each thing named is: its middle, and the edge its line goes to
 * @param {number} edge       the y the nearest row stands at
 * @param {-1 | 1} away       -1: the words are above, 1: below
 * @returns {{ parts: string[], extent: number, right: number }}   `extent`: the y of the furthest row
 */
function namesOf(names, edge, away) {
  const parts = [];
  let extent = edge;
  let right = 0;
  /** @type {{ x: number, end: number, row: number }[]} */
  const placed = [];
  for (const { x, y, text } of [...names].sort((a, b) => b.x - a.x)) {
    const end = x - 2 + wordWidth(text, NAME_SIZE) + 0.8 * S;
    const row = placed.filter((one) => one.x < end).reduce((most, one) => Math.max(most, one.row + 1), 0);
    placed.push({ x, end, row });
    const baseline = edge + away * row * NAME_ROW + (away > 0 ? 0.8 * S : 0);
    parts.push(line(x, away < 0 ? baseline + 0.35 * S : baseline - 0.95 * S, x, y, 's-red', 0.8));
    parts.push(label(x - 2, baseline, text, 'f-red it', 'start', NAME_SIZE));
    extent = away < 0 ? Math.min(extent, baseline - S) : Math.max(extent, baseline + 0.4 * S);
    right = Math.max(right, end - 0.8 * S);
  }
  return { parts, extent, right };
}

// ── The keys ─────────────────────────────────────────────────────────────────

const WHITE = 24;
const WHITE_H = 100;
const BLACK = 14;
const BLACK_H = 62;
/** Pitch class → whether it is a black key. */
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

/** @param {number} pitch */
const isBlack = (pitch) => IS_BLACK[((pitch % 12) + 12) % 12] === true;

/**
 * @typedef {Object} Keys
 * @property {number} from                     the lowest key, a white key
 * @property {number} to                       the highest key, a white key
 * @property {Record<number, string>} [named]  names under keys
 * @property {Record<number, number>} [fingers]   finger numbers over keys
 * @property {boolean} [groups]                the black keys bracketed as twos and threes
 * @property {boolean} [touch]                 each key carries its pitch, to be played when touched
 * @property {Record<number, 'lit' | 'wrong'>} [lit]   keys coloured: the right one, a wrong one
 * @property {boolean} [middle]                middle C marked under the keys, with low and high
 * @property {[number, number, string][]} [spans]   an arc from one key to another, with a word over it or none: a half step, a whole step
 * @property {string} [title]
 */

/**
 * A stretch of the keyboard drawn in lines.
 * @param {Keys} keys
 */
export function keyboardSvg(keys) {
  const { width, height, body } = keyboardParts(keys);
  return svg(width, height, body, keys.title ?? 'The keys', 1.1, keys.touch ? ' data-touch="keys"' : '');
}

/**
 * The keys as a part of a drawing: their size, their SVG and where the middle of each key is.
 * @param {Keys} keys
 * @returns {{ width: number, height: number, body: string, middleOf: (pitch: number) => number, top: number }}
 */
function keyboardParts({ from, to, named = {}, fingers = {}, groups = false, touch = false, lit = {}, middle = false, spans = [] }) {
  const whites = [];
  for (let pitch = from; pitch <= to; pitch += 1) if (!isBlack(pitch)) whites.push(pitch);
  const top = groups || spans.length > 0 ? 34 : Object.keys(fingers).length > 0 ? 22 : 4;
  const hasNames = Object.keys(named).length > 0;
  const bottom = top + WHITE_H + (hasNames ? 30 : 6) + (middle ? 26 : 0);
  const width = whites.length * WHITE;
  /** @type {Map<number, number>} x of each key's left edge */
  const xs = new Map();
  whites.forEach((pitch, index) => xs.set(pitch, index * WHITE));
  for (let pitch = from; pitch <= to; pitch += 1) {
    if (isBlack(pitch)) xs.set(pitch, /** @type {number} */ (xs.get(pitch - 1)) + WHITE - BLACK / 2);
  }
  const keyAttrs = (/** @type {number} */ pitch) => (touch ? ` data-pitch="${pitch}"` : '');
  const parts = [];
  for (const pitch of whites) {
    const state = lit[pitch];
    const x = /** @type {number} */ (xs.get(pitch));
    parts.push(`<rect class="kw${state ? ` ${state}` : ''}" x="${x}" y="${top}" width="${WHITE}" height="${WHITE_H}"${keyAttrs(pitch)}/>`);
  }
  for (let pitch = from; pitch <= to; pitch += 1) {
    if (!isBlack(pitch)) continue;
    const state = lit[pitch];
    parts.push(`<rect class="kb${state ? ` ${state}` : ''}" x="${r1(/** @type {number} */ (xs.get(pitch)))}" y="${top}" width="${BLACK}" height="${BLACK_H}"${keyAttrs(pitch)}/>`);
  }
  parts.push(`<rect class="s-ink" x="0.5" y="${top}" width="${width - 1}" height="${WHITE_H}" stroke-width="1" pointer-events="none"/>`);
  if (groups) {
    for (let pitch = from; pitch <= to; pitch += 1) {
      const pc = ((pitch % 12) + 12) % 12;
      const span = pc === 1 ? [pitch, pitch + 2, 'two'] : pc === 6 ? [pitch, pitch + 4, 'three'] : null;
      if (!span || /** @type {number} */ (span[1]) > to) continue;
      const x1 = /** @type {number} */ (xs.get(/** @type {number} */ (span[0])));
      const x2 = /** @type {number} */ (xs.get(/** @type {number} */ (span[1]))) + BLACK;
      parts.push(`<path class="s-gr" d="M${r1(x1)} ${top - 4}V${top - 10}H${r1(x2)}V${top - 4}" stroke-width="1" fill="none"/>`);
      parts.push(label((x1 + x2) / 2, top - 15, /** @type {string} */ (span[2]), 'f-gr it'));
    }
  }
  for (const [key, finger] of Object.entries(fingers)) {
    const pitch = Number(key);
    if (!xs.has(pitch)) continue;
    const x = /** @type {number} */ (xs.get(pitch)) + (isBlack(pitch) ? BLACK : WHITE) / 2;
    parts.push(label(x, top - 7, String(finger), 'f-ink', 'middle', 15));
  }
  for (const [key, name] of Object.entries(named)) {
    const pitch = Number(key);
    if (!xs.has(pitch)) continue;
    const x = /** @type {number} */ (xs.get(pitch)) + (isBlack(pitch) ? BLACK : WHITE) / 2;
    parts.push(label(x, top + WHITE_H + 18, name, 'f-ink b', 'middle', 15));
  }
  if (middle && xs.has(60)) {
    const x = /** @type {number} */ (xs.get(60)) + WHITE / 2;
    const y = bottom - 8;
    parts.push(line(x, top + WHITE_H + (hasNames ? 24 : 4), x, y - 12, 's-red', 1));
    parts.push(label(x, y, 'middle C', 'f-red it'));
    parts.push(label(2, y, 'low', 'f-gr it', 'start'));
    parts.push(label(width - 2, y, 'high', 'f-gr it', 'end'));
    parts.push(line(30, y - 4, x - 36, y - 4, 's-rule', 1));
    parts.push(line(x + 36, y - 4, width - 32, y - 4, 's-rule', 1));
  }
  const middleOf = (/** @type {number} */ pitch) => /** @type {number} */ (xs.get(pitch)) + (isBlack(pitch) ? BLACK : WHITE) / 2;
  for (const [low, high, word] of spans) {
    const x1 = middleOf(low) + 1.5;
    const x2 = middleOf(high) - 1.5;
    parts.push(`<path class="${word ? 's-red' : 's-gr'}" d="M${r1(x1)} ${top - 3}C${r1(x1 + 2)} ${top - 15} ${r1(x2 - 2)} ${top - 15} ${r1(x2)} ${top - 3}" stroke-width="1.1" fill="none"/>`);
    if (word) parts.push(label((x1 + x2) / 2, top - 17, word, 'f-red it', 'middle', 12));
  }
  return { width, height: bottom, body: parts.join(''), middleOf, top };
}

// ── Staves ───────────────────────────────────────────────────────────────────

/** Durations in quarter notes. */
const LENGTH = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };

/**
 * @typedef {Object} Head
 * @property {number} step          staffStep: middle C is 28
 * @property {-1 | 0 | 1} alter
 * @property {'treble' | 'bass'} staff
 * @property {number} length         in quarter notes, the dot counted
 * @property {boolean} short         a staccato dot
 * @property {boolean} tie           tied to the next of its step
 * @property {string} name           the letter, for a name under it
 * @property {string} [cls]          its colour: a class of `.fig`
 */

/**
 * @typedef {Object} Column   what is struck at one moment, or a rest, or a bar line
 * @property {'notes' | 'rest' | 'bar'} kind
 * @property {Head[]} heads
 * @property {number} length      in quarter notes: how far the next moment is
 * @property {boolean} [slurStart]
 * @property {boolean} [slurEnd]
 * @property {{ staff: 'treble' | 'bass', length: number, whole: boolean }[]} [rests]   the rests that begin here, each on its staff; `whole`: for the whole bar
 */

/**
 * The columns of what each hand has by itself: what begins at one moment stands in one column.
 * @param {string} upper @param {string} lower
 * @returns {Column[]}
 */
function handsColumns(upper, lower) {
  const bars = { treble: upper.split('|'), bass: lower.split('|') };
  if (bars.treble.length !== bars.bass.length) throw new Error(`Not as many bars for each hand: "${upper} // ${lower}"`);
  return bars.treble.flatMap((_, index) => {
    /** @type {Map<number, Column>} by the moment in the bar */
    const moments = new Map();
    let end = 0;
    for (const staff of /** @type {const} */ (['treble', 'bass'])) {
      let at = 0;
      for (const column of columnsOf(/** @type {string} */ (bars[staff][index]), staff)) {
        const there = moments.get(at) ?? { kind: 'rest', heads: [], length: 0, rests: [] };
        moments.set(at, {
          ...there,
          kind: there.kind === 'notes' || column.kind === 'notes' ? 'notes' : 'rest',
          heads: [...there.heads, ...column.heads],
          slurStart: there.slurStart || column.slurStart,
          slurEnd: there.slurEnd || column.slurEnd,
          rests: [...(there.rests ?? []), ...(column.rests ?? [])],
        });
        // A rest for the whole bar is as long as what the other hand has there.
        at += column.rests?.[0]?.whole ? 0 : column.length;
      }
      end = Math.max(end, at);
    }
    if (end === 0) end = 4;
    const at = [...moments.keys()].sort((a, b) => a - b);
    const columns = at.map((moment, i) => ({ .../** @type {Column} */ (moments.get(moment)), length: (at[i + 1] ?? end) - moment }));
    return index === 0 ? columns : [/** @type {Column} */ ({ kind: 'bar', heads: [], length: 0 }), ...columns];
  });
}

/**
 * The columns of a staff figure's shorthand.
 * @param {string} music
 * @param {'treble' | 'bass' | 'grand'} staves
 * @returns {Column[]}
 */
export function columnsOf(music, staves) {
  const [upper, lower] = music.split('//');
  if (lower !== undefined) return handsColumns(/** @type {string} */ (upper), lower);
  /** @type {Column[]} */
  const columns = [];
  let length = 1;
  for (const token of music.trim().split(/\s+/)) {
    if (token === '|') {
      columns.push({ kind: 'bar', heads: [], length: 0 });
      continue;
    }
    if (token === 'R') {
      columns.push({ kind: 'rest', heads: [], length: 4, rests: [{ staff: staves === 'bass' ? 'bass' : 'treble', length: 4, whole: true }] });
      continue;
    }
    const value = /^([whqes])(\.?)(r?)(?:\/([bt]))?$/.exec(token);
    if (value) {
      const of = LENGTH[/** @type {keyof typeof LENGTH} */ (value[1])] * (value[2] ? 1.5 : 1);
      if (value[3]) columns.push({ kind: 'rest', heads: [], length: of, rests: [{ staff: staves === 'bass' || (staves === 'grand' && value[4] === 'b') ? 'bass' : 'treble', length: of, whole: false }] });
      else length = of;
      continue;
    }
    // A dot after a length of its own (`C4:h.`) belongs to the length; any other last dot makes the note short.
    const parts = /^(\()?(.+?(?::[whqes]\.?)?)(\.)?(~)?(\))?$/.exec(token);
    if (!parts) throw new Error(`Not a note: "${token}"`);
    const heads = /** @type {string} */ (parts[2]).split('+').map((member) => {
      const found = /^([A-G])(#|b)?(\d)(?::([whqes]\.?))?(?:\/([bt]))?$/.exec(member);
      if (!found) throw new Error(`Not a note: "${member}"`);
      const [, letter, sign, octave, own, place] = found;
      const alter = sign === '#' ? 1 : sign === 'b' ? -1 : 0;
      const step = staffStep({ step: /** @type {StepName} */ (letter), alter, octave: Number(octave) });
      const staff = staves !== 'grand' ? staves : place === 'b' ? 'bass' : place === 't' ? 'treble' : step >= 28 ? 'treble' : 'bass';
      const ownLength = own ? LENGTH[/** @type {keyof typeof LENGTH} */ (own[0])] * (own.length > 1 ? 1.5 : 1) : length;
      return /** @type {Head} */ ({ step, alter, staff, length: ownLength, short: Boolean(parts[3]), tie: Boolean(parts[4]), name: /** @type {string} */ (letter) });
    });
    columns.push({ kind: 'notes', heads, length, slurStart: Boolean(parts[1]), slurEnd: Boolean(parts[5]) });
  }
  return columns;
}

/** Where each sign of a key signature sits, as a staffStep on the treble staff; on the bass staff it is two octaves lower. @param {number} fifths */
const signatureSteps = (fifths) => (fifths > 0 ? [38, 35, 39, 36, 33, 37, 34] : [34, 37, 33, 36, 32, 35, 31]).slice(0, Math.abs(fifths));

/** The staff position of the bottom line of each staff, as a staffStep. */
const BOTTOM = { treble: 30, bass: 18 };

/**
 * Two voices on one staff at one moment: the notes that move on (the shortest there) and those
 * held under or over them, each with a length of its own. With one length there is one voice.
 * @param {readonly Head[]} heads   of one staff
 * @returns {{ moving: Head[], kept: Head[], up: boolean | null }} `up`: the way the moving notes' stems go, away from what is held; null with one voice
 */
function voicesOf(heads) {
  const shortest = Math.min(...heads.map((head) => head.length));
  const moving = heads.filter((head) => head.length === shortest);
  const kept = heads.filter((head) => head.length !== shortest);
  const mean = (/** @type {Head[]} */ some) => some.reduce((sum, head) => sum + head.step, 0) / some.length;
  return { moving, kept, up: kept.length === 0 ? null : mean(moving) > mean(kept) };
}

/**
 * The notes joined by a beam: shorter than a beat, one after another on one staff within one
 * beat of the bar. Their stems go one way: away from a note held under or over them, where
 * there is one.
 * @param {readonly Column[]} columns
 * @param {readonly ('treble' | 'bass')[]} staves
 * @returns {Map<string, { group: number[], up: boolean }>} by staff and column
 */
function beamsOf(columns, staves) {
  /** @type {Map<string, { group: number[], up: boolean }>} */
  const beams = new Map();
  for (const staff of staves) {
    /** @type {number[]} */
    let group = [];
    let beat = -1;
    let at = 0;
    const close = () => {
      if (group.length > 1) {
        const steps = group.flatMap((index) => /** @type {Column} */ (columns[index]).heads.filter((head) => head.staff === staff).map((head) => head.step));
        const voiced = group.map((index) => voicesOf(/** @type {Column} */ (columns[index]).heads.filter((head) => head.staff === staff)).up).find((way) => way !== null);
        const joined = { group, up: voiced ?? steps.reduce((sum, step) => sum + step, 0) / steps.length < BOTTOM[staff] + 4 };
        for (const index of group) beams.set(`${staff}:${index}`, joined);
      }
      group = [];
    };
    columns.forEach((column, index) => {
      if (column.kind === 'bar') {
        close();
        at = 0;
        return;
      }
      const heads = column.heads.filter((head) => head.staff === staff);
      const rests = (column.rests ?? []).some((rest) => rest.staff === staff);
      const now = Math.floor(at + 1e-6);
      if (heads.length > 0 && voicesOf(heads).moving.every((head) => head.length < 1)) {
        if (now !== beat) close();
        group.push(index);
        beat = now;
      } else if (heads.length > 0 || rests) close();
      at += column.length;
    });
    close();
  }
  return beams;
}

/**
 * @typedef {Object} StaffOptions
 * @property {'treble' | 'bass' | 'grand'} staves
 * @property {number} [fifths]
 * @property {[number, number]} [time]
 * @property {boolean} [names]       each single note's letter under it
 * @property {boolean} [landmarks]   the landmarks named where they stand
 * @property {string} [title]
 * @property {number} [width]        a fixed width for the notes, in units: notes spread evenly
 * @property {number} [wash]         the column waited for, by index: the wash lies behind it
 * @property {number} [scale]
 * @property {boolean} [final]       the piece ends here: a thin line and a thick one
 * @property {boolean} [clef]        false: the five lines alone, before the clefs are taught
 * @property {readonly string[]} [under]   a word under each moment, in their order
 * @property {Record<string, string>} [point]   parts named: `clef`, `signature`, `time`, `brace`, `bar` (the first bar line), `end`, or a moment by its number from 1; with `/b` the one of the lower staff, named from below. `upper` and `lower` stand at the right of their staff
 * @property {boolean} [together]    a dashed line through both staves wherever both hands strike
 */

/**
 * A staff, or the two of a grand staff, with the figure's notes on it.
 * @param {Column[]} columns
 * @param {StaffOptions} options
 */
export function staffSvg(columns, { staves, fifths = 0, time, names = false, landmarks = false, title = 'Music', width: fixed, wash, scale = 1.6, final = false, clef = true, under = [], point = {}, together = false }) {
  const grand = staves === 'grand';
  const top = 4.5 * S;
  /** y of a staff's top line */
  const tops = grand ? { treble: top, bass: top + 10 * S } : { treble: top, bass: top };
  /** @param {'treble' | 'bass'} staff @param {number} step */
  const yOf = (staff, step) => tops[staff] + 4 * S - (step - BOTTOM[staff]) * (S / 2);
  const used = /** @type {('treble' | 'bass')[]} */ (grand ? ['treble', 'bass'] : [staves]);
  const left = grand ? 3 * S : S;
  const parts = [];

  // The clefs, the key signature, the time signature.
  let x = left + 0.8 * S;
  /** What `point` can name, by its name: where its middle is, and its edges. @type {Map<string, { x: number, top: number, bottom: number }>} */
  const places = new Map();
  if (clef) {
    for (const staff of used) parts.push(glyph(staff === 'treble' ? 'gClef' : 'fClef', x, staff === 'treble' ? yOf('treble', 32) : yOf('bass', 24)));
    for (const staff of used) places.set(staff === 'bass' && grand ? 'clef/b' : 'clef', { x: x + 1.3 * S, top: tops[staff] - (staff === 'treble' ? 1.6 : 0.2) * S, bottom: tops[staff] + (staff === 'treble' ? 5.8 : 3.4) * S });
    x += 3.8 * S;
  }
  if (fifths !== 0) {
    for (const staff of used) places.set(staff === 'bass' && grand ? 'signature/b' : 'signature', { x: x + 0.55 * S * Math.abs(fifths), top: tops[staff] - 1.7 * S, bottom: tops[staff] + 4.4 * S });
    for (const trebleStep of signatureSteps(fifths)) {
      for (const staff of used) {
        const step = staff === 'treble' ? trebleStep : trebleStep - 14;
        parts.push(glyph(fifths > 0 ? 'accidentalSharp' : 'accidentalFlat', x, yOf(staff, step)));
      }
      x += (fifths > 0 ? 1.0 : 0.9) * S + 0.2 * S;
    }
    x += 0.8 * S;
  }
  if (time) {
    for (const staff of used) {
      parts.push(glyph(`timeSig${time[0]}`, x, tops[staff] + S));
      parts.push(glyph(`timeSig${time[1]}`, x, tops[staff] + 3 * S));
      places.set(staff === 'bass' && grand ? 'time/b' : 'time', { x: x + 0.85 * S, top: tops[staff] - 0.3 * S, bottom: tops[staff] + 4.3 * S });
    }
    x += 2.4 * S;
  }
  x += 1.2 * S;
  const notesFrom = x;

  // Where each column stands.
  const spaceOf = (/** @type {Column} */ column) => (column.kind === 'bar' ? 2.2 * S : S * (2.6 + 2.4 * Math.sqrt(column.length)));
  const natural = columns.reduce((sum, column) => sum + spaceOf(column), 0);
  const stretch = fixed ? Math.max(1, (fixed - notesFrom) / natural) : 1;
  /** @type {number[]} */
  const at = [];
  for (const column of columns) {
    at.push(x);
    x += spaceOf(column) * (column.kind === 'bar' ? 1 : stretch);
  }
  const right = Math.max(x, fixed ?? 0);
  const end = right - S;

  /** The middle of the bar a column stands in. @param {number} index */
  const barMiddle = (index) => {
    const before = columns.findLastIndex((column, i) => i < index && column.kind === 'bar');
    const after = columns.findIndex((column, i) => i > index && column.kind === 'bar');
    return ((before < 0 ? notesFrom : /** @type {number} */ (at[before])) + (after < 0 ? end : /** @type {number} */ (at[after]))) / 2;
  };
  const beams = beamsOf(columns, used);

  places.set('end', { x: end - (final ? 0.5 * S : 0), top: tops.treble - 0.3 * S, bottom: (grand ? tops.bass : tops[used[0] ?? 'treble']) + 4.3 * S });
  places.set('brace', { x: left - 1.2 * S, top: tops.treble - 0.2 * S, bottom: tops.bass + 4.3 * S });

  // The staff lines and the system's lines.
  for (const staff of used) for (let l = 0; l < 5; l += 1) parts.unshift(line(left, tops[staff] + l * S, end, tops[staff] + l * S, 's-ink', 0.9));
  const sysTop = tops.treble;
  const sysBottom = (grand ? tops.bass : tops[used[0] ?? 'treble']) + 4 * S;
  // The wash behind the column waited for, as on the score: under the lines and the notes, from over the upper staff to under the lower, and as far as its notes go.
  const washed = wash === undefined ? undefined : columns[wash];
  const washAt = wash === undefined || !washed ? null : {
    x: /** @type {number} */ (at[wash]) - 0.9 * S,
    w: (Math.max(...washed.heads.map((head) => (head.length >= 4 ? WIDTH.noteheadWhole : WIDTH.noteheadBlack))) + 1.8) * S,
    y1: Math.min(sysTop - 1.5 * S, ...washed.heads.map((head) => yOf(head.staff, head.step) - 1.2 * S)),
    y2: Math.max(sysBottom + 1.5 * S, ...washed.heads.map((head) => yOf(head.staff, head.step) + 1.2 * S)),
  };
  if (grand) {
    parts.push(line(left, sysTop, left, sysBottom, 's-ink', 1.2));
    // The brace: drawn, not a sign of the face.
    const h = sysBottom - sysTop;
    const sy = h / 2484;
    const sx = sy * 0.99;
    parts.push(`<g class="f-ink s-ink" transform="translate(${r1(left - 81 * sx - 3)} ${r1(sysTop - 558 * sy)}) scale(${r1(sx * 1000) / 1000} ${r1(sy * 1000) / 1000})" stroke-width="14" stroke-linejoin="round"><path d="M-72,3042 C-432,2502 18,1980 -252,1800 C81,1980 -369,2502 -72,3042"/><path d="M-72,558 C-369,1098 81,1620 -252,1800 C18,1620 -432,1098 -72,558"/></g>`);
  }
  if (final) parts.push(line(end - 0.9 * S, sysTop, end - 0.9 * S, sysBottom, 's-ink', 1), `<rect class="f-ink" x="${r1(end - 0.5 * S)}" y="${r1(sysTop)}" width="${r1(0.5 * S)}" height="${r1(sysBottom - sysTop)}"/>`);
  else parts.push(line(end, sysTop, end, sysBottom, 's-ink', 1.2));
  if (washAt) parts.unshift(`<rect class="f-wash" x="${r1(washAt.x)}" y="${r1(washAt.y1)}" width="${r1(washAt.w)}" height="${r1(washAt.y2 - washAt.y1)}" rx="2"/>`);

  // The notes.
  /** @type {Map<string, 'sharp' | 'flat' | 'natural'>} accidentals in force in the bar, by staff and step */
  let inBar = new Map();
  /** @type {{ x: number, y: number, up: boolean, staff: string }[]} */
  const slur = [];
  /** @type {Map<string, { x: number, y: number, up: boolean }>} ties waiting for their note */
  const ties = new Map();
  let lowest = sysBottom;
  let moment = 0;
  /** @type {{ x: number, text: string }[]} the words under the moments */
  const said = [];
  // Names under the notes stand on one line under each staff, clear of every note and stem there.
  /** @type {Record<'treble' | 'bass', number>} */
  const nameY = { treble: 0, bass: 0 };
  for (const staff of used) {
    nameY[staff] = tops[staff] + 4 * S + (grand && staff === 'treble' ? 3.2 : 2.4) * S;
    for (const column of columns) {
      const heads = column.kind === 'notes' ? column.heads.filter((head) => head.staff === staff) : [];
      if (heads.length !== 1 || column.heads.length !== 1) continue;
      const head = /** @type {Head} */ (heads[0]);
      nameY[staff] = Math.max(nameY[staff], yOf(staff, head.step) + (head.step < BOTTOM[staff] + 4 ? 2.2 : 4.6) * S);
    }
  }
  columns.forEach((column, index) => {
    const cx = /** @type {number} */ (at[index]);
    if (column.kind === 'bar') {
      parts.push(line(cx, sysTop, cx, sysBottom, 's-ink', 1));
      inBar = new Map();
      if (!places.has('bar')) places.set('bar', { x: cx, top: sysTop - 0.3 * S, bottom: sysBottom + 0.3 * S });
      return;
    }
    moment += 1;
    const middleAt = cx + ((column.heads.some((head) => head.length >= 4) ? WIDTH.noteheadWhole : WIDTH.noteheadBlack) * S) / 2;
    for (const staff of used) {
      const ys = column.heads.filter((head) => head.staff === staff).map((head) => yOf(staff, head.step));
      const rest = (column.rests ?? []).find((one) => one.staff === staff);
      if (rest && ys.length === 0) ys.push(tops[staff] + 2 * S);
      if (ys.length === 0) continue;
      const atX = rest?.whole ? barMiddle(index) : middleAt;
      places.set(`${moment}${staff === 'bass' && grand ? '/b' : ''}`, { x: atX, top: Math.min(...ys) - (column.heads.some((head) => head.staff === staff && head.length < 4) && Math.min(...ys) > tops[staff] + 2 * S ? 4 : 1) * S, bottom: Math.max(...ys) + 1.1 * S });
    }
    if (together && column.heads.some((head) => head.staff === 'treble') && column.heads.some((head) => head.staff === 'bass')) {
      parts.unshift(`<path class="s-red" d="M${r1(middleAt)} ${r1(sysTop - S)}V${r1(sysBottom + S)}" stroke-width="1" stroke-dasharray="3 3"/>`);
    }
    if (under[moment - 1]) said.push({ x: middleAt, text: /** @type {string} */ (under[moment - 1]) });
    for (const rest of column.rests ?? []) {
      const mid = tops[rest.staff] + 2 * S;
      const name = rest.whole || rest.length >= 4 ? 'restWhole' : rest.length >= 2 ? 'restHalf' : rest.length >= 1 ? 'restQuarter' : rest.length >= 0.5 ? 'rest8th' : 'rest16th';
      // A whole rest hangs under a line, a half rest sits on one; a rest for the whole bar stands in the middle of it.
      parts.push(glyph(name, rest.whole ? barMiddle(index) - (WIDTH.restWhole * S) / 2 : cx, name === 'restWhole' ? mid - S : mid));
      if ([3, 1.5, 0.75].includes(rest.length) && !rest.whole) parts.push(`<circle class="f-ink" cx="${r1(cx + WIDTH[name] * S + 0.4 * S)}" cy="${r1(mid - S / 2)}" r="${r1(0.2 * S)}"/>`);
    }
    for (const staff of used) {
      const heads = column.heads.filter((head) => head.staff === staff);
      if (heads.length === 0) continue;
      const steps = heads.map((head) => head.step);
      const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
      const beam = beams.get(`${staff}:${index}`);
      const voices = voicesOf(heads);
      const up = beam ? beam.up : (voices.up ?? mean < BOTTOM[staff] + 4);
      // Accidentals.
      for (const head of heads) {
        const placeKey = `${staff}:${head.step}`;
        const inKey = keyAlter(/** @type {StepName} */ (head.name), fifths);
        const before = inBar.get(placeKey);
        const holds = before === 'sharp' ? 1 : before === 'flat' ? -1 : before === 'natural' ? 0 : inKey;
        if (head.alter !== holds) {
          const sign = head.alter === 1 ? 'sharp' : head.alter === -1 ? 'flat' : 'natural';
          inBar.set(placeKey, sign);
          const name = sign === 'sharp' ? 'accidentalSharp' : sign === 'flat' ? 'accidentalFlat' : 'accidentalNatural';
          parts.push(glyph(name, cx - WIDTH[name] * S - 0.3 * S, yOf(staff, head.step), head.cls ?? 'f-ink'));
        }
      }
      // Heads, dots, stems. Of two heads a second apart, the upper stands right of the stem: with
      // the stem up the upper one moves over, with the stem down the lower one moves to the left.
      const stemmed = voices.moving.filter((head) => head.length < 4);
      /** @type {Map<Head, number>} */
      const aside = new Map();
      const byStep = [...heads].sort((a, b) => (up || stemmed.length === 0 ? a.step - b.step : b.step - a.step));
      byStep.forEach((head, place) => {
        const before = byStep[place - 1];
        if (!before || Math.abs(head.step - before.step) !== 1 || aside.has(before)) return;
        const w = (head.length >= 4 ? WIDTH.noteheadWhole : WIDTH.noteheadBlack) * S - (head.length >= 4 ? 0 : 0.12 * S);
        aside.set(head, up || stemmed.length === 0 ? w : -w);
      });
      // Ledger lines.
      for (const head of heads) {
        const p = head.step - BOTTOM[staff];
        const w = (head.length >= 4 ? WIDTH.noteheadWhole : WIDTH.noteheadBlack) * S;
        for (let l = -2; l >= p; l -= 2) parts.push(line(cx + Math.min(0, ...aside.values()) - 0.4 * S, yOf(staff, BOTTOM[staff] + l), cx + w + Math.max(0, ...aside.values()) + 0.4 * S, yOf(staff, BOTTOM[staff] + l), head.cls ? head.cls.replace('f-', 's-') : 's-ink', 1.1));
        for (let l = 10; l <= p; l += 2) parts.push(line(cx + Math.min(0, ...aside.values()) - 0.4 * S, yOf(staff, BOTTOM[staff] + l), cx + w + Math.max(0, ...aside.values()) + 0.4 * S, yOf(staff, BOTTOM[staff] + l), head.cls ? head.cls.replace('f-', 's-') : 's-ink', 1.1));
      }
      for (const head of heads) {
        const y = yOf(staff, head.step);
        const name = head.length >= 4 ? 'noteheadWhole' : head.length >= 2 ? 'noteheadHalf' : 'noteheadBlack';
        parts.push(glyph(name, cx + (aside.get(head) ?? 0), y, head.cls ?? 'f-ink'));
        lowest = Math.max(lowest, y + 0.6 * S);
        const dotted = [3, 1.5, 0.75, 6].includes(head.length);
        if (dotted) {
          const onLine = (head.step - BOTTOM[staff]) % 2 === 0;
          parts.push(`<circle class="${head.cls ?? 'f-ink'}" cx="${r1(cx + WIDTH[name] * S + 0.6 * S)}" cy="${r1(onLine ? y - S / 2 : y)}" r="${r1(0.2 * S)}"/>`);
        }
        if (head.short) parts.push(`<circle class="f-ink" cx="${r1(cx + (WIDTH.noteheadBlack * S) / 2)}" cy="${r1(up ? y + 1.1 * S : y - 1.1 * S)}" r="${r1(0.18 * S)}"/>`);
        const tieKey = `${staff}:${head.step}`;
        const waiting = ties.get(tieKey);
        if (waiting) {
          const dy = waiting.up ? 1 : -1;
          const x1 = waiting.x + WIDTH.noteheadBlack * S + 0.2 * S;
          const x2 = cx - 0.2 * S;
          parts.push(`<path class="f-ink" d="M${r1(x1)} ${r1(waiting.y + dy * 0.6 * S)}Q${r1((x1 + x2) / 2)} ${r1(waiting.y + dy * 2.2 * S)} ${r1(x2)} ${r1(waiting.y + dy * 0.6 * S)}Q${r1((x1 + x2) / 2)} ${r1(waiting.y + dy * 1.8 * S)} ${r1(x1)} ${r1(waiting.y + dy * 0.6 * S)}Z"/>`);
          ties.delete(tieKey);
        }
        if (head.tie) ties.set(tieKey, { x: cx, y, up });
        if (names && column.heads.length === 1) {
          const y0 = nameY[staff];
          parts.push(label(cx + (WIDTH.noteheadBlack * S) / 2, y0, head.name + (head.alter === 1 ? '♯' : head.alter === -1 ? '♭' : ''), 'f-gr it'));
          lowest = Math.max(lowest, y0);
        }
      }
      if (stemmed.length > 0) {
        const ys = stemmed.map((head) => yOf(staff, head.step));
        const sx = up ? cx + WIDTH.noteheadBlack * S - 0.06 * S : cx + 0.06 * S;
        const from = up ? Math.max(...ys) : Math.min(...ys);
        const tip = up ? Math.min(...ys) - 3.5 * S : Math.max(...ys) + 3.5 * S;
        const mid = tops[staff] + 2 * S;
        let to = up ? Math.min(tip, mid) : Math.max(tip, mid);
        if (beam) {
          // Under a beam: level or leaning a little, as the first and the last note stand, and clear of every note of the group.
          const stem = (/** @type {number} */ i) => /** @type {number} */ (at[i]) + (up ? WIDTH.noteheadBlack * S - 0.06 * S : 0.06 * S);
          const near = (/** @type {number} */ i) => {
            const own = /** @type {Column} */ (columns[i]).heads.filter((head) => head.staff === staff).map((head) => yOf(staff, head.step));
            return up ? Math.min(...own) - 3.3 * S : Math.max(...own) + 3.3 * S;
          };
          const first = /** @type {number} */ (beam.group[0]);
          const last = /** @type {number} */ (beam.group[beam.group.length - 1]);
          const lean = Math.max(-S, Math.min(S, near(last) - near(first))) / (stem(last) - stem(first));
          const over = beam.group.map((i) => near(i) - lean * (stem(i) - stem(first)));
          const base = up ? Math.min(...over) : Math.max(...over);
          const beamAt = (/** @type {number} */ across) => base + lean * (across - stem(first));
          to = beamAt(sx);
          const thick = up ? 0.5 * S : -0.5 * S;
          const bar = (/** @type {number} */ x1, /** @type {number} */ x2, /** @type {number} */ in_) => parts.push(`<path class="f-ink" d="M${r1(x1)} ${r1(beamAt(x1) + in_)}L${r1(x2)} ${r1(beamAt(x2) + in_)}V${r1(beamAt(x2) + in_ + thick)}L${r1(x1)} ${r1(beamAt(x1) + in_ + thick)}Z"/>`);
          if (index === last) bar(stem(first) - 0.55, stem(last) + 0.55, 0);
          // The second beam of sixteenths: to the one before, or a stub.
          const place = beam.group.indexOf(index);
          if (column.heads.some((head) => head.staff === staff && head.length <= 0.25)) {
            const before = beam.group[place - 1];
            const joined = before !== undefined && /** @type {Column} */ (columns[before]).heads.some((head) => head.staff === staff && head.length <= 0.25);
            if (joined) bar(stem(/** @type {number} */ (before)), sx + 0.55, up ? 0.8 * S : -0.8 * S);
            else if (place === beam.group.length - 1) bar(sx - 1.2 * S, sx + 0.55, up ? 0.8 * S : -0.8 * S);
          }
        }
        const shortest = Math.min(...stemmed.map((head) => head.length));
        parts.push(line(sx, from, sx, to, stemmed[0]?.cls ? stemmed[0].cls.replace('f-', 's-') : 's-ink', 1.1));
        if (!up) lowest = Math.max(lowest, to);
        if (shortest < 1 && !beam) parts.push(glyph(shortest < 0.5 ? (up ? 'flag16thUp' : 'flag16thDown') : up ? 'flag8thUp' : 'flag8thDown', sx - 0.05 * S, to));
      }
      // A note held under or over the moving ones is a voice of its own: its stem goes the other way.
      const keptStemmed = voices.kept.filter((head) => head.length < 4);
      if (keptStemmed.length > 0) {
        const ys = keptStemmed.map((head) => yOf(staff, head.step));
        const sx = up ? cx + 0.06 * S : cx + WIDTH.noteheadBlack * S - 0.06 * S;
        const from = up ? Math.min(...ys) : Math.max(...ys);
        const to = up ? Math.max(...ys) + 3.5 * S : Math.min(...ys) - 3.5 * S;
        parts.push(line(sx, from, sx, to, keptStemmed[0]?.cls ? keptStemmed[0].cls.replace('f-', 's-') : 's-ink', 1.1));
        if (up) lowest = Math.max(lowest, to);
        const longest = Math.min(...keptStemmed.map((head) => head.length));
        if (longest < 1) parts.push(glyph(longest < 0.5 ? (up ? 'flag16thDown' : 'flag16thUp') : up ? 'flag8thDown' : 'flag8thUp', sx - 0.05 * S, to));
      }
      if (column.slurStart || slur.length > 0) {
        const y = up ? yOf(staff, Math.min(...steps)) : yOf(staff, Math.max(...steps));
        slur.push({ x: cx + (WIDTH.noteheadBlack * S) / 2, y, up, staff });
      }
      if (column.slurEnd && slur.length > 1) {
        const first = /** @type {{ x: number, y: number, up: boolean }} */ (slur[0]);
        const last = /** @type {{ x: number, y: number, up: boolean }} */ (slur[slur.length - 1]);
        const lowestY = Math.max(...slur.map((one) => one.y));
        const y1 = first.y + 1.2 * S;
        const y2 = last.y + 1.2 * S;
        const yc = lowestY + 3.6 * S;
        parts.push(`<path class="f-ink" d="M${r1(first.x)} ${r1(y1)}C${r1(first.x + 1.5 * S)} ${r1(yc)} ${r1(last.x - 1.5 * S)} ${r1(yc)} ${r1(last.x)} ${r1(y2)}C${r1(last.x - 1.5 * S)} ${r1(yc - 0.5 * S)} ${r1(first.x + 1.5 * S)} ${r1(yc - 0.5 * S)} ${r1(first.x)} ${r1(y1)}Z"/>`);
        lowest = Math.max(lowest, yc);
        slur.length = 0;
      }
    }
  });

  if (landmarks) {
    const marks = [
      { staff: /** @type {const} */ ('treble'), step: 28, text: 'middle C' },
      { staff: /** @type {const} */ ('bass'), step: 28, text: 'middle C' },
      { staff: /** @type {const} */ ('treble'), step: 32, text: 'G' },
      { staff: /** @type {const} */ ('treble'), step: 35, text: 'C' },
      { staff: /** @type {const} */ ('treble'), step: 38, text: 'F' },
      { staff: /** @type {const} */ ('bass'), step: 24, text: 'F' },
      { staff: /** @type {const} */ ('bass'), step: 18, text: 'G' },
    ];
    // Where some notes are drawn faint, only those are the landmarks (a drill's): the note asked is not named.
    const faint = columns.some((column) => column.heads.some((head) => head.cls === 'f-gr'));
    columns.forEach((column, index) => {
      if (column.kind !== 'notes') return;
      for (const head of column.heads) {
        if (faint && head.cls !== 'f-gr') continue;
        const mark = marks.find((one) => one.step === head.step && one.staff === head.staff);
        if (!mark) continue;
        // After the head, clear of it and of its short line; middle C's name a little below, off the line it is on.
        const after = /** @type {number} */ (at[index]) + (head.length >= 4 ? WIDTH.noteheadWhole : WIDTH.noteheadBlack) * S + (mark.step === 28 ? 0.9 : 0.6) * S;
        const y = yOf(head.staff, head.step) + (mark.step === 28 ? (head.staff === 'treble' ? 1.4 : -1.4) * S : 0) + 4;
        // A little smaller: the staff's figure is drawn larger than the others.
        parts.push(label(after, y, mark.text, 'f-gr it', 'start', 11));
        lowest = Math.max(lowest, y + 0.4 * S);
      }
    });
  }

  if (said.length > 0) {
    const y = Math.max(sysBottom + 2.4 * S, lowest + 1.7 * S);
    for (const one of said) parts.push(label(one.x, y, one.text, 'f-gr it'));
    lowest = Math.max(lowest, y);
  }

  let height = Math.max(sysBottom + 1.5 * S, lowest + 1.2 * S);
  let width = right;
  let above = 0;
  for (const staff of used) {
    const word = point[staff === 'treble' ? 'upper' : 'lower'];
    if (!word) continue;
    parts.push(label(end + 1.2 * S, tops[staff] + 2.4 * S, word, 'f-red it', 'start', 13));
    width = Math.max(width, end + 1.2 * S + wordWidth(word, 13) + 0.6 * S);
  }
  const named = Object.entries(point).flatMap(([name, text]) => {
    const place = places.get(name);
    return place ? [{ x: place.x, text, below: name.endsWith('/b'), place }] : [];
  });
  for (const away of /** @type {const} */ ([-1, 1])) {
    const own = named.filter((one) => one.below === away > 0).map((one) => ({ x: one.x, y: away < 0 ? one.place.top : one.place.bottom, text: one.text }));
    if (own.length === 0) continue;
    const drawn = namesOf(own, away < 0 ? Math.min(sysTop, ...[...places].filter(([name]) => !name.endsWith('/b')).map(([, one]) => one.top)) - 0.8 * S : Math.max(height - 1.2 * S, ...own.map((one) => one.y)) + 0.8 * S, away);
    parts.push(...drawn.parts);
    width = Math.max(width, drawn.right + 0.4 * S);
    if (away < 0) above = Math.max(0, 0.3 * S - drawn.extent);
    else height = drawn.extent + 0.4 * S;
  }
  return svg(width, height + above, above > 0 ? `<g transform="translate(0 ${r1(above)})">${parts.join('')}</g>` : parts.join(''), title, scale);
}

/** The most notes a staff figure has on one line. */
const LINE_NOTES = 9;

/**
 * A staff figure of the course.
 * @param {Figure} figure
 */
export function staffFigure(figure) {
  const staves = figure.staves ?? 'treble';
  const columns = columnsOf(figure.music ?? '', staves).map((column) => (figure.mark ? { ...column, heads: column.heads.map((head) => (figure.mark?.includes(head.name) ? { ...head, cls: 'f-red' } : head)) } : column));
  const options = { staves, fifths: figure.fifths ?? 0, time: figure.time, names: figure.names, landmarks: figure.landmarks, title: figure.alt, clef: figure.clef, final: figure.final, under: figure.under, point: figure.point, together: figure.together };
  // More than LINE_NOTES notes go on two lines, broken at the bar line nearest the middle, both lines as wide.
  const notes = columns.filter((column) => column.kind === 'notes' || column.kind === 'rest').length;
  const bars = columns.flatMap((column, index) => (column.kind === 'bar' ? [index] : []));
  if (notes <= LINE_NOTES || bars.length === 0 || figure.point || figure.oneLine) return staffSvg(columns, options);
  const half = columns.length / 2;
  const at = bars.reduce((best, index) => (Math.abs(index - half) < Math.abs(best - half) ? index : best));
  const first = columns.slice(0, at);
  const second = columns.slice(at + 1);
  const widthOf = (/** @type {string} */ drawn) => Number(/viewBox="0 0 ([\d.]+)/.exec(drawn)?.[1] ?? 0);
  const there = first.filter((column) => column.kind !== 'bar').length;
  const next = { ...options, time: undefined, under: figure.under?.slice(there) };
  const width = Math.max(widthOf(staffSvg(first, { ...options, final: false })), widthOf(staffSvg(second, next)));
  return staffSvg(first, { ...options, final: false, width }) + staffSvg(second, { ...next, width, title: `${figure.alt} (continued)` });
}

/** How far the staff of a ladder stands from the left edge of its keys: room for the clef. */
const LADDER_LEFT = 5 * S;

/**
 * Notes on a staff, each right over its own key: the next place on the staff is the next white
 * key. Middle C may stand on both staves.
 * @param {Figure} figure   its `music` one note after another; its keys `from` and `to`
 */
export function ladderSvg(figure) {
  const staves = figure.staves ?? 'treble';
  const heads = columnsOf(figure.music ?? '', staves).flatMap((column) => column.heads);
  const used = /** @type {('treble' | 'bass')[]} */ (staves === 'grand' ? ['treble', 'bass'] : [staves]);
  const clef = figure.clef !== false;
  const fifths = figure.fifths ?? 0;
  const left = clef ? LADDER_LEFT + Math.abs(fifths) * 1.1 * S : 1.5 * S;
  const pitchOf = (/** @type {Head} */ head) => (Math.floor(head.step / 7) + 1) * 12 + /** @type {number} */ ([0, 2, 4, 5, 7, 9, 11][head.step % 7]) + head.alter;
  const top = 3 * S;
  const tops = { treble: top, bass: top + (staves === 'grand' ? 10 * S : 0) };
  const yOf = (/** @type {Head} */ head) => tops[head.staff] + 4 * S - (head.step - BOTTOM[head.staff]) * (S / 2);
  const bottom = tops[used[used.length - 1] ?? 'treble'] + 4 * S;
  const keysTop = Math.max(bottom, ...heads.map((head) => yOf(head))) + 2.2 * S;
  const keys = keyboardParts({ from: figure.from ?? 60, to: figure.to ?? 71, named: figure.named, fingers: figure.fingers, lit: Object.fromEntries((figure.lit ?? []).map((pitch) => [pitch, 'lit'])) });
  const right = left + keys.width;
  const parts = [`<g transform="translate(${left} ${r1(keysTop)})">${keys.body}</g>`];
  for (const staff of used) {
    for (let l = 0; l < 5; l += 1) parts.push(line(clef ? 0.5 * S : left - S, tops[staff] + l * S, right, tops[staff] + l * S, 's-ink', 0.9));
    if (clef) parts.push(glyph(staff === 'treble' ? 'gClef' : 'fClef', S, tops[staff] + (staff === 'treble' ? 3 : 1) * S));
    signatureSteps(fifths).forEach((step, index) => {
      parts.push(glyph(fifths > 0 ? 'accidentalSharp' : 'accidentalFlat', 4.4 * S + index * 1.1 * S, tops[staff] + 4 * S - (step - 30) * (S / 2) + (staff === 'bass' ? S : 0)));
    });
  }
  for (const head of heads) {
    const x = left + keys.middleOf(pitchOf(head));
    const y = yOf(head);
    const cls = figure.mark?.includes(head.name) ? 'f-red' : 'f-ink';
    const p = head.step - BOTTOM[head.staff];
    for (let l = -2; l >= p; l -= 2) parts.push(line(x - 1.05 * S, y + (p - l) * (S / 2), x + 1.05 * S, y + (p - l) * (S / 2), 's-ink', 1.1));
    for (let l = 10; l <= p; l += 2) parts.push(line(x - 1.05 * S, y + (p - l) * (S / 2), x + 1.05 * S, y + (p - l) * (S / 2), 's-ink', 1.1));
    parts.push(`<path class="s-gr" d="M${r1(x)} ${r1(y + 0.6 * S)}V${r1(keysTop + keys.top)}" stroke-width="0.7" stroke-dasharray="2 3"/>`);
    parts.push(glyph('noteheadBlack', x - (WIDTH.noteheadBlack * S) / 2, y, cls));
  }
  return svg(right + 1, keysTop + keys.height, parts.join(''), figure.alt, 1.25);
}

// ── Values and rhythms on one line ───────────────────────────────────────────

/**
 * @typedef {Object} Value
 * @property {number} length        in quarter notes
 * @property {boolean} rest
 * @property {boolean} [triplet]    one of three in the time of two
 * @property {boolean} [gap]        a place with a question mark in it
 */

/**
 * The tokens of a values or rhythm figure.
 * @param {string} music
 * @returns {(Value | 'bar')[]}
 */
export function valuesOf(music) {
  /** @type {(Value | 'bar')[]} */
  const values = [];
  for (const token of music.trim().split(/\s+/)) {
    if (token === '|') {
      values.push('bar');
      continue;
    }
    const gap = /^\?([whqes])(\.?)$/.exec(token);
    if (gap) {
      values.push({ length: LENGTH[/** @type {keyof typeof LENGTH} */ (gap[1])] * (gap[2] ? 1.5 : 1), rest: true, gap: true });
      continue;
    }
    const triplet = /^3([whqes])$/.exec(token);
    if (triplet) {
      const third = (LENGTH[/** @type {keyof typeof LENGTH} */ (triplet[1])] * 2) / 3;
      for (let i = 0; i < 3; i += 1) values.push({ length: third, rest: false, triplet: true });
      continue;
    }
    const found = /^([whqes])(\.?)(r?)$/.exec(token);
    if (!found) throw new Error(`Not a note value: "${token}"`);
    values.push({ length: LENGTH[/** @type {keyof typeof LENGTH} */ (found[1])] * (found[2] ? 1.5 : 1), rest: Boolean(found[3]) });
  }
  return values;
}

/** Beats, said: under each value of a values figure. */
const BEATS = new Map([[4, 'four'], [3, 'three'], [2, 'two'], [1.5, 'one and a half'], [1, 'one'], [0.75, 'three quarters'], [0.5, 'a half'], [0.25, 'a quarter']]);

/** About how wide the words of a value's beats are, in the figure's units (italic, 15). @param {Value | 'bar' | undefined} value */
const beatsWidth = (value) => (value && value !== 'bar' ? (BEATS.get(Math.round(value.length * 100) / 100) ?? '').length * 7 : 0);

/** The room a value of a legend takes: its own length, and room for its words and the next one's. @param {Value} value @param {Value | 'bar' | undefined} next */
const legendSpace = (value, next) => Math.max(5.5 * S, S * (3 + 2.4 * value.length), (beatsWidth(value) + beatsWidth(next)) / 2 + 1.4 * S);

/**
 * Note values on one line: as a legend (`values`, each with its beats under it) or as a rhythm
 * in bars (`rhythm`).
 * @param {string} music
 * @param {{ kind: 'values' | 'rhythm', time?: [number, number], title?: string, lit?: number, marks?: (string | null)[], counts?: boolean, point?: Record<string, string>, bare?: boolean }} options
 *   `bare`: without the line; `counts`: the beats under a rhythm, none where a note is asked for; `lit`: the note now due, washed; `marks`: a class for each note (`ok`, `bad`), for a drill's results; `point`: parts named, `time`, `bar`, `end` or a note or rest by its number from 1
 */
export function rhythmSvg(music, { kind, time, title = 'A rhythm', lit = -1, marks = [], counts = true, point = {}, bare = false }) {
  const values = valuesOf(music);
  const asked = values.some((value) => value !== 'bar' && value.gap);
  const legend = kind === 'values';
  const lineY = 5.5 * S;
  const parts = [];
  let x = S;
  if (time) {
    parts.push(glyph(`timeSig${time[0]}`, x, lineY - S));
    parts.push(glyph(`timeSig${time[1]}`, x, lineY + S));
    x += 3 * S;
  }
  x += S;
  // The words under the first value of a legend begin on the figure, however long they are.
  if (legend) x = Math.max(x, (beatsWidth(values[0]) - WIDTH.noteheadBlack * S) / 2);
  const beat = time && time[1] === 8 ? 1.5 : 1;
  /** @type {{ x: number, value: Value, index: number, bar: number, at: number }[]} */
  const placed = [];
  /** @type {number[]} where each bar ends: its bar line, or the end of the line */
  const ends = [];
  let noteIndex = 0;
  let at = 0;
  for (const value of values) {
    if (value === 'bar') {
      x += 0.6 * S;
      ends.push(x);
      parts.push(line(x, lineY - 2 * S, x, lineY + 2 * S, 's-ink', 1));
      x += 1.8 * S;
      at = 0;
      continue;
    }
    placed.push({ x, value, index: value.rest ? -1 : noteIndex, bar: ends.length, at });
    if (!value.rest) noteIndex += 1;
    at += value.length;
    x += legend ? legendSpace(value, values[values.indexOf(value) + 1]) : S * (2 + 2.8 * value.length);
  }
  ends.push(x);
  // A line to be played ends with the final bar line; a legend of values just stops.
  const final = !legend && Boolean(time);
  const width = x + (final ? 1.6 * S : S);
  if (!bare) parts.unshift(line(S * 0.5, lineY, final ? x + 0.9 * S : width - S * 0.5, lineY, 's-ink', 0.9));
  if (final) parts.push(line(x, lineY - 2 * S, x, lineY + 2 * S, 's-ink', 1), `<rect class="f-ink" x="${r1(x + 0.5 * S)}" y="${r1(lineY - 2 * S)}" width="${r1(0.5 * S)}" height="${r1(4 * S)}"/>`);

  // The counts under a rhythm: each beat of the bar by its number, those held through in brackets,
  // and *and* where a note comes halfway between two (in six eight, the six eighths: one and four
  // always, the others where a note comes). A bar shorter than the time, an upbeat, is counted from its end.
  if (!legend && time && counts && !asked) {
    const eighths = time[1] === 8 && time[0] % 3 === 0;
    const unit = 4 / time[1];
    const whole = (time[0] * 4) / time[1];
    ends.forEach((end, bar) => {
      const inBar = placed.filter((one) => one.bar === bar);
      const filled = inBar.reduce((sum, one) => sum + one.value.length, 0);
      const shift = whole - filled > 1e-6 && bar === 0 ? whole - filled : 0;
      for (let k = 0; k * unit < whole - 1e-6; k += 1) {
        const beatAt = k * unit - shift;
        const index = inBar.findIndex((one) => one.at <= beatAt + 1e-6 && beatAt < one.at + one.value.length - 1e-6);
        const one = inBar[index];
        if (!one) continue;
        const struck = Math.abs(one.at - beatAt) < 1e-6;
        if (eighths && !struck && k % 3 !== 0) continue;
        const next = inBar[index + 1]?.x ?? end - 0.8 * S;
        const cx = one.x + (WIDTH.noteheadBlack * S) / 2 + (struck ? 0 : ((beatAt - one.at) / one.value.length) * (next - one.x));
        parts.push(label(cx, lineY + 4.2 * S, struck ? String(k + 1) : `(${k + 1})`, 'f-gr it'));
      }
      if (eighths) return;
      for (const one of inBar) {
        const part = (one.at + shift) / unit;
        if (!one.value.rest && Math.abs(part - Math.floor(part) - 0.5) < 1e-6) parts.push(label(one.x + (WIDTH.noteheadBlack * S) / 2, lineY + 4.2 * S, 'and', 'f-gr it'));
      }
    });
  }

  // Beams: short notes run together within a beat (`beat`), a triplet's three together. A beat is
  // where it stands in the bar, whatever fills the beats before it, rests too; an upbeat counts from its end.
  const upbeat = placed.reduce((sum, one) => sum + (one.bar === 0 ? one.value.length : 0), 0) % beat;
  const beatOf = (/** @type {{ bar: number, at: number }} */ { bar, at: start }) => Math.floor((start + (bar === 0 && upbeat > 1e-6 ? beat - upbeat : 0)) / beat + 1e-6);
  /** @type {(typeof placed)[]} */
  const groups = [];
  /** @type {typeof placed} */
  let group = [];
  for (const one of placed) {
    const begun = group[0];
    if (begun && (one.value.rest || one.value.length >= 1 || one.bar !== begun.bar || beatOf(one) !== beatOf(begun))) {
      groups.push(group);
      group = [];
    }
    if (!one.value.rest && one.value.length < 1) group.push(one);
  }
  if (group.length) groups.push(group);
  const beamed = new Set(groups.filter((g) => g.length > 1).flat());

  const stemTop = lineY - 3.5 * S;
  for (const one of placed) {
    const { x: nx, value } = one;
    const cls = one.index >= 0 && marks[one.index] ? `f-${marks[one.index] === 'bad' ? 'red' : 'gr'}` : 'f-ink';
    if (one.index >= 0 && one.index === lit) parts.push(`<rect class="f-wash" x="${r1(nx - 0.9 * S)}" y="${r1(lineY - 4.4 * S)}" width="${r1(3 * S)}" height="${r1(6.2 * S)}" rx="2"/>`);
    if (value.gap) {
      const wide = Math.max(2 * S, value.length * 2.8 * S);
      parts.push(`<rect class="s-red" x="${r1(nx)}" y="${r1(lineY - 2.2 * S)}" width="${r1(wide)}" height="${r1(4.4 * S)}" rx="3" stroke-width="1" stroke-dasharray="3 3" fill="none"/>`, label(nx + wide / 2, lineY + 0.7 * S, '?', 'f-red b', 'middle', 20));
    } else if (value.rest) {
      const name = value.length >= 4 ? 'restWhole' : value.length >= 2 ? 'restHalf' : value.length >= 1 ? 'restQuarter' : value.length >= 0.5 ? 'rest8th' : 'rest16th';
      // On the one line a whole rest hangs under it, and a half rest sits on it.
      parts.push(glyph(name, nx, lineY));
    } else {
      const name = value.length >= 4 ? 'noteheadWhole' : value.length >= 2 ? 'noteheadHalf' : 'noteheadBlack';
      parts.push(glyph(name, nx, lineY, cls));
      if ([3, 1.5, 0.75].includes(value.length)) parts.push(`<circle class="${cls}" cx="${r1(nx + WIDTH[name] * S + 0.6 * S)}" cy="${r1(lineY - S / 2)}" r="${r1(0.2 * S)}"/>`);
      if (value.length < 4) {
        const sx = nx + WIDTH.noteheadBlack * S - 0.06 * S;
        parts.push(line(sx, lineY - 0.2 * S, sx, stemTop, cls.replace('f-', 's-'), 1.1));
        if (value.length < 1 && !beamed.has(one)) parts.push(glyph(value.length <= 0.25 ? 'flag16thUp' : 'flag8thUp', sx - 0.05 * S, stemTop, cls));
      }
    }
    if (legend) {
      const said = BEATS.get(Math.round(value.length * 100) / 100);
      if (said) parts.push(label(nx + (WIDTH.noteheadBlack * S) / 2, lineY + 4.4 * S, said, 'f-gr it', 'middle', 15));
    }
  }
  for (const g of groups) {
    if (g.length < 2) continue;
    const first = /** @type {{ x: number, value: Value }} */ (g[0]);
    const last = /** @type {{ x: number, value: Value }} */ (g[g.length - 1]);
    const x1 = first.x + WIDTH.noteheadBlack * S - 0.06 * S - 0.55;
    const x2 = last.x + WIDTH.noteheadBlack * S - 0.06 * S + 0.55;
    parts.push(`<rect class="f-ink" x="${r1(x1)}" y="${r1(stemTop)}" width="${r1(x2 - x1)}" height="${r1(0.5 * S)}"/>`);
    // A second beam for sixteenths: over a pair of them, or a stub toward the note before; the first of a beam has it toward the next.
    g.forEach((one, index) => {
      if (one.value.length > 0.25 + 1e-9) return;
      const sx = one.x + WIDTH.noteheadBlack * S - 0.06 * S;
      const [prev, next] = [g[index - 1], g[index + 1]];
      if (!prev && next && next.value.length <= 0.25 + 1e-9) return;
      const from = !prev ? sx : prev.value.length <= 0.25 + 1e-9 ? prev.x + WIDTH.noteheadBlack * S - 0.06 * S : sx - 1.4 * S;
      const to = prev ? sx : sx + 1.4 * S;
      parts.push(`<rect class="f-ink" x="${r1(from - 0.55)}" y="${r1(stemTop + 0.8 * S)}" width="${r1(to - from + 1.1)}" height="${r1(0.5 * S)}"/>`);
    });
    if (first.value.triplet) parts.push(glyph('tuplet3', (x1 + x2) / 2 - 0.45 * S, stemTop - 0.7 * S, 'f-ink', 0.75));
  }
  const height = legend || time ? lineY + 6 * S : lineY + 3 * S;
  const barLine = ends[0];
  const names = Object.entries(point).flatMap(([name, text]) => {
    const one = placed[Number(name) - 1];
    const where = name === 'time' ? S + 0.85 * S : name === 'bar' ? barLine : name === 'end' ? x + 0.5 * S : one && one.x + 0.6 * S;
    return where === undefined ? [] : [{ x: where, y: one && !one.value.rest && one.value.length < 4 ? stemTop - 0.4 * S : lineY - 2.3 * S, text }];
  });
  if (names.length === 0) return svg(width, height, parts.join(''), title, 1.6);
  const drawn = namesOf(names, Math.min(stemTop, ...names.map((one) => one.y)) - 0.9 * S, -1);
  const above = Math.max(0, 0.3 * S - drawn.extent);
  return svg(Math.max(width, drawn.right + 0.4 * S), height + above, `<g transform="translate(0 ${r1(above)})">${parts.join('')}${drawn.parts.join('')}</g>`, title, 1.6);
}

/** A count's width in a drawing of lengths. */
const COUNT = 7 * S;
/** The height of one row of it. */
const ROW = 6.6 * S;

/**
 * Notes in a bar, each drawn as far along as its count and under it a bar as long as it lasts,
 * so that a note's length is seen; the counts over them. For *How long?* also what was held.
 * @param {string} music     rows of values, `/` between them: `w / h h / q q q q`
 * @param {{ counts?: number, title?: string, count?: number, held?: readonly { from: number, to: number }[], right?: boolean, scale?: number }} [options]
 *   `counts`: how many the bar has; `count`: the one now, from 0; `held`: what was held, in counts, of a single row; `right`: whether that was right
 */
export function lengthsSvg(music, { counts = 4, title = 'How long each note lasts', count = -1, held, right = true, scale = 1.5 } = {}) {
  const rows = music.split('/').map((row) => valuesOf(row));
  const left = 1.2 * S;
  const parts = [];
  for (let k = 0; k < counts; k += 1) {
    const x = left + k * COUNT;
    if (k === count) parts.push(`<rect class="f-wash" x="${r1(x - 0.7 * S)}" y="0" width="${r1(2.6 * S)}" height="${r1(2.4 * S)}" rx="2"/>`);
    parts.push(label(x + 0.6 * S, 1.8 * S, String(k + 1), k === count ? 'f-ink b' : 'f-gr it', 'middle', 16));
  }
  rows.forEach((row, index) => {
    const lineY = 2.4 * S + index * ROW + 4 * S;
    let at = 0;
    for (const value of row) {
      if (value === 'bar') continue;
      const x = left + at * COUNT;
      const beamed = value.length === 0.5 && !value.rest;
      if (value.rest) {
        const name = value.length >= 4 ? 'restWhole' : value.length >= 2 ? 'restHalf' : value.length >= 1 ? 'restQuarter' : 'rest8th';
        // Without a staff a whole rest hangs under a short line and a half rest sits on one, as they do on the staff's.
        if (value.length >= 2) parts.push(line(x - 0.5 * S, lineY - S, x + 1.7 * S, lineY - S, 's-ink', 0.9));
        parts.push(glyph(name, x, lineY - S));
      } else {
        const name = value.length >= 4 ? 'noteheadWhole' : value.length >= 2 ? 'noteheadHalf' : 'noteheadBlack';
        parts.push(glyph(name, x, lineY));
        if ([3, 1.5].includes(value.length)) parts.push(`<circle class="f-ink" cx="${r1(x + WIDTH[name] * S + 0.5 * S)}" cy="${r1(lineY)}" r="${r1(0.2 * S)}"/>`);
        if (value.length < 4) parts.push(line(x + WIDTH.noteheadBlack * S - 0.06 * S, lineY - 0.2 * S, x + WIDTH.noteheadBlack * S - 0.06 * S, lineY - 3.2 * S, 's-ink', 1.1));
        if (beamed) parts.push(glyph('flag8thUp', x + WIDTH.noteheadBlack * S - 0.1 * S, lineY - 3.2 * S));
      }
      // A rest has no bar under it: nothing sounds.
      if (!value.rest) parts.push(`<rect class="s-ink" x="${r1(x)}" y="${r1(lineY + 0.9 * S)}" width="${r1(value.length * COUNT - 0.8 * S)}" height="${r1(0.8 * S)}" stroke-width="1" fill="none"/>`);
      at += value.length;
    }
    if (held) {
      for (const press of held) {
        const from = Math.max(-0.12, press.from);
        const to = Math.max(from + 0.05, Math.min(press.to, counts + 0.4));
        parts.push(`<rect class="${right ? 'f-gr' : 'f-red'}" x="${r1(left + from * COUNT)}" y="${r1(lineY + 1.1 * S)}" width="${r1(Math.max(1, (to - from) * COUNT - (to >= counts ? 0 : 0.6 * S)))}" height="${r1(0.4 * S)}"/>`);
      }
    }
  });
  return svg(left + counts * COUNT + S, 2.4 * S + rows.length * ROW, parts.join(''), title, scale);
}

/**
 * A figure of the course, as SVG.
 * @param {Figure} figure
 */
export function figureSvg(figure) {
  if (figure.kind === 'keyboard') {
    const named = figure.named ?? {};
    return keyboardSvg({ from: figure.from ?? 48, to: figure.to ?? 83, named, fingers: figure.fingers, groups: figure.groups, touch: figure.touch, middle: figure.groups === true, spans: figure.spans, lit: Object.fromEntries((figure.lit ?? []).map((pitch) => [pitch, 'lit'])), title: figure.alt });
  }
  if (figure.kind === 'ladder') return ladderSvg(figure);
  if (figure.kind === 'staff') return staffFigure(figure);
  if (figure.kind === 'lengths') return lengthsSvg(figure.music ?? '', { counts: figure.time?.[0] ?? 4, title: figure.alt });
  if (figure.kind === 'engraved') return engravedSvg(figure.name ?? '', figure.alt);
  return rhythmSvg(figure.music ?? '', { kind: figure.kind === 'values' ? 'values' : 'rhythm', time: figure.time, title: figure.alt, counts: figure.counts, point: figure.point, bare: figure.bare });
}

/** How far off a staff's bottom line a note can stand: on the staff with one short line at most, and where the picture ends (four short lines). */
const NEAR = { low: -3, high: 11 };
const DRAWN = { low: -8, high: 16 };

/**
 * The staff a wrong key is drawn on beside the note asked: that note's own while it is on the
 * staff or next to it, so that the two can be compared; further off, on a grand staff, the one
 * the key belongs to. None where it would stand outside the picture.
 * @param {{ step: number, staff: 'treble' | 'bass' }} wrong @param {'treble' | 'bass'} asked @param {boolean} grand
 * @returns {'treble' | 'bass' | null}
 */
function staffOfWrong(wrong, asked, grand) {
  const within = (/** @type {'treble' | 'bass'} */ staff, /** @type {{ low: number, high: number }} */ { low, high }) => wrong.step - BOTTOM[staff] >= low && wrong.step - BOTTOM[staff] <= high;
  const staff = grand && !within(asked, NEAR) ? wrong.staff : asked;
  return within(staff, DRAWN) ? staff : null;
}

/**
 * The staff of a note drill: a grand staff, or one staff, and one note on it, the landmarks
 * faintly where they are shown, a wrong answer drawn in red beside it.
 * @param {{ step: number, alter: -1 | 0 | 1, staff: 'treble' | 'bass', letter: string }} note
 * @param {{ staves?: 'treble' | 'bass' | 'grand', fifths?: number, landmarks?: readonly { step: number, staff: 'treble' | 'bass', letter: string }[], wrong?: { step: number, alter: -1 | 0 | 1, staff: 'treble' | 'bass', letter: string } | null }} [options]
 */
export function drillStaffSvg(note, { staves = 'grand', fifths = 0, landmarks = [], wrong = null } = {}) {
  /** @type {Column[]} */
  const columns = [];
  /** @param {number} step @param {-1|0|1} alter @param {'treble'|'bass'} staff @param {string} letter @param {string} [cls] @returns {Head} */
  const head = (step, alter, staff, letter, cls) => ({ step, alter, staff, length: 4, short: false, tie: false, name: letter, ...(cls ? { cls } : {}) });
  const faint = landmarks.filter((one) => (staves === 'grand' ? one.staff === 'treble' || one.step !== 28 : one.staff === staves));
  if (faint.length > 0) {
    columns.push({ kind: 'notes', heads: faint.map((one) => head(one.step, 0, one.staff, one.letter, 'f-gr')), length: 2.2 });
  } else {
    columns.push({ kind: 'rest', heads: [], length: 2.2 });
  }
  columns.push({ kind: 'notes', heads: [head(note.step, note.alter, note.staff, note.letter)], length: 1 });
  const wrongOn = wrong ? staffOfWrong(wrong, note.staff, staves === 'grand') : null;
  if (wrong && wrongOn) columns.push({ kind: 'notes', heads: [head(wrong.step, wrong.alter, wrongOn, wrong.letter, 'f-red')], length: 1 });
  return staffSvg(columns.map((column) => (column.kind === 'rest' ? { kind: 'notes', heads: [], length: column.length } : column)), { staves, fifths, landmarks: faint.length > 0, title: `A note on the ${note.staff === 'treble' ? 'upper' : 'lower'} staff`, width: 330, scale: 1.55 });
}

/**
 * The staff of a line drill: a short line of music, the notes struck in the tone of played
 * notes and the wash behind the moment waited for, as on the score.
 * @param {readonly Column[]} columns
 * @param {{ staves: 'treble' | 'bass' | 'grand', fifths?: number, at: number, waiting: readonly number[] }} options
 *   `at`: the column waited for, by index, or past the last when the line is played; `waiting`: the notes of it still to strike, each its `step`
 */
export function lineDrillSvg(columns, { staves, fifths = 0, at, waiting }) {
  const drawn = columns.map((column, index) => ({ ...column, heads: column.heads.map((head) => (index < at || (index === at && !waiting.includes(head.step)) ? { ...head, cls: 'f-played' } : head)) }));
  return staffSvg(drawn, { staves, fifths, wash: at, title: 'A line of music to play', width: 420, scale: 1.55 });
}

/**
 * A card to read at sight: four bars, on one line or on two, the notes struck in the tone of
 * played notes and nothing to show where the music is.
 * @param {string} music     in the shorthand of `columnsOf`
 * @param {{ staves: 'treble' | 'bass' | 'grand', fifths?: number, time?: [number, number], struck: number, lines?: 1 | 2, waiting?: readonly number[] }} options
 *   `struck`: how many moments are played; `waiting`: the notes of the next one still to strike, each its `step`
 */
export function cardSvg(music, { staves, fifths = 0, time, struck, lines = 1, waiting }) {
  const columns = columnsOf(music, staves);
  let moment = 0;
  const drawn = columns.map((column) => {
    if (column.kind !== 'notes') return column;
    const played = moment < struck;
    const now = moment === struck;
    moment += 1;
    return { ...column, heads: column.heads.map((head) => (played || (now && waiting && !waiting.includes(head.step)) ? { ...head, cls: 'f-played' } : head)) };
  });
  const options = { staves, fifths, scale: 1.4, title: 'Four bars to read' };
  if (lines === 1) return staffSvg(drawn, { ...options, time, final: true, width: 960 });
  const bars = drawn.flatMap((column, index) => (column.kind === 'bar' ? [index] : []));
  const at = /** @type {number} */ (bars[1]);
  return staffSvg(drawn.slice(0, at), { ...options, time, width: 560 }) + staffSvg(drawn.slice(at + 1), { ...options, final: true, width: 560, title: 'The last two of them' });
}
