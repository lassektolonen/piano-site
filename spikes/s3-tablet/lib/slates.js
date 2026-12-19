/**
 * Finding the slates of the S2 programme in one long recording.
 *
 * Every framed take of the programme begins and ends with a slate: three notes of C6 in an
 * uneven rhythm (`SLATE` in the S2 programme). A tablet that records the whole run with its own
 * microphone has no MIDI and no shared clock, but it can hear these. Three steps:
 *
 * 1. `createBandMeter`: how loud the recording is around C6, a value every millisecond or so,
 *    computed as the sound arrives, so that the page can say at once whether it hears the slates.
 * 2. `findHits` and `findTriples`: where that band rises sharply, and where three rises follow
 *    the slate's rhythm.
 * 3. `refineOnset`: the moment the sound of one note begins, to a millisecond, taken on the
 *    whole sound the way spike S2 takes the onset of a note (`measureOnsets`).
 *
 * A room makes slates of its own: 300 in a quiet quarter of an hour (the music is full of C6),
 * 700 with a child playing in it. Nothing here decides what is a slate of the programme; that
 * takes its partner at the right distance and a clock that agrees with the other takes'
 * (`align.js`).
 *
 * Pure.
 */

import { SLATE } from '../../s2-sound/lib/program.js';
import { envelope } from '../../s2-sound/lib/verify.js';

/** C6 at A = 440 Hz. A piano's stretch tuning moves it by a few hertz, and the band is wider than that. */
export const SLATE_HZ = 440 * 2 ** ((SLATE.pitch - 69) / 12);

/**
 * @typedef {Object} BandMeter
 * @property {(block: Float32Array) => void} push   more sound, any length
 * @property {() => Float32Array} values            the band's amplitude, one value per `msPerValue`; valid until the next push
 * @property {number} msPerValue                    a little under or over a millisecond: a whole number of frames
 * @property {number} windowMs                      how far back each value looks
 */

/**
 * The amplitude of the recording at one frequency, from a window of `windowMs` ending at every
 * value. The window is as long as one period of the spacing to the neighbouring keys
 * (about 62 Hz, 16 ms), so that its response has a null where B5 and C♯6 sit: a piano playing
 * the keys next to the slate's does not look like a slate.
 *
 * @param {number} sampleRate
 * @param {{ hz?: number, windowMs?: number }} [options]
 * @returns {BandMeter}
 */
export function createBandMeter(sampleRate, options = {}) {
  const { hz = SLATE_HZ, windowMs = 16 } = options;
  const hop = Math.max(1, Math.round(sampleRate / 1000));
  const msPerValue = (hop / sampleRate) * 1000;
  const width = Math.max(1, Math.round(windowMs / msPerValue));
  const turn = (2 * Math.PI * hz) / sampleRate;
  const stepCos = Math.cos(turn);
  const stepSin = Math.sin(turn);

  // One complex partial sum per hop, and the sum of the last `width` of them.
  const ringRe = new Float64Array(width);
  const ringIm = new Float64Array(width);
  let sumRe = 0;
  let sumIm = 0;
  let count = 0; // values made
  let values = new Float32Array(4096);
  // The hop being filled: its phase at the first sample comes from the cosine itself, not from
  // a product of a million rotations.
  let inHop = 0;
  let hopRe = 0;
  let hopIm = 0;
  let cos = 1;
  let sin = 0;
  let sampleIndex = 0;

  /** @param {Float32Array} block */
  const push = (block) => {
    for (let i = 0; i < block.length; i += 1) {
      if (inHop === 0) {
        const phase = turn * sampleIndex;
        cos = Math.cos(phase);
        sin = Math.sin(phase);
      }
      const x = /** @type {number} */ (block[i]);
      // x · e^(−iφ): the real part goes with cos, the imaginary with −sin
      hopRe += x * cos;
      hopIm -= x * sin;
      const nextCos = cos * stepCos - sin * stepSin;
      sin = sin * stepCos + cos * stepSin;
      cos = nextCos;
      sampleIndex += 1;
      inHop += 1;
      if (inHop === hop) {
        const slot = count % width;
        sumRe += hopRe - /** @type {number} */ (ringRe[slot]);
        sumIm += hopIm - /** @type {number} */ (ringIm[slot]);
        ringRe[slot] = hopRe;
        ringIm[slot] = hopIm;
        if (count >= values.length) {
          const bigger = new Float32Array(values.length * 2);
          bigger.set(values);
          values = bigger;
        }
        // Early on the window is not full yet; it is then the right amplitude of a sound that is
        // quiet before the start, which a recording's start always is for this purpose.
        values[count] = (2 * Math.hypot(sumRe, sumIm)) / (width * hop);
        count += 1;
        inHop = 0;
        hopRe = 0;
        hopIm = 0;
      }
    }
  };

  return { push, values: () => values.subarray(0, count), msPerValue, windowMs: width * msPerValue };
}

