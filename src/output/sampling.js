/**
 * Which recording sounds for a key. The app's own piano (lib/salamander/) has one recording
 * in every minor third, from A0 to C8; a key between two of them is played by the nearest
 * one, a little faster or slower: at most a semitone either way.
 *
 * Pure module: no DOM, no AudioContext.
 */

/** The lowest key that was recorded (A0), and how far apart the recordings lie, in semitones. */
export const LOWEST = 21;
export const APART = 3;
/** How many there are: A0 to C8. */
export const RECORDINGS = 30;

/** The notes that were recorded, by their place in the octave; `s` is a sharp, as the files are named. */
const NAMES = /** @type {Record<number, string>} */ ({ 0: 'C', 3: 'Ds', 6: 'Fs', 9: 'A' });

/**
 * @param {number} pitch   MIDI note number of a recorded key
 * @returns {string} the name of its file, without the folder: `A0v8.mp3`, `Ds4v8.mp3`
 */
export function sampleName(pitch) {
  const name = NAMES[((pitch % 12) + 12) % 12];
  if (name === undefined || pitch < LOWEST || pitch > LOWEST + APART * (RECORDINGS - 1)) throw new Error(`no recording of key ${pitch}`);
  return `${name}${Math.floor(pitch / 12) - 1}v8.mp3`;
}

/**
 * @param {number} pitch   MIDI note number of the key to sound
 * @returns {{ sample: number, rate: number }} the recorded key that sounds for it, and how
 *   many times its speed it is played at (1: as recorded)
 */
export function sampleFor(pitch) {
  const index = Math.min(RECORDINGS - 1, Math.max(0, Math.round((pitch - LOWEST) / APART)));
  const sample = LOWEST + APART * index;
  return { sample, rate: 2 ** ((pitch - sample) / 12) };
}

/**
 * @param {Iterable<number>} pitches   the keys a piece has
 * @returns {number[]} the recorded keys they need, lowest first
 */
export function samplesFor(pitches) {
  return [...new Set([...pitches].map((pitch) => sampleFor(pitch).sample))].sort((a, b) => a - b);
}

/**
 * How loud a key struck with a strength sounds, as a share of the recording's own level. The
 * recordings are of one strength, so soft and loud differ in level only.
 * @param {number} velocity   1 to 127
 * @returns {number} 0 to 1
 */
export function levelOf(velocity) {
  return (Math.min(127, Math.max(1, velocity)) / 127) ** 1.5;
}
