/**
 * The hearing of a run in Play: the strikes of the run, found in its sound, and which
 * keys each of them looks like (docs/TECHNICAL.md §4, *Play*).
 *
 * In Play nothing is asked of the sound while it comes. What is kept of it is its
 * **strikes**: every moment at which something new begins to sound, with the spectrum of what
 * is new there. When the player asks for a review, each strike is explained by the notes of
 * the piano, and told as keys with weights; the line-up (src/engine/lineup.js) lays them
 * against the music.
 *
 * **Finding a strike.** The ear of the learned notes (`note-ear.js`) gives, frame by frame,
 * what is new in the sound, in units of the room's level. A strike is a peak of that: the most
 * within `apartMs` to either side, and at least `riseOver` times the least of the `beforeMs`
 * before it. It begins at its foot, where what is new first passes `foot` of the peak. Its
 * spectrum is the mean of what is new from `fromMs` to `toMs` after the foot, kept in the
 * spectrum's own units and not the room's, so that a room measured later serves it as well.
 * These are found as the sound comes, `toMs` behind it; nothing else of the sound is kept (a
 * strike is 2 kB).
 *
 * **Telling the strikes** (`events`). In the room as it is known then, each strike's spectrum
 * is explained as a sum of the notes of the keys asked about, none taken away (the fit of
 * `note-judge.js`, over all the keys at once). A key's weight is its share of what is
 * explained. A strike of less than `least` of the loudest within `aroundMs` of it is none (the
 * swell of a note that rings on); one of less than `faint` of the run's usual strike is told
 * as faint. The notes are those of a typical piano (`typicalNotes`), whatever was learned of
 * this one: with every key of the compass asked about at once, notes learned on another day
 * name more keys wrongly than typical ones do (docs/TECHNICAL.md §4, *Play*).
 *
 * **A strike as it comes** (`latest`). Asked while the sound comes, the newest strike is
 * explained the same way by every key of the piano; naming the key from that is
 * `key-naming.js`'s. The room and the forms are taken anew every `renewMs`, since the room is
 * measured while the sound comes. A strike of less than `soft` of the loudest within `loudMs`
 * before it is none: a key let go, a chair, the swell of a note that rings on.
 *
 * **Time.** A strike is timed by the count of samples, on the base of the stamps given with
 * the sound: of all blocks, the one whose stamp was least late says when the first sample
 * came.
 *
 * Numbers: docs/TECHNICAL.md §4. Pure module: no DOM, no AudioContext.
 */

import { createEar, shapeOf } from './note-ear.js';
import { HIGH, LOW, typicalNotes } from './notes.js';

export const RUN_HEARING = Object.freeze({
  apartMs: 58, // a strike is the most of what is new within this to either side
  beforeMs: 120, // and stands over the least of this long before it
  riseOver: 3, // this many times
  foot: 0.15, // it begins where what is new first passes this share of its peak
  fromMs: 20, // its spectrum: the mean of what is new from this long after it begins
  toMs: 120, // to this long
  lagMs: 35, // the foot is seen this long after the strike begins to sound
  least: 0.001, // a strike under this share of the loudest about it is none
  aroundMs: 1500, // about it: within this
  faint: 0.05, // a strike under this share of the run's usual strike is faint
  rounds: 40, // of the fit
  part: 0.02, // a form that picks up less than this of what the best form does takes no part in a strike's fit
  weight: 0.02, // a key with less than this of what a strike is explained by is not told
  most: 12_000, // strikes kept; further ones are not
  soft: 0.005, // as it comes, a strike under this share of the loudest before it is none
  loudMs: 20_000, // before it: within this
  renewMs: 3000, // as it comes, the room is taken anew this often
  quiet: 48, // frames of the quietest heard, kept to stand for a room that was never measured
});

