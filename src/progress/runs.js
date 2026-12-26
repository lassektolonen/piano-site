/**
 * What is kept of the practising: one small record for every run that was played to the score,
 * and what is counted from those records for the Library: per piece the accuracy, the tempo and
 * the time practised, and the history by day.
 *
 * A run is what the session recorder calls one (src/engine/recorder.js): from the first key
 * after the music was put somewhere to the last step, or to where the player left it; each
 * time through a looped passage is a run. Its recording holds every event and is large; the
 * record made of it here holds what the page says of a run, in a few hundred bytes.
 *
 * A run in time (`mode: 'time'`), a mode the app no longer has, is kept as it is: its time
 * counts as practised, and nothing is said of how it went. The two modes were once called
 * `wait` and `free`; records that say so are read as what they are called now (`readRun`).
 *
 * Nothing but the records is kept. What a piece's page says (how long, how much of it right,
 * at which tempo, which bars to look at) and the history by day are counted from them
 * each time, so there is one source and no second store that could disagree with it.
 *
 * The numbers are what was measured and no more: a share of steps, a tempo, minutes. Where
 * the input cannot tell a wrong key (the microphone in Practice), or did not hear the run well
 * enough to judge it (Play), nothing is said of wrong keys: `clean` and `wrong` are null, not
 * zero.
 *
 * Pure module: no DOM, no IndexedDB.
 */

import { heardWell } from '../engine/lineup.js';
import { readMode } from '../engine/recorder.js';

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
/** The last share, the best and the drawing are of runs at least this share as long as the longest judged one: a clean last page is not held against the whole piece. */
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
 * @typedef {Object} RunTiming   a run in time, as it was kept: how its steps fell against their moments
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
 * @property {'practice' | 'play' | 'time'} mode   `time`: kept from when the app had that mode
 * @property {Hands} hands
 * @property {boolean} exact        the input knows its keys (the cable)
 * @property {number} from          the step it began at
 * @property {number} [until]       a looped passage: the step it ended before
 * @property {boolean} through      played to the end of the piece, or of the passage
 * @property {number} ms            time at the keys (AWAY_MS)
 * @property {number} steps         Practice: steps played; Play: steps played and steps passed over
 * @property {number} [of]          Play: the steps the music asks for, from where the run began to its end
 * @property {number | null} clean  steps played with no wrong key; null where nothing can be said of them
 * @property {number | null} wrong  wrong keys; null likewise
 * @property {RunTiming | null} timing   a run in time; null in Practice and Play
 * @property {number} tempoPercent  the tempo it was played at, in percent of the piece's own: as measured where it was, else as set
 * @property {number | null} [bpm]  the tempo measured, quarter notes to the minute, whole; null when too little was measured; absent in older records
 * @property {import('../engine/pulse.js').Pulse} [pulse]   Play: how many of its notes came in their time
 * @property {BarTally[]} bars      by bar number; a slip is a step with a wrong key, or one passed over (Play)
 */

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
 * @param {number | null} [known.bpm]           the tempo measured
 * @param {number} [known.of]                   Play: the steps the music asks for
 * @param {import('../engine/pulse.js').Pulse | null} [known.pulse]   Play
 * @returns {RunRecord | null} null for a run too short to keep (MIN_STEPS)
 */
