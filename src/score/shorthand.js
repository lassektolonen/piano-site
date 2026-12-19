/**
 * Builds a Score from a compact hand-written notation: one string of tokens per hand per bar.
 * Tests and tools write small scores in it; the app's pieces are read from MusicXML.
 *
 *   E4:q          a note: pitch, colon, length. Lengths: w h q e s; a dot after it dots the note
 *   F#4:e Bb3:h.  accidentals are written out: # or b (n for a natural is accepted)
 *   C4+E4+G4:h    a chord
 *   r:q           a rest;  R alone is a whole-bar rest
 *   E4:q@3        a fingering; for a chord one number per note, lowest first: C4+E4:h@1+3
 *   G4:h~         tied to the same pitch in the next note of that hand
 *   [ … ]         beam brackets, accepted and ignored
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { barLengthQuarters } from './model.js';

/** @typedef {import('./model.js').Score} Score */
/** @typedef {import('./model.js').ScoreMeta} ScoreMeta */
/** @typedef {import('./model.js').ScoreNote} ScoreNote */
/** @typedef {import('./model.js').Hand} Hand */

/**
 * @typedef {Object} ShorthandBar
 * @property {string} rh
 * @property {string} lh
 * @property {boolean} [pickup]   an incomplete first bar; it is numbered 0
 */

/**
 * @typedef {Object} ShorthandPiece
 * @property {ScoreMeta} meta
 * @property {ShorthandBar[]} bars
 */

/** @type {Record<string, number>} */
const LENGTH_QUARTERS = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };
/** @type {Record<string, number>} */
const STEP_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PITCH = /^([A-G])(#|b|n)?(-?\d)$/;

/**
 * @typedef {Object} Token
 * @property {number[]} pitches             empty for a rest
 * @property {number} durQuarter
 * @property {(number | undefined)[]} fingers
 * @property {boolean} tie
 */

/**
 * @param {string} text
 * @returns {number} MIDI note number
 */
export function parsePitch(text) {
  const match = PITCH.exec(text);
  if (!match) throw new Error(`bad pitch "${text}"`);
  const [, step, accidental, octave] = match;
  const alter = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (Number(octave) + 1) * 12 + /** @type {number} */ (STEP_SEMITONES[/** @type {string} */ (step)]) + alter;
}

/**
 * @param {string} raw
 * @returns {Token}
 */
function parseToken(raw) {
  let text = raw.replace(/^\[/, '').replace(/\]$/, '');
  const tie = text.endsWith('~');
  if (tie) text = text.slice(0, -1);
  const [body = '', fingering] = text.split('@');
  const [pitchText = '', lengthText = ''] = body.split(':');
  const dotted = lengthText.endsWith('.');
  const base = LENGTH_QUARTERS[dotted ? lengthText.slice(0, -1) : lengthText];
  if (base === undefined || body.split(':').length !== 2) throw new Error(`bad token "${raw}"`);
  const durQuarter = dotted ? base * 1.5 : base;
  if (pitchText === 'r') return { pitches: [], durQuarter, fingers: [], tie: false };
  const pitches = pitchText.split('+').map(parsePitch);
  const fingers = fingering === undefined ? [] : fingering.split('+').map(Number);
  if (fingers.length > pitches.length || fingers.some((f) => !(f >= 1 && f <= 5))) throw new Error(`bad fingering in "${raw}"`);
  return { pitches, durQuarter, fingers, tie };
}

/**
 * @param {ShorthandPiece} piece
 * @returns {Score}
 */
export function scoreFromShorthand(piece) {
  const barLength = barLengthQuarters(piece.meta);
  const beatType = piece.meta.timeSig[1];
  const hasPickup = piece.bars[0]?.pickup === true;

  /** @type {Map<number, { measure: number, beat: number, notes: ScoreNote[] }>} */
  const byOnset = new Map();
  /** Pitches whose tie is waiting for its continuation, per hand. */
  const openTies = { R: /** @type {Set<number>} */ (new Set()), L: /** @type {Set<number>} */ (new Set()) };
  let barStart = 0;

  piece.bars.forEach((bar, barIndex) => {
    const measure = hasPickup ? barIndex : barIndex + 1;
    /** @type {Record<Hand, number>} */
    const filled = { R: 0, L: 0 };

    for (const hand of /** @type {Hand[]} */ (['R', 'L'])) {
      const text = (hand === 'R' ? bar.rh : bar.lh).trim();
      if (text === 'R') {
        if (openTies[hand].size > 0) throw new Error(`${piece.meta.title}, bar ${measure}, ${hand}: a tie runs into a rest`);
        filled[hand] = bar.pickup ? Number.NaN : barLength; // a whole-bar rest takes whatever length the bar has
        continue;
      }
      let position = 0;
      let ordinal = 0;
      for (const raw of text.split(/\s+/)) {
        let token;
        try {
          token = parseToken(raw);
        } catch (error) {
          throw new Error(`${piece.meta.title}, bar ${measure}, ${hand}: ${error instanceof Error ? error.message : error}`, { cause: error });
        }
        const waiting = openTies[hand];
        const continued = new Set([...waiting].filter((pitch) => token.pitches.includes(pitch)));
        if (waiting.size !== continued.size) {
          throw new Error(`${piece.meta.title}, bar ${measure}, ${hand}: a tie is not continued by "${raw}"`);
        }
        waiting.clear();

        if (token.pitches.length > 0) {
          const onset = barStart + position;
          const step = byOnset.get(onset) ?? { measure, beat: 1 + (position * beatType) / 4, notes: [] };
          byOnset.set(onset, step);
          token.pitches.forEach((pitch, i) => {
            ordinal += 1;
            /** @type {ScoreNote} */
            const note = { pitch, partId: hand === 'R' ? 'RH' : 'LH', hand, durQuarter: token.durQuarter, renderRef: `m${measure}-${hand}-${ordinal}` };
            if (continued.has(pitch)) note.tiedFrom = true;
            const finger = token.fingers[i];
            if (finger !== undefined) note.finger = finger;
            step.notes.push(note);
            if (token.tie) waiting.add(pitch);
          });
        }
        position += token.durQuarter;
      }
      filled[hand] = position;
    }

    const length = bar.pickup ? (Number.isNaN(filled.R) ? filled.L : filled.R) : barLength;
    for (const hand of /** @type {Hand[]} */ (['R', 'L'])) {
      if (!Number.isNaN(filled[hand]) && filled[hand] !== length) {
        throw new Error(`${piece.meta.title}, bar ${measure}, ${hand}: ${filled[hand]} quarter notes, expected ${length}`);
      }
    }
    if (!(length > 0)) throw new Error(`${piece.meta.title}, bar ${measure}: empty pickup bar`);
    // The upbeat has the beat it would have in a whole bar: a quarter before a bar of 3/4 is beat 3.
    if (bar.pickup) for (const step of byOnset.values()) step.beat += ((barLength - length) * beatType) / 4;
    barStart += length;
  });

  if (openTies.R.size + openTies.L.size > 0) throw new Error(`${piece.meta.title}: a tie runs off the end`);

  const steps = [...byOnset.entries()]
    .sort(([a], [b]) => a - b)
    .map(([tQuarter, step], index) => ({ index, measure: step.measure, beat: step.beat, tQuarter, notes: step.notes }));

  return {
    meta: { ...piece.meta },
    parts: [
      { id: 'RH', name: 'Right hand', staff: 'treble', hand: 'R' },
      { id: 'LH', name: 'Left hand', staff: 'bass', hand: 'L' },
    ],
    steps,
  };
}
