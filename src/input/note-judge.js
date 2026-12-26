/**
 * The judgement of the learned notes: are the keys the music waits for being struck?
 *
 * The frame's new sound (`ear.js`) is explained as a sum of learned notes (`notes.js`), none
 * of them taken away: how much of it a set of keys can account for is the **explained** part.
 * A waited-for key is weighed by what the explanation loses without it:
 *
 * - `ev`: the loss, in units of what the key's forms pick up from the room alone (`levels`),
 *   or of a small share of the loudest frame of the last second and a half where that is more
 *   (`floorOf`): sound that comes by a cable has no room in it, and its unit would be nothing;
 * - `ratio`: the loss against what the best **rival** would add in the key's place: the
 *   neighbouring keys, the octaves, the fifths and twelfths;
 * - `share`: the loss against what only the **other keys** can explain, the keys that the
 *   music has sounding already and the keys of the step before: what is explained with them
 *   less what the waited-for keys explain alone.
 *
 * - `fit`: how much of all that is new in the frame the waited-for keys and the other keys
 *   explain together, the room's own share taken off first. A strike of some other key leaves
 *   most of the frame unexplained.
 *
 * Those other keys are in every explanation, so that what they still add is not put down to
 * the keys waited for. What they add is never quite what was learned of them (a key struck
 * harder is brighter), and the rest of it falls to whatever form is near: `share` keeps a key
 * from counting on the leavings of a louder strike.
 *
 * How the four numbers make a yes is `createYes`.
 *
 * Beside the yes, a question that follows a step is asked whose strike the new sound is: the
 * keys that only this step asks for, or the keys that only the step before asked for
 * (`createStepBefore`). The strike of the step before is still coming in when this step is
 * asked for, and where that step was taken before it was struck (the page a step ahead of the
 * player) it comes only now; either way it is no answer to this step.
 *
 * The judgement and its settings are those of spike S4 (`spikes/s4-learned-notes/lib/judge.js`),
 * without its settings for leniency where the sound is ambiguous, which were measured to make
 * no difference on pieces (all of them off there as set), and with `cover`, `risen` and
 * `again`, which the spike does not have; a unit test holds the two to the same answers with
 * those off.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { HIGH, KEYS, LOW } from './notes.js';

export const JUDGE = Object.freeze({
  theta: 3, // a key counts when the explanation loses this much without it, in units of the room
  alpha: 1, // and at least 1 / alpha of what its best rival would add in its place
  rho: 0.4, // and at least this share of what only the other keys explain
  fit: 0, // and the keys of the step, with the other keys, explain this much of what is new in the frame
  near: 0.3, // and at least this much of the most it lost in the last `back` frames: a strike is heard while it comes
  back: 35, // frames: 200 ms
  hold: 2, // frames in a row for a key to be heard
  latch: 17, // frames a key stays heard: 100 ms
  spare: 1, // keys of a chord that may go unheard
  spareFrom: 4, // in chords of this many keys or more
  dip: 0.5, // a key struck anew: the strike before is over under `dip × theta`,
  fall: 0.3, // or under this share of its highest;
  rise: 2, // from then on the key counts at this many times its lowest since,
  again: /** @type {number} */ (0.1), // and at this share of the highest the strike before was seen at
  risen: /** @type {number} */ (2), // any other key counts at this many times its lowest since the question was put
  gate: 0.6, // a frame is weighed only when enough keys pick up `gate × theta` by themselves
  floor: 0.003, // the unit of `ev` is never under this share of the loudest frame of the last `floorMs`: for sound with no room in it
  floorMs: 1500,
  rounds: 30, // of the fit
  cover: /** @type {number} */ (26), // frames after the question is put in which a covered key does not count: 150 ms
  stepBefore: /** @type {number} */ (0.2), // the strike is the step before's: over the last `stepBeforeMs` that step's keys explain this share of all that is new,
  stepBeforeOwn: 0.3, // and the keys waited for under this part of what the two explain; then the keys waited for are not taken yet (`stepBefore` 0: not asked)
  stepBeforeMs: 60,
  stepBeforeLow: 36, // where the keys of both steps lie under this key (C2), their learned notes do not tell them apart, and it is not asked
});

/**
 * @typedef {{ [Name in keyof typeof JUDGE]: number }} Thresholds   the thresholds of `JUDGE`, set otherwise
 * @typedef {Thresholds & { loose?: Partial<Thresholds> | null }} JudgeOptions
 *   `loose`: looser thresholds, laid over the others, that are met sooner: not a yes by themselves (`note-follower.js`, `nearly`)
 */