/**
 * @typedef {Object} Hit
 * @property {number} index    value at which the rise passed half of the way to its peak
 * @property {number} ms       the same in ms of the recording (the end of that value's window: the band meter looks back)
 * @property {number} riseDb   peak over what came before, dB
 */

/**
 * The notes struck in the band: its peaks. A peak is the highest value within 60 ms either
 * way, and counts as a hit when it stands 4 dB over the quietest value of the 100 ms before it
 * (not the loudest: the second and third note of a slate are struck while the first still
 * rings) and lies above −75 dB. The hit's time is where the rise to the peak was half done,
 * walking back from the peak, which wobbles little with whatever rings underneath.
 *
 * Quiet noise makes peaks of its own; nothing here depends on there being none, because they
 * are only candidates: it takes the rhythm of a slate and the distance to its partner to make
 * one.
 *
 * @param {Float32Array} values @param {number} msPerValue
 * @param {{ from?: number, to?: number, riseDb?: number, floorDb?: number }} [options]   `from`, `to`: the part of `values` whose peaks are wanted, by index
 * @returns {Hit[]}
 */
export function findHits(values, msPerValue, options = {}) {
  const { from = 0, to = values.length, riseDb = 4, floorDb = -75 } = options;
  const ratio = 10 ** (riseDb / 20);
  const floor = 10 ** (floorDb / 20);
  const farBack = Math.round(100 / msPerValue);
  const nearBack = Math.round(20 / msPerValue);
  const around = Math.round(60 / msPerValue);
  const half = Math.max(1, Math.round(4 / msPerValue));
  /** @type {Hit[]} */
  const hits = [];
  const end = Math.min(to, values.length - around);

  // The band's amplitude has narrow dips where two sounds cancel for a few milliseconds. A dip
  // is not quiet: the baseline is taken from the values with their dips filled. Only the part
  // searched is looked at: a page that searches every few seconds must not pay for the whole
  // recording.
  const lo = Math.max(0, from - farBack - half);
  const hi = Math.min(values.length, end + half + 1);
  const filledValues = new Float32Array(Math.max(0, hi - lo));
  for (let k = lo; k < hi; k += 1) {
    let top = 0;
    for (let j = Math.max(lo, k - half); j <= Math.min(hi - 1, k + half); j += 1) if (/** @type {number} */ (values[j]) > top) top = /** @type {number} */ (values[j]);
    filledValues[k - lo] = top;
  }
  /** @param {number} k */
  const filled = (k) => /** @type {number} */ (filledValues[k - lo]);

  for (let k = Math.max(from, around); k < end; k += 1) {
    const peak = /** @type {number} */ (values[k]);
    if (peak < floor) continue;
    let highest = true;
    for (let j = k - around; j <= k + around; j += 1) {
      const other = /** @type {number} */ (values[j]);
      if (other > peak || (other === peak && j < k)) {
        highest = false;
        break;
      }
    }
    if (!highest) continue;
    let before = Infinity;
    for (let j = Math.max(lo, k - farBack); j <= k - nearBack; j += 1) before = Math.min(before, filled(j));
    if (peak < ratio * Math.max(before, 1e-9)) continue;
    const level = before + 0.5 * (peak - before);
    let at = k;
    while (at > k - around && /** @type {number} */ (values[at - 1]) >= level) at -= 1;
    hits.push({ index: at, ms: (at + 1) * msPerValue, riseDb: 20 * Math.log10(peak / Math.max(before, 1e-9)) });
  }
  return hits;
}

