/**
 * Fingers for the notes of a score: for each hand, the fingers that take its notes with the
 * least effort. A finger the score prints, or one handed in as set, is a fixed point; the
 * notes between the fixed points are worked out round them.
 *
 * A hand's part is read as a row of moments, one for every onset at which the hand strikes a
 * key. A moment holds the keys the hand has down from there: those struck, and those kept
 * down from before for as long as the hand can keep them. A fingering of a moment gives every
 * such key a finger, in the order of the hand (the right hand's thumb lowest, the left hand's
 * highest). The effort of a moment's fingering is counted from the spans between its fingers
 * and from what each finger is good at; the effort of going from one moment's fingering to
 * the next from the span between the fingers that follow each other, the thumb passing under
 * a finger or a finger over the thumb, and how far the hand as a whole moves. The row of
 * fingerings of least total effort is found by dynamic programming over the moments.
 *
 * The spans a pair of fingers reaches (`SPANS`) and the kinds of effort follow the rule-based
 * model of keyboard fingering of Parncutt, Sloboda, Clarke, Raekallio and Desain (Music
 * Perception 14, 1997); the weights are this module's own (`WEIGHTS`), set on the library's
 * printed fingerings (docs/TECHNICAL.md §4, *The fingering model*).
 *
 * A hand whose whole part lies on five neighbouring keys, and whose printed fingers lay the
 * five fingers on them, stays where they lay it: every note has the finger that lies on its
 * key (`positionOf`).
 *
 * A figure whose every finger is fixed, struck again at once, has the same fingers as long as it
 * goes on: an edition prints them the first time (`figuresAgain`).
 *
 * A passage that a repeat brings again keeps its fingers: a notehead has one finger. Where
 * the fingers do not go round a chord (six keys, or a printed thumb that is not at the end of
 * the hand), the thumb takes the two keys at its end of the chord if they lie next to each
 * other; a chord that even so has no fingering gets none.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { musicTime } from './tempo.js';

/** @typedef {import('./model.js').Score} Score */
/** @typedef {import('./model.js').Hand} Hand */

/**
 * @typedef {Object} Moment   what one hand has down from one onset
 * @property {number} step          the step of the score it stands at
 * @property {number} at            its onset in quarter notes
 * @property {number} seconds       since the moment before, at the piece's tempo; Infinity for the first
 * @property {boolean} free         the hand had nothing down just before: it comes from a rest
 * @property {number[]} pitches     the keys down, lowest first
 * @property {boolean[]} struck     whether each is struck here (the others are kept from before)
 * @property {number[]} from        for a kept key, where it stands in the moment before; −1 for a struck one
 * @property {(number | null)[]} fixed   the finger printed or set for each key, if any
 * @property {string[][]} refs      the noteheads struck here for each key (two voices may meet on one key)
 */

/**
 * @typedef {Object} Fingered
 * @property {number} finger               1–5
 * @property {'score' | 'set' | 'model'} from   printed in the score, handed in as set, or worked out
 */

/**
 * What a pair of fingers reaches, right hand, in semitones from the finger of the lower
 * number to that of the higher: the least and most that is practical, comfortable and
 * relaxed, as [minPractical, minComfortable, minRelaxed, maxRelaxed, maxComfortable,
 * maxPractical]. A negative span has the thumb on the far side of the other finger.
 * @type {Readonly<Record<number, readonly number[]>>}
 */
export const SPANS = Object.freeze({
  12: [-5, -3, 1, 5, 8, 10],
  13: [-4, -2, 3, 7, 10, 12],
  14: [-3, -1, 5, 9, 12, 14],
  15: [-1, 1, 7, 10, 13, 15],
  23: [1, 1, 1, 2, 3, 5],
  24: [1, 1, 3, 4, 5, 7],
  25: [2, 2, 5, 6, 8, 10],
  34: [1, 1, 1, 2, 2, 4],
  35: [1, 1, 3, 4, 5, 7],
  45: [1, 1, 1, 2, 3, 5],
});

/**
 * What each kind of effort weighs.
 * @typedef {Object} Weights
 * @property {number} sameFinger       one finger on two different keys in a row,
 * @property {number} sameFingerPer    and for every semitone between them
 * @property {readonly number[]} cross the thumb under finger n, or finger n over the thumb (index n)
 * @property {number} crossClear       what is left of a crossing's effort with the thumb on a white key and the finger on a black one
 * @property {number} crossTight       a crossing further than comfortable, per semitone
 * @property {number} crossAlike       a crossing between keys of one colour
 * @property {number} crossThumbBlack  a crossing with the thumb on a black key and the finger on a white one
 * @property {number} stretch          a span beyond the comfortable, per semitone (either way)
 * @property {number} smallThumb       a span under the relaxed, per semitone, with the thumb in it
 * @property {number} small            the same between two fingers
 * @property {number} largeThumb       a span over the relaxed, per semitone, with the thumb in it
 * @property {number} large            the same between two fingers
 * @property {number} impractical      a span beyond the practical,
 * @property {number} impracticalPer   and for every semitone beyond it
 * @property {number} jump             the hand let go and put down anew: the most a span between two moments costs
 * @property {number} threeFour        finger 3 followed by finger 4
 * @property {number} fourOnBlack      fingers 3 and 4 in a row with 3 on a white key and 4 on a black one
 * @property {number} thumbBlack       the thumb on a black key beside a white key played before or after it
 * @property {number} fiveBlack        the little finger likewise
 * @property {number} four             finger 4 on a single note
 * @property {number} five             finger 5 on a single note
 * @property {number} fourChord        finger 4 in a chord
 * @property {number} fiveChord        finger 5 in a chord
 * @property {number} thumbOnBlack     the thumb on a black key
 * @property {number} chord            how many times the spans inside a chord weigh what they weigh between two moments
 * @property {number} spread           the fingers of a chord out of a five-finger position, per white key
 * @property {number} still            the hand counts as not moved within so many white keys
 * @property {number} move             the hand moved further, per white key,
 * @property {number} moveCap          counted up to so many white keys
 * @property {number} crossMove        the share of a move's effort that counts when the thumb passes under or a finger over: the crossing has its own
 * @property {number} rest             what is left of a move's effort when the hand comes from a rest
 * @property {number} leap             the most the way from one moment to the next costs
 * @property {number} bass             a bass note of the left hand far under the chord before or after it, for every finger from the little one
 * @property {number} home             a finger where the five-finger position on the keynote has it (taken off)
 * @property {number} change           a key struck again with another finger
 * @property {number} slack            the share of a jump's and a move's effort that time takes off,
 * @property {number} slackSeconds     in full when the moment before began this long ago
 */