/**
 * @typedef {Object} RunHearing
 * @property {(samples: Float32Array, endMs: number) => void} push
 *   Sound at the ear's rate, from where the last ended, and when its last sample came (ms, never early).
 * @property {() => void} reset           a new run: the strikes kept are dropped; the sound goes on
 * @property {() => number} count         strikes kept
 * @property {(asked: { measured: boolean, low: number, high: number }) => import('./source.js').NoteEvent[]} events
 *   The strikes of the run as events, in their order: for every key a strike is explained by, an `on` at the strike's
 *   time with its weight as `confidence`. `measured`: the room the hearing was given has been measured (otherwise the
 *   quietest of what was heard stands for it); `low`, `high`: the keys asked about.
 * @property {(asked: { measured: boolean }) => { ago: number, keys: { pitch: number, share: number }[] } | null} latest
 *   The newest strike, once: how many samples ago it began to sound, and the keys that explain it with their shares, the
 *   largest first. null: no strike since the last asking, or one too soft to be one.
 */

/**
 * @param {Object} given
 * @param {Float32Array} given.room   the room's level at every point of the ear's spectrum; read at every frame, changed in place by whoever measures it
 * @param {Partial<typeof RUN_HEARING>} [given.options]
 * @param {Partial<import('./note-ear.js').EarOptions>} [given.ear]
 * @returns {RunHearing}
 */