export function runRecord(recording, { at, tempoPercent, measures, bpm = null, of, pulse = null }) {
  const mode = /** @type {'practice' | 'play'} */ (readMode(recording.mode));
  const tells = recording.caps.wrongNotes !== 'none' && (mode === 'practice' || heardWell(recording.decisions));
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
  let steps = 0;
  let played = 0;
  let clean = 0;
  for (const decision of recording.decisions) {
    if (decision.type === 'skip') {
      // Play: a step passed over is a slip, and not played.
      steps += 1;
      const tally = bars.get(measures[decision.step] ?? 0) ?? [0, 0];
      bars.set(measures[decision.step] ?? 0, [tally[0] + 1, tally[1] + 1]);
      continue;
    }
    if (decision.type !== 'step') continue;
    steps += 1;
    const strayed = (wrongAt.get(decision.step) ?? 0) > 0;
    played += 1;
    if (!strayed) clean += 1;
    const tally = bars.get(measures[decision.step] ?? 0) ?? [0, 0];
    bars.set(measures[decision.step] ?? 0, [tally[0] + 1, tally[1] + (strayed ? 1 : 0)]);
  }
  if (played < MIN_STEPS) return null;

  return {
    v: RUN_VERSION,
    id: `${at}:${recording.piece.id}`,
    piece: recording.piece.id,
    title: recording.piece.title,
    at,
    mode,
    hands: recording.hands,
    exact: recording.caps.wrongNotes === 'exact',
    from: recording.from,
    ...(recording.until === undefined ? {} : { until: recording.until }),
    through: recording.decisions.some((decision) => decision.type === 'finished'),
    ms: timeAtKeys(recording.events.slice(0, lastEvent + 1).map((event) => event.t)),
    steps,
    ...(mode === 'play' && of !== undefined ? { of } : {}),
    clean: tells ? clean : null,
    wrong: tells ? wrong : null,
    timing: null,
    tempoPercent,
    bpm: bpm === null ? null : Math.round(bpm),
    ...(mode === 'play' && pulse ? { pulse: { ...pulse } } : {}),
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
  if (run.mode !== 'practice' && run.mode !== 'time' && run.mode !== 'play') return false;
  if (run.hands !== 'both' && run.hands !== 'R' && run.hands !== 'L') return false;
  if (typeof run.exact !== 'boolean' || typeof run.through !== 'boolean') return false;
  if (!whole(run.from) || !(run.until === undefined || (whole(run.until) && run.until > run.from))) return false;
  if (!whole(run.ms) || !whole(run.steps) || run.steps < 1) return false;
  if (run.of !== undefined && !(run.mode === 'play' && whole(run.of))) return false;
  if (!(run.clean === null || (whole(run.clean) && run.clean <= run.steps)) || !(run.wrong === null || whole(run.wrong))) return false;
  if (!finite(run.tempoPercent) || run.tempoPercent <= 0) return false;
  if (run.mode !== 'time' ? run.timing !== null : typeof run.timing !== 'object' || run.timing === null) return false;
  if (run.bpm !== undefined && !(run.mode !== 'time' && (run.bpm === null || (finite(run.bpm) && run.bpm > 0)))) return false;
  if (run.pulse !== undefined && !(run.mode === 'play' && typeof run.pulse === 'object' && run.pulse !== null && whole(run.pulse.on) && whole(run.pulse.of) && run.pulse.on <= run.pulse.of)) return false;
  if (run.timing !== null) {
    const t = run.timing;
    if (![t.on, t.early, t.late, t.missed].every(whole) || t.on + t.early + t.late + t.missed !== run.steps) return false;
    if (!(t.meanMs === null || finite(t.meanMs)) || !(t.spreadMs === null || (finite(t.spreadMs) && t.spreadMs >= 0))) return false;
  }
  if (!Array.isArray(run.bars)) return false;
  return run.bars.every((/** @type {unknown} */ bar) => Array.isArray(bar) && bar.length === 3 && bar.every(whole) && bar[2] <= bar[1]);
}

/**
 * A record as it was kept: this version's, or one of an earlier version by the names of today.
 * @param {unknown} kept   from storage or from a file
 * @returns {RunRecord | null} null for what is not a record this version reads
 */
export function readRun(kept) {
  const mode = typeof kept === 'object' && kept !== null ? readMode(/** @type {Record<string, unknown>} */ (kept).mode) : null;
  const run = mode !== null && /** @type {Record<string, unknown>} */ (kept).mode !== mode ? { .../** @type {Record<string, unknown>} */ (kept), mode } : kept;
  return validRun(run) ? run : null;
}

// ── What is counted from the records ─────────────────────────────────────────

/**
 * How much of a run was right: the share of its steps played with no wrong key, in Practice at
 * the first try, in Play of those passed over too.
 * @param {RunRecord} run
 * @returns {number | null} 0 to 1; null where it cannot be told, and for a run in time
 */
export const shareOf = (run) => (run.steps === 0 || run.mode === 'time' || run.clean === null ? null : run.clean / run.steps);

/** A run whose share is worth saying: of the piece and not of a looped passage, long enough, and through an input that can tell. @param {RunRecord} run */
export const judged = (run) => run.until === undefined && run.steps >= JUDGED_STEPS && shareOf(run) !== null;

/**
 * @typedef {Object} Mark   a judged run, as a piece's page says it
 * @property {number} at
 * @property {number} share            0 to 1
 * @property {number} steps
 * @property {number} tempoPercent
 * @property {number | null} bpm      the tempo measured
 * @property {Hands} hands
 */

/**
 * @typedef {Object} ModeStats   a piece in one mode
 * @property {number} runs             all its runs in this mode
 * @property {number} untold           those of them of which nothing can be told (`clean` null)
 * @property {Mark | null} latest      the last long run: judged, and at least half as long as the longest (BEST_LENGTH)
 * @property {Mark | null} best        the one of them with the highest share; of two alike, the later
 * @property {Mark[]} recent           the last of them (RECENT_RUNS at most), the oldest first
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
 * @property {ModeStats | null} practice   null: never played in Practice
 * @property {ModeStats | null} play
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
  tempoPercent: run.tempoPercent,
  bpm: run.bpm ?? null,
  hands: run.hands,
});

/**
 * Those of some judged runs that can be held against one another: at least half as long as the
 * longest of them. The last, the best and the drawing are all of these, so that a few bars
 * played without a fault stand neither over the best nor beside it.
 * @param {readonly Mark[]} marks
 */
function longOnes(marks) {
  const longest = Math.max(0, ...marks.map((mark) => mark.steps));
  return marks.filter((mark) => mark.steps >= longest * BEST_LENGTH);
}

/** The best of them: the highest share, and of two alike the later. @param {readonly Mark[]} marks   the oldest first */
function bestOf(marks) {
  /** @type {Mark | null} */
  let best = null;
  for (const mark of longOnes(marks)) if (best === null || mark.share >= best.share) best = mark;
  return best;
}

/**
 * @param {RunRecord[]} runs   of one piece and one mode, the oldest first
 * @returns {ModeStats | null}
 */
function modeStats(runs) {
  if (runs.length === 0) return null;
  const marks = longOnes(runs.filter(judged).map(markOf));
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
      practice: modeStats(list.filter((run) => run.mode === 'practice')),
      play: modeStats(list.filter((run) => run.mode === 'play')),
      trouble: troubleOf(list),
    });
  }
  return stats;
}