/** @type {Readonly<Weights>} as `tools/fingering-tune.js` sets them */
export const WEIGHTS = Object.freeze({
  sameFinger: 6.87,
  sameFingerPer: 0.85,
  cross: Object.freeze([0, 0, 4.36, 3.82, 3.5, 8]),
  crossClear: 0.47,
  crossTight: 1.82,
  crossAlike: 2.28,
  crossThumbBlack: 1.24,
  stretch: 1.94,
  smallThumb: 1.2,
  small: 4,
  largeThumb: 1.03,
  large: 1.6,
  impractical: 10,
  impracticalPer: 3,
  jump: 8.19,
  threeFour: 0.59,
  fourOnBlack: 0.49,
  thumbBlack: 3.47,
  fiveBlack: 6.73,
  four: 0.93,
  five: 0.57,
  fourChord: 1.47,
  fiveChord: 4,
  thumbOnBlack: 3.09,
  chord: 1.18,
  spread: 5.59,
  still: 0.7,
  move: 1.75,
  moveCap: 6,
  crossMove: 1,
  rest: 0.14,
  leap: 25,
  bass: 8,
  home: 0.13,
  change: 0.04,
  slack: 0.06,
  slackSeconds: 1.5,
});

/** A key counts as kept down when its written end lies this far beyond a later onset, in quarters. */
const KEPT_BEYOND = 1 / 64;

/** How far from the place of the hand a finger may lie and still be in its five-finger position, in white keys: a black key lies half a key off. */
const IN_PLACE = 0.5;

/** A finger set elsewhere than where the hand stays leads it away for this many moments either side: they are fingered to fit it. */
const LED_AWAY = 4;

/** The hand keeps a key down only while all its keys lie within this many semitones. */
const REACH = 14;

/** A single note of the left hand this many semitones and more under a chord is its bass: the hand leaps to it and takes it with the little finger. */
const FAR_UNDER = 10;

/** A figure that goes on with the fingers of its first time has at least this many moments, */
const FIGURE_FROM = 3;
/** and at most this many. */
const FIGURE_TO = 8;

/** The thumb takes two keys at once when they lie no further apart than this, in semitones. */
const THUMB_TAKES = 3;

const NEAR = 1e-6;

const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
/** @param {number} pitch */
const isBlack = (pitch) => BLACK[((pitch % 12) + 12) % 12] === true;

/** Where a key lies counted in white keys: a black key half-way between its neighbours. */
const WHITE = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
/** @param {number} pitch */
const whiteIndex = (pitch) => Math.floor(pitch / 12) * 7 + /** @type {number} */ (WHITE[((pitch % 12) + 12) % 12]);

/**
 * Where the hand is when a finger is on a key: the white key its thumb would lie on with the
 * five fingers on five keys next to each other.
 * @param {number} finger @param {number} pitch @param {Hand} hand
 */
const place = (finger, pitch, hand) => (hand === 'L' ? whiteIndex(pitch) + (finger - 1) : whiteIndex(pitch) - (finger - 1));

/**
 * The effort of two fingers on two keys: one after the other, or together in a chord.
 *
 * @param {number} f1 @param {number} p1   the first finger and its key
 * @param {number} f2 @param {number} p2   the second
 * @param {Hand} hand
 * @param {boolean} together   in one chord
 * @param {Readonly<Weights>} w
 * @param {number} [haste]     how much of a jump's effort the time to the second key leaves: 1 with no time to spare
 */
export function pairEffort(f1, p1, f2, p2, hand, together, w, haste = 1) {
  if (f1 === f2) return p1 === p2 ? 0 : w.sameFinger + w.sameFingerPer * Math.abs(p2 - p1);
  // The left hand is the right hand in a mirror.
  let d = hand === 'L' ? p1 - p2 : p2 - p1;
  let a = f1;
  let b = f2;
  if (a > b) {
    [a, b] = [b, a];
    d = -d;
  }
  const [minP, minC, minR, maxR, maxC, maxP] = /** @type {[number, number, number, number, number, number]} */ (SPANS[a * 10 + b]);
  let effort = !together && p1 === p2 ? w.change : 0;
  // A black key lies further in and higher: a finger on one, beside the thumb on a white key, is not in the thumb's way.
  const thumbKey = f1 === 1 ? p1 : p2;
  const otherKey = f1 === 1 ? p2 : p1;
  const clear = a === 1 && !isBlack(thumbKey) && isBlack(otherKey);
  if (!together && a === 1 && d < 0) {
    // The thumb under a finger, or a finger over the thumb.
    effort += /** @type {number} */ (w.cross[b]) * (clear ? w.crossClear : 1);
    if (d < minC) effort += w.crossTight * (minC - d);
    if (isBlack(thumbKey) === isBlack(otherKey)) effort += w.crossAlike;
    else if (isBlack(thumbKey)) effort += w.crossThumbBlack;
    // Past what the thumb passes with ease, the hand is let go and put down anew.
    return Math.min(effort, w.jump * haste) + inOrder(f1, p1, f2, p2, w);
  }
  if (d > maxC) effort += w.stretch * (d - maxC);
  if (d < minC) effort += w.stretch * (minC - d);
  if (d < minR && !(clear && d > 0)) effort += (a === 1 ? w.smallThumb : w.small) * (minR - d);
  if (d > maxR) effort += (a === 1 ? w.largeThumb : w.large) * (d - maxR);
  if (d > maxP) effort += w.impractical + w.impracticalPer * (d - maxP);
  if (d < minP) effort += w.impractical + w.impracticalPer * (minP - d);
  if (together) return effort * w.chord;
  // A wide step is taken by stretching or by moving the hand, whichever is less.
  return Math.min(effort, w.jump * haste) + inOrder(f1, p1, f2, p2, w);
}