/** Numbers per key in a weighed frame: `ev`, `ratio`, `share`, `fit`. */
export const WIDTH = 4;

/** A key of the step before this many semitones under a waited key covers it: every partial of the waited key is one of its. */
export const COVERS = Object.freeze([0, 12, 19, 24]);

/** The keys that could be taken for a key, as distances from it in semitones. */
export const RIVALS = Object.freeze([-1, 1, -2, 2, -12, 12, -7, 7, -19, 19, -24, 24, -5, 5]);

/**
 * @typedef {Object} Judge
 * @property {number} size                 numbers per frame of `project`
 * @property {(flux: Float32Array, out: Float64Array, at?: number) => void} project   what every form picks up from a frame's flux
 * @property {(keys: readonly number[]) => (picked: Float64Array, at?: number) => number} explainer   how much of a frame these keys explain
 * @property {(expected: readonly number[], others: readonly number[], gate?: number) => Weigher} weigher
 * @property {(key: number) => boolean} knows   the key has a learned note
 */
/**
 * @typedef {(picked: Float64Array, at: number, out: Float32Array, to?: number, energy?: number, least?: number) => boolean} Weigher
 *   writes `ev`, `ratio`, `share`, `fit` for each expected key, `WIDTH` numbers a key, into `out` from `to`;
 *   false (and nothing written) when the frame is not worth weighing. `energy`: the frame's
 *   flux, squared and summed, less what the room gives (`roomEnergy`); without it `fit` is 1.
 *   `least`: the least that the unit of `ev` may be (`floorOf`); without it the room's level alone
 */

/**
 * @param {import('./notes.js').Notes} notes
 * @param {ArrayLike<number>} levels   per key: what its forms pick up from the room alone (`levelsOf`)
 * @param {Partial<JudgeOptions>} [options]
 * @returns {Judge}
 */
export function createJudge(notes, levels, options = {}) {
  const { rounds } = { ...JUDGE, ...options };
  const { bins, forms, data } = notes;
  const size = KEYS * forms;
  // How alike any two forms are.
  const gram = new Float64Array(size * size);
  for (let i = 0; i < size; i += 1) {
    for (let j = i; j < size; j += 1) {
      let sum = 0;
      for (let b = 0; b < bins; b += 1) sum += /** @type {number} */ (data[i * bins + b]) * /** @type {number} */ (data[j * bins + b]);
      gram[i * size + j] = sum;
      gram[j * size + i] = sum;
    }
  }
  const learned = (/** @type {number} */ column) => /** @type {number} */ (gram[column * size + column]) > 1e-9;
  /** @param {number} key */
  const knows = (key) => key >= LOW && key <= HIGH && learned((key - LOW) * forms);
  /** @param {readonly number[]} keys @returns {number[]} the columns of their learned forms */
  const columnsOf = (keys) => keys.flatMap((key) => Array.from({ length: forms }, (_, j) => (key - LOW) * forms + j)).filter(learned);

  /** @type {Judge['explainer']} */
  const explainer = (keys) => {
    const columns = columnsOf(keys.filter((key) => key >= LOW && key <= HIGH));
    const n = columns.length;
    if (!n) return () => 0;
    const g = new Float64Array(n * n);
    for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) g[i * n + j] = /** @type {number} */ (gram[/** @type {number} */ (columns[i]) * size + /** @type {number} */ (columns[j])]);
    const b = new Float64Array(n);
    const h = new Float64Array(n);
    // The largest of 2 h·b − h·G·h over h ≥ 0, by going through the forms in turn.
    return (picked, at = 0) => {
      for (let j = 0; j < n; j += 1) {
        b[j] = /** @type {number} */ (picked[at + /** @type {number} */ (columns[j])]);
        h[j] = 0.5 * Math.max(0, /** @type {number} */ (b[j]) / /** @type {number} */ (g[j * n + j]));
      }
      for (let round = 0; round < rounds; round += 1) {
        for (let j = 0; j < n; j += 1) {
          let rest = /** @type {number} */ (b[j]);
          for (let i = 0; i < n; i += 1) rest -= /** @type {number} */ (h[i]) * /** @type {number} */ (g[i * n + j]);
          h[j] = Math.max(0, /** @type {number} */ (h[j]) + rest / /** @type {number} */ (g[j * n + j]));
        }
      }
      let value = 0;
      for (let j = 0; j < n; j += 1) {
        let across = 0;
        for (let i = 0; i < n; i += 1) across += /** @type {number} */ (h[i]) * /** @type {number} */ (g[i * n + j]);
        value += /** @type {number} */ (h[j]) * (2 * /** @type {number} */ (b[j]) - across);
      }
      return value;
    };
  };

  return {
    size,
    knows,
    explainer,
    project(flux, out, at = 0) {
      for (let i = 0; i < size; i += 1) {
        let sum = 0;
        const row = i * bins;
        for (let b = 0; b < bins; b += 1) sum += /** @type {number} */ (data[row + b]) * /** @type {number} */ (flux[b]);
        out[at + i] = sum;
      }
    },
    weigher(expected, others, gate = JUDGE.gate * JUDGE.theta) {
      const keys = [...expected];
      const whole = explainer([...keys, ...others]);
      const alone = others.length ? explainer(keys) : null;
      const parts = keys.map((key) => {
        const rest = [...keys.filter((other) => other !== key), ...others];
        const rivals = RIVALS.map((shift) => key + shift).filter((rival) => knows(rival) && !keys.includes(rival) && !others.includes(rival));
        return { key, level: /** @type {number} */ (levels[key - LOW]), without: explainer(rest), rivals: rivals.map((rival) => explainer([...rest, rival])) };
      });
      const needed = Math.max(1, keys.length - 2);
      return (picked, at, out, to = 0, energy = 0, least = 0) => {
        let alive = 0;
        for (const { key, level } of parts) {
          let own = 0;
          for (let j = 0; j < forms; j += 1) own += /** @type {number} */ (picked[at + (key - LOW) * forms + j]) ** 2;
          if (own >= (gate * Math.max(level, least)) ** 2) alive += 1;
        }
        if (alive < needed) return false;
        const all = whole(picked, at);
        const theirs = alone ? Math.max(0, all - alone(picked, at)) : 0;
        const fit = energy > all ? all / energy : 1;
        parts.forEach(({ level, without, rivals }, i) => {
          const base = without(picked, at);
          const loss = Math.max(0, all - base);
          let best = 0;
          for (const rival of rivals) best = Math.max(best, rival(picked, at) - base);
          out[to + WIDTH * i] = Math.sqrt(loss) / Math.max(level, least);
          out[to + WIDTH * i + 1] = loss / Math.max(1e-12, best);
          out[to + WIDTH * i + 2] = Math.min(1e6, loss / Math.max(1e-12, theirs));
          out[to + WIDTH * i + 3] = fit;
        });
        return true;
      };
    },
  };
}

