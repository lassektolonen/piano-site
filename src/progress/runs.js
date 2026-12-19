/**
 * What is kept of the practising: one small record for every run that was played to the score,
 * and what is counted from those records for the *Progress* page: per piece the accuracy, the
 * timing and the time practised, and the history by day.
 *
 * A run is what the session recorder calls one (src/engine/recorder.js): from the first key
 * after the music was put somewhere to the last step, or to where the player left it; each
 * time through a looped passage is a run. Its recording holds every event and is large; the
 * record made of it here holds what the page says of a run, in a few hundred bytes.
 *
 * Nothing but the records is kept. What a piece's page says (how long, how much of it right,
 * how close to the beat, which bars to look at) and the history by day are counted from them
 * each time, so there is one source and no second store that could disagree with it.
 *
 * The numbers are what was measured and no more: a share of steps, milliseconds, minutes.
 * Through an input that cannot tell a wrong key (the microphone, today) nothing is said of
 * wrong keys: `clean` and `wrong` are null, not zero.
 *
 * Pure module: no DOM, no IndexedDB.
 */

/** @typedef {import('../engine/recorder.js').Recording} Recording */
/** @typedef {import('../score/model.js').Hands} Hands */

export const RUN_FORMAT = 'piano-run';
/** The version of a record's fields (`v`); a later one is migrated from here. */
export const RUN_VERSION = 1;

/** A gap between two events longer than this is not time at the keys: the player went away. */
export const AWAY_MS = 30_000;
/** A run with fewer steps played is not kept: a key tried, a page turned and left. */
export const MIN_STEPS = 2;
/**
 * A run of fewer steps is not judged: its share says nothing (one slip in four steps is 75 %).
 * Nor is a time through a looped passage, whatever its length: a passage is not the piece, and
 * the loop says on the page how its passes went. Both count for the time and for the bars.
 */
export const JUDGED_STEPS = 8;
/** The best run is looked for among those at least this share as long as the longest judged one: a clean last page does not outdo the whole piece. */
export const BEST_LENGTH = 0.5;
/** How many of the last judged runs a piece's page draws. */
export const RECENT_RUNS = 20;
/**
 * Bars to look at: over a piece's last `runs` runs that can tell a slip, a bar with at least
 * `slips` slips that make up at least `share` of its steps; the `shown` worst are named.
 */
export const TROUBLE = Object.freeze({ runs: 10, slips: 2, share: 0.25, shown: 5 });

/**
 * @typedef {[bar: number, steps: number, slips: number]} BarTally
 *   a printed bar number (a pickup is 0; a bar played twice for a repeat is one bar), the
 *   steps of it that were played or settled, and the slips among them
 */

/**
 * @typedef {Object} RunTiming   a run in time: how its steps fell against their moments
 * @property {number} on
 * @property {number} early
 * @property {number} late
 * @property {number} missed             steps of which no note was struck
 * @property {number | null} meanMs      of the steps struck: how far from the moment on average, early negative
 * @property {number | null} spreadMs    their standard deviation
 */

/**
 * @typedef {Object} RunRecord
 * @property {typeof RUN_VERSION} v
 * @property {string} id            the moment it began and its piece: the same run kept again takes the place of itself
 * @property {string} piece         the piece's id, as the library knows it
 * @property {string} title         as the piece was called then
 * @property {number} at            when its first event came, ms since 1970
 * @property {'wait' | 'time' | 'free'} mode
 * @property {Hands} hands
 * @property {boolean} exact        the input knows its keys (the cable); otherwise what it says of wrong keys is a guess, or nothing
 * @property {number} from          the step it began at
 * @property {number} [until]       a looped passage: the step it ended before
 * @property {boolean} through      played to the end of the piece, or of the passage
 * @property {number} ms            time at the keys (AWAY_MS)
 * @property {number} steps         wait mode: steps played; in time: steps settled, the missed ones among them; free mode: steps played and steps passed over
 * @property {number | null} clean  steps played with no wrong key; null where the input cannot tell a wrong key
 * @property {number | null} wrong  wrong keys; null likewise
 * @property {RunTiming | null} timing   null in wait mode and free mode
 * @property {number} tempoPercent  the tempo it was played at, in percent of the piece's own; free mode: as measured
 * @property {number | null} [bpm]  free mode: the tempo measured, quarter notes to the minute, whole; null when too little was measured
 * @property {BarTally[]} bars      by bar number; a slip is a step with a wrong key (wait mode), one not in time or missed (in time), or one with a wrong key or passed over (free mode)
 */

