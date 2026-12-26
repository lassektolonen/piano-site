/**
 * The keyboard strip's geometry (docs/UI.md §4, *Keys*): which keys it shows for a piece,
 * where each lies, and what stands in the row of fingers over them and when. Lengths are in
 * white keys: the first white key begins at 0, each is 1 wide.
 *
 * Pure module: no DOM.
 */

/** A black key's width and length, as shares of a white key's width and of the strip's height. */
export const BLACK = Object.freeze({ width: 0.58, length: 0.58 });

/** The white keys of an octave by pitch class, and where a black key's middle lies from the line between its neighbours. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** @type {Record<number, number>} as on an instrument: the outer black keys of a group lean outwards */
const LEAN = { 1: -0.08, 3: 0.08, 6: -0.11, 8: 0, 10: 0.11 };

/**
 * @typedef {Object} Key
 * @property {number} pitch    MIDI note number
 * @property {boolean} black
 * @property {number} x        its left edge, in white keys
 * @property {number} width    in white keys
 * @property {string} letter   a white key's name; '' for a black key
 */

/** Middle C: the key the strip is found by. Every strip has it, and its name stands on it. */
export const MIDDLE_C = 60;

/** The narrowest strip: two octaves, middle C in the middle. */
const TWO_OCTAVES = Object.freeze({ from: 48, to: 72 });

/** The first and the last key of a piano. */
const PIANO = Object.freeze({ from: 21, to: 108 });

/**
 * The keys to show for music that reaches from one pitch to another: those it needs, with
 * middle C, from a C to a C, so that the black keys stand in whole groups. A strip of more than
 * two octaves begins at the F instead where the music has nothing under it, and ends at the F
 * where it has nothing over that. Music within C3 to C5 has those two octaves.
 * @param {number} low    the lowest pitch of the piece
 * @param {number} high   the highest
 * @returns {{ from: number, to: number }} the first and the last key, both white
 */
export function keyboardRange(low, high) {
  const lowest = Math.min(low, high, MIDDLE_C);
  const highest = Math.max(low, high, MIDDLE_C);
  let from = Math.floor(lowest / 12) * 12;
  let to = Math.ceil(highest / 12) * 12;
  if (to - from < TWO_OCTAVES.to - TWO_OCTAVES.from) return { ...TWO_OCTAVES };
  if (to - from > TWO_OCTAVES.to - TWO_OCTAVES.from) {
    if (lowest >= from + 5) from += 5;
    if (highest <= to - 7) to -= 7;
  }
  return { from: Math.max(PIANO.from, from), to: Math.min(PIANO.to, to) };
}

/**
 * The compass of a piece: its lowest and highest pitch over both hands.
 * @param {import('../score/model.js').Score} score
 * @returns {{ low: number, high: number } | null} null for a piece without notes
 */
export function compassOf(score) {
  let low = Infinity;
  let high = -Infinity;
  for (const step of score.steps) {
    for (const note of step.notes) {
      low = Math.min(low, note.pitch);
      high = Math.max(high, note.pitch);
    }
  }
  return low <= high ? { low, high } : null;
}

/**
 * A key the strip is given.
 * @typedef {Object} StripKey
 * @property {number} pitch
 * @property {number | null} finger   the finger that takes it; null: none is shown
 * @property {boolean} [suggested]    the finger is one worked out for the note, not the score's own
 * @property {boolean} [held]         kept down from an earlier stroke, not struck now
 * @property {boolean} [open]         its dot is open: a key the music has down that the run did not strike (begun again in the middle of its note)
 * @property {number} [on]            where the clock is known: the moment its note begins, ms
 * @property {number} [off]           and the moment its note ends as written, ms
 * @property {number} [after]         not to be shown before this moment, ms (the same key is still down from the stroke before)
 */