/**
 * What depends on the order of two fingers and the colour of their keys.
 * @param {number} f1 @param {number} p1 @param {number} f2 @param {number} p2 @param {Readonly<Weights>} w
 */
function inOrder(f1, p1, f2, p2, w) {
  let effort = 0;
  if (f1 === 3 && f2 === 4) effort += w.threeFour;
  if ((f1 === 3 && f2 === 4 && !isBlack(p1) && isBlack(p2)) || (f1 === 4 && f2 === 3 && isBlack(p1) && !isBlack(p2))) effort += w.fourOnBlack;
  if (f2 === 1 && isBlack(p2) && !isBlack(p1)) effort += w.thumbBlack;
  if (f1 === 1 && isBlack(p1) && !isBlack(p2)) effort += w.thumbBlack;
  if (f2 === 5 && isBlack(p2) && !isBlack(p1)) effort += w.fiveBlack;
  if (f1 === 5 && isBlack(p1) && !isBlack(p2)) effort += w.fiveBlack;
  return effort;
}

/**
 * The moments of one hand, in the order played. A passage brought again by a repeat is left
 * out: its noteheads have their fingers from the first time.
 *
 * @param {Score} score
 * @param {Hand} hand
 * @param {ReadonlyMap<string, number>} [set]   fingers set for noteheads, by `renderRef`; they go before the printed ones
 * @returns {Moment[]}
 */
export function handMoments(score, hand, set = new Map()) {
  /** @type {Moment[]} */
  const moments = [];
  const seen = new Set();
  // By the written tempos: where the page lets the tempo go, the hand is fingered as elsewhere.
  const time = musicTime({ meta: score.meta, tempos: score.tempos });
  const secondsPerQuarter = 60 / score.meta.tempoBpm;
  /** @type {Map<number, { end: number, index: number }>} the keys of the last moment: where each ends as written, and where it stands there */
  let down = new Map();
  let last = -Infinity;

  for (const step of score.steps) {
    const notes = step.notes.filter((note) => note.hand === hand);
    if (notes.length === 0) continue;
    // A tie lengthens the key it arrives at.
    for (const note of notes) {
      const key = note.tiedFrom ? down.get(note.pitch) : undefined;
      if (key) key.end = Math.max(key.end, step.tQuarter + note.durQuarter);
    }
    const strikes = notes.filter((note) => !note.tiedFrom);
    if (strikes.length === 0) continue;
    if (strikes.every((note) => seen.has(note.renderRef))) {
      down = new Map();
      continue;
    }

    /** @type {Map<number, { refs: string[], fixed: number | null, end: number }>} */
    const keys = new Map();
    for (const note of strikes) {
      seen.add(note.renderRef);
      const key = keys.get(note.pitch) ?? { refs: [], fixed: null, end: 0 };
      key.refs.push(note.renderRef);
      key.fixed = set.get(note.renderRef) ?? note.finger ?? key.fixed;
      key.end = Math.max(key.end, step.tQuarter + note.durQuarter);
      keys.set(note.pitch, key);
    }

    const free = [...down.values()].every((key) => key.end < step.tQuarter - NEAR);
    // The keys kept down from before: as many as the hand can keep, the nearest to the new ones first.
    const struckPitches = [...keys.keys()];
    const middle = (Math.min(...struckPitches) + Math.max(...struckPitches)) / 2;
    const kept = [...down.entries()]
      .filter(([pitch, key]) => !keys.has(pitch) && key.end > step.tQuarter + KEPT_BEYOND)
      .sort((x, y) => Math.abs(x[0] - middle) - Math.abs(y[0] - middle));
    /** @type {[number, { end: number, index: number }][]} */
    const held = [];
    let low = Math.min(...struckPitches);
    let high = Math.max(...struckPitches);
    for (const entry of kept) {
      if (struckPitches.length + held.length >= 5) break;
      if (Math.max(high, entry[0]) - Math.min(low, entry[0]) > REACH) break;
      held.push(entry);
      low = Math.min(low, entry[0]);
      high = Math.max(high, entry[0]);
    }

    const pitches = [...struckPitches, ...held.map(([pitch]) => pitch)].sort((x, y) => x - y);
    /** @type {Moment} */
    const moment = { step: step.index, at: step.tQuarter, seconds: last === -Infinity ? Infinity : (time.placeOf(step.tQuarter) - time.placeOf(last)) * secondsPerQuarter, free, pitches, struck: [], from: [], fixed: [], refs: [] };
    /** @type {Map<number, { end: number, index: number }>} */
    const now = new Map();
    pitches.forEach((pitch, index) => {
      const key = keys.get(pitch);
      const before = down.get(pitch);
      moment.struck.push(key !== undefined);
      moment.from.push(key === undefined && before ? before.index : -1);
      moment.fixed.push(key ? key.fixed : null);
      moment.refs.push(key ? key.refs : []);
      now.set(pitch, { end: key ? key.end : /** @type {{ end: number }} */ (before).end, index });
    });
    moments.push(moment);
    down = now;
    last = step.tQuarter;
  }
  return moments;
}

