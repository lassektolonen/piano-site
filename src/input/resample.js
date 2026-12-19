/**
 * Sound brought from the rate a device gives to the rate the detector was measured at.
 *
 * The ear's window is a number of samples (src/input/ear.js); at 48 kHz the same window is
 * shorter in time and its bins are wider, and spike S3 saw the detector hear fewer of the
 * lowest notes there. A device that gives another rate than the one asked for is therefore
 * not listened to as it is: its sound is resampled, and the detector hears one rate
 * everywhere (docs/TECHNICAL.md §4, *The sample rate*).
 *
 * A band-limited interpolation: each sample of the output is a sum over the input around its
 * place, weighted by a windowed sinc (a Blackman window). The cut-off lies at 0.9 of the lower of the two Nyquist
 * frequencies; `ZEROS` crossings of the sinc on each side. It takes the sound in pieces of
 * any length and gives the same output however the sound is cut.
 *
 * Pure module: no DOM, no AudioContext.
 */

/** Zero crossings of the sinc on each side of an output sample. */
const ZEROS = 16;
/** Entries of the table of weights per input sample; between them the weight is taken on a line. */
const FINE = 512;
/** The cut-off, as a share of the lower Nyquist frequency. */
const CUT = 0.9;

/**
 * @typedef {Object} Resampler
 * @property {(samples: Float32Array) => Float32Array} push   sound at the rate it comes in; returns what can be said of it at the rate wanted (may be empty)
 * @property {() => number} lagMs       how far the output's end is behind the input's end, in ms
 * @property {number} from
 * @property {number} to
 */

/**
 * @param {number} from   Hz, the rate the sound comes in
 * @param {number} to     Hz, the rate wanted
 * @returns {Resampler}
 */
export function createResampler(from, to) {
  if (!(from > 0) || !(to > 0)) throw new RangeError(`resample: rates must be positive, got ${from} and ${to}`);
  if (from === to) return { from, to, push: (samples) => samples, lagMs: () => 0 };

  /** Input samples per output sample. */
  const step = from / to;
  /** The cut-off as a share of the input's rate, in cycles per input sample times two. */
  const cut = CUT * Math.min(1, to / from);
  /** Input samples on each side that an output sample is made of. */
  const half = Math.ceil(ZEROS / cut);

  /** The input still needed: its first sample is number `kept` of the whole input. */
  let tail = new Float32Array(0);
  let kept = 0;
  /** Samples of input taken so far, and of output given. */
  let taken = 0;
  let given = 0;

  /** The weight of the input sample `x` samples away from the output's place. */
  const weight = (/** @type {number} */ x) => {
    const reach = x / half;
    if (reach <= -1 || reach >= 1) return 0;
    const window = 0.42 + 0.5 * Math.cos(Math.PI * reach) + 0.08 * Math.cos(2 * Math.PI * reach);
    const angle = Math.PI * cut * x;
    return cut * window * (Math.abs(angle) < 1e-9 ? 1 : Math.sin(angle) / angle);
  };

  // The weights, FINE to an input sample, from `half` before the output's place to `half` after.
  const table = Float64Array.from({ length: 2 * half * FINE + 2 }, (_, k) => weight(k / FINE - half));

  return {
    from,
    to,
    lagMs: () => ((taken - given * step) / from) * 1000,
    push(samples) {
      const input = new Float32Array(tail.length + samples.length);
      input.set(tail);
      input.set(samples, tail.length);
      taken += samples.length;

      // Output sample n lies at input place n * step and needs the input up to floor(place) + half.
      const out = [];
      for (;;) {
        const place = given * step;
        const centre = Math.floor(place);
        if (centre + half >= taken) break;
        let sum = 0;
        for (let i = Math.max(kept, centre - half + 1); i <= centre + half; i++) {
          // The weight is read off the table, on a line between its two nearest entries.
          const at = (i - place + half) * FINE;
          const below = Math.floor(at);
          const low = /** @type {number} */ (table[below]);
          sum += /** @type {number} */ (input[i - kept]) * (low + (at - below) * (/** @type {number} */ (table[below + 1]) - low));
        }
        out.push(sum);
        given += 1;
      }

      // What the next output sample still reaches back to is kept.
      const needed = Math.max(kept, Math.floor(given * step) - half + 1);
      tail = input.slice(Math.min(input.length, needed - kept));
      kept = Math.max(kept, Math.min(taken, needed));
      return Float32Array.from(out);
    },
  };
}