/**
 * A key coloured as a whole: one to strike next, or one that is down (struck, and not yet at
 * the end of its note). The colour does not change while the key is down; it leaves as the
 * key's finger leaves.
 * @typedef {Object} StripTint
 * @property {number} pitch
 * @property {boolean} down                              the key is down: the stronger colour
 * @property {number | null} from                        the colour is not there before this moment
 * @property {{ from: number, ms: number } | null} lift  it leaves in this time, and is gone after it
 */

/**
 * A key with its finger as the strip draws it: the finger's dot stands in the row over the
 * keys, filled for a key struck in the run, for as long as its note lasts, and open for a key
 * the music has down that the run did not strike.
 * @typedef {Object} StripMark
 * @property {number} pitch
 * @property {number | null} finger                      null: the key has no dot
 * @property {boolean} [suggested]                       the finger is one worked out for the note, not the score's own
 * @property {boolean} held                              kept down from an earlier stroke: coloured as a key that is down
 * @property {boolean} [open]                            the dot is open (`StripKey.open`); left out where it is not
 * @property {number | null} down                        the moment the clock strikes the key, from which it is coloured as a key that is down; null where the clock does not strike it
 * @property {{ from: number, ms: number } | null} lift  the dot leaves in this time, and is gone after it; null: it stays
 * @property {number | null} after                       the dot is not there before this moment
 */

/**
 * A key's finger as it is handed on: the number, and that it is a suggested one where it is.
 * @param {{ finger: number | null, suggested?: boolean }} key
 * @returns {{ finger: number | null, suggested?: boolean }}
 */
const fingerOf = (key) => (key.finger !== null && key.suggested ? { finger: key.finger, suggested: true } : { finger: key.finger });

/**
 * How long a finger's dot takes to leave when its key is let go, in ms: it fades for the first
 * part of that time (`LIFT_FADE`), is gone for the rest, and what follows on the same key is
 * there at once, as a finger leaves a key by and by and comes down on it in one go (the CSS
 * animation `key-lifts`).
 */
export const LIFT_MS = 150;

/** The share of that time the dot takes to fade; for the rest of it the dot is out of sight. */
export const LIFT_FADE = 0.6;

/**
 * When a finger's dot leaves the strip.
 *
 * Where the moment its note ends is known, the dot leaves before that moment and is gone on
 * it: the gap lies at the end of the note, where the finger is off the key. In a short note
 * it takes no more than half the note, so that the dot is seen before it goes.
 *
 * Where that moment is not known, a dot can leave only once the stroke is done: from then on.
 *
 * @param {number} on      the moment the note begins, ms; or, with no `off`, the moment the stroke was done
 * @param {number} [off]   the moment the note ends, ms, where it is known
 * @returns {{ from: number, ms: number } | null} when it begins to leave and for how long; null where there is no time for it
 */
export function liftSpan(on, off) {
  if (off === undefined) return { from: on, ms: LIFT_MS };
  const ms = Math.min(LIFT_MS, (off - on) / 2);
  return ms > 0 ? { from: off - ms, ms } : null;
}

/**
 * The keys with their fingers' dots.
 *
 * A key whose note has its moments (`on`, `off`) is there until the note ends and leaves
 * then; where the clock does the striking (`strikes`: the app plays) it is
 * down from the moment its note begins. A key with its moments and no time between them is
 * left out. A key without moments stays as it is given: one to strike until the player
 * strikes it and the strip is given other keys.
 *
 * @param {readonly StripKey[]} keys
 * @param {boolean} strikes   the clock strikes the keys
 * @returns {StripMark[]}
 */
export function stripMarks(keys, strikes) {
  /** @type {StripMark[]} */
  const marks = [];
  for (const key of keys) {
    const held = key.held ?? false;
    const open = key.open ? { open: true } : {};
    if (key.on === undefined || key.off === undefined) {
      marks.push({ pitch: key.pitch, ...fingerOf(key), held, ...open, down: null, lift: null, after: key.after ?? null });
      continue;
    }
    const lift = liftSpan(key.on, key.off);
    if (lift) marks.push({ pitch: key.pitch, ...fingerOf(key), held, ...open, down: strikes && !held ? key.on : null, lift, after: key.after ?? null });
  }
  return marks;
}