/**
 * @typedef {Object} Shape   one fingering of a moment
 * @property {(number | null)[]} fingers   for each key; null where none is given
 * @property {number} effort               of the fingering in itself
 * @property {number | null} place         where the hand is
 */

/** Every way of choosing `count` of the five fingers, each in rising order. */
const CHOICES = (() => {
  /** @type {number[][][]} */
  const byCount = [[], [], [], [], [], []];
  for (let bits = 1; bits < 32; bits += 1) {
    const fingers = [1, 2, 3, 4, 5].filter((finger) => bits & (1 << (finger - 1)));
    /** @type {number[][]} */ (byCount[fingers.length]).push(fingers);
  }
  // In the order of a dictionary: of two fingerings of one effort the one with the lower fingers is taken.
  for (const rows of byCount) rows.sort((x, y) => Number(x.join('')) - Number(y.join('')));
  return byCount;
})();

/**
 * The fingerings a moment can have: its keys in the order of the hand, the fixed fingers as
 * they are; where there is no such fingering, the thumb on two keys. Fixed fingers that
 * neither holds are kept as they stand, and the other keys of the moment get none.
 *
 * @param {Moment} moment
 * @param {Hand} hand
 * @param {Readonly<Weights>} w
 * @param {number} keynote   pitch class of the major key the signature stands for
 * @param {number | null} position   where the hand stays, if it does: of the fingers not fixed, those that lie on their keys there are taken
 * @returns {Shape[]}
 */
function shapesOf(moment, hand, w, keynote, position) {
  const count = moment.pitches.length;
  /** @type {(number | null)[][]} */
  let rows = [];
  if (count <= 5) {
    rows = /** @type {number[][]} */ (CHOICES[count])
      .map((fingers) => (hand === 'L' ? [...fingers].reverse() : fingers))
      .filter((fingers) => fingers.every((finger, i) => moment.fixed[i] == null || moment.fixed[i] === finger));
  }
  if (rows.length === 0 && count >= 2 && count <= 6) {
    // The thumb on two keys next to each other, the other fingers in their order.
    const [first, second] = hand === 'L' ? [count - 1, count - 2] : [0, 1];
    if (Math.abs(/** @type {number} */ (moment.pitches[first]) - /** @type {number} */ (moment.pitches[second])) <= THUMB_TAKES) {
      rows = /** @type {number[][]} */ (CHOICES[count - 1])
        .filter((fingers) => fingers[0] === 1)
        .map((fingers) => (hand === 'L' ? [...fingers].reverse().concat(1) : [1, ...fingers]))
        .filter((fingers) => fingers.every((finger, i) => moment.fixed[i] == null || moment.fixed[i] === finger));
    }
  }
  if (rows.length === 0) rows = [moment.fixed.map((finger) => finger ?? null)];
  if (position !== null) {
    const there = rows.filter((fingers) => fingers.every((finger, i) => finger == null || moment.fixed[i] != null || Math.abs(place(finger, /** @type {number} */ (moment.pitches[i]), hand) - position) <= IN_PLACE));
    if (there.length > 0) rows = there;
  }

  return rows.map((fingers) => {
    let effort = 0;
    const single = count === 1;
    /** @type {number[]} */
    const places = [];
    for (let i = 0; i < count; i += 1) {
      const finger = fingers[i];
      const pitch = /** @type {number} */ (moment.pitches[i]);
      if (finger == null) continue;
      const at = place(finger, pitch, hand);
      places.push(at);
      if (!moment.struck[i]) continue;
      if (finger === 4) effort += single ? w.four : w.fourChord;
      if (finger === 5) effort += single ? w.five : w.fiveChord;
      if (finger === 1 && isBlack(pitch)) effort += w.thumbOnBlack;
      if (w.home !== 0 && isHome(at, hand, keynote)) effort -= w.home;
    }
    for (let i = 0; i + 1 < count; i += 1) {
      const f1 = fingers[i];
      const f2 = fingers[i + 1];
      if (f1 == null || f2 == null || (!moment.struck[i] && !moment.struck[i + 1])) continue;
      effort += pairEffort(f1, /** @type {number} */ (moment.pitches[i]), f2, /** @type {number} */ (moment.pitches[i + 1]), hand, true, w);
    }
    if (places.length === 0) return { fingers, effort, place: null };
    const mean = places.reduce((sum, at) => sum + at, 0) / places.length;
    effort += w.spread * places.reduce((sum, at) => sum + Math.abs(at - mean), 0);
    return { fingers, effort, place: mean };
  });
}

/**
 * Where a hand stays for the whole of its part: in the five-finger position its printed fingers
 * put it in, when every key it strikes lies in that position (a black key between two of its
 * white ones) and no printed finger lies elsewhere.
 *
 * @param {readonly Moment[]} moments   with the printed fingers alone as the fixed ones
 * @param {Hand} hand
 * @returns {number | null}   the white key under the thumb (`place`); null where the part has no one position, or no finger printed on a white key tells it
 */
export function positionOf(moments, hand) {
  /** @type {number | null} */
  let position = null;
  for (const moment of moments) {
    moment.pitches.forEach((pitch, i) => {
      const finger = moment.fixed[i];
      if (position === null && finger != null && !isBlack(pitch)) position = place(finger, pitch, hand);
    });
  }
  if (position === null) return null;
  const at = /** @type {number} */ (position);
  const [low, high] = hand === 'L' ? [at - 4, at] : [at, at + 4];
  const stays = moments.every((moment) =>
    moment.pitches.every((pitch, i) => {
      const key = whiteIndex(pitch);
      const finger = moment.fixed[i];
      return key >= low && key <= high && (finger == null || Math.abs(place(finger, pitch, hand) - at) <= IN_PLACE);
    }));
  return stays ? at : null;
}

