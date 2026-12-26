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
 * Beside the yes it says whose strike the new sound is (`whose`): where the keys of the step
 * before explain it and the keys waited for do not, that step is being struck, still or only
 * now, and whoever asks takes no yes for this one until the sound turns out to be its own.
 *
 * Several keys are one chord, or, where any one of them will do (`any`), as many questions, each
 * about one key by itself, asked of the same frames: `struck` tells the key that was heard. A key
 * then counts only while no key that was not asked for explains more of the new sound by itself;
 * the keys from the lowest asked for up are held against it.
 *
 * New notes (learned anew, or counted in a room measured anew) are taken with `use` and asked
 * by from the next question on; the question that is open is asked to its end by the notes it
 * was put with.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { shapeOf } from './note-ear.js';
import { COVERS, JUDGE, WIDTH, createJudge, createStepBefore, createYes, energyOf, floorOf } from './note-judge.js';
import { HIGH, LOW } from './notes.js';

/**
 * @typedef {Object} Follower
 * @property {(notes: import('./notes.js').Notes, levels: ArrayLike<number>, roomEnergy?: number) => void} use
 *   the notes to ask by from the next question on, with what each key's forms pick up from the room (`levelsOf`) and
 *   what the room gives of a frame's energy (`roomEnergy`)
 * @property {(expected: readonly number[], sounding?: readonly number[], previous?: readonly number[], how?: Partial<import('./note-judge.js').JudgeOptions>, any?: boolean) => void} wait
 *   the question: an empty `expected` asks nothing. `how`: how strictly this question is judged, where otherwise than
 *   the follower was made (the settings of `createYes`, and `gate`). `any`: one of the keys, whichever it is, is enough
 * @property {(flux: Float32Array, frame: number) => boolean} weigh   the next frame; true in the frame in which the yes comes
 * @property {() => readonly number[]} struck   the keys the last yes was for: all that were asked for, or the one of them that was enough
 * @property {() => boolean} nearly   in the frame last weighed, the question's looser thresholds (`how.loose`) were met: not a yes by itself
 * @property {() => 'before' | 'this' | null} whose   in the frame last weighed, whose strike the new sound was (`createStepBefore`): the
 *   step before's, this step's, or neither's. Asked of a question whose step and the step before each ask for a key that the
 *   other does not, also after its yes, until the next question is put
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
  /** @typedef {{ judge: import('./note-judge.js').Judge, picked: Float64Array, roomEnergy: number, weighers: Map<string, import('./note-judge.js').Weigher>, alone: Map<number, Explains> }} InHand   `alone`: what a key explains by itself */
  /** @type {InHand | null} the notes asked by */
  let by = null;
  /** @type {InHand | null} notes given and not yet asked by */
  let next = null;
  /** @type {{ keys: number[], others: number[], previous: number[], how: import('./note-judge.js').JudgeOptions, any: boolean } | null} the question as last put */
  let asked = null;
  /** @type {readonly number[]} the keys of the last yes */
  let struck = [];
  /** @typedef {ReturnType<Judge['explainer']>} Explains */
  /** @typedef {import('./note-judge.js').Judge} Judge */
  /**
   * @typedef {Object} Whose   whose strike the new sound is: this step's, or the step before's
   * @property {Explains} all   what the keys of both steps explain, with the keys that sound
   * @property {Explains} withoutOwn   the same without the keys that only this step asks for
   * @property {Explains} withoutTheirs   and without the keys that only the step before asked for
   * @property {ReturnType<typeof createStepBefore>} is
   * @property {'before' | 'this' | null} now   whose it was, in the frame last weighed
   */
  /**
   * @typedef {Object} Part   what is asked of keys that are struck together: the whole question, or one key of several any of which will do
   * @property {readonly number[]} keys
   * @property {import('./note-judge.js').Weigher} weigh
   * @property {ReturnType<typeof createYes>} yes
   * @property {ReturnType<typeof createYes> | null} loose
   * @property {Float32Array} row
   */
  /**
   * `rivals`: where any one of the keys will do, the keys that were not asked for.
   * @type {{ by: InHand, parts: Part[], rivals: readonly number[], nearly: boolean, done: boolean, whose: Whose | null } | null}
   */
  let question = null;

  // All that was new in each of the frames of the last `floorMs`, in a ring: the floor is kept
  // whether or not a question is being asked.
  const recent = new Float64Array(options.floor > 0 ? Math.max(1, Math.round(((options.floorMs / 1000) * shape.rate) / shape.hop)) : 0);

  /**
   * @param {InHand} notes @param {readonly number[]} keys   struck together
   * @param {readonly number[]} others   the keys that may sound besides @param {readonly number[]} previous
   * @param {import('./note-judge.js').JudgeOptions} how @returns {Part}
   */
  const partOf = (notes, keys, others, previous, how) => {
    const loose = how.loose ? { ...how, ...how.loose } : null;
    const gate = Math.min(how.gate * how.theta, loose ? loose.gate * loose.theta : Infinity);
    const name = `${keys.join(' ')}|${others.join(' ')}|${gate}`;
    let weigh = notes.weighers.get(name);
    if (!weigh) {
      weigh = notes.judge.weigher(keys, others, gate);
      notes.weighers.set(name, weigh);
    }
    // A key of the step before is struck anew; one under a waited key still sounds in all its partials (`cover`).
    const anew = keys.map((key) => previous.includes(key));
    const covered = keys.map((key) => previous.some((low) => COVERS.includes(key - low)));
    return { keys, weigh, yes: createYes(keys.length, anew, how, covered), loose: loose ? createYes(keys.length, anew, loose, covered) : null, row: new Float32Array(keys.length * WIDTH) };
  };

  /** How much of the frame in hand a key explains by itself. @param {InHand} notes @param {number} key */
  const aloneOf = (notes, key) => {
    let explains = notes.alone.get(key);
    if (!explains) {
      explains = notes.judge.explainer([key]);
      notes.alone.set(key, explains);
    }
    return explains(notes.picked);
  };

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
    const { keys, others, previous, how, any } = asked;
    if (any) {
      const notes = by;
      question = { by, parts: keys.map((key) => partOf(notes, [key], others, previous, how)), rivals: Array.from({ length: HIGH - /** @type {number} */ (keys[0]) }, (_, i) => HIGH - i).filter((key) => !keys.includes(key)), nearly: false, done: false, whose: null };
      return;
    }
    // Whose strike is it: asked where each of the two steps has a key the other has not, and the
    // learned notes can tell those apart.
    const own = keys.filter((key) => !previous.includes(key));
    const theirs = others.filter((key) => previous.includes(key));
    const told = how.stepBefore > 0 && own.length > 0 && theirs.length > 0 && !(own.every((key) => key < how.stepBeforeLow) && theirs.every((key) => key < how.stepBeforeLow));
    /** @type {Whose | null} */
    const whose = told
      ? {
          all: by.judge.explainer([...keys, ...others]),
          withoutOwn: by.judge.explainer([...keys.filter((key) => previous.includes(key)), ...others]),
          withoutTheirs: by.judge.explainer([...keys, ...others.filter((key) => !previous.includes(key))]),
          is: createStepBefore(Math.round(((how.stepBeforeMs / 1000) * shape.rate) / shape.hop), how),
          now: null,
        }
      : null;
    question = { by, parts: [partOf(by, keys, others, previous, how)], rivals: [], nearly: false, done: false, whose };
  };

  return {
    ready: () => by !== null || next !== null,
    use(notes, levels, roomEnergy = 0) {
      const judge = createJudge(notes, levels, options);
      next = { judge, picked: new Float64Array(judge.size), roomEnergy, weighers: new Map(), alone: new Map() };
      // Nothing asked yet: the notes are asked by at once.
      if (!question) put();
    },
    wait(expected, sounding = [], previous = [], how = {}, any = false) {
      const keys = [...new Set(expected)].filter((key) => key >= LOW && key <= HIGH).sort((a, b) => a - b);
      const others = [...new Set([...sounding, ...previous])].filter((key) => key >= LOW && key <= HIGH && !keys.includes(key)).sort((a, b) => a - b);
      asked = { keys, others, previous: [...previous], how: { ...options, ...how }, any };
      put();
    },
    weigh(flux, frame) {
      const roomEnergy = (question?.by ?? by)?.roomEnergy ?? 0;
      const energy = Math.max(0, energyOf(flux) - roomEnergy);
      if (recent.length) recent[frame % recent.length] = energy;
      if (!question) return false;
      const { by: notes, parts, rivals, whose } = question;
      if (question.done && !whose) return false;
      notes.judge.project(flux, notes.picked);
      if (whose) {
        const all = whose.all(notes.picked);
        whose.now = whose.is(Math.max(0, all - whose.withoutOwn(notes.picked)), Math.max(0, all - whose.withoutTheirs(notes.picked)), energy);
      }
      if (question.done) return false;
      const floor = floorOf(recent, options.floor);
      question.nearly = false;
      for (const { keys, weigh, yes, loose, row } of parts) {
        row.fill(0);
        weigh(notes.picked, 0, row, 0, energy, floor);
        if (loose?.(row)) question.nearly = true;
        // Every part hears the frame, also after another has said yes: there is none after that.
        if (!yes(row) || question.done) continue;
        if (rivals.length > 0) {
          const own = aloneOf(notes, /** @type {number} */ (keys[0]));
          if (rivals.some((rival) => aloneOf(notes, rival) > own)) continue;
        }
        question.done = true;
        struck = keys;
      }
      return question.done;
    },
    struck: () => struck,
    nearly: () => question !== null && !question.done && question.nearly,
    whose: () => (question !== null && question.whose !== null ? question.whose.now : null),
  };
}
