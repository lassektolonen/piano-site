/**
 * What the page *Sound spectrum* works out before it draws (docs/UI.md §8, *Sound spectrum*):
 * where a frequency and a key lie across the picture, how loud a column of it is, the colours of
 * the waterfall, which keys stand in the list as heard, and what became of a key that was
 * touched.
 *
 * Pure module: no DOM.
 */

/** The lowest and the highest key of a piano, MIDI note numbers. */
export const LOWEST = 21;
export const HIGHEST = 108;

export const PICTURE = Object.freeze({
  lowHz: 25,
  highHz: 8000,
  rows: 30, // of the waterfall, a second
  settleS: 0.15, // *Smoothing*: a change of the sound has come through by two thirds after this long
});

/** @param {number} key   MIDI note number, or between two @returns {number} Hz, at concert pitch */
export const hzOfKey = (key) => 440 * 2 ** ((key - 69) / 12);

/** @param {number} key @returns {boolean} */
export const isBlack = (key) => [1, 3, 6, 8, 10].includes(((key % 12) + 12) % 12);

/**
 * @typedef {Object} Axis   the frequencies across the picture: every octave as wide as the next
 * @property {number} width
 * @property {(hz: number) => number} x
 * @property {(x: number) => number} hz
 */

/** @param {number} width @param {number} [low] @param {number} [high]   Hz @returns {Axis} */
export function logAxis(width, low = PICTURE.lowHz, high = PICTURE.highHz) {
  const span = Math.log(high / low);
  return { width, x: (hz) => (Math.log(hz / low) / span) * width, hz: (x) => low * Math.exp((x / width) * span) };
}

/** Where a key lies on the strip of keys: from half a semitone under its note to half a semitone over it. @param {Axis} axis @param {number} key */
export const keySpan = (axis, key) => ({ from: axis.x(hzOfKey(key - 0.5)), to: axis.x(hzOfKey(key + 0.5)) });

/** The key of the strip at a place across the picture; beyond an end, the last one there. @param {Axis} axis @param {number} x */
export const keyAcross = (axis, x) => Math.max(LOWEST, Math.min(HIGHEST, Math.round(69 + 12 * Math.log2(axis.hz(x) / 440))));

/**
 * For each column of the picture, the points of the spectrum that fall in it. Where a column is
 * narrower than the way from one point to the next (the low end), `at` is the place between two
 * points at its middle, to be read between them; where it holds points, `at` is −1 and the
 * loudest of `from` to `to` is what it shows.
 * @param {Axis} axis @param {number} binHz @param {number} bins
 */
export function columnsOf(axis, binHz, bins) {
  const count = Math.max(0, Math.floor(axis.width));
  const from = new Int32Array(count);
  const to = new Int32Array(count);
  const at = new Float32Array(count);
  for (let x = 0; x < count; x += 1) {
    const left = axis.hz(x) / binHz;
    const right = axis.hz(x + 1) / binHz;
    const first = Math.ceil(left);
    const last = Math.floor(right);
    if (last >= first) {
      from[x] = Math.min(first, bins - 1);
      to[x] = Math.min(last, bins - 1);
      at[x] = -1;
    } else {
      const middle = Math.max(0, Math.min((left + right) / 2, bins - 1.001));
      from[x] = Math.floor(middle);
      to[x] = Math.floor(middle) + 1;
      at[x] = middle;
    }
  }
  return { from, to, at };
}

/** How loud a column is, dB. @param {Float32Array} db @param {ReturnType<typeof columnsOf>} columns @param {number} x @returns {number} */
export function columnLevel(db, columns, x) {
  const at = /** @type {number} */ (columns.at[x]);
  const from = /** @type {number} */ (columns.from[x]);
  if (at >= 0) {
    const under = /** @type {number} */ (db[from]);
    return under + (/** @type {number} */ (db[from + 1]) - under) * (at - from);
  }
  let loudest = -Infinity;
  const to = /** @type {number} */ (columns.to[x]);
  for (let b = from; b <= to; b += 1) if (/** @type {number} */ (db[b]) > loudest) loudest = /** @type {number} */ (db[b]);
  return loudest;
}

/**
 * One spectrum after another, evened in time.
 * @returns {{ next: (db: Float32Array, at: number, on: boolean) => Float32Array }}   `at`: seconds; `on`: whether it is evened at all
 */
export function createEvening() {
  /** @type {Float32Array | null} */
  let was = null;
  let wasAt = 0;
  return {
    next(db, at, on) {
      const since = at - wasAt;
      wasAt = at;
      if (!on || !was || was.length !== db.length || since < 0 || since > 1) {
        was = db;
        return db;
      }
      const part = 1 - Math.exp(-since / PICTURE.settleS);
      const before = was;
      was = db.map((value, i) => /** @type {number} */ (before[i]) + part * (value - /** @type {number} */ (before[i])));
      return was;
    },
  };
}

/** @param {string} colour   `#rrggbb` @returns {[number, number, number]} */
export const rgb = (colour) => /** @type {[number, number, number]} */ ([1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)));