/**
 * The moments with the fingers of a figure carried on to where it is struck again at once: a row
 * of moments whose every finger is fixed, each key by one finger, then the same keys with no
 * finger fixed.
 * @param {readonly Moment[]} moments
 * @returns {Moment[]}
 */
function figuresAgain(moments) {
  const out = [...moments];
  const whole = (/** @type {Moment} */ moment) => moment.fixed.every((finger) => finger != null);
  const same = (/** @type {Moment} */ a, /** @type {Moment} */ b) => b.fixed.every((finger) => finger == null) && a.pitches.join() === b.pitches.join() && a.struck.join() === b.struck.join();
  const oneFingerEach = (/** @type {Moment[]} */ figure) => {
    const keys = figure.flatMap((moment) => moment.pitches);
    return new Set(figure.flatMap((moment) => moment.pitches.map((pitch, i) => `${pitch}:${moment.fixed[i]}`))).size === new Set(keys).size;
  };
  for (let t = 0; t < out.length; t += 1) {
    for (let long = FIGURE_FROM; long <= FIGURE_TO && t + 2 * long <= out.length; long += 1) {
      const figure = out.slice(t, t + long);
      if (!figure.every((moment, i) => whole(moment) && same(moment, /** @type {Moment} */ (out[t + long + i]))) || !oneFingerEach(figure)) continue;
      figure.forEach((moment, i) => {
        out[t + long + i] = { .../** @type {Moment} */ (out[t + long + i]), fixed: moment.fixed };
      });
      break;
    }
  }
  return out;
}

/** 1 for a single note far under a chord beside it, else 0. @param {Moment} bass @param {Moment} chord */
const underChord = (bass, chord) => Number(bass.pitches.length === 1 && chord.pitches.length > 1 && /** @type {number} */ (chord.pitches[0]) - /** @type {number} */ (bass.pitches[0]) >= FAR_UNDER);
/** How far the finger of a single note is from the little one. @param {Shape} shape */
const awayFromFive = (shape) => 5 - (shape.fingers[0] ?? 5);

/** The white keys of an octave by pitch class of a natural, −1 for a black key. */
const NATURAL_INDEX = [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6];

/**
 * Whether the hand lies in a five-finger position on the keynote: its lowest finger on the
 * keynote, or its highest.
 * @param {number} at   where the hand is (`place`)
 * @param {Hand} hand
 * @param {number} keynote
 */
function isHome(at, hand, keynote) {
  if (!Number.isInteger(at)) return false;
  const tonic = NATURAL_INDEX[keynote];
  if (tonic === undefined || tonic < 0) return false;
  // `at` is the thumb's white key; the little finger lies four white keys from it.
  const thumb = ((at % 7) + 7) % 7;
  const little = (((hand === 'L' ? at - 4 : at + 4) % 7) + 7) % 7;
  return thumb === tonic || little === tonic;
}

/**
 * The fingers of least effort for a row of moments.
 *
 * @param {readonly Moment[]} moments
 * @param {Hand} hand
 * @param {Readonly<Weights>} [weights]
 * @param {number} [keySig]   the key signature in fifths
 * @param {number | null} [position]   where the hand stays (`positionOf`), but round a fixed finger that lies elsewhere; null where it goes as the effort has it
 * @returns {(number | null)[][]}   for each moment, the finger of each of its keys
 */
export function solveHand(moments, hand, weights = WEIGHTS, keySig = 0, position = null) {
  if (moments.length === 0) return [];
  const w = weights;
  const keynote = (((keySig * 7) % 12) + 12) % 12;
  const away = position === null ? [] : moments.flatMap((moment, t) => (moment.fixed.some((finger, i) => finger != null && Math.abs(place(finger, /** @type {number} */ (moment.pitches[i]), hand) - position) > IN_PLACE) ? [t] : []));
  const shapes = moments.map((moment, t) => shapesOf(moment, hand, w, keynote, away.some((at) => Math.abs(at - t) <= LED_AWAY) ? null : position));

  /**
   * The way from one moment's fingering to the next one's.
   * @param {Moment} A @param {Shape} a @param {Moment} B @param {Shape} b
   * @param {boolean} bound   a key kept down keeps its finger
   */
  const way = (A, a, B, b, bound) => {
    /** @type {number[]} the keys of B that are struck */
    const fresh = [];
    for (let j = 0; j < B.pitches.length; j += 1) {
      const from = /** @type {number} */ (B.from[j]);
      if (from < 0) {
        fresh.push(j);
        continue;
      }
      const before = a.fingers[from];
      const after = b.fingers[j];
      if (bound && before != null && after != null && before !== after) return Infinity;
    }
    const haste = 1 - w.slack * Math.min(1, B.seconds / w.slackSeconds);
    let effort = 0;
    let pairs = 0;
    let crossing = false;
    const ends = fresh.length === 1 && A.pitches.length === 1 ? [[0, 0]] : [[0, 0], [A.pitches.length - 1, fresh.length - 1]];
    for (const [i, n] of ends) {
      const j = /** @type {number} */ (fresh[/** @type {number} */ (n)]);
      const f1 = a.fingers[/** @type {number} */ (i)];
      const f2 = b.fingers[j];
      if (f1 == null || f2 == null) continue;
      effort += pairEffort(f1, /** @type {number} */ (A.pitches[/** @type {number} */ (i)]), f2, /** @type {number} */ (B.pitches[j]), hand, false, w, haste);
      pairs += 1;
      if (ends.length === 1 && f1 !== f2 && (f1 === 1 || f2 === 1)) {
        const thumbKey = /** @type {number} */ (f1 === 1 ? A.pitches[0] : B.pitches[j]);
        const otherKey = /** @type {number} */ (f1 === 1 ? B.pitches[j] : A.pitches[0]);
        crossing = hand === 'L' ? thumbKey < otherKey : thumbKey > otherKey;
      }
    }
    if (pairs > 0) effort /= pairs;
    if (a.place !== null && b.place !== null) effort += w.move * haste * (crossing ? w.crossMove : 1) * Math.min(w.moveCap, Math.max(0, Math.abs(b.place - a.place) - w.still));
    const leaps = hand === 'L' ? underChord(A, B) * awayFromFive(a) + underChord(B, A) * awayFromFive(b) : 0;
    return Math.min(B.free ? effort * w.rest : effort, w.leap) + w.bass * leaps;
  };

  let costs = /** @type {Shape[]} */ (shapes[0]).map((shape) => shape.effort);
  /** @type {number[][]} */
  const back = [];
  for (let t = 1; t < moments.length; t += 1) {
    const A = /** @type {Moment} */ (moments[t - 1]);
    const B = /** @type {Moment} */ (moments[t]);
    const before = /** @type {Shape[]} */ (shapes[t - 1]);
    const here = /** @type {Shape[]} */ (shapes[t]);
    /** @param {boolean} bound */
    const step = (bound) => {
      const next = here.map(() => Infinity);
      const arg = here.map(() => 0);
      here.forEach((b, j) => {
        before.forEach((a, i) => {
          const cost = /** @type {number} */ (costs[i]) + way(A, a, B, b, bound);
          if (cost < /** @type {number} */ (next[j])) {
            next[j] = cost;
            arg[j] = i;
          }
        });
        next[j] = /** @type {number} */ (next[j]) + b.effort;
      });
      return { next, arg };
    };
    let { next, arg } = step(true);
    // Fixed fingers may ask a kept key for another finger than it was struck with: then the key is taken as struck anew.
    if (next.every((cost) => cost === Infinity)) ({ next, arg } = step(false));
    costs = next;
    back.push(arg);
  }

  let k = costs.indexOf(Math.min(...costs));
  /** @type {(number | null)[][]} */
  const out = new Array(moments.length);
  for (let t = moments.length - 1; t >= 0; t -= 1) {
    out[t] = /** @type {Shape} */ (/** @type {Shape[]} */ (shapes[t])[k]).fingers;
    if (t > 0) k = /** @type {number} */ (/** @type {number[]} */ (back[t - 1])[k]);
  }
  return out;
}