/**
 * What each key's forms pick up when nothing is played: the 95th percentile, over the frames
 * of calm stretches, of the length of what the key's forms pick up. A key's `ev` is counted
 * in this unit.
 *
 * @param {import('./notes.js').Notes} notes
 * @param {readonly { frames: number, bins: number, data: Float32Array }[]} calm   flux of stretches with nothing played
 * @param {number} [quantile]
 * @returns {Float64Array} per key
 */
export function levelsOf(notes, calm, quantile = 0.95) {
  const judge = createJudge(notes, new Float64Array(KEYS));
  const { forms } = notes;
  const frames = calm.reduce((sum, stretch) => sum + stretch.frames, 0);
  const picked = new Float64Array(judge.size);
  /** @type {Float64Array[]} per key, every frame's sum of squares */
  const energy = Array.from({ length: KEYS }, () => new Float64Array(frames));
  let f = 0;
  for (const stretch of calm) {
    for (let i = 0; i < stretch.frames; i += 1) {
      judge.project(stretch.data.subarray(i * stretch.bins, (i + 1) * stretch.bins), picked);
      for (let k = 0; k < KEYS; k += 1) {
        let sum = 0;
        for (let j = 0; j < forms; j += 1) sum += /** @type {number} */ (picked[k * forms + j]) ** 2;
        /** @type {Float64Array} */ (energy[k])[f] = sum;
      }
      f += 1;
    }
  }
  return Float64Array.from(energy, (values) => {
    if (!values.length) return 1;
    values.sort();
    const at = quantile * (values.length - 1);
    const below = Math.floor(at);
    const above = Math.min(values.length - 1, below + 1);
    const value = /** @type {number} */ (values[below]) + (at - below) * (/** @type {number} */ (values[above]) - /** @type {number} */ (values[below]));
    return Math.sqrt(value) + 1e-9;
  });
}

/**
 * All that is new in a frame: its flux, squared and summed.
 * @param {ArrayLike<number>} flux @param {number} [from] @param {number} [bins]
 */
export function energyOf(flux, from = 0, bins = flux.length - from) {
  let sum = 0;
  for (let b = from; b < from + bins; b += 1) sum += /** @type {number} */ (flux[b]) ** 2;
  return sum;
}