/**
 * The colours of the waterfall, from silence to loud: 256 of them, three numbers each.
 * @param {readonly string[]} stops   `#rrggbb`: silence, faint, louder, loud
 */
export function heatOf(stops) {
  const places = [0, 0.42, 0.74, 1];
  const colours = stops.map(rgb);
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i += 1) {
    const t = i / 255;
    const k = t >= 0.74 ? 2 : t >= 0.42 ? 1 : 0;
    const low = /** @type {number} */ (places[k]);
    const part = (t - low) / (/** @type {number} */ (places[k + 1]) - low);
    for (let c = 0; c < 3; c += 1) {
      const a = /** @type {number} */ (colours[k]?.[c]);
      const b = /** @type {number} */ (colours[k + 1]?.[c]);
      out[i * 3 + c] = Math.round(a + (b - a) * part);
    }
  }
  return out;
}

/** The waterfall's faintest colour begins this far over the bottom of the scale, and its loudest stands this much higher, dB. */
const HEAT = Object.freeze({ over: 8, span: 56 });
/** Which of the 256 colours a level has. @param {number} db @param {number} floor   the bottom of the scale, dB */
export const heatAt = (db, floor) => Math.max(0, Math.min(255, Math.round(((db - floor - HEAT.over) / HEAT.span) * 255)));

/** @typedef {{ at: number, keys: readonly { pitch: number, share: number }[] }} Strike   when it began to sound (seconds of sound), and the keys it sounds like, the likeliest first */

export const HEARD = Object.freeze({
  listed: 5, // keys in the list
  afterS: 1, // a strike within this of the one listed is often that key let go
  sure: 0.4, // it takes its place all the same where its first key has this share
});

/**
 * Whether a strike takes the place of the one whose keys are listed. The listening finds a strike in whatever begins to
 * sound, a key let go or a chair included; such a one sounds like no key in particular.
 * @param {Strike | null} listed @param {Strike} next
 */
export const takesPlace = (listed, next) => listed === null || next.at < listed.at || next.at - listed.at > HEARD.afterS || (next.keys[0]?.share ?? 0) >= HEARD.sure;

/**
 * @typedef {Object} Answer   what became of the key touched
 * @property {'asked' | 'taken' | 'not'} state
 * @property {number | null} after    seconds from the strike to the moment it was taken; null: not known
 * @property {number | null} like     the key that a strike which was not taken sounded like
 */

export const ANSWER = Object.freeze({
  withinS: 0.6, // a key is taken within this of its strike, or it is not
  restS: 0.5, // a strike this soon after a key was taken is not held against it: the key let go
});

/**
 * What became of the key that is asked for, from the looks at the listening (`Seen`, src/input/listening.js): a strike is
 * told some 0.2 s after it began, before or after the moment at which its key was taken.
 * @returns {{ ask: () => void, hear: (seen: { at: number, strike: Strike | null, taken: { at: number } | null }) => Answer }}
 */
export function createAnswer() {
  /** @type {Answer} */
  let answer = { state: 'asked', after: null, like: null };
  let takenAt = -Infinity;
  /** @type {Strike[]} the strikes not yet answered */
  let open = [];
  let last = -Infinity;
  const ask = () => {
    answer = { state: 'asked', after: null, like: null };
    takenAt = -Infinity;
    open = [];
  };
  const own = (/** @type {Strike} */ strike) => strike.at <= takenAt && takenAt - strike.at <= ANSWER.withinS;
  return {
    ask,
    hear({ at, strike, taken }) {
      // The listening began anew, and its count of seconds with it.
      if (at < last) ask();
      last = at;
      if (strike) open.push(strike);
      if (taken) {
        takenAt = taken.at;
        answer = { state: 'taken', after: null, like: null };
      }
      // The strike a key was taken from: the newest before that moment.
      const from = open.findLast(own);
      if (from) {
        if (answer.state === 'taken') answer = { ...answer, after: takenAt - from.at };
        open = open.filter((one) => one.at > takenAt);
      }
      open = open.filter((one) => {
        if (at - one.at <= ANSWER.withinS) return true;
        const like = one.keys[0];
        if (like && like.share >= HEARD.sure && one.at - takenAt > ANSWER.restS) answer = { state: 'not', after: null, like: like.pitch };
        return false;
      });
      return answer;
    },
  };
}

/**
 * The keys played by the cable that are marked on the strip: those held, and the last ones struck until others are.
 * @returns {{ key: (event: { type: 'on' | 'off', pitch: number, t: number }) => void, keys: () => number[], forget: () => void }}
 */
export function createPlayed() {
  /** @type {Map<number, { held: boolean, t: number }>} */
  const keys = new Map();
  /** Keys struck within this of one another are struck together, ms. */
  const TOGETHER_MS = 80;
  return {
    key({ type, pitch, t }) {
      const was = keys.get(pitch);
      if (type === 'off') {
        if (was) was.held = false;
        return;
      }
      for (const [other, one] of keys) if (!one.held && t - one.t > TOGETHER_MS) keys.delete(other);
      keys.set(pitch, { held: true, t });
    },
    keys: () => [...keys.keys()],
    forget: () => keys.clear(),
  };
}
