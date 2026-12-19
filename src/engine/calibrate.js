/**
 * The device's delay, measured by playing: the player strikes one key on each click of the
 * metronome for a few bars, and what the keys came after the clicks, on the whole, is what
 * the device adds between a beat and the app knowing of a key.
 *
 * What is in that number: the way of a click to the ear that the browser does not know of
 * (a loudspeaker's own delay), the way of a key into the page (a few ms on the cable; the
 * time the detector needs to hear a note, through the microphone), and the player's own
 * habit: people who tap to a metronome tend to come a little before the click. The three
 * cannot be told apart from the keys alone, and need not be: taken off together they put a
 * key that is felt on the beat on the beat.
 *
 * The measure is the median of the keys' distances from their clicks, so one stray key does
 * not move it. The first beats are left out (the player finds the beat), a run with too few
 * keys or too uneven ones measures nothing.
 *
 * Pure module: no DOM, no AudioContext.
 */

/**
 * The run that measures: how fast, how long, and what makes it count.
 * `settle`: beats left out at the start. `least`: keys needed. `steadyMs`: the spread allowed.
 */
export const CALIBRATION = Object.freeze({ bpm: 80, countIn: 4, beats: 16, settle: 2, least: 8, steadyMs: 40, pitch: 60 });

/** The delay that may be set, ms: what is taken off the time of every key. */
export const DELAY_MS = Object.freeze({ min: -150, max: 400, step: 5 });

/** @param {number} ms @returns {number} a whole number within what may be set */
export const clampDelay = (ms) => Math.min(DELAY_MS.max, Math.max(DELAY_MS.min, Math.round(Number.isFinite(ms) ? ms : 0))) + 0;

/**
 * @typedef {Object} CalibrationClick
 * @property {number} t          its moment, ms
 * @property {boolean} accent    the first of four
 * @property {boolean} countIn   before the beats that are measured
 */

/**
 * The clicks of a measuring run: a bar counted in, then the beats to play on.
 * @param {number} t0   the moment of the first click
 * @param {{ bpm: number, countIn: number, beats: number }} [run]
 * @returns {CalibrationClick[]}
 */
export function calibrationClicks(t0, run = CALIBRATION) {
  const every = 60_000 / run.bpm;
  return Array.from({ length: run.countIn + run.beats }, (_, i) => ({ t: t0 + i * every, accent: i % 4 === 0, countIn: i < run.countIn }));
}

/**
 * @typedef {Object} DelayMeasure
 * @property {'ok' | 'few' | 'unsteady'} verdict
 *   `few`: too few of the beats had a key; `unsteady`: the keys were too uneven to go by
 * @property {number | null} delayMs    the keys came this long after their clicks, on the whole (negative: before); null when too few
 * @property {number | null} spreadMs   how uneven they were: a robust standard deviation
 * @property {number} used              beats that had a key and were counted
 * @property {number} of                beats that could have
 */

/** @param {readonly number[]} sorted */
const middle = (sorted) => {
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? /** @type {number} */ (sorted[half]) : (/** @type {number} */ (sorted[half - 1]) + /** @type {number} */ (sorted[half])) / 2;
};

/**
 * @param {readonly number[]} beats   the moments of the beats to play on, in order, evenly spaced
 * @param {readonly number[]} keys    the moments of the keys struck
 * @param {{ settle: number, least: number, steadyMs: number }} [rule]
 * @returns {DelayMeasure}
 */
export function measureDelay(beats, keys, rule = CALIBRATION) {
  const of = Math.max(0, beats.length - rule.settle);
  const every = beats.length > 1 ? /** @type {number} */ (beats[1]) - /** @type {number} */ (beats[0]) : 0;
  /** @type {Map<number, number>} for each beat, the key nearest to it */
  const nearest = new Map();
  for (const key of keys) {
    if (!(every > 0)) break;
    const beat = Math.round((key - /** @type {number} */ (beats[0])) / every);
    if (beat < rule.settle || beat >= beats.length) continue;
    const off = key - /** @type {number} */ (beats[beat]);
    // A key just half-way between two beats belongs to neither.
    if (Math.abs(off) >= every / 2) continue;
    const had = nearest.get(beat);
    if (had === undefined || Math.abs(off) < Math.abs(had)) nearest.set(beat, off);
  }
  const offs = [...nearest.values()].sort((a, b) => a - b);
  if (offs.length < rule.least) return { verdict: 'few', delayMs: null, spreadMs: null, used: offs.length, of };
  const median = middle(offs);
  // The median distance from the median, scaled to a standard deviation.
  const spreadMs = 1.4826 * middle(offs.map((off) => Math.abs(off - median)).sort((a, b) => a - b));
  return { verdict: spreadMs > rule.steadyMs ? 'unsteady' : 'ok', delayMs: Math.round(median) + 0, spreadMs, used: offs.length, of };
}
