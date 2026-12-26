/**
 * The course's drills, judged (docs/UI.md §9, *Drill*; src/course/course.js, *Drill*): a key
 * found by its name, a note read on the staff, a short line of music read and played, a rhythm
 * played on one key, a question on what is shown, answered by a choice.
 *
 * Keys and notes go in rounds of ten. A drill's first rounds show its aid: for notes the three
 * landmarks drawn faintly on the staff, for keys the black keys bracketed as twos and threes
 * and C and F named. A round with nine or more right takes the aid away for the next round; a
 * round without the aid with nine or more right passes the drill. Lines go in rounds of five,
 * without an aid: the music waits for each note, and four lines or more without a wrong key
 * pass the drill. A rhythm passes when every note was played and at most one was out of time or
 * added.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { staffStep } from '../score/pitch.js';

/** @typedef {import('../score/pitch.js').StepName} StepName */

/** Asks in a round. */
export const ROUND = 10;

/** Right answers in a round that take the aid away, or pass the drill without it. */
export const PASS = 9;

/** Lines in a round; all but one of them without a wrong key pass the drill. */
export const LINES = 5;

/** How far from its beat a note may be played and still be in time, in ms (a first guess: people who do not play tap a few hundredths of a second before a click, and spread about it). */
export const TOLERANCE_MS = 100;

/** The letters in the order of the keyboard. */
export const LETTERS = /** @type {readonly StepName[]} */ (Object.freeze(['C', 'D', 'E', 'F', 'G', 'A', 'B']));

/** The pitch class of each letter without a sign. */
const NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * @typedef {Object} DrillNote
 * @property {number} pitch            MIDI number
 * @property {StepName} letter
 * @property {-1 | 0 | 1} alter
 * @property {number} octave           middle C is in octave 4
 * @property {'treble' | 'bass'} staff
 * @property {string} text             as written in the course: `F#4`, `C4/b`
 */

/**
 * A note as the course writes it: a letter, `#` or `b`, an octave; `/b` or `/t` puts it on the
 * lower or upper staff, which is otherwise the upper from middle C up and the lower below it.
 * @param {string} text
 * @returns {DrillNote}
 */