/** @param {number} time */
const ms = (time) => `${time.toFixed(0)}ms`;

/**
 * The animations of something that is not there before a moment (`key-waits`) and leaves in
 * a span (`key-lifts`), each begun where it would be by now.
 * @param {number | null} from
 * @param {{ from: number, ms: number } | null} lift
 * @param {number} now   ms
 * @returns {string} a `style` value; empty where there is nothing to say
 */
function comesAndGoes(from, lift, now) {
  const whole = [];
  if (from !== null && from > now) whole.push(`key-waits ${ms(from - now)} linear`);
  if (lift) whole.push(`key-lifts ${ms(lift.ms)} linear ${ms(lift.from - now)} forwards`);
  return whole.length > 0 ? `animation: ${whole.join(', ')}` : '';
}

/**
 * How a finger's dot is drawn at a moment: its animations (`key-waits` until it may be shown,
 * `key-lifts` when it leaves), each begun where it would be by now, so that a strip drawn anew
 * goes on from where it was.
 * @param {StripMark} mark
 * @param {number} now   ms
 * @returns {string | null} a `style` value, empty where there is nothing to say; null for a dot that is gone
 */
export function markStyle(mark, now) {
  if (mark.lift && now >= mark.lift.from + mark.lift.ms) return null;
  return comesAndGoes(mark.after, mark.lift, now);
}

/**
 * The keys to colour as a whole.
 *
 * A key to strike next has the lighter colour, and keeps it until it is struck. A key that
 * is down has the stronger one, the same from the stroke to the end of its note, and loses
 * it as its finger's dot leaves: a key kept down from an earlier stroke; and, where the clock
 * does the striking, a key to strike from the moment its note begins. Where the player does
 * the striking, a key is down only once it was struck.
 *
 * @param {readonly { pitch: number }[]} next   the keys to strike next
 * @param {readonly StripMark[]} marks          the keys struck or kept down (`stripMarks`)
 * @returns {StripTint[]} the lighter ones first: the stronger lie over them
 */
export function stripTints(next, marks) {
  /** @type {StripTint[]} */
  const down = [];
  for (const mark of marks) {
    if (mark.held) down.push({ pitch: mark.pitch, down: true, from: null, lift: mark.lift });
    else if (mark.down !== null) down.push({ pitch: mark.pitch, down: true, from: Math.max(mark.down, mark.after ?? -Infinity), lift: mark.lift });
  }
  return [...next.map((key) => ({ pitch: key.pitch, down: false, from: null, lift: null })), ...down];
}

/**
 * How a coloured key is drawn at a moment: the animations of its colour, each begun where it
 * would be by now.
 * @param {StripTint} tint
 * @param {number} now   ms
 * @returns {string | null} a `style` value, empty where there is nothing to say; null for a colour that is gone
 */
export function tintStyle(tint, now) {
  if (tint.lift && now >= tint.lift.from + tint.lift.ms) return null;
  return comesAndGoes(tint.from, tint.lift, now);
}

/**
 * The row of fingers over the keys, for a white key of a width: the radius of a finger's dot
 * and of the ring of a finger that rests, the size of the number in a dot, how far the middle
 * of a dot lies over the keys (`rise`; over a black key `black` further), where the line over
 * a hand lies and how far its ends come down (`line`, `ends`), and the height of it all.
 * Lengths in px.
 * @param {number} key   a white key's width
 * @returns {{ dot: number, ring: number, digit: number, rise: number, black: number, line: number, ends: number, height: number }}
 */
export function fingerRowSize(key) {
  // As large as two dots on neighbouring white keys allow, and no larger than reads well on a wide key.
  const dot = Math.max(9, Math.min(13, key * 0.48));
  const rise = dot + 4;
  const black = 5;
  const line = rise + black + dot + 5;
  return { dot, ring: dot * 0.54, digit: dot * 1.55, rise, black, line, ends: 9, height: Math.ceil(line + 4) };
}

