/**
 * Putting a long recording against the programme: which slates belong to which take, and
 * the clock of each take that follows from them.
 *
 * The tablet hears the piano but is not connected to it, so there is no MIDI and no common
 * clock. What the recording has is the slates (`slates.js`): two for every framed take, at
 * times that the programme fixes (1000 ms into the take, and `bodyMs + 2300` ms after that).
 * The distance between two slates tells which take they frame, and the six notes of both put
 * together give the line from the recording's time to the take's: where it starts and how fast
 * the tablet's clock runs against the one that timed the notes.
 *
 * Pure.
 */

/**
 * The delay from a MIDI note-on to the sound reaching a microphone in the room that the
 * programme takes are scored with, in ms. Spike S2 measured it at the laptop's microphone of
 * the same piano: 79 ms median (61 ms by the cable). The slates fix when the keys went down
 * **on the sound's side**; this puts the MIDI side of the clock back, so that delays and the
 * windows of the questions mean what they meant in S2. A wrong value shifts all delays by its
 * error and nothing else.
 */
export const SOUND_DELAY_MS = 80;

/**
 * @typedef {import('../../s2-sound/lib/program.js').Take} Take
 * @typedef {import('./slates.js').Triple} Triple
 */

/**
 * @typedef {Object} Framed   a take that has slates
 * @property {Take} take
 * @property {number[]} slateMs   the take's slate notes, ms from the take's start: three at the start, three at the end
 * @property {number} spanMs      from the first slate note to the fourth
 */

/**
 * @param {readonly Take[]} program
 * @returns {Framed[]}
 */
export function framedTakes(program) {
  return program
    .filter((take) => take.kind !== 'quiet')
    .map((take) => {
      const slateMs = take.notes.filter((note) => note.slate).map((note) => note.t);
      return { take, slateMs, spanMs: /** @type {number} */ (slateMs[3]) - /** @type {number} */ (slateMs[0]) };
    });
}

/**
 * @typedef {Object} Match
 * @property {Take} take
 * @property {Triple} start
 * @property {Triple} end
 * @property {number} missMs   how far the distance between the slates is from the take's
 * @property {Line} line       the take's clock, from the notes of both slates
 */

/**
 * What two slates must agree on to frame a take: their notes lie on one line to within
 * `rmsMs`, and the line's slope is a clock's (`driftPpm`: a tablet's is within 100 ppm; the
 * stand-in recordings of the rehearsal run up to 800 off). On the real piano the slates of a
 * take agreed to 0.3 to 3.3 ms.
 */
export const AGREE = Object.freeze({ rmsMs: 4, driftPpm: 1000 });

/**
 * How far a take's drift may be from the run's and still be the same clock's, in ppm: a
 * clock does not change its rate within a quarter of an hour, so what differs is how finely a
 * take can read it, and that is a few milliseconds over its length. A take of two minutes
 * reads the drift to 60 ppm, one of four seconds to 1 000.
 * @param {number} spanMs
 */
const slackPpm = (spanMs) => 30 + (4 / spanMs) * 1e6;

/**
 * Pairs slates into takes.
 *
 * A room makes slates of its own, hundreds in a quarter of an hour (a page of music has many
 * C6 notes; a child in the room makes more), and among hundreds some pair is always the right
 * distance apart for any take. So a pair has to earn it, three times over:
 *
 * 1. **The notes of both slates lie on one line** (`AGREE`): the six notes as they were heard
 *    against the six as they were played. That holds the rhythm inside each slate to a few
 *    milliseconds, and the distance between the two to what a clock can drift.
 * 2. **The clock is the same for every take.** One device recorded the run, so every true
 *    take shows the same drift, as finely as its length lets it be read; pairs made by chance
 *    show any. The drift that most takes agree on is taken for the run's, and pairs that do
 *    not show it are dropped.
 * 3. **The takes are in the programme's order.** Of all the ways to pair what is left in that
 *    order, the one with the clearest slates wins. A take recorded again out of turn is looked
 *    for afterwards among the slates left over.
 *
 * @param {readonly Triple[]} triples
 * @param {readonly Take[]} program
 * @param {Object} [options]
 * @param {(triple: Triple) => (number | null)[]} [options.times]   when each note of a slate began, ms of the recording (`timeNotes`, `bandTimes` of `slates.js`). Left out, a slate's notes are taken to be where its rhythm puts them
 * @param {number} [options.rmsMs]
 * @param {number} [options.driftPpm]
 * @returns {{ matches: Match[], loose: Triple[], driftPpm: number | null }}   `loose`: slates that framed nothing known; `driftPpm`: the run's, null when no take was found
 */