/**
 * A finger for every notehead of the score that is struck, both hands.
 *
 * @param {Score} score
 * @param {Object} [options]
 * @param {ReadonlyMap<string, number>} [options.set]   fingers set for noteheads, by `renderRef`: fixed points that go before the printed ones
 * @param {Readonly<Weights>} [options.weights]
 * @returns {Map<string, Fingered>}   by `renderRef`; a notehead without an entry has no finger
 */
export function suggestFingering(score, options = {}) {
  const set = options.set ?? new Map();
  /** @type {Set<string>} */
  const printed = new Set();
  for (const step of score.steps) for (const note of step.notes) if (note.finger !== undefined) printed.add(note.renderRef);

  /** @type {Map<string, Fingered>} */
  const out = new Map();
  for (const hand of /** @type {Hand[]} */ (['R', 'L'])) {
    const moments = handMoments(score, hand, set);
    // Where the hand stays is the score's to say: a finger that was set moves it for the notes round it, not for the piece.
    const position = positionOf(set.size === 0 ? moments : handMoments(score, hand), hand);
    const fingers = solveHand(figuresAgain(moments), hand, options.weights ?? WEIGHTS, score.meta.keySig, position);
    moments.forEach((moment, t) => {
      moment.refs.forEach((refs, i) => {
        const finger = /** @type {(number | null)[]} */ (fingers[t])[i];
        if (finger == null) return;
        for (const ref of refs) out.set(ref, { finger, from: set.has(ref) ? 'set' : printed.has(ref) ? 'score' : 'model' });
      });
    });
  }
  return out;
}

/** For how long a fingering once told is taken as known, in quarter notes. */
const REMEMBERED = 32;
/** After this long without a note the hand is put down anew, in quarter notes. */
const AWAY = 4;

/**
 * The worked-out fingers that a page prints: those the hand needs telling. The others tell
 * themselves and stand on the page without a number, as an edition leaves them:
 *
 *  - a note or chord taken where the hand lies, by the finger that lies on the key: the hand is
 *    where its last told finger put it, each finger on its own key of a five-finger position;
 *  - a key or a chord taken as it was taken not long ago (`REMEMBERED`), a single key unless the
 *    fingers cross on the way to it: a figure that comes again, a broken chord on its way down;
 *  - a step from one fingering to the next that was taken before, not long ago, crossing or not:
 *    a scale that comes again;
 *  - a chord that the whole hand takes, the thumb at one end and the fifth finger at the other:
 *    the fingers between fall where they lie;
 *  - a chord of the same fingers and the same shape as the one before it (thirds, sixths in a
 *    row).
 *
 * What is told is thus the first note of a hand, the thumb passing under and a finger over, a
 * stretch or a move to another place, and the fingers of a chord that is not the whole hand's the first time. Of a chord all the
 * worked-out fingers are told, or none. A finger the score prints or one that was set is told
 * already: the hand is known from it as from a number of this function's.
 *
 * @param {Score} score
 * @param {ReadonlyMap<string, Fingered>} fingering   as `suggestFingering` gives it for the score
 * @returns {Map<string, { finger: number, hand: Hand }>} by notehead (`renderRef`): the first of those struck on a key
 */
