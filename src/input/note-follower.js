/**
 * The judgement of the learned notes on sound as it comes, one question at a time, as wait
 * mode asks them: `wait` sets the question (the keys waited for, the other keys the music has
 * sounding, the keys of the step before); `weigh` takes the flux of the next frame of the ear
 * (`note-ear.js`) and says whether the yes has come.
 *
 * Frame for frame it gives what spike S4's detector gives for the same question on the same
 * sound (`spikes/s4-learned-notes/lib/follow.js`); a unit test holds the two to the same
 * answers.
 *
 * New notes (learned anew, or counted in a room measured anew) are taken with `use` and asked
 * by from the next question on; the question that is open is asked to its end by the notes it
 * was put with.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { shapeOf } from './note-ear.js';
import { COVERS, JUDGE, WIDTH, createJudge, createYes, energyOf, floorOf } from './note-judge.js';
import { HIGH, LOW } from './notes.js';

/**
 * @typedef {Object} Follower
 * @property {(notes: import('./notes.js').Notes, levels: ArrayLike<number>, roomEnergy?: number) => void} use
 *   the notes to ask by from the next question on, with what each key's forms pick up from the room (`levelsOf`) and
 *   what the room gives of a frame's energy (`roomEnergy`)
 * @property {(expected: readonly number[], sounding?: readonly number[], previous?: readonly number[]) => void} wait
 *   the question: an empty `expected` asks nothing
 * @property {(flux: Float32Array, frame: number) => boolean} weigh   the next frame; true in the frame in which the yes comes
 * @property {() => boolean} ready   there are notes to ask by
 */

/**
 * @param {Object} [given]
 * @param {Partial<import('./note-judge.js').JudgeOptions>} [given.settings]
 * @param {Partial<import('./note-ear.js').EarOptions>} [given.ear]
 * @returns {Follower}
 */
export function createFollower({ settings = {}, ear } = {}) {
  const options = { ...JUDGE, ...settings };
  const shape = shapeOf(ear);
  /** @typedef {{ judge: import('./note-judge.js').Judge, picked: Float64Array, roomEnergy: number, weighers: Map<string, import('./note-judge.js').Weigher> }} InHand */
  /** @type {InHand | null} the notes asked by */
  let by = null;
  /** @type {InHand | null} notes given and not yet asked by */
  let next = null;
  /** @type {{ keys: number[], others: number[], previous: number[] } | null} the question as last put */
  let asked = null;
  /** @type {{ by: InHand, weigh: import('./note-judge.js').Weigher, yes: ReturnType<typeof createYes>, row: Float32Array, done: boolean } | null} */
  let question = null;

  // All that was new in each of the frames of the last `floorMs`, in a ring: the floor is kept
  // whether or not a question is being asked.
  const recent = new Float64Array(options.floor > 0 ? Math.max(1, Math.round(((options.floorMs / 1000) * shape.rate) / shape.hop)) : 0);

  /** The question put to the notes in hand. */
  const put = () => {
    if (next) {
      by = next;
      next = null;
    }
    if (!asked || !by || !asked.keys.length) {
      question = null;
      return;
    }
    const { keys, others, previous } = asked;
    const name = `${keys.join(' ')}|${others.join(' ')}`;
    let weigh = by.weighers.get(name);
    if (!weigh) {
      weigh = by.judge.weigher(keys, others, options.gate * options.theta);
      by.weighers.set(name, weigh);
    }
    // A key of the step before is struck anew; one under a waited key still sounds in all its partials (`cover`).
    const anew = keys.map((key) => previous.includes(key));
    const covered = keys.map((key) => previous.some((low) => COVERS.includes(key - low)));
    question = { by, weigh, yes: createYes(keys.length, anew, options, covered), row: new Float32Array(keys.length * WIDTH), done: false };
  };

  return {
    ready: () => by !== null || next !== null,
    use(notes, levels, roomEnergy = 0) {
      const judge = createJudge(notes, levels, options);
      next = { judge, picked: new Float64Array(judge.size), roomEnergy, weighers: new Map() };
      // Nothing asked yet: the notes are asked by at once.
      if (!question) put();
    },
    wait(expected, sounding = [], previous = []) {
      const keys = [...new Set(expected)].filter((key) => key >= LOW && key <= HIGH).sort((a, b) => a - b);
      const others = [...new Set([...sounding, ...previous])].filter((key) => key >= LOW && key <= HIGH && !keys.includes(key)).sort((a, b) => a - b);
      asked = { keys, others, previous: [...previous] };
      put();
    },
    weigh(flux, frame) {
      const roomEnergy = (question?.by ?? by)?.roomEnergy ?? 0;
      const energy = Math.max(0, energyOf(flux) - roomEnergy);
      if (recent.length) recent[frame % recent.length] = energy;
      if (!question || question.done) return false;
      const { by: notes, weigh, yes, row } = question;
      notes.judge.project(flux, notes.picked);
      row.fill(0);
      weigh(notes.picked, 0, row, 0, energy, floorOf(recent, options.floor));
      if (!yes(row)) return false;
      question.done = true;
      return true;
    },
  };
}
