/**
 * What the spectrum page reads from a spectrum: the piano's keys and their names, a
 * logarithmic frequency axis, the peaks with their frequencies found between the lines, and
 * which of them lie on the partials of a key.
 *
 * Pure module: no DOM, no AudioContext. A spectrum here is what an AnalyserNode gives: one level
 * in dB for each line from 0 Hz up to half the sample rate, `binHz` apart.
 */

export const LOWEST = 21; // A0
export const HIGHEST = 108; // C8

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** @param {number} key a MIDI key number @param {number} [a4] @returns {number} its frequency in equal temperament */
export const hzOfKey = (key, a4 = 440) => a4 * 2 ** ((key - 69) / 12);

/** @param {number} hz @param {number} [a4] @returns {number} the key number as a fraction: 69.1 is A4 10 cents high */
export const keyOfHz = (hz, a4 = 440) => 69 + 12 * Math.log2(hz / a4);

/** @param {number} key @returns {string} its name with the octave counted from C, middle C being C4 */
export const keyName = (key) => `${NAMES[((key % 12) + 12) % 12]}${Math.floor(key / 12) - 1}`;

/** @param {number} key @returns {boolean} */
export const isBlack = (key) => [1, 3, 6, 8, 10].includes(((key % 12) + 12) % 12);

/**
 * The key nearest to a frequency and how far it lies from it.
 * @param {number} hz @param {number} [a4]
 * @returns {{ key: number, cents: number, name: string }} cents from −50 to +50
 */
export function nearestKey(hz, a4 = 440) {
  const exact = keyOfHz(hz, a4);
  const key = Math.round(exact);
  return { key, cents: Math.round((exact - key) * 100), name: keyName(key) };
}

/**
 * A logarithmic frequency axis over a width.
 * @param {number} low @param {number} high in Hz
 * @param {number} width in pixels
 */
export function logAxis(low, high, width) {
  const span = Math.log(high / low);
  return {
    low,
    high,
    width,
    /** @param {number} hz */
    x: (hz) => (Math.log(hz / low) / span) * width,
    /** @param {number} x */
    hz: (x) => low * Math.exp((x / width) * span),
  };
}

/**
 * For each column of pixels, the lines of the spectrum that fall in it: where a column is
 * narrower than a line (the low end), the fractional line at its middle, to be read between two
 * lines; where it is wider (the high end), the first and last whole line, to be read as the
 * loudest of them.
 * @param {ReturnType<typeof logAxis>} axis
 * @param {number} binHz
 * @param {number} bins the number of lines
 * @returns {{ from: Int32Array, to: Int32Array, at: Float32Array }} `at` is −1 where the column spans lines
 */
export function columns(axis, binHz, bins) {
  const from = new Int32Array(axis.width);
  const to = new Int32Array(axis.width);
  const at = new Float32Array(axis.width);
  for (let x = 0; x < axis.width; x += 1) {
    const left = axis.hz(x) / binHz;
    const right = axis.hz(x + 1) / binHz;
    const first = Math.ceil(left);
    const last = Math.floor(right);
    if (last >= first) {
      from[x] = Math.min(first, bins - 1);
      to[x] = Math.min(last, bins - 1);
      at[x] = -1;
    } else {
      const middle = Math.min((left + right) / 2, bins - 1.001);
      from[x] = Math.floor(middle);
      to[x] = from[x] + 1;
      at[x] = middle;
    }
  }
  return { from, to, at };
}

/**
 * The level of a column: the loudest line in it, or the level between two lines.
 * @param {Float32Array} db @param {ReturnType<typeof columns>} map @param {number} x @param {number} floor
 */
export function columnLevel(db, map, x, floor) {
  const at = /** @type {number} */ (map.at[x]);
  const from = /** @type {number} */ (map.from[x]);
  if (at >= 0) {
    const a = Math.max(floor, /** @type {number} */ (db[from]));
    const b = Math.max(floor, /** @type {number} */ (db[from + 1]));
    return a + (b - a) * (at - from);
  }
  let loudest = floor;
  const to = /** @type {number} */ (map.to[x]);
  for (let i = from; i <= to; i += 1) if (/** @type {number} */ (db[i]) > loudest) loudest = /** @type {number} */ (db[i]);
  return loudest;
}

/**
 * @typedef {object} Peak
 * @property {number} hz   between the lines, from the parabola through the line and its neighbours
 * @property {number} db   the parabola's top
 * @property {number} rise how far it stands above what lies round it (dB)
 */

/**
 * The peaks of a spectrum, loudest first: lines louder than both neighbours that stand out of
 * what lies round them, a semitone either side (at least 12 lines), the window's own skirt of 4
 * lines left out. In white noise, one spectrum at a time without smoothing, about one line in
 * 3 000 stands 12 dB out of the mean of the levels round it, and one in 90 000 stands 15 dB. Two
 * peaks within a quarter tone are one, the louder.
 * @param {Float32Array} db
 * @param {number} binHz
 * @param {{ low?: number, high?: number, count?: number, rise?: number, range?: number, floor?: number }} [options]
 *   `low`, `high`: where to look (Hz); `count`: at most so many; `rise`: dB a peak must stand
 *   out; `range`: dB under the loudest peak that still counts; `floor`: dB under which nothing counts
 * @returns {Peak[]}
 */
