/**
 * From sample numbers to the page's clock.
 *
 * MIDI messages carry a time on the `performance.now()` base. Audio arrives as numbered
 * frames with no time attached. The page stamps every block of audio with the time it got
 * it; a stamp can be late (the main thread was busy) but never early, so the line under the
 * stamps is "the moment a frame can first be had by a page", which is the latency an app
 * lives with. That line is fitted here.
 *
 * The line has one slope, the drift between the audio clock and the page's clock, and it may
 * have steps: when the sound system loses time (a buffer that came too late is not made up
 * for), every later frame arrives that much later against its number. A step is found, the
 * line is broken there, and the step is reported, because the sound around it is suspect.
 *
 * Pure.
 */

/**
 * @typedef {Object} ClockStep
 * @property {number} frame   the first frame after the step
 * @property {number} ms      how much later (+) or earlier (−) frames arrive from here on
 */

/**
 * @typedef {Object} Clock
 * @property {number} offsetMs     when frame 0 of the take was available, ms on the page's clock
 * @property {number} driftPpm     how much faster (+) or slower the page's clock runs than the audio clock; 0 when the take is too short to tell
 * @property {ClockStep[]} steps   where the audio clock jumped against the page's
 * @property {(frame: number) => number} at        frame number to ms
 * @property {(ms: number) => number} frameAt      ms to frame number (not rounded)
 * @property {{ median: number, p99: number, max: number }} lateMs   how late the stamps were against the line
 * @property {number} stamps
 */

/** @param {readonly number[]} sorted @param {number} q */
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;

/** @param {readonly number[]} values @param {number} from @param {number} to   `to` not included */
function minBetween(values, from, to) {
  let least = Infinity;
  for (let i = Math.max(0, from); i < Math.min(values.length, to); i += 1) {
    if (/** @type {number} */ (values[i]) < least) least = /** @type {number} */ (values[i]);
  }
  return least;
}

/**
 * @param {readonly (readonly [number, number])[]} stamps   `[frames, ms]`: at `ms` the page held the take's first `frames` frames
 * @param {number} sampleRate
 * @param {{ windowSeconds?: number, stepMs?: number }} [options]
 *   `windowSeconds`: the line is drawn under the earliest stamp of each stretch of this length.
 *   `stepMs`: a jump of more than this between one second and a half and the next is a step
 * @returns {Clock}
 */
