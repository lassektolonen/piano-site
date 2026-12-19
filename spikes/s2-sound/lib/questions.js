/**
 * From what was really played to the questions a detector is asked.
 *
 * A take's MIDI is the truth. It is cut into **steps**, the moments wait mode would be
 * waiting at: keys struck within 50 ms of each other are one step. At each step the right
 * question is asked ("are these keys being struck?", and the answer should be yes) and a
 * set of wrong ones, made by expecting something other than what sounds. The kinds are the
 * ones the README set down before any recording existed.
 *
 * Which wrong key is asked for at which step is fixed by the step's number, so two detectors,
 * or the same detector on two days, are asked exactly the same.
 *
 * Pure.
 */

/** @typedef {'single' | 'interval' | 'chord'} StepSize */

/**
 * @typedef {Object} Step
 * @property {number} index
 * @property {number} t             ms, the first key of the step
 * @property {number[]} pitches     the keys struck, rising
 * @property {number} velocity      the hardest of them
 * @property {StepSize} size
 * @property {boolean} pedal        the pedal was down when it was struck
 * @property {boolean} isolated     nothing was sounding for 200 ms before it
 * @property {boolean} repeat       one of its keys was also struck in the step before
 * @property {number[]} sounding    other keys still sounding when it was struck
 * @property {number} until         ms: the next step, or the end of the music
 * @property {number} rings         ms until which all its keys go on sounding (key or pedal down, not struck again)
 */

/** Keys from here up have no dampers: they sound on whatever the key does. */
const UNDAMPED_FROM = 90;

/**
 * @param {readonly (readonly number[])[]} messages   `[ms, status, data1, data2]`, any order
 * @param {{ from?: number, to?: number, window?: number }} [options]   only keys struck in `from ≤ t < to` make steps; `to` also ends the last step
 * @returns {Step[]}
 */
export function stepsOf(messages, options = {}) {
  const { from = -Infinity, to = Infinity, window = 50 } = options;
  const ordered = [...messages].sort((a, b) => /** @type {number} */ (a[0]) - /** @type {number} */ (b[0]));
  /** @type {Step[]} */
  const steps = [];
  /** @type {Map<number, number>} key → the time it was struck, while it sounds */
  const sounding = new Map();
  const held = new Set();
  let pedal = false;
  let quietSince = -Infinity;
  /** @type {Step | null} */
  let group = null;
  /** @type {Map<number, Step[]>} steps whose key is sounding, waiting to learn when it stops */
  const open = new Map();

  /** @param {number} key @param {number} t */
  const stops = (key, t) => {
    for (const step of open.get(key) ?? []) step.rings = Math.min(step.rings, t);
    open.delete(key);
    sounding.delete(key);
    if (sounding.size === 0) quietSince = t;
  };

  for (const [t = 0, status = 0, d1 = 0, d2 = 0] of ordered) {
    const kind = status & 0xf0;
    if (kind === 0x90 && d2 > 0) {
      if (sounding.has(d1)) stops(d1, t); // struck again: the earlier strike's sound ends here
      if (t >= from && t < to) {
        if (group && t - group.t <= window) {
          group.pitches.push(d1);
          group.pitches.sort((a, b) => a - b);
          group.velocity = Math.max(group.velocity, d2);
          group.sounding = group.sounding.filter((key) => key !== d1);
        } else {
          const previous = steps[steps.length - 1];
          if (previous) previous.until = t;
          group = {
            index: steps.length, t, pitches: [d1], velocity: d2, size: 'single', pedal,
            isolated: sounding.size === 0 && t - quietSince >= 200,
            repeat: false, sounding: [...sounding.keys()].sort((a, b) => a - b), until: to, rings: Infinity,
          };
          steps.push(group);
        }
        open.set(d1, [...(open.get(d1) ?? []), group]);
      }
      sounding.set(d1, t);
      held.add(d1);
    } else if (kind === 0x80 || kind === 0x90) {
      held.delete(d1);
      if (!pedal && sounding.has(d1) && d1 < UNDAMPED_FROM) stops(d1, t);
    } else if (kind === 0xb0 && d1 === 64) {
      pedal = d2 >= 64;
      if (!pedal) for (const key of [...sounding.keys()]) if (!held.has(key) && key < UNDAMPED_FROM) stops(key, t);
    }
  }
  steps.forEach((step, i) => {
    step.size = step.pitches.length === 1 ? 'single' : step.pitches.length === 2 ? 'interval' : 'chord';
    const before = steps[i - 1];
    step.repeat = Boolean(before && step.pitches.some((key) => before.pitches.includes(key)));
    if (!Number.isFinite(step.until)) step.until = step.t + 2000;
    if (!Number.isFinite(step.rings)) step.rings = step.until;
  });
  return steps;
}

/**
 * The kinds of question. `played` should be answered yes; every other kind, no. `slip` is asked
 * by spike S4 only, where a wrong key was really struck; its `detail` says which.
 * @typedef {'played' | 'neighbour' | 'octave' | 'fifth' | 'missing' | 'doubled' | 'ringing' | 'held' | 'nothing' | 'slip'} QuestionKind
 */