/**
 * @typedef {Object} Triple   a slate: the hits in the slate's rhythm
 * @property {number} ms         where the first hit is, ms of the recording (band time)
 * @property {(Hit | null)[]} hits   one per note of the slate; the middle one may be missing, when the first still rings too loud for the second to stand out
 * @property {number} strengthDb how clearly it rises: the mean of the hits' rises, 30 dB at most each, and 8 dB less when the middle note is missing (three hits in the rhythm are far better evidence than two)
 */

/**
 * The hits that follow the slate's rhythm (0, 200 and 600 ms, give or take what the band's
 * window and a drifting clock allow). The first and last are required. Each hit belongs to at
 * most one slate.
 *
 * How far a hit may be from the rhythm: on the real piano (spike S2's two sessions, 52 slates)
 * the last note was 599 to 602 ms after the first in the band's time and the middle one 195 to
 * 209, but the band's time depends on how the room builds the note up, and in the stand-in's
 * rooms the last note is up to 11 ms off. The spread is wide, and lets hundreds of the room's
 * own sounds pass; what a slate of the programme is, is decided on the whole sound.
 *
 * @param {readonly Hit[]} hits   in time order
 * @param {{ spreadMs?: number }} [options]   how far from the rhythm a hit may be (the middle one, which stands out least and is timed latest, may be twice as far)
 * @returns {Triple[]}
 */
export function findTriples(hits, options = {}) {
  const { spreadMs = 25 } = options;
  /** @type {Triple[]} */
  const found = [];
  const [, middle = 200, last = 600] = SLATE.at;
  /** The mean of the rises, none counted for more than 30 dB: a slate is three notes that rise, not one that rises a lot. */
  const strength = (/** @type {readonly (Hit | null)[]} */ three) => {
    const rises = three.filter((hit) => hit !== null).map((hit) => Math.min(30, /** @type {Hit} */ (hit).riseDb));
    return rises.reduce((sum, rise) => sum + rise, 0) / rises.length;
  };
  /** @param {number} i @param {number} offset @param {number} spread @returns {number} the hit nearest to the place, or −1 */
  const near = (i, offset, spread) => {
    const first = /** @type {Hit} */ (hits[i]);
    let best = -1;
    for (let j = i + 1; j < hits.length; j += 1) {
      const hit = /** @type {Hit} */ (hits[j]);
      if (hit.ms - first.ms > offset + spread) break;
      const miss = Math.abs(hit.ms - first.ms - offset);
      if (miss <= spread && (best < 0 || miss < Math.abs(/** @type {Hit} */ (hits[best]).ms - first.ms - offset))) best = j;
    }
    return best;
  };
  // Every way to read hits as a slate, the clearest taken first: a faint hit shortly before a
  // real slate must not take the real slate's first note for its own last.
  /** @type {{ at: number[], triple: Triple }[]} */
  const candidates = [];
  for (let i = 0; i < hits.length; i += 1) {
    const a = near(i, last, spreadMs);
    if (a < 0) continue;
    const b = near(i, middle, 2 * spreadMs);
    const three = [hits[i], b < 0 ? null : hits[b], hits[a]].map((hit) => hit ?? null);
    candidates.push({
      at: [i, a, b].filter((j) => j >= 0),
      triple: { ms: /** @type {Hit} */ (hits[i]).ms, hits: three, strengthDb: strength(three) - (b < 0 ? 8 : 0) - (Math.abs(/** @type {Hit} */ (hits[a]).ms - /** @type {Hit} */ (hits[i]).ms - last) + (b < 0 ? 0 : Math.abs(/** @type {Hit} */ (hits[b]).ms - /** @type {Hit} */ (hits[i]).ms - middle))) / 10 },
    });
  }
  candidates.sort((x, y) => y.triple.strengthDb - x.triple.strengthDb);
  const used = new Set();
  for (const { at, triple } of candidates) {
    if (at.some((j) => used.has(j))) continue;
    for (const j of at) used.add(j);
    found.push(triple);
  }
  found.sort((x, y) => x.ms - y.ms);
  return found;
}