export function fingersToTell(score, fingering) {
  /** @type {Map<string, { finger: number, hand: Hand }>} */
  const told = new Map();
  for (const hand of /** @type {Hand[]} */ (['R', 'L'])) {
    /** @type {number | null} where the hand was last told to be */
    let anchor = null;
    /** @type {Map<string, number>} the fingerings and the steps between them that were told, and when */
    const known = new Map();
    let before = '';
    let beforeShape = '';
    /** @type {{ pitch: number, finger: number } | null} the key of the moment before, where it struck one */
    let single = null;
    let last = -Infinity;
    for (const moment of handMoments(score, hand)) {
      /** @type {{ pitch: number, ref: string, finger: number, model: boolean, at: number }[]} */
      const keys = [];
      moment.pitches.forEach((pitch, i) => {
        const ref = /** @type {string[]} */ (moment.refs[i])[0];
        const fingered = ref === undefined ? undefined : fingering.get(ref);
        if (ref !== undefined && fingered) keys.push({ pitch, ref, finger: fingered.finger, model: fingered.from === 'model', at: place(fingered.finger, pitch, hand) });
      });
      if (keys.length === 0) continue;
      if (moment.at - last > AWAY) anchor = null;
      last = moment.at;

      const fresh = (/** @type {string} */ what) => moment.at - (known.get(what) ?? -Infinity) <= REMEMBERED;
      const now = keys.map((key) => `${key.pitch}:${key.finger}`).join(' ');
      const low = /** @type {{ pitch: number }} */ (keys[0]).pitch;
      const shape = keys.map((key) => `${whiteIndex(key.pitch) - whiteIndex(low)}:${key.finger}`).join(' ');
      const inPlace = anchor !== null && keys.every((key) => Math.abs(key.at - /** @type {number} */ (anchor)) <= IN_PLACE);
      const chord = keys.length > 1;
      const whole = chord && keys.some((key) => key.finger === 1) && keys.some((key) => key.finger === 5);
      // A single key taken as it was taken before, by fingers that do not cross on the way to it.
      const one = /** @type {{ pitch: number, finger: number }} */ (keys[0]);
      const crossed = single !== null && !chord && Math.sign(one.pitch - single.pitch) * Math.sign(one.finger - single.finger) * (hand === 'L' ? -1 : 1) < 0;
      const asBefore = fresh(now) && !crossed;
      const tellsItself = inPlace || whole || asBefore || fresh(`${before}>${now}`) || (chord && shape === beforeShape);
      if (!tellsItself) for (const key of keys) if (key.model) told.set(key.ref, { finger: key.finger, hand });

      known.set(`${before}>${now}`, moment.at);
      known.set(now, moment.at);
      before = now;
      beforeShape = chord ? shape : '';
      single = chord ? null : one;
      // The hand is where these fingers put it, if they lie as in a five-finger position; spread, it has no such place.
      const places = keys.map((key) => key.at);
      const mean = places.reduce((sum, at) => sum + at, 0) / places.length;
      if (!inPlace) anchor = places.every((at) => Math.abs(at - mean) <= IN_PLACE) ? mean : null;
    }
  }
  return told;
}

/** How many moments before and after one are asked where the fingers lie that it does not use. */
const ROW_LOOKS = 4;

/**
 * Where the five fingers of a hand lie, thumb first: each a place counted in white keys from
 * the C of MIDI note 0, a black key half-way between its neighbours (middle C is 35, the C
 * sharp over it 35.5).
 * @typedef {readonly number[]} FingerRow
 */

/** Whether a place counted in white keys is a key: a white key, or a black key between two white ones. @param {number} at */
const isKey = (at) => Number.isInteger(at) || (Number.isInteger(at * 2) && [0.5, 1.5, 3.5, 4.5, 5.5].includes((((at % 7) + 7) % 7)));

/**
 * Where the five fingers of each hand lie at every step of a score: the hand's place on the
 * keys, of which the fingers that play are a part.
 *
 * At a moment of a hand, the fingers that have a key down lie on their keys. A finger that has
 * none lies on the key it takes in the moments after, or took in those before (`ROW_LOOKS`
 * moments each way, no further off than `AWAY`), for as long as the hand stays where it is:
 * the search one way ends at the first moment a finger of which is not in the order of the
 * hand with those placed, lies beyond the comfortable span from one of them (`SPANS`), or is
 * on another key than it was given. A finger still without a key lies between its neighbours,
 * on the keys that part them most evenly (a white key before a black one); beyond the outer
 * finger that has a key, a white key further for every finger, as in a five-finger position.
 * A row is thus always in the order of the hand: a thumb that will pass under is shown where
 * it lies, not where it goes.
 *
 * At a step the hand does not strike, the row is that of its last moment for as long as a key
 * of it is down, and from then on that of its next moment: the hand goes where it plays next.
 * After its last key there is none.
 *
 * @param {Score} score
 * @param {ReadonlyMap<string, Fingered>} fingering   as `suggestFingering` gives it for the score
 * @returns {{ L: (FingerRow | null)[], R: (FingerRow | null)[] }} for each hand, the row at every step of the score; null where the hand has none
 */