export function matchSlates(triples, program, options = {}) {
  const { rmsMs = AGREE.rmsMs, driftPpm = AGREE.driftPpm } = options;
  const framed = framedTakes(program);
  const sorted = [...triples].sort((a, b) => a.ms - b.ms);
  const rhythm = /** @type {Framed} */ (framed[0]).slateMs.slice(0, 3).map((t) => t - /** @type {number} */ (/** @type {Framed} */ (framed[0]).slateMs[0]));
  /** @type {Map<Triple, (number | null)[]>} */
  const timed = new Map();
  /** @param {Triple} triple */
  const timesOf = (triple) => {
    let times = timed.get(triple);
    if (!times) {
      times = options.times ? options.times(triple) : rhythm.map((offset) => triple.ms + offset);
      timed.set(triple, times);
    }
    return times;
  };

  /**
   * @typedef {Object} Candidate
   * @property {number} take   index into `framed`
   * @property {Triple} start
   * @property {Triple} end
   * @property {number} missMs
   * @property {Line} line
   * @property {number} driftPpm
   * @property {number} slackPpm
   * @property {number} score
   */
  /** @type {Candidate[][]} */
  let candidates = framed.map(({ spanMs, slateMs }, take) => {
    /** @type {Candidate[]} */
    const list = [];
    const toleranceMs = 15 + spanMs * driftPpm * 1e-6;
    for (let i = 0; i < sorted.length; i += 1) {
      const start = /** @type {Triple} */ (sorted[i]);
      for (let j = i + 1; j < sorted.length; j += 1) {
        const end = /** @type {Triple} */ (sorted[j]);
        if (end.ms - start.ms > spanMs + toleranceMs) break;
        const missMs = Math.abs(end.ms - start.ms - spanMs);
        if (missMs > toleranceMs) continue;
        const heard = [...timesOf(start), ...timesOf(end)];
        if (heard.slice(0, 3).every((time) => time === null) || heard.slice(3).every((time) => time === null)) continue;
        const line = fitLine(slateMs.map((t, n) => [t, heard[n] ?? null]));
        if (!line || line.rmsMs > rmsMs) continue;
        const drift = (line.slope - 1) * 1e6;
        if (Math.abs(drift) > driftPpm) continue;
        list.push({ take, start, end, missMs, line, driftPpm: drift, slackPpm: slackPpm(spanMs), score: start.strengthDb + end.strengthDb - 2 * line.rmsMs });
      }
    }
    return list;
  });

  // The run's drift: the one that the most takes show, each judged as finely as it can read it.
  const all = candidates.flat();
  /** @param {number} drift @returns {Map<number, Candidate>} the clearest pair of each take that shows this drift */
  const showing = (drift) => {
    /** @type {Map<number, Candidate>} */
    const perTake = new Map();
    for (const candidate of all) {
      if (Math.abs(candidate.driftPpm - drift) > candidate.slackPpm) continue;
      const other = perTake.get(candidate.take);
      if (!other || candidate.score > other.score) perTake.set(candidate.take, candidate);
    }
    return perTake;
  };
  /** @type {{ takes: number, score: number, drift: number } | null} */
  let run = null;
  for (const centre of all) {
    const perTake = showing(centre.driftPpm);
    const score = [...perTake.values()].reduce((sum, candidate) => sum + candidate.score, 0);
    if (!run || perTake.size > run.takes || (perTake.size === run.takes && score > run.score)) {
      // Longer takes read the drift more finely: theirs counts for more.
      let weights = 0;
      let weighted = 0;
      for (const candidate of perTake.values()) {
        const weight = 1 / candidate.slackPpm ** 2;
        weights += weight;
        weighted += weight * candidate.driftPpm;
      }
      run = { takes: perTake.size, score, drift: weighted / weights };
    }
  }
  if (run) {
    const { drift } = run;
    candidates = candidates.map((list) => list.filter((candidate) => Math.abs(candidate.driftPpm - drift) <= candidate.slackPpm));
  }

  // The best chain of candidates, takes in programme order, each starting after the one before ended.
  /** @type {{ total: number, at: Candidate | null }} */
  let top = { total: 0, at: null };
  /** @type {Map<Candidate, Candidate | null>} */
  const before = new Map();
  /** @type {Map<Candidate, number>} */
  const total = new Map();
  candidates.forEach((list, j) => {
    for (const candidate of list) {
      let bestTotal = 0;
      /** @type {Candidate | null} */
      let from = null;
      for (let i = 0; i < j; i += 1) {
        for (const earlier of /** @type {Candidate[]} */ (candidates[i])) {
          const reached = /** @type {number} */ (total.get(earlier));
          if (earlier.end.ms < candidate.start.ms && reached > bestTotal) {
            bestTotal = reached;
            from = earlier;
          }
        }
      }
      total.set(candidate, candidate.score + bestTotal);
      before.set(candidate, from);
      if (candidate.score + bestTotal > top.total) top = { total: candidate.score + bestTotal, at: candidate };
    }
  });
  /** @type {Candidate[]} */
  const chosen = [];
  for (let at = top.at; at; at = before.get(at) ?? null) chosen.unshift(at);

  /** @type {Set<Triple>} */
  const used = new Set(chosen.flatMap((candidate) => [candidate.start, candidate.end]));
  const taken = new Set(chosen.map((candidate) => candidate.take));
  // Takes recorded again out of turn: the clearest pair of slates that is left.
  for (let j = 0; j < framed.length; j += 1) {
    if (taken.has(j)) continue;
    const left = /** @type {Candidate[]} */ (candidates[j]).filter((candidate) => !used.has(candidate.start) && !used.has(candidate.end) && candidate.score >= 30);
    left.sort((a, b) => b.score - a.score);
    const pick = left[0];
    if (!pick) continue;
    chosen.push(pick);
    used.add(pick.start);
    used.add(pick.end);
    taken.add(j);
  }

  chosen.sort((a, b) => a.take - b.take);
  return {
    matches: chosen.map(({ take, start, end, missMs, line }) => ({ take: /** @type {Framed} */ (framed[take]).take, start, end, missMs, line })),
    loose: sorted.filter((triple) => !used.has(triple)),
    driftPpm: chosen.length && run ? run.drift : null,
  };
}