/**
 * The last run of every piece, whatever it came to.
 * @param {readonly RunRecord[]} runs   in any order
 * @returns {Map<string, RunRecord>} by the piece's id
 */
export function lastRuns(runs) {
  /** @type {Map<string, RunRecord>} */
  const last = new Map();
  for (const run of runs) if (run.at >= (last.get(run.piece)?.at ?? -Infinity)) last.set(run.piece, run);
  return last;
}

/**
 * @typedef {Object} DayPiece   a piece on one day
 * @property {string} piece
 * @property {string} title
 * @property {number} ms
 * @property {number} runs
 * @property {number | null} practice   the share of the day's best judged run in Practice (as a piece's best is found); null: none
 * @property {number | null} play       the same in Play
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
  /** @type {Map<DayPiece, { practice: Mark[], play: Mark[] }>} the judged runs of every line */
  const marks = new Map();
  for (const run of [...runs].sort((a, b) => a.at - b.at)) {
    const key = dayOf(run.at);
    let day = byDay.get(key);
    if (!day) byDay.set(key, (day = { day: key, at: run.at, ms: 0, runs: 0, pieces: [] }));
    day.ms += run.ms;
    day.runs += 1;
    let line = day.pieces.find((one) => one.piece === run.piece);
    if (!line) {
      day.pieces.push((line = { piece: run.piece, title: run.title, ms: 0, runs: 0, practice: null, play: null }));
      marks.set(line, { practice: [], play: [] });
    }
    line.title = run.title;
    line.ms += run.ms;
    line.runs += 1;
    if (run.mode !== 'time' && judged(run)) marks.get(line)?.[run.mode].push(markOf(run));
  }
  const list = [...byDay.values()].sort((a, b) => b.day - a.day);
  for (const day of list) {
    for (const line of day.pieces) {
      line.practice = bestOf(marks.get(line)?.practice ?? [])?.share ?? null;
      line.play = bestOf(marks.get(line)?.play ?? [])?.share ?? null;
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
 * @property {(id: string) => Promise<void>} remove           one record
 * @property {(piece: string) => Promise<void>} removeOf      the records of one piece
 * @property {() => Promise<void>} clear
 * @property {() => number} unkept   how many of the records handed out could not be written yet; each is tried again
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
    remove: async (id) => void kept.delete(id),
    async removeOf(piece) {
      for (const [id, run] of kept) if (run.piece === piece) kept.delete(id);
    },
    clear: async () => kept.clear(),
    unkept: () => 0,
  };
}