export function handRows(score, fingering) {
  /** @type {{ L: (FingerRow | null)[], R: (FingerRow | null)[] }} */
  const out = { L: [], R: [] };
  for (const hand of /** @type {Hand[]} */ (['R', 'L'])) {
    const moments = handMoments(score, hand);
    // The left hand is the right hand in a mirror.
    const sign = hand === 'L' ? -1 : 1;

    /** @type {(number | null)[][]} the finger of every key of every moment */
    const fingers = [];
    /** @type {Map<number, number>[]} and the key of every finger that has one */
    const known = [];
    moments.forEach((moment, t) => {
      const now = moment.pitches.map((_pitch, i) => {
        const refs = /** @type {string[]} */ (moment.refs[i]);
        if (refs.length > 0) return (refs.map((ref) => fingering.get(ref)).find((given) => given && given.from !== 'model') ?? fingering.get(/** @type {string} */ (refs[0])))?.finger ?? null;
        // A key kept down has the finger that struck it.
        const from = /** @type {number} */ (moment.from[i]);
        return from >= 0 ? (fingers[t - 1]?.[from] ?? null) : null;
      });
      fingers.push(now);
      /** @type {Map<number, number>} */
      const keys = new Map();
      moment.pitches.forEach((pitch, i) => {
        const finger = now[i];
        if (finger != null && !keys.has(finger)) keys.set(finger, pitch);
      });
      known.push(keys);
    });

    /**
     * Whether a finger on a key goes with the fingers placed: in the order of the hand, and within the comfortable span of each.
     * @param {ReadonlyMap<number, number>} placed @param {number} finger @param {number} pitch
     */
    const fits = (placed, finger, pitch) => {
      for (const [other, key] of placed) {
        if (other === finger) {
          if (key !== pitch) return false;
          continue;
        }
        const [low, lowKey, high, highKey] = finger < other ? [finger, pitch, other, key] : [other, key, finger, pitch];
        const span = sign * (highKey - lowKey);
        if (span < 1 || span > /** @type {number} */ (/** @type {readonly number[]} */ (SPANS[low * 10 + high])[4])) return false;
      }
      return true;
    };

    /** @param {number} t @returns {FingerRow | null} */
    const rowOf = (t) => {
      const moment = /** @type {Moment} */ (moments[t]);
      const placed = new Map(known[t]);
      if (placed.size === 0) return null;
      for (const way of [1, -1]) {
        for (let k = 1; k <= ROW_LOOKS; k += 1) {
          const other = moments[t + way * k];
          const there = known[t + way * k];
          if (!other || !there || Math.abs(other.at - moment.at) > AWAY) break;
          if (![...there].every(([finger, pitch]) => fits(placed, finger, pitch))) break;
          for (const [finger, pitch] of there) placed.set(finger, pitch);
        }
      }
      // In the mirror: places that rise with the finger's number.
      /** @type {(number | null)[]} */
      const at = [null, null, null, null, null, null];
      for (const [finger, pitch] of placed) at[finger] = sign * whiteIndex(pitch);
      const have = [1, 2, 3, 4, 5].filter((finger) => at[finger] !== null);
      for (let i = 0; i + 1 < have.length; i += 1) {
        const low = /** @type {number} */ (have[i]);
        const high = /** @type {number} */ (have[i + 1]);
        const from = /** @type {number} */ (at[low]);
        const to = /** @type {number} */ (at[high]);
        const wanted = high - low - 1;
        if (wanted === 0) continue;
        /** @type {number[]} the keys between the two */
        const free = [];
        for (let between = Math.min(from, to) + 0.5; between < Math.max(from, to); between += 0.5) if (isKey(between)) free.push(between);
        let next = 0;
        for (let n = 1; n <= wanted; n += 1) {
          const even = from + ((to - from) * n) / (wanted + 1);
          // Too few keys between them: the fingers lie evenly, between the keys.
          if (to <= from || free.length < wanted) {
            at[low + n] = even;
            continue;
          }
          // Of the keys that leave one for every finger still to come, the nearest; a white key before a black one.
          let best = next;
          const far = (/** @type {number} */ index) => Math.abs(/** @type {number} */ (free[index]) - even) + (Number.isInteger(free[index]) ? 0 : 0.6);
          for (let index = next; index <= free.length - (wanted - n) - 1; index += 1) if (far(index) < far(best) - NEAR) best = index;
          at[low + n] = /** @type {number} */ (free[best]);
          next = best + 1;
        }
      }
      /** A white key further out, as the next finger of a five-finger position lies; the thumb and the fifth finger on a white key. @param {number} from @param {number} way @param {boolean} outer */
      const further = (from, way, outer) => {
        const next = from + way;
        return isKey(next) && !(outer && !Number.isInteger(next)) ? next : next + way * 0.5;
      };
      for (let finger = /** @type {number} */ (have.at(-1)) + 1; finger <= 5; finger += 1) at[finger] = further(/** @type {number} */ (at[finger - 1]), 1, finger === 5);
      for (let finger = /** @type {number} */ (have[0]) - 1; finger >= 1; finger -= 1) at[finger] = further(/** @type {number} */ (at[finger + 1]), -1, finger === 1);
      return [1, 2, 3, 4, 5].map((finger) => sign * /** @type {number} */ (at[finger]));
    };
    const rows = moments.map((_moment, t) => rowOf(t));

    // The moment of every step at which the hand strikes: its own, or, in a passage a repeat brings again, that of its noteheads.
    /** @type {Map<string, number>} */
    const momentOf = new Map();
    moments.forEach((moment, t) => {
      for (const refs of moment.refs) for (const ref of refs) if (!momentOf.has(ref)) momentOf.set(ref, t);
    });
    const struck = score.steps.map((step) => {
      const first = step.notes.find((note) => note.hand === hand && !note.tiedFrom && momentOf.has(note.renderRef));
      return first ? /** @type {number} */ (momentOf.get(first.renderRef)) : -1;
    });
    /** @type {number[]} the moment the hand comes to after each step */
    const coming = [];
    let ahead = -1;
    for (let index = score.steps.length - 1; index >= 0; index -= 1) {
      coming[index] = ahead;
      if (/** @type {number} */ (struck[index]) >= 0) ahead = /** @type {number} */ (struck[index]);
    }
    let last = -1;
    let downUntil = -Infinity;
    score.steps.forEach((step, index) => {
      for (const note of step.notes) if (note.hand === hand) downUntil = Math.max(downUntil, step.tQuarter + note.durQuarter);
      const here = /** @type {number} */ (struck[index]);
      if (here >= 0) last = here;
      const t = here >= 0 ? here : last >= 0 && downUntil > step.tQuarter + KEPT_BEYOND ? last : /** @type {number} */ (coming[index]);
      out[hand].push(t >= 0 ? (rows[t] ?? null) : null);
    });
  }
  return out;
}