export function parseNote(text) {
  const found = /^([A-G])(#|b)?(\d)(?:\/([bt]))?$/.exec(text);
  if (!found) throw new Error(`Not a note: "${text}"`);
  const [, letterText, sign, octaveText, place] = found;
  const letter = /** @type {StepName} */ (letterText);
  const alter = sign === '#' ? 1 : sign === 'b' ? -1 : 0;
  const octave = Number(octaveText);
  const pitch = (octave + 1) * 12 + NATURAL[letter] + alter;
  const staff = place === 'b' ? 'bass' : place === 't' ? 'treble' : pitch >= 60 ? 'treble' : 'bass';
  return { pitch, letter, alter, octave, staff, text };
}

/**
 * The notes a note drill asks for, one entry each time it is written: a note written twice is
 * asked twice as often.
 * @param {string} notes
 */
export const notePool = (notes) => notes.trim().split(/\s+/).map(parseNote);

/**
 * What to ask, one after another: everything in the pool once, in an order drawn by lot, before
 * anything comes again, and never the same twice running.
 * @template T
 * @param {readonly T[]} pool
 * @param {(a: T, b: T) => boolean} same
 * @param {() => number} [random]
 * @returns {() => number}   the next one, by its index in the pool
 */
export function asker(pool, same, random = Math.random) {
  const all = [...pool.keys()];
  /** @type {number[]} */
  let left = [];
  let last = -1;
  return () => {
    if (left.length === 0) left = [...all];
    const other = (/** @type {number} */ index) => last < 0 || !same(/** @type {T} */ (pool[index]), /** @type {T} */ (pool[last]));
    const from = [left.filter(other), all.filter(other), all].find((some) => some.length > 0) ?? all;
    last = /** @type {number} */ (from[Math.min(from.length - 1, Math.floor(random() * from.length))]);
    if (left.includes(last)) left.splice(left.indexOf(last), 1);
    return last;
  };
}

/** @param {DrillNote} a @param {DrillNote} b */
export const sameNote = (a, b) => a.pitch === b.pitch && a.staff === b.staff;

/**
 * A note's name as it is said: `F sharp`, `B flat`, `middle C`.
 * @param {Pick<DrillNote, 'letter' | 'alter' | 'pitch'>} note
 */
export function spokenName(note) {
  if (note.pitch === 60 && note.alter === 0) return 'middle C';
  return `${note.letter}${note.alter === 1 ? ' sharp' : note.alter === -1 ? ' flat' : ''}`;
}

/** The distance between two places on the staff, as it is said. */
const DISTANCE = ['', 'a step', 'a skip', 'a fourth', 'a fifth', 'a sixth', 'a seventh', 'an octave'];

/** The notes known at sight, by which the others are found: what each is called, and where it stands. */
const LANDMARKS = [
  { text: 'G4', name: 'the G of the treble clef', at: 'the line the treble clef curls around' },
  { text: 'C4', name: 'middle C', at: 'on its short line below the upper staff' },
  { text: 'F3', name: 'the F of the bass clef', at: 'the line between the two dots of the bass clef' },
  { text: 'C4/b', name: 'middle C', at: 'on its short line above the lower staff' },
  { text: 'C5', name: 'the C in the third space', at: 'the third space of the upper staff' },
  { text: 'F5', name: 'the F on the top line', at: 'the top line of the upper staff' },
  { text: 'G2', name: 'the G on the bottom line', at: 'the bottom line of the lower staff' },
];

/** The first landmarks: middle C on either staff, the G of the treble clef, the F of the bass clef. */
export const FIRST_LANDMARKS = Object.freeze(['G4', 'C4', 'F3', 'C4/b']);

/**
 * Where a note is found from the nearest landmark, in words to be read or heard.
 * @param {DrillNote} note
 * @param {readonly string[]} [known]   the landmarks known so far; the first ones where none of the note's staff is
 */
export function hintFor(note, known = FIRST_LANDMARKS) {
  const lineOf = (/** @type {DrillNote} */ one) => staffStep({ step: one.letter, alter: one.alter, octave: one.octave });
  const line = lineOf(note);
  const marksOf = (/** @type {readonly string[]} */ texts) => LANDMARKS.filter((mark) => texts.includes(mark.text) && parseNote(mark.text).staff === note.staff).map((mark) => ({ ...mark, line: lineOf(parseNote(mark.text)) }));
  const ours = marksOf(known);
  const marks = ours.length > 0 ? ours : marksOf(FIRST_LANDMARKS);
  // Halfway between two, the clef's own landmark: it is on the staff, where the eye already is.
  const nearest = marks.reduce((best, mark) => (Math.abs(mark.line - line) < Math.abs(best.line - line) ? mark : best), /** @type {typeof marks[number]} */ (marks[0]));
  const away = line - nearest.line;
  const sign = note.alter === 0 ? '' : `, made ${note.alter === 1 ? 'sharp' : 'flat'}`;
  if (away === 0) return `${nearest.at}${sign}`;
  const distance = DISTANCE[Math.abs(away)] ?? `${Math.abs(away)} steps`;
  return `${distance} ${away > 0 ? 'above' : 'below'} ${nearest.name}${sign}`;
}

/** Where each white key is found from the black keys, for the find-the-key drill. */
const KEY_HINTS = {
  C: 'C is just to the left of the two black keys',
  D: 'D is between the two black keys',
  E: 'E is just to the right of the two black keys',
  F: 'F is just to the left of the three black keys',
  G: 'G is just to the right of the first of the three black keys',
  A: 'A is just to the right of the second of the three black keys',
  B: 'B is just to the right of the three black keys',
};

/** @param {StepName} letter */
export const keyHint = (letter) => KEY_HINTS[letter];

/**
 * Whether a key is a key of that name, in any octave.
 * @param {StepName} letter
 * @param {number} pitch
 */
export const isKeyOf = (letter, pitch) => ((pitch % 12) + 12) % 12 === NATURAL[letter];

/**
 * Every key of a name between two keys: what the microphone listens for when a letter is asked.
 * @param {StepName} letter
 * @param {number} from
 * @param {number} to
 */
export function keysOf(letter, from, to) {
  const keys = [];
  for (let pitch = from; pitch <= to; pitch += 1) if (isKeyOf(letter, pitch)) keys.push(pitch);
  return keys;
}

/**
 * An answer to a note drill: a letter (tapped), or a key (played or touched).
 * @param {DrillNote} note
 * @param {{ letter?: StepName, pitch?: number }} answer
 * @param {readonly string[]} [known]   the landmarks known so far
 * @returns {{ right: boolean, said: string }} `said`: the note by its name and where it is found; of a key of that name in another octave also which way it lies
 */
export function noteAnswer(note, answer, known) {
  const { pitch, letter } = answer;
  const right = pitch === undefined ? letter === note.letter : pitch === note.pitch;
  const name = spokenName(note);
  if (right) return { right, said: `${capital(name)}: ${hintFor(note, known)}.` };
  return { right, said: `It is ${name}${pitch !== undefined && sameName(note, pitch) ? `, ${octaveWay(note, pitch)}` : ''}: ${hintFor(note, known)}.` };
}

/** Whether a key has the note's name, in whatever octave. @param {DrillNote} note @param {number} pitch */
const sameName = (note, pitch) => (((pitch - note.pitch) % 12) + 12) % 12 === 0;

/** Where the note lies from the key struck in its place. @param {DrillNote} note @param {number} pitch */
const octaveWay = (note, pitch) => (pitch < note.pitch ? 'higher up' : 'lower down');

// ── A line of music ──────────────────────────────────────────────────────────

/**
 * What a line has the player strike at one moment: one note, or several together.
 * @typedef {Object} Moment
 * @property {number} column         where it stands among the line's columns (src/ui/figures.js, `columnsOf`)
 * @property {DrillNote[]} notes     from the lowest up
 */

/**
 * The moments of a line. A note tied from the one before it on its staff is not struck again,
 * whatever the other staff plays in between: it is in no moment, and a moment of nothing else is
 * none.
 * @param {readonly { kind: string, heads: readonly { step: number, alter: -1 | 0 | 1, name: string, staff: 'treble' | 'bass', tie: boolean }[] }[]} columns
 * @returns {Moment[]}
 */
export function momentsOf(columns) {
  /** @type {Moment[]} */
  const moments = [];
  /** The keys held over by a tie, each until its note comes again on its staff: the other staff may play in between. @type {Set<string>} */
  const held = new Set();
  columns.forEach((column, index) => {
    if (column.kind !== 'notes') return;
    const heads = column.heads.map((head) => {
      const letter = /** @type {StepName} */ (head.name);
      const octave = Math.floor(head.step / 7);
      return { tie: head.tie, note: { pitch: (octave + 1) * 12 + NATURAL[letter] + head.alter, letter, alter: head.alter, octave, staff: head.staff, text: `${letter}${head.alter === 1 ? '#' : head.alter === -1 ? 'b' : ''}${octave}` } };
    });
    /** @type {DrillNote[]} */
    const notes = [];
    for (const { tie, note } of heads) {
      const key = `${note.staff}:${note.pitch}`;
      if (!held.has(key)) notes.push(note);
      if (tie) held.add(key);
      else held.delete(key);
    }
    notes.sort((a, b) => a.pitch - b.pitch);
    if (notes.length > 0) moments.push({ column: index, notes });
  });
  return moments;
}

/**
 * Where the player is in a line: the music waits at a moment until its keys are struck.
 * @typedef {Object} LineRun
 * @property {number} at             the moment waited for; past the last, the line is played
 * @property {number[]} struck       the keys of that moment struck already
 * @property {number} slips          wrong keys struck in the line
 * @property {number | null} wrong   the wrong key struck last, until a right one is
 */

/** @returns {LineRun} */
export const newLine = () => ({ at: 0, struck: [], slips: 0, wrong: null });

/** @param {LineRun} run @param {readonly Moment[]} moments */
export const lineDone = (run, moments) => run.at >= moments.length;

/**
 * A key struck in a line. The keys of a moment may come in any order; one struck twice counts
 * once; one that is not the moment's is a slip, and moves nothing.
 * @param {LineRun} run
 * @param {readonly Moment[]} moments
 * @param {number} pitch
 * @returns {LineRun}
 */
export function strike(run, moments, pitch) {
  const moment = moments[run.at];
  if (!moment) return run;
  if (!moment.notes.some((note) => note.pitch === pitch)) return { ...run, slips: run.slips + 1, wrong: pitch };
  if (run.struck.includes(pitch)) return { ...run, wrong: null };
  const struck = [...run.struck, pitch];
  return struck.length === moment.notes.length ? { at: run.at + 1, struck: [], slips: run.slips, wrong: null } : { ...run, struck, wrong: null };
}

/** Names as they are said one after another: `G, B and D`. @param {readonly string[]} names */
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * What is said of a wrong key: a sign forgotten, the octave, or which note was waited for and
 * where it is found.
 * @param {Moment} moment
 * @param {number} pitch    the key struck
 * @param {readonly string[]} [known]   the landmarks known so far
 */
export function slipText(moment, pitch, known) {
  const plain = moment.notes.find((note) => note.alter !== 0 && pitch === note.pitch - note.alter);
  if (plain) return `${plain.letter} is ${plain.alter === 1 ? 'sharp' : 'flat'} here.`;
  if (moment.notes.length > 1) {
    const of = (/** @type {DrillNote[]} */ notes) => listed(notes.map(spokenName));
    const lower = moment.notes.filter((note) => note.staff === 'bass');
    const upper = moment.notes.filter((note) => note.staff === 'treble');
    return lower.length > 0 && upper.length > 0 ? `${capital(of(lower))} on the lower staff, ${of(upper)} on the upper.` : `From the bottom up: ${of(moment.notes)}.`;
  }
  const note = /** @type {DrillNote} */ (moment.notes[0]);
  if (sameName(note, pitch)) return `It is ${spokenName(note)}, ${octaveWay(note, pitch)}.`;
  return `It is ${spokenName(note)}: ${hintFor(note, known)}.`;
}

/**
 * The lines of a round: as many as a round has, in the order written, beginning where the round
 * before ended.
 * @param {number} lines    how many the drill has
 * @param {number} round    which round, from 0
 * @returns {number[]}      by index
 */
export const linesOf = (lines, round) => Array.from({ length: LINES }, (_, index) => (round * LINES + index) % lines);

// ── A choice of answers ──────────────────────────────────────────────────────

/** @typedef {import('./course.js').Question} Question */

/** Answers to choose from in a round with help, and in one without. */
export const CHOICES = Object.freeze({ helped: 2, alone: 4 });

/**
 * The members of a list in an order drawn by lot.
 * @template T
 * @param {readonly T[]} list @param {() => number} random @returns {T[]}
 */
function shuffled(list, random) {
  const left = [...list];
  /** @type {T[]} */
  const drawn = [];
  while (left.length > 0) drawn.push(.../** @type {T[]} */ (left.splice(Math.floor(random() * left.length), 1)));
  return drawn;
}

/**
 * The questions of a round of ten: every question that is new in the step, as far as ten go,
 * then earlier ones, drawn by lot; the new ones once more where the two do not fill the round.
 * More than ten new questions are taken in turn, round by round.
 * @template T
 * @param {readonly T[]} fresh     the step's own questions
 * @param {readonly T[]} earlier   those that come back from steps before it
 * @param {number} round           which round, from 0
 * @param {() => number} [random]  0 to 1
 * @returns {T[]}
 */
export function questionsOf(fresh, earlier, round, random = Math.random) {
  const now = fresh.length > ROUND ? Array.from({ length: ROUND }, (_, i) => /** @type {T} */ (fresh[(round * ROUND + i) % fresh.length])) : [...fresh];
  const back = shuffled(earlier, random).slice(0, ROUND - now.length);
  const asked = shuffled([...now, ...back], random);
  while (asked.length > 0 && asked.length < ROUND) {
    // Again, but never the same question twice running.
    const more = shuffled(fresh.length > 1 ? fresh : [...fresh, ...earlier], random).slice(0, ROUND - asked.length);
    if (more[0] === asked[asked.length - 1] && more.length > 1) more.push(/** @type {T} */ (more.shift()));
    asked.push(...more);
  }
  return asked;
}

/**
 * The answers offered to a question: the right one and the likeliest wrong ones, two in all with
 * help and four without (or as many as it has), in an order drawn by lot, or in the question's
 * own order where it gives one.
 * @param {Question} question @param {boolean} helped @param {() => number} [random]
 * @returns {string[]}
 */
export function choicesOf(question, helped, random = Math.random) {
  const offered = [question.right, ...question.wrong.slice(0, (helped ? CHOICES.helped : CHOICES.alone) - 1)];
  if (question.order) return question.order.filter((one) => offered.includes(one));
  return shuffled(offered, random);
}

// ── Rounds ───────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} Round
 * @property {number} of          how many are asked
 * @property {boolean} aid        shown in this round
 * @property {boolean[]} marks    right or not, in the order asked
 * @property {number} [spared]    wrong answers that do not count against the round: to questions of earlier steps
 */

/** @param {boolean} aid @param {number} [of] @returns {Round} */
export const newRound = (aid, of = ROUND) => ({ of, aid, marks: [] });

/**
 * The round with one more answer.
 * @param {Round} round
 * @param {boolean} right
 * @returns {Round}
 */
export const mark = (round, right) => (roundDone(round) ? round : { ...round, marks: [...round.marks, right] });

/**
 * The round with a wrong answer to a question that comes back from an earlier step: marked, and
 * not counted against the round.
 * @param {Round} round
 * @returns {Round}
 */
export const spare = (round) => (roundDone(round) ? round : { ...mark(round, false), spared: (round.spared ?? 0) + 1 });

/** @param {Round} round */
export const roundDone = (round) => round.marks.length >= round.of;

/** @param {Round} round */
export const rightIn = (round) => round.marks.filter(Boolean).length;

/** Right answers that make a round a good one: all but one. @param {Round} round */
const enough = (round) => round.of - (ROUND - PASS);

/**
 * What a finished round means.
 * @param {Round} round
 * @returns {{ right: number, passed: boolean, aidNext: boolean }}
 */
export function roundEnd(round) {
  const right = rightIn(round);
  const good = right + (round.spared ?? 0) >= enough(round);
  return { right, passed: !round.aid && good, aidNext: round.aid && !good };
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

/** A count as it is said: `one`, `twelve`; digits past twenty. @param {number} count */
export const countWord = (count) => WORDS[count] ?? String(count);

/** @param {string} text */
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * What a round is made of.
 * @typedef {'keys' | 'notes' | 'lines' | 'hold' | 'cards' | 'fingers' | 'tune' | 'choose'} RoundKind
 */

/** What a round of the other kinds counts, one and several, and how a good one is told, of one and of several. @type {Partial<Record<RoundKind, { one: string, many: string, well: [string, string] }>>} */
const COUNTED = {
  hold: { one: 'bar', many: 'bars', well: ['held for its full length', 'held for their full length'] },
  cards: { one: 'card', many: 'cards', well: ['read', 'read'] },
  fingers: { one: 'row', many: 'rows', well: ['without a wrong key', 'without a wrong key'] },
};

/** What is said under a round that passed its drill. */
export const DRILL_PASSED = 'You have passed the drill.';

/** What is said under a round that fell short: how many of it are needed. @param {Round} round */
const againText = (round) => `Try again. You need ${countWord(enough(round))} out of ${countWord(round.of)} to pass.`;

/**
 * The sentence under a finished round.
 * @param {Round} round
 * @param {RoundKind} kind
 */
export function roundText(round, kind) {
  const { right, passed, aidNext } = roundEnd(round);
  // A tune by finger numbers: it was played to its end, and that is all it asks.
  if (kind === 'tune') return `Played to the end. ${DRILL_PASSED}`;
  const told = COUNTED[kind];
  if (told) {
    const how = `${right === 0 ? 'No' : right === round.of ? `All ${countWord(right)}` : capital(countWord(right))} ${right < 2 ? told.one : told.many} ${told.well[right < 2 ? 0 : 1]}.`;
    return `${how} ${passed ? DRILL_PASSED : againText(round)}`;
  }
  if (kind === 'lines') {
    const clean = right === 0 ? 'No line yet without a wrong key.' : `${right === round.of ? `All ${countWord(right)} lines` : right === 1 ? 'One line' : `${capital(countWord(right))} lines`} without a wrong key.`;
    return `${clean} ${passed ? DRILL_PASSED : againText(round)}`;
  }
  const counted = right === ROUND ? 'All ten' : capital(countWord(right));
  if (kind === 'choose') {
    // Where questions from earlier lessons made the round good, the page says that they were not counted.
    const spared = round.spared ?? 0;
    const lenient = right < enough(round) && right + spared >= enough(round);
    const answered = `${counted} right first time.${lenient ? (spared === 1 ? ' The one missed from an earlier lesson does not count.' : ` The ${countWord(spared)} missed from earlier lessons do not count.`) : ''}`;
    if (passed) return `${answered} ${DRILL_PASSED}`;
    if (!round.aid) return `${answered} ${againText(round)}`;
    return `${answered} ${aidNext ? 'Try again, and read the line under each answer.' : 'Now ten more, with more answers to choose from, to pass the drill.'}`;
  }
  const done = kind === 'notes' ? `${counted} read at first glance.` : `${counted} found first time.`;
  if (passed) return `${done} ${DRILL_PASSED}`;
  if (round.aid && !aidNext) return `${done} Now ten more, without the ${kind === 'notes' ? 'landmarks' : 'map'}, to pass the drill.`;
  if (round.aid) return `${done} Try again, and look for the ${kind === 'notes' ? 'nearest landmark' : 'twos and threes'} first.`;
  return `${done} ${againText(round)}`;
}

// ── Rhythm ───────────────────────────────────────────────────────────────────

/** Note values of the shorthand, in quarter notes. */
const VALUE = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };

/**
 * @typedef {Object} Rhythm
 * @property {{ at: number, length: number }[]} notes   each note played, from the first beat, in quarter notes
 * @property {{ at: number, length: number }[]} rests
 * @property {number[]} bars      where each bar begins, in quarter notes
 * @property {number} length      in quarter notes
 */

/**
 * The bars of a rhythm drill: `w h q e s` for the values, a dot after one for half as long
 * again, `r` after one for a rest, `3e` for three eighths in the time of two, `|` between bars.
 * @param {string} music
 * @returns {Rhythm}
 */
export function parseRhythm(music) {
  /** @type {Rhythm} */
  const rhythm = { notes: [], rests: [], bars: [0], length: 0 };
  let at = 0;
  for (const token of music.trim().split(/\s+/)) {
    if (token === '|') {
      rhythm.bars.push(at);
      continue;
    }
    const triplet = /^3([whqes])$/.exec(token);
    if (triplet) {
      const third = (VALUE[/** @type {keyof typeof VALUE} */ (triplet[1])] * 2) / 3;
      for (let one = 0; one < 3; one += 1) rhythm.notes.push({ at: at + one * third, length: third });
      at += third * 3;
      continue;
    }
    const found = /^([whqes])(\.?)(r?)$/.exec(token);
    if (!found) throw new Error(`Not a note value: "${token}"`);
    const length = VALUE[/** @type {keyof typeof VALUE} */ (found[1])] * (found[2] ? 1.5 : 1);
    (found[3] ? rhythm.rests : rhythm.notes).push({ at, length });
    at += length;
  }
  rhythm.length = at;
  return rhythm;
}

/**
 * The clicks of a rhythm drill: a bar counted in (two when a bar has fewer than three beats),
 * then a click on every beat to the end; the first of a bar is accented.
 * @param {Rhythm} rhythm
 * @param {{ bar: number, beat: number, bpm: number }} time   a bar and a beat in quarter notes; beats a minute
 * @returns {{ clicks: { t: number, accent: boolean }[], start: number, beatMs: number }}
 *   `t` and `start` (where the first bar begins) in ms from the first click
 */
export function rhythmClicks(rhythm, time) {
  const beatMs = 60000 / time.bpm;
  const perBar = Math.max(1, Math.round(time.bar / time.beat));
  const countIn = perBar < 3 ? perBar * 2 : perBar;
  const beats = countIn + Math.round(rhythm.length / time.beat);
  const clicks = Array.from({ length: beats }, (_, index) => ({ t: index * beatMs, accent: index % perBar === 0 }));
  return { clicks, start: countIn * beatMs, beatMs };
}

/**
 * The times the notes are due, in ms from the first beat of the first bar.
 * @param {Rhythm} rhythm
 * @param {number} quarterMs
 */
export const dueTimes = (rhythm, quarterMs) => rhythm.notes.map((note) => note.at * quarterMs);

/**
 * @typedef {Object} Taps
 * @property {(number | 'missed' | null)[]} results   by note: how early (below zero) or late it was played, in ms; not yet; or missed
 * @property {number} extra    taps that were no note's
 */

/** @param {number} notes @returns {Taps} */
export const noTaps = (notes) => ({ results: Array.from({ length: notes }, () => null), extra: 0 });

/**
 * A tap, matched to the nearest note due: within half a beat of it, and that note not played
 * yet; otherwise it is one too many.
 * @param {Taps} taps
 * @param {readonly number[]} due   ms
 * @param {number} at               ms, from the first beat, the input's delay taken off
 * @param {number} beatMs
 * @returns {Taps}
 */
export function tap(taps, due, at, beatMs) {
  let nearest = -1;
  for (let index = 0; index < due.length; index += 1) {
    if (nearest < 0 || Math.abs(at - /** @type {number} */ (due[index])) < Math.abs(at - /** @type {number} */ (due[nearest]))) nearest = index;
  }
  const off = nearest < 0 ? Infinity : at - /** @type {number} */ (due[nearest]);
  if (nearest < 0 || Math.abs(off) > beatMs / 2 || taps.results[nearest] !== null) return { results: taps.results, extra: taps.extra + 1 };
  const results = taps.results.slice();
  results[nearest] = Math.round(off);
  return { results, extra: taps.extra };
}

/**
 * The notes whose time has gone by unplayed: due more than half a beat before now.
 * @param {Taps} taps
 * @param {readonly number[]} due
 * @param {number} now     ms from the first beat
 * @param {number} beatMs
 * @returns {Taps}
 */
export function missedBy(taps, due, now, beatMs) {
  if (!taps.results.some((result, index) => result === null && /** @type {number} */ (due[index]) + beatMs / 2 < now)) return taps;
  return { results: taps.results.map((result, index) => (result === null && /** @type {number} */ (due[index]) + beatMs / 2 < now ? 'missed' : result)), extra: taps.extra };
}

/**
 * How the notes went.
 * @param {Taps} taps
 * @param {number} [tolerance]   ms
 */
export function tally(taps, tolerance = TOLERANCE_MS) {
  let inTime = 0;
  let early = 0;
  let late = 0;
  let missed = 0;
  for (const result of taps.results) {
    if (result === null) continue;
    if (result === 'missed') missed += 1;
    else if (Math.abs(result) <= tolerance) inTime += 1;
    else if (result < 0) early += 1;
    else late += 1;
  }
  const notes = taps.results.length;
  return { notes, inTime, early, late, missed, extra: taps.extra, passed: missed === 0 && taps.results.every((r) => r !== null) && early + late + taps.extra <= 1 };
}

/**
 * The sentence after a rhythm: `Twelve notes: ten in time, one early, one not played.`
 * @param {Taps} taps
 * @param {number} [tolerance]
 * @param {string} [after]   what is said after a line played well
 */
export function rhythmText(taps, tolerance = TOLERANCE_MS, after = DRILL_PASSED) {
  const { notes, inTime, early, late, missed, extra, passed } = tally(taps, tolerance);
  const parts = [`${inTime === notes ? 'all' : countWord(inTime)} in time`];
  if (early) parts.push(`${countWord(early)} early`);
  if (late) parts.push(`${countWord(late)} late`);
  if (missed) parts.push(`${countWord(missed)} not played`);
  if (extra) parts.push(`${countWord(extra)} extra`);
  return `${capital(countWord(notes))} notes: ${parts.join(', ')}.${passed ? ` ${after}` : ''}`;
}