/**
 * Where a place counted in white keys from the C of MIDI note 0 (a black key half-way between
 * its neighbours, as src/score/fingering.js counts a hand's row) lies across a strip: the
 * middle of the key there, in white keys from the strip's left end.
 * @param {number} from    the strip's first key, a white one
 * @param {number} place
 */
export const placeOnStrip = (from, place) => place - (Math.floor(from / 12) * 7 + WHITE.indexOf(from % 12)) + 0.5;

/**
 * The lines over the hands, for rows that may reach into each other: each from its outer
 * finger to its other outer finger and `beyond` further at both ends; where two would meet or
 * cross, each ends short of the middle between them, `gap` apart.
 * @param {readonly { low: number, high: number }[]} rows   the outer fingers of each row across the strip, px
 * @param {number} beyond
 * @param {number} gap
 * @returns {{ low: number, high: number }[]} in the order given
 */
export function handLines(rows, beyond, gap) {
  const lines = rows.map((row) => ({ low: row.low - beyond, high: row.high + beyond }));
  const order = lines.toSorted((a, b) => a.low + a.high - (b.low + b.high));
  for (let i = 0; i + 1 < order.length; i += 1) {
    const left = /** @type {{ low: number, high: number }} */ (order[i]);
    const right = /** @type {{ low: number, high: number }} */ (order[i + 1]);
    if (left.high + gap <= right.low) continue;
    const middle = (left.high + right.low) / 2;
    left.high = middle - gap / 2;
    right.low = middle + gap / 2;
  }
  return lines;
}

/**
 * How long the mark of a wrong key takes to leave once the key is let go, in ms: it fades
 * evenly (the CSS animation `wrong-leaves`), slowly enough to be seen after a key that was
 * only touched.
 */
export const WRONG_FADE_MS = 500;

/**
 * A key that was struck and that the music did not ask for.
 * @typedef {Object} WrongKey
 * @property {number} pitch
 * @property {number | null} until   the moment it was let go, ms; null while it is down
 */

/**
 * A wrong key as the strip draws it: on its key, or, for a key the strip does not reach,
 * at the end of the strip it lies beyond.
 * @typedef {Object} StripWrong
 * @property {'key' | 'below' | 'above'} where
 * @property {number} pitch          the key; for an end of the strip, one of the keys beyond it
 * @property {number | null} until   the moment it was let go, ms; null while it is down
 */

/**
 * The wrong keys after a key was struck or let go. A key struck that the music did not ask
 * for is one from then on, down until it is let go; an input that does not say when a key is
 * let go (`held` false) has it let go as it is struck. A key struck that the music did ask
 * for is none any more. A key let go has its moment; one whose mark has left is dropped.
 *
 * @param {readonly WrongKey[]} before
 * @param {{ type: 'on', pitch: number, wrong: boolean, held: boolean } | { type: 'off', pitch: number }} event
 * @param {number} now   ms
 * @returns {readonly WrongKey[]} `before` itself where nothing changed
 */
export function wrongKeys(before, event, now) {
  const live = before.filter((key) => key.until === null || now < key.until + WRONG_FADE_MS);
  const index = live.findIndex((key) => key.pitch === event.pitch);
  const one = live[index];
  /** @type {WrongKey[] | null} */
  let after = null;
  if (event.type === 'off') {
    if (one && one.until === null) after = live.with(index, { pitch: event.pitch, until: now });
  } else if (event.wrong) {
    after = [...live.filter((key) => key.pitch !== event.pitch), { pitch: event.pitch, until: event.held ? null : now }];
  } else if (one) {
    after = live.filter((key) => key.pitch !== event.pitch);
  }
  return after ?? (live.length === before.length ? before : live);
}

/**
 * The wrong keys the strip draws. A key the strip already says something about (one to
 * strike next, or one that is down as the music asks) is not drawn as wrong: what the strip
 * asks of it comes first. The keys beyond an end of the strip are one mark at that end, down
 * while any of them is, and otherwise leaving with the one let go last.
 *
 * @param {readonly WrongKey[]} wrong
 * @param {ReadonlySet<number>} taken   the keys that are coloured
 * @param {{ from: number, to: number }} range   the first and the last key of the strip
 * @returns {StripWrong[]}
 */
