/**
 * Lines of rhythm made anew, and a note held for its length (docs/UI.md §9, *Drill*;
 * src/course/course.js, *Drill*).
 *
 * A rhythm that is the same every time is played by ear after the second time. So a rhythm
 * drill may have a bank of bars instead of one line: each line is put together from them, with
 * two or more of the bars that hold the step's new value, and is not one just played.
 *
 * The music waits in Practice and a rhythm drill looks at when a note begins; neither needs a
 * note's length. *How long?* does: a bar is counted, its notes are pressed and let go, and both
 * the pressing and the letting go are judged against the count.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { parseRhythm } from './drill.js';

/** Bars in a line. */
export const LINE_BARS = 4;

/** Lines played well that pass a drill with a bank. */
export const RHYTHM_LINES = 3;

/** Asks in a round of *How long?*; all but one of them right pass the drill. */
export const HOLD_ROUND = 8;

/** How many a round has: half as many where there is only one bar to ask. @param {readonly string[]} bars */
export const holdsIn = (bars) => (bars.length < 2 ? HOLD_ROUND / 2 : HOLD_ROUND);

/** How far from its count a note may begin and still be right, in counts (a first guess). */
export const START_WITHIN = 0.3;

/** How far from its count a note may be let go and still be right, in counts (a first guess): less than half of one, so that no two lengths are taken for each other. */
export const END_WITHIN = 0.45;

/**
 * One of a list, by chance.
 * @template T
 * @param {readonly T[]} list @param {() => number} random @returns {T}
 */
const oneOf = (list, random) => /** @type {T} */ (list[Math.min(list.length - 1, Math.floor(random() * list.length))]);

/** A bar that ends with a rest does not end a line. @param {string} bar */
const endsOnANote = (bar) => !/r$/.test(bar.trim());

/** A bar that begins with a rest does not begin a line. @param {string} bar */
const beginsOnANote = (bar) => !/^\S*r(\s|$)/.test(bar.trim());

/**
 * A line of bars: at least two from the fresh ones, no bar twice running, the first beginning
 * and the last ending with a note, and not one of the lines before.
 * @param {readonly string[]} bank     the bars to choose from, in the shorthand of `parseRhythm`
 * @param {readonly string[]} fresh    those of them that hold what the step teaches
 * @param {readonly string[]} [before] lines made already
 * @param {() => number} [random]
 * @returns {string}
 */
export function rhythmLine(bank, fresh, before = [], random = Math.random) {
  let line = '';
  for (let attempt = 0; attempt < 200; attempt += 1) {
    /** @type {string[]} */
    const bars = [];
    const need = new Set([Math.floor(random() * LINE_BARS)]);
    while (need.size < 2) need.add(Math.floor(random() * LINE_BARS));
    for (let at = 0; at < LINE_BARS; at += 1) {
      const from = need.has(at) ? fresh : bank;
      const fits = from.filter((bar) => (bar !== bars[at - 1] || bank.length < 2) && (at > 0 || beginsOnANote(bar)) && (at < LINE_BARS - 1 || endsOnANote(bar)));
      bars.push(oneOf(fits.length > 0 ? fits : from, random));
    }
    line = bars.join(' | ');
    if (!before.includes(line)) return line;
  }
  return line;
}

/**
 * The bars asked in a round of *How long?*: every one of them before any comes again, and none
 * twice running.
 * @param {readonly string[]} bars @param {number} [of] @param {() => number} [random]
 * @returns {string[]}
 */
export function holdRound(bars, of = holdsIn(bars), random = Math.random) {
  /** @type {string[]} */
  const asked = [];
  while (asked.length < of) {
    const left = [...bars];
    while (left.length > 0 && asked.length < of) {
      const fits = left.filter((bar) => bar !== asked[asked.length - 1]);
      const next = oneOf(fits.length > 0 ? fits : left, random);
      left.splice(left.indexOf(next), 1);
      asked.push(next);
    }
  }
  return asked;
}

/** A length in counts, as the note of that length is called. */
const CALLED = new Map([[4, 'a whole note'], [3, 'a dotted half note'], [2, 'a half note'], [1, 'a quarter note'], [0.5, 'an eighth note'], [1.5, 'a dotted quarter note']]);
const COUNTS = ['no count', 'one count', 'two counts', 'three counts', 'four counts', 'five counts', 'six counts'];
const NUMBER = ['', 'one', 'two', 'three', 'four', 'five', 'six'];

/** @param {string} text */
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** A length as it is said: `two counts`, `half a count`. @param {number} length */
function countsSaid(length) {
  if (length === 0.5) return 'half a count';
  if (length === 1.5) return 'one count and a half';
  return COUNTS[Math.round(length)] ?? `${Math.round(length)} counts`;
}

/**
 * A key or the pad held down, in counts from the first beat of the bar.
 * @typedef {Object} Press
 * @property {number} from
 * @property {number} to
 */

/**
 * How a bar was held: every note begun on its count and let go when its counts are over, and
 * nothing down during a rest. Said is what to know: the first thing that was wrong, or how long
 * the longest note was.
 * @param {string} bar               in the shorthand of `parseRhythm`
 * @param {readonly Press[]} presses
 * @returns {{ right: boolean, said: string }}
 */
export function judgeHolds(bar, presses) {
  const { notes, rests } = parseRhythm(bar);
  /** @type {Set<Press>} */
  const taken = new Set();
  for (const note of notes) {
    const name = capital(CALLED.get(note.length) ?? 'a note');
    const press = presses.find((one) => !taken.has(one) && Math.abs(one.from - note.at) <= 0.5);
    if (!press) return { right: false, said: `${name} begins on ${NUMBER[Math.floor(note.at) + 1]}. It was not played.` };
    taken.add(press);
    const off = press.from - note.at;
    if (Math.abs(off) > START_WITHIN) return { right: false, said: `${name} begins on ${NUMBER[Math.floor(note.at) + 1]}. You came in ${off < 0 ? 'early' : 'late'}.` };
    const over = press.to - (note.at + note.length);
    const within = Math.min(END_WITHIN, note.length * 0.6);
    if (over < -within) return { right: false, said: `${name} lasts ${countsSaid(note.length)}. You let go too soon.` };
    if (over > within) return { right: false, said: `${name} lasts ${countsSaid(note.length)}. You held it too long.` };
  }
  if (presses.some((press) => !taken.has(press))) return { right: false, said: rests.length > 0 ? 'A rest is silent: nothing is played there.' : 'You pressed once too often.' };
  const longest = notes.reduce((best, note) => (best && best.length >= note.length ? best : note), notes[0]);
  if (!longest) return { right: true, said: 'Yes: silent for the whole bar.' };
  return { right: true, said: `Yes. ${capital(CALLED.get(longest.length) ?? 'a note')} lasts ${countsSaid(longest.length)}.` };
}