/**
 * The moment a note's sound begins, near where the band said it did: the first millisecond at
 * which the whole sound has covered a fifth of its rise (as spike S2's `measureOnsets` has it).
 *
 * @param {(from: number, to: number) => Float32Array} read   frames `from` to `to` of the recording, clipped to what exists
 * @param {number} sampleRate
 * @param {number} nearMs   where the band put the rise (half done); the sound began 5 to 20 ms before
 * @returns {number | null}   ms of the recording, null when no rise is found there
 */
export function refineOnset(read, sampleRate, nearMs) {
  const frame = (/** @type {number} */ ms) => Math.max(0, Math.round((ms / 1000) * sampleRate));
  const startMs = Math.max(0, nearMs - 200);
  const mono = read(frame(startMs), frame(nearMs + 80));
  if (!mono.length) return null;
  const { values, hop } = envelope(mono, sampleRate);
  const msPerValue = (hop / sampleRate) * 1000;
  const indexAt = (/** @type {number} */ ms) => Math.max(0, Math.min(values.length, Math.round((ms - startMs) / msPerValue)));
  /** @param {number} from @param {number} to */
  const peakBetween = (from, to) => {
    let peak = 0;
    for (let k = from; k < to; k += 1) if (/** @type {number} */ (values[k]) > peak) peak = /** @type {number} */ (values[k]);
    return peak;
  };
  // Where to look: the rise is within the band's window before the band said so.
  const from = indexAt(nearMs - 50);
  const to = indexAt(nearMs + 10);
  const before = peakBetween(indexAt(nearMs - 80), indexAt(nearMs - 55));
  const peak = peakBetween(from, indexAt(nearMs + 60));
  if (peak < 1.6 * before || peak < 10 ** (-70 / 20)) return null;
  const level = before + 0.2 * (peak - before);
  let k = from;
  while (k < to && /** @type {number} */ (values[k]) < level) k += 1;
  return startMs + k * msPerValue;
}

/**
 * When each note of a slate began on the whole sound, in ms of the recording; null for a note
 * whose beginning the sound does not show (`refineOnset`). These are the times a take is
 * lined up by.
 *
 * @param {(from: number, to: number) => Float32Array} read
 * @param {number} sampleRate
 * @param {Triple} triple
 * @returns {(number | null)[]}   one per note of the slate
 */
export function timeNotes(read, sampleRate, triple) {
  return triple.hits.map((hit) => (hit ? refineOnset(read, sampleRate, hit.ms) : null));
}

/**
 * The same from the band alone, for when the sound is not at hand: the first and the last
 * note where the band put them. The band is later than the sound by a time that depends on
 * the room (11 ms on the real piano in spike S2's two sessions, 10 to 46 ms in the stand-in's
 * rooms), the same for every note of a recording: good for telling which takes were heard,
 * not for timing them. The middle note rises out of the first one's ring and the band times
 * it too loosely (5 to 20 ms late on the real piano): it is left out.
 *
 * @param {Triple} triple
 * @returns {(number | null)[]}
 */
export function bandTimes(triple) {
  return triple.hits.map((hit, note) => (hit && (note === 0 || note === triple.hits.length - 1) ? hit.ms : null));
}