/**
 * What the room alone gives of `energyOf`: the mean over the frames of calm stretches.
 * @param {readonly { frames: number, bins: number, data: Float32Array }[]} calm
 */
export function roomEnergy(calm) {
  let sum = 0;
  let frames = 0;
  for (const stretch of calm) {
    sum += energyOf(stretch.data);
    frames += stretch.frames;
  }
  return frames ? sum / frames : 0;
}

/**
 * The least that the unit of `ev` may be in a frame: `floor` of the loudest of the frames
 * given, each as all that is new in it (`energyOf`). Zero where no floor is asked for.
 * @param {ArrayLike<number>} energies   of the last `floorMs`, this frame's among them
 * @param {number} floor
 */
export function floorOf(energies, floor) {
  if (!(floor > 0)) return 0;
  let most = 0;
  for (let i = 0; i < energies.length; i += 1) if (/** @type {number} */ (energies[i]) > most) most = /** @type {number} */ (energies[i]);
  return floor * Math.sqrt(most);
}

/**
 * How many keys of a step may go unheard: `spare` of a chord of `from` keys or more, two
 * times `spare` from five keys on.
 * @param {number} keys @param {number} spare @param {number} [from]
 */
export const spared = (keys, spare, from = 3) => (keys < from ? 0 : keys < 5 ? Math.min(spare, keys - 2) : Math.min(2 * spare, keys - 2));

/**
 * The yes of one question, frame by frame.
 *
 * A key **counts** in a frame when `ev ≥ theta`, `ratio ≥ 1 / alpha`, `share ≥ rho`, `fit ≥ fit`,
 * and `ev` is at least `near` of what it was in every one of the `back` frames before. It is **heard**
 * once it has counted in `hold` frames in a row, and stays heard for `latch` frames after the
 * last of them: the keys of a chord need not count in the very same frames. The answer is yes
 * in a frame in which enough of the keys are heard.
 *
 * A key that was also a key of the step before is struck **anew**, and the strike before must
 * be over first: its `ev` has fallen under `dip × theta`, or under `fall` of its highest since
 * the question was asked; from then on the key counts only where `ev` is at least `rise`
 * times its lowest since, and at least `again` of that highest: a string that rings swells
 * again by a small part of its strike, a second strike by much of it.
 *
 * Any other key counts only where `ev` is at least `risen` times its lowest since the question
 * was put. The question is put while the strike of the step before is still coming in, and
 * what the waited key picks up of that is there from the first frame: it is no answer until
 * the key has risen out of it.
 *
 * A key that a key of the step before **covers** (the same key, or one an octave, a twelfth or
 * two octaves under it: `COVERS`) does not count in the first `cover` frames of the question.
 * Every partial of the waited key is a partial of that key, and its sound still swells and
 * fades then (on the recordings, again 0.2–0.3 s after its strike): what rises in those partials
 * is more often that than a strike.
 *
 * @param {number} keys                expected keys
 * @param {readonly boolean[]} anew    per key: it was also a key of the step before
 * @param {Partial<JudgeOptions>} [options]
 * @param {readonly boolean[]} [covered]   per key: a key of the step before covers it; left out, the keys struck anew
 * @returns {(weighed: ArrayLike<number>, at?: number) => boolean}
 *   takes the next frame: `WIDTH` numbers for each key from `at` (zeros for a frame not weighed)
 */