/**
 * @typedef {Object} Line   the recording's time as a line of the take's: `recordingMs = offsetMs + slope · takeMs`
 * @property {number} offsetMs
 * @property {number} slope      1 + the clocks' drift
 * @property {number} rmsMs      what the points that were kept are off the line by, rms
 * @property {number} points     kept of six
 * @property {number} worstMs    the largest miss of a kept point
 */

/**
 * The least-squares line through the slate notes, as they were played (take time) and as they
 * were heard (recording time). A note whose onset is off by more than `rejectMs` from the line
 * (a cough over a slate, a hit found at the wrong place) is left out and the line drawn again,
 * as long as four points remain.
 *
 * @param {readonly (readonly [number, number | null])[]} pairs   `[takeMs, recordingMs or null]`
 * @param {{ rejectMs?: number }} [options]
 * @returns {Line | null}   null when fewer than four notes were found
 */
export function fitLine(pairs, options = {}) {
  const { rejectMs = 6 } = options;
  /** @type {[number, number][]} */
  let points = [];
  for (const [take, heard] of pairs) if (heard !== null) points.push([take, heard]);
  /** @param {[number, number][]} list */
  const fit = (list) => {
    const n = list.length;
    const meanX = list.reduce((sum, [x]) => sum + x, 0) / n;
    const meanY = list.reduce((sum, [, y]) => sum + y, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (const [x, y] of list) {
      sxx += (x - meanX) ** 2;
      sxy += (x - meanX) * (y - meanY);
    }
    const slope = sxx > 0 ? sxy / sxx : 1;
    const offsetMs = meanY - slope * meanX;
    const misses = list.map(([x, y]) => y - (offsetMs + slope * x));
    return { offsetMs, slope, misses };
  };
  while (points.length >= 4) {
    const { offsetMs, slope, misses } = fit(points);
    let worst = 0;
    misses.forEach((miss, i) => {
      if (Math.abs(miss) > Math.abs(/** @type {number} */ (misses[worst]))) worst = i;
    });
    if (Math.abs(/** @type {number} */ (misses[worst])) > rejectMs && points.length > 4) {
      points = points.filter((_, i) => i !== worst);
      continue;
    }
    return {
      offsetMs,
      slope,
      rmsMs: Math.sqrt(misses.reduce((sum, miss) => sum + miss * miss, 0) / misses.length),
      points: points.length,
      worstMs: Math.max(...misses.map(Math.abs)),
    };
  }
  return null;
}

/**
 * @typedef {Object} TakeClock   the same shape as spike S2's clock where the scoring uses it: `at` and `frameAt`
 * @property {(frame: number) => number} at       a frame of the recording to the take's ms, as the MIDI time of a key whose sound begins there
 * @property {(ms: number) => number} frameAt     the other way
 * @property {number} offsetMs
 * @property {number} driftPpm
 * @property {import('../../s2-sound/lib/clock.js').ClockStep[]} steps
 * @property {{ median: number, p99: number, max: number }} lateMs
 * @property {number} stamps
 */

/**
 * @param {Line} line @param {number} sampleRate
 * @param {{ delayMs?: number, firstFrame?: number }} [options]   `firstFrame`: frames before it are cut off, so that frame 0 is this one
 * @returns {TakeClock}
 */
export function clockOf(line, sampleRate, options = {}) {
  const { delayMs = SOUND_DELAY_MS, firstFrame = 0 } = options;
  const perFrame = 1000 / sampleRate;
  return {
    at: (frame) => ((frame + firstFrame) * perFrame - line.offsetMs) / line.slope + delayMs,
    frameAt: (ms) => (line.offsetMs + line.slope * (ms - delayMs)) / perFrame - firstFrame,
    offsetMs: line.offsetMs,
    driftPpm: (line.slope - 1) * 1e6,
    steps: [],
    lateMs: { median: 0, p99: 0, max: 0 },
    stamps: 0,
  };
}