export function findPeaks(db, binHz, options = {}) {
  const { low = 25, high = 12_000, count = 12, rise = 15, range = 60, floor = -110 } = options;
  const bins = db.length;
  const level = (/** @type {number} */ i) => {
    const v = /** @type {number} */ (db[i]);
    return Number.isFinite(v) ? Math.max(v, -200) : -200;
  };
  // Sums of the levels up to each line, for the mean round a peak.
  const sums = new Float64Array(bins + 1);
  for (let i = 0; i < bins; i += 1) sums[i + 1] = /** @type {number} */ (sums[i]) + level(i);
  const mean = (/** @type {number} */ from, /** @type {number} */ to) => (to > from ? (/** @type {number} */ (sums[to]) - /** @type {number} */ (sums[from])) / (to - from) : NaN);
  const SKIRT = 4;
  const first = Math.max(2, Math.ceil(low / binHz));
  const last = Math.min(bins - 3, Math.floor(high / binHz));
  /** @type {Peak[]} */
  const found = [];
  for (let i = first; i <= last; i += 1) {
    const b = level(i);
    if (b < floor || !(b > level(i - 1) && b >= level(i + 1))) continue;
    const reach = Math.max(12, Math.round(i * (2 ** (1 / 12) - 1)));
    const left = mean(Math.max(0, i - reach), Math.max(0, i - SKIRT));
    const right = mean(Math.min(bins, i + SKIRT + 1), Math.min(bins, i + reach + 1));
    const round = Number.isNaN(left) ? right : Number.isNaN(right) ? left : (left + right) / 2;
    const stands = b - round;
    if (!(stands >= rise)) continue;
    const a = level(i - 1);
    const c = level(i + 1);
    const bend = a - 2 * b + c;
    const shift = bend < 0 ? (0.5 * (a - c)) / bend : 0;
    found.push({ hz: (i + shift) * binHz, db: b - 0.25 * (a - c) * shift, rise: stands });
  }
  found.sort((p, q) => q.db - p.db);
  const top = found[0]?.db ?? 0;
  /** @type {Peak[]} */
  const kept = [];
  for (const peak of found) {
    if (peak.db < top - range) break;
    if (kept.some((other) => Math.abs(Math.log2(other.hz / peak.hz)) < 1 / 24)) continue;
    kept.push(peak);
    if (kept.length >= count) break;
  }
  return kept;
}

/**
 * The partials of a key among the peaks: for each whole multiple of the key's fundamental, the
 * peak nearest to it within `reach` cents, and how far it lies from the multiple. The
 * fundamental is the peak nearest the key, where one lies within half a semitone; otherwise the
 * key's frequency in equal temperament.
 * @param {Peak[]} peaks
 * @param {number} key
 * @param {{ a4?: number, count?: number, reach?: number, high?: number }} [options]
 * @returns {{ fundamental: number, measured: boolean, partials: { n: number, hz: number, peak: Peak | null, cents: number | null }[] }}
 */
export function partialsOf(peaks, key, options = {}) {
  const { a4 = 440, count = 16, reach = 60, high = 12_000 } = options;
  const nominal = hzOfKey(key, a4);
  const nearest = (/** @type {number} */ hz, /** @type {number} */ cents) => {
    /** @type {Peak | null} */
    let best = null;
    let off = cents;
    for (const peak of peaks) {
      const d = Math.abs(1200 * Math.log2(peak.hz / hz));
      if (d <= off) {
        off = d;
        best = peak;
      }
    }
    return best;
  };
  const own = nearest(nominal, 50);
  const fundamental = own ? own.hz : nominal;
  const partials = [];
  for (let n = 1; n <= count && n * fundamental <= high; n += 1) {
    const hz = n * fundamental;
    const peak = n === 1 ? own : nearest(hz, reach);
    partials.push({ n, hz, peak, cents: peak ? Math.round(1200 * Math.log2(peak.hz / hz)) : null });
  }
  return { fundamental, measured: own !== null, partials };
}

/**
 * The level of a stretch of sound, as the meter shows it.
 * @param {Float32Array} samples
 * @returns {{ rms: number, peak: number }} in dB of full scale
 */
export function levelOf(samples) {
  let sum = 0;
  let peak = 0;
  for (const s of samples) {
    sum += s * s;
    const m = Math.abs(s);
    if (m > peak) peak = m;
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return { rms: 20 * Math.log10(Math.max(rms, 1e-10)), peak: 20 * Math.log10(Math.max(peak, 1e-10)) };
}