const round1 = (/** @type {number} */ value) => Math.round(value * 10) / 10;

/**
 * Time at the keys: from the first moment to the last, without the gaps in which nobody played.
 * @param {readonly number[]} times   ms, in the order they came
 */
export function timeAtKeys(times) {
  let ms = 0;
  for (let i = 1; i < times.length; i += 1) {
    const gap = /** @type {number} */ (times[i]) - /** @type {number} */ (times[i - 1]);
    if (gap > 0 && gap <= AWAY_MS) ms += gap;
  }
  return Math.round(ms);
}

/**
 * The record of a run, from its recording.
 * @param {Recording} recording
 * @param {Object} known                        what the recording does not say
 * @param {number} known.at                     when its first event came, ms since 1970
 * @param {number} known.tempoPercent
 * @param {readonly number[]} known.measures    the printed bar number of every step of the piece
 * @param {number | null} [known.bpm]           free mode: the tempo measured
 * @returns {RunRecord | null} null for a run too short to keep (MIN_STEPS)
 */
export function runRecord(recording, { at, tempoPercent, measures, bpm = null }) {
  const inTime = recording.mode === 'time';
  const tells = recording.caps.wrongNotes !== 'none';
  /** @type {Map<number, number>} wrong keys by the step they were struck at */
  const wrongAt = new Map();
  let wrong = 0;
  let lastEvent = -1;
  for (const decision of recording.decisions) {
    lastEvent = Math.max(lastEvent, decision.event);
    if (decision.type !== 'wrong') continue;
    wrong += 1;
    wrongAt.set(decision.step, (wrongAt.get(decision.step) ?? 0) + 1);
  }

  /** @type {Map<number, [number, number]>} */
  const bars = new Map();
  /** @type {number[]} how far from its moment every step struck fell */
  const struckMs = [];
  const fell = { on: 0, early: 0, late: 0, missed: 0 };
  let steps = 0;
  let played = 0;
  let clean = 0;
  for (const decision of recording.decisions) {
    if (decision.type === 'skip') {
      // Free mode: a step passed over is a slip, and not played.
      steps += 1;
      const tally = bars.get(measures[decision.step] ?? 0) ?? [0, 0];
      bars.set(measures[decision.step] ?? 0, [tally[0] + 1, tally[1] + 1]);
      continue;
    }
    if (decision.type !== 'step') continue;
    steps += 1;
    const strayed = (wrongAt.get(decision.step) ?? 0) > 0;
    let slip = strayed;
    if ('verdict' in decision) {
      fell[decision.verdict] += 1;
      if (decision.ms !== null) struckMs.push(decision.ms);
      slip = decision.verdict !== 'on';
      if (decision.verdict !== 'missed') {
        played += 1;
        if (!strayed) clean += 1;
      }
    } else {
      played += 1;
      if (!strayed) clean += 1;
    }
    const tally = bars.get(measures[decision.step] ?? 0) ?? [0, 0];
    bars.set(measures[decision.step] ?? 0, [tally[0] + 1, tally[1] + (slip ? 1 : 0)]);
  }
  if (played < MIN_STEPS) return null;

  const meanMs = struckMs.length === 0 ? null : struckMs.reduce((sum, ms) => sum + ms, 0) / struckMs.length;
  const spreadMs = meanMs === null ? null : Math.sqrt(struckMs.reduce((sum, ms) => sum + (ms - meanMs) ** 2, 0) / struckMs.length);
  return {
    v: RUN_VERSION,
    id: `${at}:${recording.piece.id}`,
    piece: recording.piece.id,
    title: recording.piece.title,
    at,
    mode: recording.mode,
    hands: recording.hands,
    exact: recording.caps.wrongNotes === 'exact',
    from: recording.from,
    ...(recording.until === undefined ? {} : { until: recording.until }),
    through: recording.decisions.some((decision) => decision.type === 'finished'),
    ms: timeAtKeys(recording.events.slice(0, lastEvent + 1).map((event) => event.t)),
    steps,
    clean: tells ? clean : null,
    wrong: tells ? wrong : null,
    timing: inTime ? { ...fell, meanMs: meanMs === null ? null : round1(meanMs), spreadMs: spreadMs === null ? null : round1(spreadMs) } : null,
    tempoPercent,
    ...(recording.mode === 'free' ? { bpm: bpm === null ? null : Math.round(bpm) } : {}),
    bars: [...bars].sort((a, b) => a[0] - b[0]).map(([bar, [count, slips]]) => [bar, count, slips]),
  };
}