/**
 * @typedef {Object} Question
 * @property {QuestionKind} kind
 * @property {number} step            the step it is asked at, −1 for `nothing`
 * @property {number[]} expected      the keys the detector is told to wait for
 * @property {number[]} previous      the keys it was waiting for until then
 * @property {number} from            ms: asked from here (for `played`, the scoring moves this to the accept before)
 * @property {number} to              ms: until here
 * @property {string} [detail]        which variant, e.g. `+1`
 */

const LOW = 21;
const HIGH = 108;
const inRange = (/** @type {number} */ key) => key >= LOW && key <= HIGH;

/** How long after the MIDI time a yes still counts, and how long a wrong question is kept open. */
export const WINDOWS = Object.freeze({ played: 400, wrong: 500, lead: 20, heldFrom: 250, heldFor: 1000, nothing: 1000 });

/**
 * @param {readonly Step[]} steps
 * @returns {Question[]}
 */
export function questionsFor(steps) {
  /** @type {Question[]} */
  const questions = [];
  steps.forEach((step, i) => {
    const before = steps[i - 1];
    const previous = before ? before.pitches : [];
    const { t, pitches } = step;
    const from = t - WINDOWS.lead;
    const to = Math.min(t + WINDOWS.wrong, step.until);
    questions.push({ kind: 'played', step: i, expected: pitches, previous, from: before ? before.t : t - 500, to: t + WINDOWS.played });

    const target = /** @type {number} */ (pitches[i % pitches.length]);
    const others = pitches.filter((key) => key !== target);
    /** A key may be asked for instead only if it is not sounding in any way. */
    const silent = (/** @type {number} */ key) => inRange(key) && !pitches.includes(key) && !step.sounding.includes(key);
    /** @param {QuestionKind} kind @param {readonly number[]} shifts */
    const instead = (kind, shifts) => {
      for (const shift of shifts) {
        if (!silent(target + shift)) continue;
        const expected = [...others, target + shift].sort((a, b) => a - b);
        questions.push({ kind, step: i, expected, previous, from, to, detail: `${shift > 0 ? '+' : ''}${shift}` });
      }
    };
    instead('neighbour', [1, -1, 2, -2]);
    instead('octave', [12, -12]);
    instead('fifth', [7, -7, 19, -19]);

    // One note more is expected than is played. An octave of a played key is its own kind:
    // its partials are all in the played key's, which is the known limit of listening.
    const octaves = (/** @type {number} */ key) => pitches.some((played) => (key - played) % 12 === 0);
    const THIRDS = [3, 4, 8, 9];
    for (const extra of [target + /** @type {number} */ (THIRDS[i % 4]), target - /** @type {number} */ (THIRDS[(i + 1) % 4])]) {
      if (!silent(extra) || octaves(extra)) continue;
      questions.push({ kind: 'missing', step: i, expected: [...pitches, extra].sort((a, b) => a - b), previous, from, to, detail: `${extra > target ? '+' : ''}${extra - target}` });
    }
    const lowest = /** @type {number} */ (pitches[0]);
    const highest = /** @type {number} */ (pitches[pitches.length - 1]);
    for (const [extra, detail] of /** @type {[number, string][]} */ ([[lowest + 12, 'above'], [highest - 12, 'below']])) {
      if (!silent(extra)) continue;
      questions.push({ kind: 'doubled', step: i, expected: [...pitches, extra].sort((a, b) => a - b), previous, from, to, detail });
    }

    // The keys of the step before are asked for again while they ring and something else is struck.
    if (before && !before.pitches.some((key) => pitches.includes(key)) && before.pitches.every((key) => step.sounding.includes(key))) {
      questions.push({ kind: 'ringing', step: i, expected: before.pitches, previous: before.pitches, from, to });
    }
    // The keys of this step are asked for again while they ring and nothing is struck.
    const heldFrom = t + WINDOWS.heldFrom;
    const heldTo = Math.min(step.until - WINDOWS.lead, step.rings, heldFrom + WINDOWS.heldFor);
    if (heldTo - heldFrom >= 200) questions.push({ kind: 'held', step: i, expected: pitches, previous: pitches, from: heldFrom, to: heldTo });
  });
  return questions;
}

/**
 * Questions for a stretch in which no key is struck: every second a few single keys, moving
 * over the whole keyboard, and two chords.
 * @param {number} from @param {number} to   ms
 * @returns {Question[]}
 */
export function nothingQuestions(from, to) {
  /** @type {Question[]} */
  const questions = [];
  for (let w = 0; from + (w + 1) * WINDOWS.nothing <= to; w += 1) {
    const start = from + w * WINDOWS.nothing;
    const end = start + WINDOWS.nothing;
    for (let j = 0; j < 6; j += 1) {
      const key = LOW + (((w * 6 + j) * 7) % (HIGH - LOW + 1));
      questions.push({ kind: 'nothing', step: -1, expected: [key], previous: [], from: start, to: end });
    }
    const root = 36 + ((w * 5) % 36);
    questions.push({ kind: 'nothing', step: -1, expected: [root, root + 4, root + 7], previous: [], from: start, to: end });
    questions.push({ kind: 'nothing', step: -1, expected: [root + 12, root + 19], previous: [], from: start, to: end });
  }
  return questions;
}