export function createYes(keys, anew, options = {}, covered = anew) {
  const { theta, alpha, rho, fit, spare, spareFrom, hold, latch, dip, fall, rise, near, back, cover, risen, again } = { ...JUDGE, ...options };
  const needed = keys - spared(keys, spare, spareFrom);
  const fresh = anew.map((was) => !was);
  const high = new Float64Array(keys);
  const low = new Float64Array(keys).fill(Infinity);
  const run = new Int32Array(keys);
  const heardUntil = new Int32Array(keys).fill(-1);
  const past = new Float32Array(keys * Math.max(1, back));
  const least = new Float64Array(keys).fill(Infinity);
  let frame = 0;
  return (weighed, at = 0) => {
    let heard = 0;
    const seen = Math.min(frame, back);
    for (let i = 0; i < keys; i += 1) {
      const row = at + WIDTH * i;
      const ev = /** @type {number} */ (weighed[row]);
      const ratio = /** @type {number} */ (weighed[row + 1]);
      const share = /** @type {number} */ (weighed[row + 2]);
      let counts = (frame >= cover || !covered[i]) && ev >= theta && ratio >= 1 / alpha && share >= rho && /** @type {number} */ (weighed[row + 3]) >= fit;
      if (counts && near > 0 && !anew[i]) {
        // A strike is heard while it comes, not on what it leaves behind.
        for (let g = 0; g < seen && counts; g += 1) counts = ev >= near * /** @type {number} */ (past[i * back + g]);
      }
      if (back > 0) past[i * back + (frame % back)] = ev;
      // What was there when the question was put is the step before; the key's own strike rises out of it.
      if (ev < /** @type {number} */ (least[i])) least[i] = ev;
      if (risen > 0 && !anew[i]) counts = counts && ev >= risen * /** @type {number} */ (least[i]);
      if (anew[i]) {
        if (!fresh[i]) {
          if (ev > /** @type {number} */ (high[i])) high[i] = ev;
          if (ev < dip * theta || ev < fall * /** @type {number} */ (high[i])) fresh[i] = true;
        }
        if (fresh[i]) {
          if (ev < /** @type {number} */ (low[i])) low[i] = ev;
          counts = counts && ev >= rise * /** @type {number} */ (low[i]) && ev >= again * /** @type {number} */ (high[i]);
        } else counts = false;
      }
      run[i] = counts ? /** @type {number} */ (run[i]) + 1 : 0;
      if (/** @type {number} */ (run[i]) >= hold) heardUntil[i] = frame + latch;
      if (/** @type {number} */ (heardUntil[i]) >= frame) heard += 1;
    }
    frame += 1;
    return heard >= needed;
  };
}

/**
 * Whose strike is the new sound: the step before's, or this step's? Frame by frame, from three
 * numbers of the explanation with the keys of both steps in it: what it loses without the keys
 * that only the step waited for asks for (`own`), what it loses without the keys that only the
 * step before asked for (`theirs`), and all that is new in the frame (`energy`, the room's
 * share taken off).
 *
 * Over the last `frames` frames:
 * - `'before'`: the keys of the step before account for at least `stepBefore` of all that is
 *   new, and the keys waited for for less than `stepBeforeOwn` of what the two account for
 *   together. That step is being struck: still, or only now;
 * - `'this'`: the keys waited for account for `stepBeforeOwn` or more of what the two account
 *   for;
 * - `null`: neither of the two has any part in what is new.
 *
 * The looser a step is judged, the more readily the strike of the step before is taken for it:
 * one strike then moves the page two steps, and from there on every strike answers the step
 * after its own.
 *
 * @param {number} frames   how many frames are looked back over
 * @param {Partial<JudgeOptions>} [options]
 * @returns {(own: number, theirs: number, energy: number) => 'before' | 'this' | null}   takes the next frame
 */
export function createStepBefore(frames, options = {}) {
  const { stepBefore, stepBeforeOwn } = { ...JUDGE, ...options };
  const size = Math.max(1, frames);
  const past = new Float64Array(size * 3);
  let frame = 0;
  return (own, theirs, energy) => {
    const at = (frame % size) * 3;
    past[at] = own;
    past[at + 1] = theirs;
    past[at + 2] = energy;
    frame += 1;
    let mine = 0;
    let before = 0;
    let all = 0;
    for (let i = 0; i < size * 3; i += 3) {
      mine += /** @type {number} */ (past[i]);
      before += /** @type {number} */ (past[i + 1]);
      all += /** @type {number} */ (past[i + 2]);
    }
    if (!(stepBefore > 0)) return null;
    if (mine > 0 && mine >= stepBeforeOwn * (mine + before)) return 'this';
    return before > 0 && before >= stepBefore * all ? 'before' : null;
  };
}

/**
 * The first frame of a yes in a stretch of weighed frames: `createYes` asked from `from` on.
 *
 * @param {Float32Array} weighed    per frame and expected key: `WIDTH` numbers (zeros for a frame not weighed)
 * @param {number} keys             expected keys
 * @param {number} from             first frame asked, counted in the stretch
 * @param {number} to               last frame asked
 * @param {readonly boolean[]} anew    per key: it was also a key of the step before
 * @param {Partial<JudgeOptions>} [options]
 * @param {readonly boolean[]} [covered]   per key: a key of the step before covers it; left out, the keys struck anew
 * @returns {number | null} the frame at which the yes is complete
 */
export function firstYes(weighed, keys, from, to, anew, options = {}, covered = anew) {
  const yes = createYes(keys, anew, options, covered);
  for (let f = from; f <= to; f += 1) if (yes(weighed, f * keys * WIDTH)) return f;
  return null;
}