const whole = (/** @type {unknown} */ value) => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const finite = (/** @type {unknown} */ value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Whether a value read from storage or from a file is a record this version reads. Anything
 * else is dropped by whoever reads it: a damaged record is not worth a refused backup.
 * @param {unknown} value
 * @returns {value is RunRecord}
 */
export function validRun(value) {
  if (typeof value !== 'object' || value === null) return false;
  const run = /** @type {Record<string, any>} */ (value);
  if (run.v !== RUN_VERSION) return false;
  if (typeof run.id !== 'string' || run.id === '' || typeof run.piece !== 'string' || run.piece === '' || typeof run.title !== 'string') return false;
  if (!finite(run.at) || run.at <= 0) return false;
  if (run.mode !== 'wait' && run.mode !== 'time' && run.mode !== 'free') return false;
  if (run.hands !== 'both' && run.hands !== 'R' && run.hands !== 'L') return false;
  if (typeof run.exact !== 'boolean' || typeof run.through !== 'boolean') return false;
  if (!whole(run.from) || !(run.until === undefined || (whole(run.until) && run.until > run.from))) return false;
  if (!whole(run.ms) || !whole(run.steps) || run.steps < 1) return false;
  if (!(run.clean === null || (whole(run.clean) && run.clean <= run.steps)) || !(run.wrong === null || whole(run.wrong))) return false;
  if (!finite(run.tempoPercent) || run.tempoPercent <= 0) return false;
  if (run.mode !== 'time' ? run.timing !== null : typeof run.timing !== 'object' || run.timing === null) return false;
  if (run.bpm !== undefined && !(run.mode === 'free' && (run.bpm === null || (finite(run.bpm) && run.bpm > 0)))) return false;
  if (run.timing !== null) {
    const t = run.timing;
    if (![t.on, t.early, t.late, t.missed].every(whole) || t.on + t.early + t.late + t.missed !== run.steps) return false;
    if (!(t.meanMs === null || finite(t.meanMs)) || !(t.spreadMs === null || (finite(t.spreadMs) && t.spreadMs >= 0))) return false;
  }
  if (!Array.isArray(run.bars)) return false;
  return run.bars.every((/** @type {unknown} */ bar) => Array.isArray(bar) && bar.length === 3 && bar.every(whole) && bar[2] <= bar[1]);
}

// ── What is counted from the records ─────────────────────────────────────────

/**
 * How much of a run was right: in wait mode the share of its steps played with no wrong key
 * (right at the first try), in time the share of its steps that were in time, in free mode the
 * share of its steps played whole with no wrong key.
 * @param {RunRecord} run
 * @returns {number | null} 0 to 1; null where the input could not tell (wait mode through the microphone)
 */
export function shareOf(run) {
  if (run.steps === 0) return null;
  if (run.mode === 'time') return run.timing ? run.timing.on / run.steps : null;
  return run.clean === null ? null : run.clean / run.steps;
}

/** A run whose share is worth saying: of the piece and not of a looped passage, long enough, and through an input that can tell. @param {RunRecord} run */
export const judged = (run) => run.until === undefined && run.steps >= JUDGED_STEPS && shareOf(run) !== null;

/**
 * @typedef {Object} Mark   a judged run, as a piece's page says it
 * @property {number} at
 * @property {number} share            0 to 1
 * @property {number} steps
 * @property {boolean} exact
 * @property {number | null} meanMs    in time
 * @property {number | null} spreadMs  in time
 * @property {number} tempoPercent
 * @property {number | null} bpm      free mode: the tempo measured
 * @property {Hands} hands
 */

/**
 * @typedef {Object} ModeStats   a piece in one mode
 * @property {number} runs             all its runs in this mode
 * @property {number} untold           those of them through an input that cannot tell a wrong key (wait mode)
 * @property {Mark | null} latest      the last judged run
 * @property {Mark | null} best        the judged run with the highest share, among those at least half as long as the longest (BEST_LENGTH)
 * @property {Mark[]} recent           the last judged runs (RECENT_RUNS at most), the oldest first
 */

/**
 * @typedef {Object} TroubleBar
 * @property {number} bar      as printed
 * @property {number} steps    played or settled, over the runs looked at
 * @property {number} slips
 * @property {number} share    slips / steps
 */

/**
 * @typedef {Object} PieceStats
 * @property {string} piece
 * @property {string} title            as its last run called it
 * @property {number} runs
 * @property {number} ms               time at the keys
 * @property {number} days             calendar days on which it was played
 * @property {number} last             when its last run began, ms since 1970
 * @property {ModeStats | null} wait   null: never played in wait mode
 * @property {ModeStats | null} time
 * @property {ModeStats | null} free
 * @property {TroubleBar[]} trouble    the bars to look at, the worst first
 */

/** The calendar day of a moment where the device is: days since 1970. @param {number} at */
export function localDay(at) {
  const date = new Date(at);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/** @param {RunRecord} run @returns {Mark} */
const markOf = (run) => ({
  at: run.at,
  share: /** @type {number} */ (shareOf(run)),
  steps: run.steps,
  exact: run.exact,
  meanMs: run.timing?.meanMs ?? null,
  spreadMs: run.timing?.spreadMs ?? null,
  tempoPercent: run.tempoPercent,
  bpm: run.bpm ?? null,
  hands: run.hands,
});

/**
 * The best of some judged runs: the highest share among those at least half as long as the
 * longest of them; of two alike, the later.
 * @param {readonly Mark[]} marks   the oldest first
 * @returns {Mark | null}
 */
function bestOf(marks) {
  const longest = Math.max(0, ...marks.map((mark) => mark.steps));
  /** @type {Mark | null} */
  let best = null;
  for (const mark of marks) {
    if (mark.steps < longest * BEST_LENGTH) continue;
    if (best === null || mark.share >= best.share) best = mark;
  }
  return best;
}

/**
 * @param {RunRecord[]} runs   of one piece and one mode, the oldest first
 * @returns {ModeStats | null}
 */
function modeStats(runs) {
  if (runs.length === 0) return null;
  const marks = runs.filter(judged).map(markOf);
  return { runs: runs.length, untold: runs.filter((run) => shareOf(run) === null).length, latest: marks.at(-1) ?? null, best: bestOf(marks), recent: marks.slice(-RECENT_RUNS) };
}

/**
 * The bars to look at.
 * @param {RunRecord[]} runs   of one piece, the oldest first
 * @returns {TroubleBar[]}
 */
function troubleOf(runs) {
  /** @type {Map<number, [number, number]>} */
  const bars = new Map();
  for (const run of runs.filter((one) => shareOf(one) !== null).slice(-TROUBLE.runs)) {
    for (const [bar, steps, slips] of run.bars) {
      const tally = bars.get(bar) ?? [0, 0];
      bars.set(bar, [tally[0] + steps, tally[1] + slips]);
    }
  }
  return [...bars]
    .map(([bar, [steps, slips]]) => ({ bar, steps, slips, share: slips / steps }))
    .filter((one) => one.slips >= TROUBLE.slips && one.share >= TROUBLE.share)
    .sort((a, b) => b.share - a.share || b.slips - a.slips || a.bar - b.bar)
    .slice(0, TROUBLE.shown);
}

/**
 * What every piece's records come to.
 * @param {readonly RunRecord[]} runs   in any order
 * @param {(at: number) => number} [dayOf]   the calendar day of a moment; the device's own without it
 * @returns {Map<string, PieceStats>} by the piece's id
 */
export function pieceStats(runs, dayOf = localDay) {
  /** @type {Map<string, RunRecord[]>} */
  const byPiece = new Map();
  for (const run of [...runs].sort((a, b) => a.at - b.at)) {
    const list = byPiece.get(run.piece);
    if (list) list.push(run);
    else byPiece.set(run.piece, [run]);
  }
  /** @type {Map<string, PieceStats>} */
  const stats = new Map();
  for (const [piece, list] of byPiece) {
    const last = /** @type {RunRecord} */ (list.at(-1));
    stats.set(piece, {
      piece,
      title: last.title,
      runs: list.length,
      ms: list.reduce((sum, run) => sum + run.ms, 0),
      days: new Set(list.map((run) => dayOf(run.at))).size,
      last: last.at,
      wait: modeStats(list.filter((run) => run.mode === 'wait')),
      time: modeStats(list.filter((run) => run.mode === 'time')),
      free: modeStats(list.filter((run) => run.mode === 'free')),
      trouble: troubleOf(list),
    });
  }
  return stats;
}

/**
 * @typedef {Object} DayPiece   a piece on one day
 * @property {string} piece
 * @property {string} title
 * @property {number} ms
 * @property {number} runs
 * @property {number | null} wait   the share of the day's best judged run in wait mode (as a piece's best is found); null: none
 * @property {number | null} time   the same in time
 * @property {number | null} free   the same in free mode
 */

/**
 * @typedef {Object} Day   one calendar day of practising: the "session" of the history
 * @property {number} day       days since 1970, where the device is
 * @property {number} at        when its first run began
 * @property {number} ms
 * @property {number} runs
 * @property {DayPiece[]} pieces   the one played longest first
 */

/**
 * The history, by calendar day.
 * @param {readonly RunRecord[]} runs   in any order
 * @param {(at: number) => number} [dayOf]
 * @returns {Day[]} the newest day first
 */
export function days(runs, dayOf = localDay) {
  /** @type {Map<number, Day>} */
  const byDay = new Map();
  /** @type {Map<DayPiece, { wait: Mark[], time: Mark[], free: Mark[] }>} the judged runs of every line */
  const marks = new Map();
  for (const run of [...runs].sort((a, b) => a.at - b.at)) {
    const key = dayOf(run.at);
    let day = byDay.get(key);
    if (!day) byDay.set(key, (day = { day: key, at: run.at, ms: 0, runs: 0, pieces: [] }));
    day.ms += run.ms;
    day.runs += 1;
    let line = day.pieces.find((one) => one.piece === run.piece);
    if (!line) {
      day.pieces.push((line = { piece: run.piece, title: run.title, ms: 0, runs: 0, wait: null, time: null, free: null }));
      marks.set(line, { wait: [], time: [], free: [] });
    }
    line.title = run.title;
    line.ms += run.ms;
    line.runs += 1;
    if (judged(run)) marks.get(line)?.[run.mode].push(markOf(run));
  }
  const list = [...byDay.values()].sort((a, b) => b.day - a.day);
  for (const day of list) {
    for (const line of day.pieces) {
      line.wait = bestOf(marks.get(line)?.wait ?? [])?.share ?? null;
      line.time = bestOf(marks.get(line)?.time ?? [])?.share ?? null;
      line.free = bestOf(marks.get(line)?.free ?? [])?.share ?? null;
    }
    day.pieces.sort((a, b) => b.ms - a.ms);
  }
  return list;
}

// ── Where the records are kept ───────────────────────────────────────────────

/**
 * @typedef {Object} RunStore   where the records are kept; every call may fail, and says so by rejecting
 * @property {boolean} lasting    false: kept for this visit only (the browser offers no storage)
 * @property {() => Promise<RunRecord[]>} all                 in no order; what is not a record is left out
 * @property {(run: RunRecord) => Promise<void>} put          a record of the same `id` is replaced
 * @property {(runs: readonly RunRecord[]) => Promise<void>} putAll   the same for many, all or none
 * @property {(piece: string) => Promise<void>} removeOf      the records of one piece
 * @property {() => Promise<void>} clear
 */

/**
 * A store that forgets when the page is closed: what the app uses where the browser offers
 * nothing that lasts, and what the tests use.
 * @returns {RunStore}
 */
export function memoryRunStore() {
  /** @type {Map<string, RunRecord>} */
  const kept = new Map();
  return {
    lasting: false,
    all: async () => [...kept.values()].map((run) => ({ ...run, bars: run.bars.map((bar) => /** @type {BarTally} */ ([...bar])) })),
    put: async (run) => void kept.set(run.id, run),
    putAll: async (runs) => runs.forEach((run) => void kept.set(run.id, run)),
    async removeOf(piece) {
      for (const [id, run] of kept) if (run.piece === piece) kept.delete(id);
    },
    clear: async () => kept.clear(),
  };
}