export function createRunHearing({ room, options: overrides = {}, ear: earOptions }) {
  const options = { ...RUN_HEARING, ...overrides };
  const shape = shapeOf(earOptions);
  const { bins, hop, rate, window } = shape;
  const frames = (/** @type {number} */ ms) => Math.max(1, Math.round(((ms / 1000) * rate) / hop));
  const apart = frames(options.apartMs);
  const before = frames(options.beforeMs);
  const from = frames(options.fromMs);
  const to = frames(options.toMs);
  /** A peak is judged this many frames after it: when the frames of its spectrum are in hand. */
  const behind = Math.max(apart, to);
  /** The frames kept: back to the foot of a peak judged now, and on to the end of its spectrum. */
  const kept = behind + before + 2;
  const ear = createEar(room, earOptions);
  /** What is new in the last `kept` frames, in the spectrum's units, and its energy in the room's. */
  const rises = new Float32Array(kept * bins);
  const energies = new Float64Array(kept);

  /** @type {{ sample: number, spectrum: Float32Array }[]} the strikes kept: where each begins to sound, counted in samples, and its spectrum */
  let strikes = [];
  /** The quietest frames heard: their spectra and energies. */
  const quiet = { spectra: new Float32Array(options.quiet * bins), energy: new Float64Array(options.quiet).fill(Infinity), loudest: 0 };
  /** The strikes that `latest` has looked at, and what it explains them by: made at this many samples, in a room measured or not. */
  let looked = 0;
  /** @type {{ at: number, measured: boolean, by: ReturnType<typeof explainer> } | null} */
  let now = null;
  let samplesIn = 0;
  /** When the first sample came, as the least late stamp has it. */
  let began = Infinity;

  /** @param {Float32Array} flux @param {number} frame @param {Float32Array} spectrum */
  const frameHeard = (flux, frame, spectrum) => {
    const row = (frame % kept) * bins;
    let energy = 0;
    for (let b = 0; b < bins; b += 1) {
      const rise = /** @type {number} */ (flux[b]);
      energy += rise * rise;
      rises[row + b] = rise * /** @type {number} */ (room[b]);
    }
    energies[frame % kept] = energy;

    // One frame in eight is a candidate for the quietest: its spectrum takes the place of the loudest of those kept.
    if (frame % 8 === 0) {
      let level = 0;
      for (let b = 0; b < bins; b += 1) level += /** @type {number} */ (spectrum[b]) ** 2;
      if (level < /** @type {number} */ (quiet.energy[quiet.loudest])) {
        quiet.spectra.set(spectrum, quiet.loudest * bins);
        quiet.energy[quiet.loudest] = level;
        for (let i = 0; i < options.quiet; i += 1) if (/** @type {number} */ (quiet.energy[i]) > /** @type {number} */ (quiet.energy[quiet.loudest])) quiet.loudest = i;
      }
    }

    // The frame `behind` frames back: a peak?
    const peak = frame - behind;
    if (peak < before || strikes.length >= options.most) return;
    const at = (/** @type {number} */ f) => /** @type {number} */ (energies[f % kept]);
    const top = at(peak);
    if (!(top > 0)) return;
    for (let f = peak - apart; f <= peak + apart; f += 1) if (at(f) > top || (at(f) === top && f < peak)) return;
    let least = Infinity;
    for (let f = peak - before; f < peak; f += 1) if (at(f) < least) least = at(f);
    if (top < options.riseOver * least) return;
    let foot = peak;
    while (foot > peak - before && at(foot - 1) > options.foot * top) foot -= 1;
    const mean = new Float32Array(bins);
    const first = foot + from;
    const last = Math.min(frame, foot + to - 1);
    for (let f = first; f <= last; f += 1) {
      const source = (f % kept) * bins;
      for (let b = 0; b < bins; b += 1) mean[b] = /** @type {number} */ (mean[b]) + /** @type {number} */ (rises[source + b]) / (last - first + 1);
    }
    // The foot's frame ends at this sample; the strike began to sound a little before.
    strikes.push({ sample: foot * hop + window - Math.round((options.lagMs / 1000) * rate), spectrum: mean });
  };

  /**
   * What explains a strike by the keys from `low` to `high`, in the room as it is known now.
   * `level`: that room. `tell`: of a strike's spectrum in units of it, how much each key explains, and all of them together.
   * @param {boolean} measured @param {number} low @param {number} high
   */
  function explainer(measured, low, high) {
    // The room: as it was measured; where it never was, the quietest frames heard stand for it.
    let level = room;
    if (!measured) {
      const count = quiet.energy.reduce((sum, energy) => sum + (energy < Infinity ? 1 : 0), 0);
      if (count >= 4) {
        level = new Float32Array(bins);
        for (let i = 0; i < options.quiet; i += 1) {
          if (quiet.energy[i] === Infinity) continue;
          for (let b = 0; b < bins; b += 1) level[b] = /** @type {number} */ (level[b]) + /** @type {number} */ (quiet.spectra[i * bins + b]) / count;
        }
        for (let b = 0; b < bins; b += 1) level[b] = /** @type {number} */ (level[b]) + 1e-7;
      }
    }
    const { forms, data } = typicalNotes(level, earOptions);

    // The forms of the keys asked about, and how alike any two are.
    /** @type {number[]} */
    const columns = [];
    for (let key = Math.max(LOW, low); key <= Math.min(HIGH, high); key += 1) {
      for (let j = 0; j < forms; j += 1) {
        const column = (key - LOW) * forms + j;
        let sum = 0;
        for (let b = 0; b < bins; b += 1) sum += /** @type {number} */ (data[column * bins + b]) ** 2;
        if (sum > 1e-9) columns.push(column);
      }
    }
    const n = columns.length;
    const gram = new Float64Array(n * n);
    for (let i = 0; i < n; i += 1) {
      for (let j = i; j < n; j += 1) {
        const a = /** @type {number} */ (columns[i]) * bins;
        const c = /** @type {number} */ (columns[j]) * bins;
        let sum = 0;
        for (let b = 0; b < bins; b += 1) sum += /** @type {number} */ (data[a + b]) * /** @type {number} */ (data[c + b]);
        gram[i * n + j] = sum;
        gram[j * n + i] = sum;
      }
    }
    const picked = new Float64Array(n);
    const share = new Float64Array(n);
    /** @param {Float64Array} x */
    const tell = (x) => {
      let best = 0;
      for (let j = 0; j < n; j += 1) {
        const row = /** @type {number} */ (columns[j]) * bins;
        let dot = 0;
        for (let b = 0; b < bins; b += 1) dot += /** @type {number} */ (data[row + b]) * /** @type {number} */ (x[b]);
        picked[j] = dot;
        if (dot > best) best = dot;
      }
      // The forms that pick up something of the strike explain it together, none taken away.
      /** @type {number[]} */
      const part = [];
      for (let j = 0; j < n; j += 1) if (/** @type {number} */ (picked[j]) > options.part * best) part.push(j);
      share.fill(0);
      for (let round = 0; round < options.rounds; round += 1) {
        for (const j of part) {
          let rest = /** @type {number} */ (picked[j]);
          for (const i of part) rest -= /** @type {number} */ (share[i]) * /** @type {number} */ (gram[i * n + j]);
          share[j] = Math.max(0, /** @type {number} */ (share[j]) + rest / /** @type {number} */ (gram[j * n + j]));
        }
      }
      /** @type {Map<number, number>} key → what it explains */
      const byKey = new Map();
      let all = 0;
      for (const j of part) {
        const explains = /** @type {number} */ (share[j]) * /** @type {number} */ (picked[j]);
        if (explains <= 0) continue;
        const key = Math.floor(/** @type {number} */ (columns[j]) / forms) + LOW;
        byKey.set(key, (byKey.get(key) ?? 0) + explains);
        all += explains;
      }
      return { byKey, all };
    };
    return { level, tell };
  }

  return {
    push(samples, endMs) {
      samplesIn += samples.length;
      began = Math.min(began, endMs - (samplesIn / rate) * 1000);
      ear.push(samples, frameHeard);
    },

    reset() {
      strikes = [];
      looked = 0;
    },

    count: () => strikes.length,

    latest({ measured }) {
      if (strikes.length <= looked) return null;
      looked = strikes.length;
      const { sample, spectrum } = /** @type {{ sample: number, spectrum: Float32Array }} */ (strikes.at(-1));
      if (!now || now.measured !== measured || samplesIn - now.at > (options.renewMs / 1000) * rate) {
        now = { at: samplesIn, measured, by: explainer(measured, LOW, HIGH) };
      }
      const { level, tell } = now.by;
      /** @param {Float32Array} of   a strike's spectrum @returns {number} its energy in the room */
      const energyOf = (of) => {
        let sum = 0;
        for (let b = 0; b < bins; b += 1) sum += (/** @type {number} */ (of[b]) / /** @type {number} */ (level[b])) ** 2;
        return sum;
      };
      const energy = energyOf(spectrum);
      if (!(energy > 0)) return null;
      for (let i = strikes.length - 2; i >= 0; i -= 1) {
        const earlier = /** @type {{ sample: number, spectrum: Float32Array }} */ (strikes[i]);
        if (sample - earlier.sample > (options.loudMs / 1000) * rate) break;
        if (energy < options.soft * energyOf(earlier.spectrum)) return null;
      }
      const { byKey, all } = tell(Float64Array.from(spectrum, (value, b) => value / /** @type {number} */ (level[b])));
      if (!(all > 0)) return null;
      return { ago: samplesIn - sample, keys: [...byKey].map(([pitch, explains]) => ({ pitch, share: explains / all })).sort((a, b) => b.share - a.share) };
    },

    events({ measured, low, high }) {
      if (strikes.length === 0) return [];
      const { level, tell } = explainer(measured, low, high);

      // Every strike in the room's units, and its energy there.
      const seen = strikes.map(({ sample, spectrum }) => {
        const x = new Float64Array(bins);
        let energy = 0;
        for (let b = 0; b < bins; b += 1) {
          x[b] = /** @type {number} */ (spectrum[b]) / /** @type {number} */ (level[b]);
          energy += /** @type {number} */ (x[b]) ** 2;
        }
        return { sample, x, energy };
      });
      const around = (options.aroundMs / 1000) * rate;
      const real = seen.filter((strike, index) => {
        let most = strike.energy;
        for (let i = index - 1; i >= 0 && strike.sample - /** @type {{ sample: number }} */ (seen[i]).sample <= around; i -= 1) most = Math.max(most, /** @type {{ energy: number }} */ (seen[i]).energy);
        for (let i = index + 1; i < seen.length && /** @type {{ sample: number }} */ (seen[i]).sample - strike.sample <= around; i += 1) most = Math.max(most, /** @type {{ energy: number }} */ (seen[i]).energy);
        return strike.energy > 0 && strike.energy >= options.least * most;
      });
      const usual = real.map((strike) => strike.energy).sort((a, b) => a - b)[Math.floor(real.length / 2)] ?? 0;

      /** @type {import('./source.js').NoteEvent[]} */
      const events = [];
      for (const strike of real) {
        const { byKey, all } = tell(strike.x);
        if (all <= 0) continue;
        const t = began + (strike.sample / rate) * 1000;
        const faint = strike.energy < options.faint * usual;
        for (const [pitch, explains] of [...byKey].sort((a, b) => a[0] - b[0])) {
          if (explains / all < options.weight) continue;
          events.push({ type: 'on', pitch, t, confidence: Math.round((explains / all) * 1000) / 1000, ...(faint ? { faint: true } : {}) });
        }
      }
      return events;
    },
  };
}
