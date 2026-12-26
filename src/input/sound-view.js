/**
 * What the listening shows of itself (the page *Sound spectrum*): some thirty times a second
 * the spectrum of the sound, and with it what the app holds against that spectrum: the level a
 * partial has to pass, the room as it was measured, the partials of the one key that is asked
 * for, the keys that the newest strike sounds like, and the moment at which the key asked for
 * was taken.
 *
 * The spectrum is the ear's own (`ear.js`: a Hann window of 93 ms, a sine at full scale reads
 * 0 dB), taken of the same samples as the ear's newest frame, so that the level to pass and the
 * partials found belong to the line that is drawn. Through a window 2, 4 or 8 times as long the
 * low notes stand apart; the app does not hear through it, and what it holds against its own
 * spectrum is not given with such a one.
 *
 * It measures for the eye only: nothing here is asked by the judgement (`listening.js`).
 *
 * Pure module: no DOM, no AudioContext.
 */

import { createFft, hann } from './dsp.js';
import { HIGH, LOW, placeHz } from './ear.js';

export const SOUND_VIEW = Object.freeze({
  everyMs: 33, // a new look this often
  highHz: 8000, // the spectrum is given up to here
  times: Object.freeze([1, 2, 4, 8]), // the windows, in windows of the ear
  even: 0.04, // the room's line is evened over this share of the frequency to either side
});

/**
 * @typedef {Object} TouchedKey   the one key that is asked for
 * @property {number} pitch      MIDI note number
 * @property {number} hz         where its fundamental is looked for
 * @property {{ k: number, hz: number, db: number | null, clear: boolean | null }[]} partials
 *   the partials the app looks at: number, place, and through the ear's own window the level found there and whether it stands clear
 */

/**
 * @typedef {Object} Look   one look at the listening
 * @property {number} at          where the spectrum's window ends, seconds of sound
 * @property {number} binHz       how far apart its points are
 * @property {Float32Array} db    its points from 0 Hz up, dB under full scale
 * @property {{ from: number, to: number, db: number }[] | null} counts   band by band (Hz) the level a partial has to pass; null through a longer window
 * @property {{ low: number, db: Float32Array } | null} room   the room's level from point `low` up; null through a longer window, and until the room has been measured
 * @property {TouchedKey | null} touched   null: no key is asked for, or several are
 */

/**
 * @typedef {Object} SoundView
 * @property {(times: number) => void} use   the window: so many times the ear's
 * @property {(samples: Float32Array) => void} push   the sound the ear is given, as it is given
 * @property {(asked: { frame: import('./ear.js').Frame, limits: import('./ear.js').Limits, room: Float32Array | null, roomLow: number, key: number | null }) => Look} look
 *   `frame`: the ear's newest, and `limits` those of it; `room`: magnitudes from point `roomLow` of the ear's spectrum up, null: not measured
 */

/** @param {number} magnitude @returns {number} dB */
const decibels = (magnitude) => 20 * Math.log10(magnitude + 1e-8);

/**
 * The room's level as a line: in dB, each point the mean of those about it.
 * @param {Float32Array} room   magnitudes, as the transform gives them @param {number} low   the first one's point @param {number} scale
 */
export function roomLine(room, low, scale) {
  const sums = new Float64Array(room.length + 1);
  for (let i = 0; i < room.length; i += 1) sums[i + 1] = /** @type {number} */ (sums[i]) + decibels(/** @type {number} */ (room[i]) * scale);
  return Float32Array.from(room, (_, i) => {
    const reach = Math.max(1, Math.round((low + i) * SOUND_VIEW.even));
    const from = Math.max(0, i - reach);
    const to = Math.min(room.length, i + reach + 1);
    return (/** @type {number} */ (sums[to]) - /** @type {number} */ (sums[from])) / (to - from);
  });
}

/**
 * @param {import('./ear.js').Table} table   the ear's
 * @param {number} [from]   how many samples the ear had been given before
 * @returns {SoundView}
 */
export function createSoundView(table, from = 0) {
  const { sampleRate, size: earSize, bands, options, slots } = table;
  const longest = earSize * Math.max(...SOUND_VIEW.times);
  const ring = new Float32Array(longest);
  let heard = from;
  let times = 1;
  /** @type {{ size: number, fft: ReturnType<typeof createFft>, window: Float32Array, re: Float32Array, im: Float32Array } | null} */
  let taker = null;

  /** @param {number} size */
  const takerOf = (size) => {
    if (taker?.size !== size) taker = { size, fft: createFft(size), window: hann(size), re: new Float32Array(size), im: new Float32Array(size) };
    return taker;
  };

  /** The spectrum of the window that ends at a sample. @param {number} end */
  const spectrum = (end) => {
    const size = earSize * times;
    const { fft, window, re, im } = takerOf(size);
    for (let i = 0; i < size; i += 1) {
      const sample = end - size + i;
      // Before the first sample it was given there was silence.
      re[i] = sample < from ? 0 : /** @type {number} */ (ring[sample % longest]) * /** @type {number} */ (window[i]);
      im[i] = 0;
    }
    fft.forward(re, im);
    const db = new Float32Array(Math.min(size / 2, Math.ceil((SOUND_VIEW.highHz * size) / sampleRate) + 2));
    for (let b = 0; b < db.length; b += 1) db[b] = decibels((Math.hypot(/** @type {number} */ (re[b]), /** @type {number} */ (im[b])) * 4) / size);
    return db;
  };

  return {
    use(next) {
      times = SOUND_VIEW.times.includes(next) ? next : 1;
    },

    push(samples) {
      for (let i = 0; i < samples.length; i += 1) ring[(heard + i) % longest] = /** @type {number} */ (samples[i]);
      heard += samples.length;
    },

    look({ frame, limits, room, roomLow, key }) {
      const own = times === 1;
      const earHz = sampleRate / earSize;
      const slotsOf = key === null || key < LOW || key > HIGH ? null : table.keys[key - LOW];
      return {
        at: frame.end / sampleRate,
        binHz: earHz / times,
        db: spectrum(frame.end),
        counts: own
          ? bands.flatMap(({ lo, hi }, i) => {
              const begins = (lo - 0.5) * earHz;
              const ends = Math.min(options.maxHz, (hi + 0.5) * earHz);
              return begins < ends ? [{ from: begins, to: ends, db: Math.max(limits.quiet, /** @type {number} */ (limits.floors[i]) + options.salienceDb) }] : [];
            })
          : null,
        room: own && room ? { low: roomLow, db: roomLine(room, roomLow, 4 / earSize) } : null,
        touched:
          key === null || !slotsOf
            ? null
            : {
                pitch: key,
                hz: placeHz(table, key, 1),
                partials: slotsOf.map(({ k, hz }, s) => ({
                  k,
                  hz,
                  db: own ? /** @type {number} */ (frame.level[(key - LOW) * slots + s]) : null,
                  clear: own ? (/** @type {number} */ (frame.clear[key - LOW]) & (1 << s)) !== 0 : null,
                })),
              },
      };
    },
  };
}
