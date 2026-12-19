/**
 * Pitch helpers: names and staff spelling for MIDI note numbers.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** @typedef {'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'} StepName */

/**
 * @typedef {Object} Spelling
 * @property {StepName} step
 * @property {-1 | 0 | 1} alter    flat, natural or sharp
 * @property {number} octave       scientific pitch notation: middle C is C4
 */

/** @type {readonly Spelling['step'][]} */
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** The pitch class of each step without a sign. */
const NATURALS = [0, 2, 4, 5, 7, 9, 11];

/** Pitch class → [step index, alter], spelt with sharps and with flats. */
const WITH_SHARPS = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
const WITH_FLATS = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];

/** Order in which a key signature adds its sharps; flats come in the reverse order. */
const SHARP_ORDER = 'FCGDAEB';

/**
 * Spells a MIDI pitch for display: black keys are sharps in sharp keys and in C, flats in flat
 * keys. Good enough for a diatonic piece; E♯, C♭ and double accidentals are never produced.
 * Real spelling comes from the MusicXML import.
 *
 * @param {number} pitch    MIDI note number
 * @param {number} [fifths] key signature: sharps positive, flats negative
 * @returns {Spelling}
 */
export function spellPitch(pitch, fifths = 0) {
  const table = fifths < 0 ? WITH_FLATS : WITH_SHARPS;
  const [stepIndex, alter] = /** @type {[number, -1 | 0 | 1]} */ (table[((pitch % 12) + 12) % 12]);
  return { step: /** @type {StepName} */ (STEPS[stepIndex]), alter, octave: Math.floor(pitch / 12) - 1 };
}

/**
 * The alteration a key signature gives to a step.
 * @param {StepName} step
 * @param {number} fifths
 * @returns {-1 | 0 | 1}
 */
export function keyAlter(step, fifths) {
  if (fifths > 0 && SHARP_ORDER.slice(0, fifths).includes(step)) return 1;
  if (fifths < 0 && SHARP_ORDER.slice(fifths).includes(step)) return -1;
  return 0;
}

/**
 * Position on the staff, in steps: C0 is 0, D0 is 1, …, middle C (C4) is 28.
 * @param {Spelling} spelling
 */
export function staffStep(spelling) {
  return spelling.octave * 7 + STEPS.indexOf(spelling.step);
}

/**
 * A readable name such as "C4" or "F♯5" (middle C is C4).
 * @param {number} pitch
 * @param {number} [fifths]
 */
export function pitchName(pitch, fifths = 0) {
  const { step, alter, octave } = spellPitch(pitch, fifths);
  return `${step}${alter === 1 ? '♯' : alter === -1 ? '♭' : ''}${octave}`;
}

/**
 * Spells a key that was struck as the key signature would have it written: a note of the key
 * takes the key's own spelling (E♯ in F♯ major, C♭ in G♭ major), any other the spelling of
 * `spellPitch`. This is where a wrong note is drawn (docs/UI.md §4).
 *
 * @param {number} pitch    MIDI note number
 * @param {number} [fifths] key signature: sharps positive, flats negative
 * @returns {Spelling}
 */
export function spellInKey(pitch, fifths = 0) {
  const pitchClass = ((pitch % 12) + 12) % 12;
  for (let index = 0; index < STEPS.length; index += 1) {
    const step = /** @type {StepName} */ (STEPS[index]);
    const alter = keyAlter(step, fifths);
    const natural = /** @type {number} */ (NATURALS[index]);
    if ((((natural + alter) % 12) + 12) % 12 !== pitchClass) continue;
    // B♯ sounds in the octave above the one it is written in, C♭ in the one below.
    return { step, alter, octave: Math.floor((pitch - alter) / 12) - 1 };
  }
  return spellPitch(pitch, fifths);
}

/**
 * The sign a note needs in a key: none when the key signature already says it.
 * (What an accidental earlier in the bar would change is not looked at.)
 *
 * @param {Pick<Spelling, 'step' | 'alter'>} spelling
 * @param {number} [fifths]
 * @returns {'sharp' | 'flat' | 'natural' | null}
 */
export function accidentalIn(spelling, fifths = 0) {
  if (spelling.alter === keyAlter(spelling.step, fifths)) return null;
  return spelling.alter === 1 ? 'sharp' : spelling.alter === -1 ? 'flat' : 'natural';
}

/**
 * A note as it is written, from its place on the staff: its letter, and its sign if it has one.
 * @param {number} line    `staffStep` of the note
 * @param {number} alter   -2 … 2
 * @returns {{ letter: StepName, sign: 'sharp' | 'flat' | 'double-sharp' | 'double-flat' | null }}
 */
export function writtenName(line, alter) {
  const letter = /** @type {StepName} */ (STEPS[((line % 7) + 7) % 7]);
  const sign = alter === 1 ? 'sharp' : alter === -1 ? 'flat' : alter === 2 ? 'double-sharp' : alter === -2 ? 'double-flat' : null;
  return { letter, sign };
}