export function fitClock(stamps, sampleRate, options = {}) {
  const { windowSeconds = 5, stepMs = 4 } = options;
  const count = stamps.length;
  if (!count) throw new Error('No audio blocks were stamped');
  const msPerFrame = 1000 / sampleRate;
  /** How far each stamp is behind an ideal clock that started at 0. */
  const behind = stamps.map(([frames, ms]) => ms - frames * msPerFrame);
  const framesOf = (/** @type {number} */ i) => /** @type {readonly [number, number]} */ (stamps[i])[0];

  // ── Steps ────────────────────────────────────────────────────────────────────────────────
  // The earliest stamp of a stretch is its least delayed one. Where the earliest of the next
  // second and a half differs from the earliest of the one before, the clock has jumped.
  const perSecond = count / Math.max(1e-9, framesOf(count - 1) / sampleRate);
  const span = Math.max(8, Math.round(1.5 * perSecond));
  /** @type {number[]} index of the first stamp of each piece */
  const starts = [0];
  let i = span;
  while (i + span <= count) {
    const before = minBetween(behind, i - span, i);
    const after = minBetween(behind, i, i + span);
    if (after - before > stepMs) {
      starts.push(i); // later from the first stamp none of whose followers is early again
      i += span;
    } else if (before - after > stepMs) {
      let first = i;
      while (/** @type {number} */ (behind[first]) > before - stepMs / 2) first += 1;
      starts.push(first); // earlier from the first stamp that is early
      i = first + span;
    } else {
      i += 1;
    }
  }

  // ── One slope, pooled over the pieces ────────────────────────────────────────────────────
  const windowFrames = windowSeconds * sampleRate;
  /** @param {readonly number[]} from   index of the first stamp of each piece */
  const fit = (from) => {
    let sxx = 0;
    let sxy = 0;
    let points = 0;
    from.forEach((first, p) => {
      /** @type {Map<number, { frames: number, behind: number }>} the earliest stamp of each window */
      const earliest = new Map();
      for (let k = first; k < (from[p + 1] ?? count); k += 1) {
        const key = Math.floor((framesOf(k) - framesOf(first)) / windowFrames);
        const value = /** @type {number} */ (behind[k]);
        const best = earliest.get(key);
        if (!best || value < best.behind) earliest.set(key, { frames: framesOf(k), behind: value });
      }
      const list = [...earliest.values()];
      if (list.length < 2) return;
      const meanX = list.reduce((sum, point) => sum + point.frames, 0) / list.length;
      const meanY = list.reduce((sum, point) => sum + point.behind, 0) / list.length;
      for (const point of list) {
        sxx += (point.frames - meanX) ** 2;
        sxy += (point.frames - meanX) * (point.behind - meanY);
      }
      points += list.length;
    });
    // Under half a minute of points the slope would be read from the stamps' own jitter.
    const slope = points - from.length >= 5 && sxx > 0 ? sxy / sxx : 0; // ms per frame, on top of the nominal rate
    // Each piece's line lies under every stamp of the piece.
    const offsets = from.map((first, p) => {
      let offset = Infinity;
      for (let k = first; k < (from[p + 1] ?? count); k += 1) offset = Math.min(offset, /** @type {number} */ (behind[k]) - slope * framesOf(k));
      return offset;
    });
    return { slope, offsets };
  };

  // A stretch of late stamps (a page that hung for two seconds) looks like a step forward and
  // a step back. Pieces whose lines end up closer than a step are one piece after all.
  let fitted = fit(starts);
  for (;;) {
    const same = fitted.offsets.findIndex((offset, p) => p > 0 && Math.abs(offset - /** @type {number} */ (fitted.offsets[p - 1])) <= stepMs);
    if (same < 0) break;
    starts.splice(same, 1);
    fitted = fit(starts);
  }
  const { slope } = fitted;
  const perFrame = msPerFrame + slope;
  // A piece owns the frames after the last block of the piece before it.
  const lines = starts.map((first, p) => ({ firstFrame: first === 0 ? -Infinity : framesOf(first - 1), offset: /** @type {number} */ (fitted.offsets[p]) }));
  const lineOf = (/** @type {number} */ frame) => {
    let line = /** @type {{ firstFrame: number, offset: number }} */ (lines[0]);
    for (const candidate of lines) if (frame > candidate.firstFrame) line = candidate;
    return line;
  };
  const at = (/** @type {number} */ frame) => lineOf(frame).offset + frame * perFrame;
  const frameAt = (/** @type {number} */ ms) => {
    // The last piece that has begun by then; inside a step forward, the piece before it.
    let line = /** @type {{ firstFrame: number, offset: number }} */ (lines[0]);
    for (const candidate of lines) if (ms > candidate.offset + candidate.firstFrame * perFrame) line = candidate;
    return (ms - line.offset) / perFrame;
  };

  const late = stamps.map(([frames, ms]) => ms - at(frames)).sort((a, b) => a - b);
  return {
    offsetMs: /** @type {{ offset: number }} */ (lines[0]).offset,
    driftPpm: (slope / msPerFrame) * 1e6,
    steps: lines.slice(1).map((line, p) => ({ frame: line.firstFrame, ms: line.offset - /** @type {{ offset: number }} */ (lines[p]).offset })),
    at,
    frameAt,
    lateMs: { median: quantile(late, 0.5), p99: quantile(late, 0.99), max: /** @type {number} */ (late[late.length - 1]) },
    stamps: count,
  };
}