export function stripWrongs(wrong, taken, range) {
  /** @type {StripWrong[]} */
  const shown = [];
  /** @param {'below' | 'above'} where @param {WrongKey} key */
  const beyond = (where, key) => {
    const end = shown.find((other) => other.where === where);
    if (!end) shown.push({ where, pitch: key.pitch, until: key.until });
    else if (end.until !== null && (key.until === null || key.until > end.until)) Object.assign(end, { pitch: key.pitch, until: key.until });
  };
  for (const key of wrong) {
    if (key.pitch < range.from) beyond('below', key);
    else if (key.pitch > range.to) beyond('above', key);
    else if (!taken.has(key.pitch)) shown.push({ where: 'key', pitch: key.pitch, until: key.until });
  }
  return shown;
}

/**
 * How a wrong key's mark is drawn at a moment: still while the key is down, and leaving
 * (`wrong-leaves`) from the moment it is let go, begun where it would be by now.
 * @param {{ until: number | null }} key
 * @param {number} now   ms
 * @returns {string | null} a `style` value, empty while the key is down; null for a mark that is gone
 */
export function wrongStyle(key, now) {
  if (key.until === null) return '';
  if (now >= key.until + WRONG_FADE_MS) return null;
  return `animation: wrong-leaves ${ms(WRONG_FADE_MS)} linear ${ms(key.until - now)} forwards`;
}

/**
 * The keys from one pitch to another, both white, white keys first and then the black ones
 * (which lie over them).
 * @param {number} from
 * @param {number} to
 * @returns {{ keys: Key[], whites: number }}
 */
export function keyboardKeys(from, to) {
  /** @type {Key[]} */
  const whites = [];
  /** @type {Key[]} */
  const blacks = [];
  for (let pitch = from; pitch <= to; pitch += 1) {
    const pitchClass = pitch % 12;
    const white = WHITE.indexOf(pitchClass);
    if (white !== -1) {
      whites.push({ pitch, black: false, x: whites.length, width: 1, letter: /** @type {string} */ ('CDEFGAB'[white]) });
    } else if (whites.length > 0 && pitch < to) {
      blacks.push({ pitch, black: true, x: whites.length + (LEAN[pitchClass] ?? 0) - BLACK.width / 2, width: BLACK.width, letter: '' });
    }
  }
  return { keys: [...whites, ...blacks], whites: whites.length };
}

/**
 * The key under a point of the strip: a black key where the point lies on one, else the white
 * key of that place.
 * @param {number} from   the strip's first key
 * @param {number} to     its last
 * @param {number} x      across the strip, in white keys from its left end
 * @param {number} y      down the strip, as a share of the keys' length: 0 at the far end, 1 at the near end
 * @returns {Key | null} none beside the keys
 */
export function keyAt(from, to, x, y) {
  const { keys } = keyboardKeys(from, to);
  const under = (/** @type {Key} */ key) => x >= key.x && x < key.x + key.width;
  if (y < 0 || y > 1) return null;
  return (y <= BLACK.length ? keys.find((key) => key.black && under(key)) : undefined) ?? keys.find((key) => !key.black && under(key)) ?? null;
}

/**
 * The size of the strip for the room it has: a white key's width and the strip's height, in px.
 * The keys fill the width up to a key of `maxKey`; a strip of few keys stands in the middle.
 * @param {number} width    the room, in px
 * @param {number} whites   white keys to show
 * @returns {{ key: number, height: number, left: number }}
 */
export function keyboardSize(width, whites) {
  const key = Math.max(1, Math.min(34, width / Math.max(1, whites)));
  const height = Math.round(Math.min(72, Math.max(48, key * 2.2)));
  return { key, height, left: Math.max(0, (width - key * whites) / 2) };
}
