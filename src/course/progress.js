/**
 * Where the player stands in the course (docs/UI.md §9; docs/TECHNICAL.md §4, *The course*):
 * which steps are done, which part of a step, and on which rung of its piece. What is kept is
 * small: for each step, when its Learn page was read, when each of its drills was passed (and,
 * until then, the first round of one that has two), when each rung was passed, and when the step
 * was done; and the step last worked on. Everything else is worked out from the course's data.
 *
 * A step is done when every drill it has is passed and every rung of its piece (`rungsOf`),
 * whichever comes last; a step with neither, when the player says so at the foot of its Learn page;
 * a chapter beside the course's way (`isApart`) once its piece was played to its end, whatever was
 * wrong on the way. What was done once stays done, whatever a later version of the course asks for.
 *
 * A rung is passed by a run record (src/progress/runs.js) of its piece in its mode, from the
 * first step to the end, with the hands the step asks for and no more aids than the rung has:
 * in Practice without a wrong key, where the input tells one, from stage 4 on with nearly every
 * step right at the first try (`LONG_PIECE`), and of a long piece one passage at a time
 * (`afterPassage`); in Play with nearly every step right, a pulse and
 * the tempo asked; a new tune, read from the page alone, with a few wrong keys let pass; a tune of
 * a step for playing only by being played to its end; one of a step for reading on in Play, to its
 * end and with most of its steps right, at any tempo.
 *
 * Pure module: no DOM, no storage.
 */

import { AT_A_TEMPO, HANDS_APART, isApart, JUST_PLAY, LONG_PIECE, NAMES_UNTIL, NEW_TUNE, ONE_ROUND, READ_ON, RETIRED, RUNGS, STEPS, WAY } from './course.js';

/** @typedef {import('./course.js').Step} Step */
/** @typedef {import('./course.js').Rung} Rung */
/** @typedef {import('./course.js').Drill} Drill */
/** @typedef {import('../progress/runs.js').RunRecord} RunRecord */
/** @typedef {import('../storage/settings.js').View} View */

/**
 * @typedef {Object} StepRecord
 * @property {number} [read]      when its Learn page was opened, ms since 1970
 * @property {(number | null)[]} [drills]  when each of its drills was passed, by its place, `null` for one passed over, while one is still to pass
 * @property {number} [drill]     when all its drills were passed
 * @property {(number | null)[]} [firsts]  when the first round of a drill, the one with its aid, was good, by the drill's place; kept until the drills are passed
 * @property {number[]} rungs     when each rung of its piece was passed, in order
 * @property {(number | null)[]} [passages]  of a long piece, when each of its passages was played well enough, by its place, `null` for one still to play; kept until the rung they make up is passed
 * @property {number} [done]      when the step was done
 */

/**
 * @typedef {Object} CourseState
 * @property {Record<string, StepRecord>} steps   by step id; a step not begun has none
 * @property {string | null} playing   the step whose piece is on the practice screen in the course's view
 * @property {string} [at]        the step last worked on: the last whose record changed
 */

/** @returns {CourseState} */
export const emptyCourse = () => ({ steps: {}, playing: null });

const when = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
/** @param {unknown} v @returns {number | null} the moment, or none */
const moment = (v) => (when(v) ? /** @type {number} */ (v) : null);
const known = new Set(STEPS.map((step) => step.id));

/**
 * What of a value is the course as it is kept: the records of steps the course has, each with
 * what in it is valid. Read from storage and from a backup. The record of a step whose number
 * is retired goes to the step that took its place, unless that step has one of its own. A record
 * that has all its step asks for, and did not when it was kept, is done (`settled`).
 * @param {unknown} given
 * @returns {CourseState}
 */
export function validCourse(given) {
  const state = emptyCourse();
  if (typeof given !== 'object' || given === null) return state;
  const value = /** @type {Record<string, unknown>} */ (given);
  if (typeof value.steps === 'object' && value.steps !== null && !Array.isArray(value.steps)) {
    const byId = /** @type {Record<string, unknown>} */ (value.steps);
    const entries = Object.entries(byId).flatMap(([id, entry]) => {
      const now = Object.hasOwn(RETIRED, id) ? RETIRED[id] : undefined;
      if (now === undefined) return [/** @type {[string, unknown]} */ ([id, entry])];
      return Object.hasOwn(byId, now) ? [] : [/** @type {[string, unknown]} */ ([now, entry])];
    });
    for (const [id, entry] of entries) {
      if (!known.has(id) || typeof entry !== 'object' || entry === null) continue;
      const kept = /** @type {Record<string, unknown>} */ (entry);
      const step = /** @type {Step} */ (STEPS.find((one) => one.id === id));
      /** @type {StepRecord} */
      const record = { rungs: Array.isArray(kept.rungs) ? kept.rungs.filter(when).slice(0, rungsOf(step).length) : [] };
      const drills = Array.isArray(kept.drills) ? Array.from(kept.drills.slice(0, drillsOf(step).length), moment) : [];
      if (drills.some((at) => at !== null)) record.drills = drills;
      const firsts = Array.isArray(kept.firsts) ? Array.from(kept.firsts.slice(0, drillsOf(step).length), moment) : [];
      if (firsts.some((at) => at !== null) && !when(kept.drill)) record.firsts = firsts;
      const passages = Array.isArray(kept.passages) ? Array.from(kept.passages.slice(0, step.play?.passages?.length ?? 0), moment) : [];
      if (passages.some((at) => at !== null) && record.rungs.length === 0) record.passages = passages;
      if (when(kept.read)) record.read = /** @type {number} */ (kept.read);
      if (when(kept.drill)) record.drill = /** @type {number} */ (kept.drill);
      if (when(kept.done)) record.done = /** @type {number} */ (kept.done);
      state.steps[id] = settled(record, step);
    }
  }
  if (typeof value.playing === 'string' && known.has(value.playing)) state.playing = value.playing;
  const at = typeof value.at === 'string' && Object.hasOwn(RETIRED, value.at) ? RETIRED[value.at] : value.at;
  if (typeof at === 'string' && known.has(at)) state.at = at;
  return state;
}

/** @param {CourseState} state @param {string} id @returns {StepRecord} */
export const recordOf = (state, id) => state.steps[id] ?? { rungs: [] };

/** The step's piece, where it has one to play. @param {Step} step */
export const pieceOf = (step) => step.play?.piece ?? null;

/** The step's drills, in the order they are taken. @param {Step} step @returns {readonly Drill[]} */
export const drillsOf = (step) => (step.drill === undefined ? [] : Array.isArray(step.drill) ? step.drill : [step.drill]);

/** The steps whose piece is met with the names of its notes. */
const named = new Set(STEPS.slice(0, STEPS.findIndex((step) => step.id === NAMES_UNTIL) + 1));

/**
 * The rungs on which the music waits: the aids coming off, the names among them in the first
 * steps only, or from the first long pieces on the last rung alone. A step beside the course's way may be opened on the first day, so its piece
 * has every aid at first, however long it is.
 * @param {Step} step
 */
function waitingRungs(step) {
  if (step.stage < LONG_PIECE.stage) return named.has(step) ? RUNGS : RUNGS.slice(1);
  return (isApart(step) ? RUNGS : RUNGS.slice(-1)).map((rung) => ({ ...rung, right: LONG_PIECE.right }));
}

/**
 * The waiting rungs with the hands that play them: the step's own, and before them, where the step
 * asks for it (`play.apart`), each hand alone with the aids of the first.
 * @param {Step} step
 * @returns {(Rung & { hands: import('../score/model.js').Hands })[]}
 */
function waitingOf(step) {
  const rungs = waitingRungs(step);
  const [first] = rungs;
  const apart = step.play?.apart && first ? HANDS_APART.map((one) => ({ ...first, ...one })) : [];
  const name = step.play?.passages ? { name: 'each part played from the page alone' } : {};
  // The last time the music waits, the keys are looked at too, where the step is about them.
  const touch = step.play?.touch ? { touch: step.play.touch } : {};
  return [...apart, ...rungs.map((rung, i) => ({ ...rung, ...name, ...(i === rungs.length - 1 ? touch : {}), hands: step.play?.hands ?? 'both' }))];
}

/**
 * The rungs of the step's piece, in order, each with the piece it is played on: each hand alone
 * where the step asks for that, the aids coming off, from stage 1 on once more at a tempo where
 * the piece keeps one, and last the step's new tunes, read from the page alone. None for a step
 * without a piece. A step beside the course's way does not ask for its piece at a tempo. A step
 * for playing only, or for reading on, has its pieces, each played through once.
 * @param {Step} step
 * @returns {(Rung & { piece: string, hands: import('../score/model.js').Hands })[]}   a new tune is always for both hands, whatever the step's own piece is
 */
export function rungsOf(step) {
  const piece = pieceOf(step);
  if (piece === null) return [];
  const { just, onward } = step.play ?? {};
  const each = just ?? onward;
  if (each) return [piece, ...each].map((tune) => ({ ...(just ? JUST_PLAY : READ_ON), piece: tune, hands: /** @type {const} */ ('both') }));
  const atATempo = step.stage >= 1 && !step.play?.free && !isApart(step);
  return [
    ...[...waitingOf(step), ...(atATempo ? [{ ...AT_A_TEMPO, hands: step.play?.hands ?? 'both' }] : [])].map((rung) => ({ ...rung, piece })),
    ...(step.play?.reading ?? []).map((tune) => ({ ...NEW_TUNE, piece: tune, hands: /** @type {const} */ ('both') })),
  ];
}

/** @param {CourseState} state @param {Step} step */
export const isDone = (state, step) => recordOf(state, step.id).done !== undefined;

/** The step on the course's way whose record has the latest moment in it. @param {CourseState} state @returns {string | undefined} */
function touchedLast(state) {
  /** @type {{ id: string, at: number } | null} */
  let last = null;
  for (const step of STEPS) {
    const record = state.steps[step.id];
    if (!record || isApart(step)) continue;
    const at = Math.max(record.read ?? 0, record.drill ?? 0, record.done ?? 0, ...record.rungs, ...(record.drills ?? []).map((one) => one ?? 0), ...(record.firsts ?? []).map((one) => one ?? 0));
    if (last === null || at >= last.at) last = { id: step.id, at };
  }
  return last?.id;
}

/**
 * Where the player is: the step last worked on, or, once that is done, the first after it that is
 * not; the first step not done where nothing was worked on yet, or nothing is left after it. A
 * player who began in the middle of the course is not sent back to its first page. Of a record that
 * does not say which step that is, it is the one touched last.
 * @param {CourseState} state
 * @param {readonly Step[]} [steps]
 * @returns {Step | null} null when every step built is done
 */
export function currentStep(state, steps = WAY) {
  const first = steps.find((step) => !isDone(state, step)) ?? null;
  const last = state.at ?? touchedLast(state);
  const at = last === undefined ? -1 : steps.findIndex((step) => step.id === last);
  return (at < 0 ? null : steps.slice(at).find((step) => !isDone(state, step))) ?? first;
}

/**
 * @param {CourseState} state
 * @param {Step} step
 * @param {readonly Step[]} [steps]
 * @returns {'done' | 'current' | 'ahead'}
 */
export function standing(state, step, steps = WAY) {
  if (isDone(state, step)) return 'done';
  return currentStep(state, steps)?.id === step.id ? 'current' : 'ahead';
}

/** @param {CourseState} state */
export const doneCount = (state) => Object.values(state.steps).filter((record) => record.done !== undefined).length;

/**
 * The rung the player is on: 0 for the first; as many as the step has once all are passed.
 * @param {CourseState} state
 * @param {Step} step
 */
export const rungOf = (state, step) => Math.min(rungsOf(step).length, recordOf(state, step.id).rungs.length);

/**
 * The rung a step's piece is opened on: the one the player is on; with all of them passed, the
 * piece itself from the page alone, or the first tune of a step that has its tunes only.
 * @param {Step} step
 * @param {number} rung
 */
export function rungAt(step, rung) {
  const rungs = rungsOf(step);
  return rungs[rung] ?? rungs[step.play?.just || step.play?.onward ? 0 : Math.min(rungs.length, waitingOf(step).length) - 1] ?? null;
}

/**
 * How the practice screen is set for a step's piece on a rung: the course's view, laid over
 * the player's own settings for as long as the course's piece is open (src/storage/settings.js,
 * `layered`).
 * @param {Step} step
 * @param {number} rung
 * @returns {Partial<View>}
 */
export function viewFor(step, rung) {
  const on = rungAt(step, rung);
  if (!on) return {};
  // A run at a tempo is counted in: the click that says how fast is part of the run.
  return { pieceId: on.piece, mode: on.mode, hands: on.hands, tempoPercent: on.tempoPercent, aids: on.aids, keyboard: on.keyboard, ...(on.mode === 'play' ? { click: /** @type {const} */ ('on') } : {}) };
}

/** How much help the page gives, from the least up. */
const AIDS = ['quiet', 'pencil', 'lettered', 'tutor'];
const KEYBOARD = ['hidden', 'shown'];

/**
 * What a run falls short of, where it does not pass its rung: it is not the rung's run (another
 * piece or mode, not from the beginning to the end, other hands), the page showed more aids than
 * the rung has, or too many of its notes were wrong. And in Play: it ended before the piece did,
 * it was not heard well enough to say, it was faster or slower than the rung asks, or too few of
 * its notes came in their time. And where the rung looks at the keys (`touch`): too few of them were
 * played as the step teaches it.
 * @typedef {'run' | 'end' | 'aids' | 'unheard' | 'wrong' | 'tempo' | 'pulse' | 'touch'} Short
 */

/**
 * What is known of a run beside its record: the help the page showed, and how its keys were
 * played, where the rung looks at that and the input tells it.
 * @typedef {{ aids: string, keyboard: string, touch?: import('./touch.js').TouchPlayed | null }} Beside
 */

/**
 * Why a run does not pass a rung, or null where it does: the rung's piece, in its mode, from the
 * beginning to the end, with the step's hands, with no more aids on the page than the rung has,
 * and well enough played.
 * @param {RunRecord} run
 * @param {Step} step
 * @param {number} rung
 * @param {Beside} [helped]   what the page showed; the rung's own aids without it
 * @returns {Short | null}
 */
export function shortOf(run, step, rung, helped) {
  const on = rungsOf(step)[rung];
  if (!on) return 'run';
  if (run.piece !== on.piece || run.mode !== on.mode || run.from !== 0 || run.until !== undefined || run.hands !== on.hands) return 'run';
  if (!run.through) return on.mode === 'play' ? 'end' : 'run';
  if (on.right === 0) return null;
  if (helped && (AIDS.indexOf(helped.aids) > AIDS.indexOf(on.aids) || KEYBOARD.indexOf(helped.keyboard) > KEYBOARD.indexOf(on.keyboard))) return 'aids';
  if (on.mode === 'play') {
    if (run.clean === null) return 'unheard';
    // Of all the piece asks for, and of the steps played more than once each time.
    if (run.clean < on.right * Math.max(run.of ?? 0, run.steps)) return 'wrong';
    if (on.within !== undefined && Math.abs(run.tempoPercent - on.tempoPercent) > on.within * on.tempoPercent) return 'tempo';
    return run.pulse && run.pulse.on < (on.pulse ?? 0) * run.pulse.of ? 'pulse' : null;
  }
  const right = run.wrong === null || run.wrong === 0 || (run.clean !== null && on.right < 1 && run.clean >= on.right * run.steps);
  if (!right) return 'wrong';
  return on.touch && helped?.touch && !helped.touch.enough ? 'touch' : null;
}

/**
 * Whether a run passes a rung (`shortOf`).
 * @param {RunRecord} run @param {Step} step @param {number} rung @param {Beside} [helped]
 */
export const passes = (run, step, rung, helped) => shortOf(run, step, rung, helped) === null;

/**
 * @param {CourseState} state
 * @param {string} id
 * @param {(record: StepRecord) => StepRecord} change
 * @returns {CourseState}
 */
function withRecord(state, id, change) {
  const steps = { ...state.steps, [id]: change(recordOf(state, id)) };
  // The step is the one last worked on, unless it stands beside the course's way.
  const beside = STEPS.find((step) => step.id === id);
  const at = beside && isApart(beside) ? state.at : id;
  return at === undefined ? { steps, playing: state.playing } : { steps, playing: state.playing, at };
}

/** A record that has all its step asks for is done, from now on. @param {StepRecord} record @param {Step} step @param {number} now @returns {StepRecord} */
const finished = (record, step, now) =>
  record.done === undefined && record.rungs.length >= rungsOf(step).length && (record.drill !== undefined || drillsOf(step).length === 0) ? { ...record, done: now } : record;

/**
 * A record as its step now asks for it: with every drill passed they are passed as one, and with
 * nothing left to do the step is done, since the last of what was passed. A step that asks for
 * less than it did when the record was kept would otherwise never be done.
 * @param {StepRecord} record @param {Step} step @returns {StepRecord}
 */
function settled(record, step) {
  if (doneBy(step) !== 'work') return record;
  const { drills = [], ...kept } = record;
  const passed = drills.filter((at) => at !== null);
  const whole = kept.drill === undefined && passed.length > 0 && passed.length === drillsOf(step).length;
  // With every drill passed, their first rounds are no longer kept.
  delete kept.firsts;
  const next = whole ? { ...kept, drill: Math.max(...passed) } : record;
  return finished(next, step, Math.max(0, next.drill ?? 0, ...next.rungs));
}

/**
 * Two accounts of the course as one: of each step what either has, of what both have the first's.
 * Nothing passed is lost by it. The piece on the score stays the first's.
 * @param {CourseState} state @param {CourseState} other
 * @returns {CourseState}
 */
export function joined(state, other) {
  /** @type {Record<string, StepRecord>} */
  const steps = { ...state.steps };
  for (const [id, theirs] of Object.entries(other.steps)) {
    const ours = steps[id];
    const step = STEPS.find((one) => one.id === id);
    if (!ours || !step) {
      steps[id] = theirs;
      continue;
    }
    const drills = Array.from({ length: Math.max(ours.drills?.length ?? 0, theirs.drills?.length ?? 0) }, (_, which) => ours.drills?.[which] ?? theirs.drills?.[which] ?? null);
    const firsts = Array.from({ length: Math.max(ours.firsts?.length ?? 0, theirs.firsts?.length ?? 0) }, (_, which) => ours.firsts?.[which] ?? theirs.firsts?.[which] ?? null);
    /** @type {StepRecord} */
    const both = { ...theirs, ...ours, rungs: ours.rungs.length >= theirs.rungs.length ? ours.rungs : theirs.rungs };
    if (both.drill !== undefined || drills.length === 0) delete both.drills;
    else both.drills = drills;
    if (both.drill !== undefined || firsts.length === 0) delete both.firsts;
    else both.firsts = firsts;
    const passages = Array.from({ length: Math.max(ours.passages?.length ?? 0, theirs.passages?.length ?? 0) }, (_, which) => ours.passages?.[which] ?? theirs.passages?.[which] ?? null);
    if (both.rungs.length > 0 || passages.length === 0) delete both.passages;
    else both.passages = passages;
    steps[id] = settled(both, step);
  }
  const at = state.at ?? other.at;
  return at === undefined ? { steps, playing: state.playing } : { steps, playing: state.playing, at };
}

/**
 * The course after a run played in its view: a run that is good enough passes the rung, and the
 * last thing the step was waiting for, the step.
 * @param {CourseState} state
 * @param {Step} step
 * @param {RunRecord} run
 * @param {number} now
 * @param {Beside} [helped]
 * @returns {{ state: CourseState, passed: 'rung' | 'step' | null, short: Short | null }}   `short`: what the run fell short of, where a rung was still to pass
 */
export function afterRun(state, step, run, now, helped) {
  const rung = rungOf(state, step);
  const short = rung < rungsOf(step).length ? shortOf(run, step, rung, helped) : null;
  if (doneBy(step) === 'through' && !isDone(state, step) && run.piece === pieceOf(step) && run.through && run.from === 0 && run.until === undefined && run.hands === step.play?.hands) {
    return { state: withRecord(state, step.id, (record) => ({ ...(short === null ? risen(record, step, now) : record), done: now })), passed: 'step', short: null };
  }
  if (short !== null || rung >= rungsOf(step).length) return { state, passed: null, short };
  const next = withRecord(state, step.id, (record) => risen(record, step, now));
  return { state: next, passed: isDone(next, step) && !isDone(state, step) ? 'step' : 'rung', short: null };
}

/** A record with one rung more passed; the passages that led to it are no longer kept. @param {StepRecord} record @param {Step} step @param {number} now @returns {StepRecord} */
function risen(record, step, now) {
  const next = { ...record, rungs: [...record.rungs, now] };
  delete next.passages;
  return finished(next, step, now);
}

/**
 * The passages of the step's long piece that are still to be played, by their places, while the
 * player is on the rung they make up: the first, on which the music waits. None for a step whose
 * piece is not learnt in passages, or once that rung is passed.
 * @param {CourseState} state @param {Step} step
 * @returns {number[]}
 */
export function passagesOpen(state, step) {
  if (!step.play?.passages || rungOf(state, step) > 0) return [];
  const kept = recordOf(state, step.id).passages ?? [];
  return [...step.play.passages.keys()].filter((which) => (kept[which] ?? null) === null);
}

/**
 * The course after a passage of the step's long piece was played from its first bar to its last:
 * with enough of its steps right it counts, whatever its place in the piece and on whatever day;
 * the last of them passes the rung, as the whole piece in one run would.
 * @param {CourseState} state
 * @param {Step} step
 * @param {{ which: number, steps: number, clean: number | null }} played   `clean` null where the input tells no wrong key
 * @param {number} now
 * @returns {{ state: CourseState, right: boolean, passed: 'rung' | 'step' | null }}
 */
export function afterPassage(state, step, played, now) {
  const rung = rungsOf(step)[0];
  const right = rung !== undefined && (played.clean === null || played.clean >= rung.right * played.steps);
  const open = passagesOpen(state, step);
  if (!right || !open.includes(played.which)) return { state, right, passed: null };
  const next = withRecord(state, step.id, (record) =>
    open.length === 1 ? risen(record, step, now) : { ...record, passages: (step.play?.passages ?? []).map((_, which) => (which === played.which ? now : (record.passages?.[which] ?? null))) },
  );
  return { state: next, right, passed: open.length > 1 ? null : isDone(next, step) ? 'step' : 'rung' };
}

/**
 * The course with the step's Learn page read.
 * @param {CourseState} state @param {Step} step @param {number} now
 */
export const afterRead = (state, step, now) => (recordOf(state, step.id).read === undefined ? withRecord(state, step.id, (record) => ({ ...record, read: now })) : state);

/**
 * The course with the player at a step of their own choosing, whatever was done of it before: it
 * goes on from there (`currentStep`).
 * @param {CourseState} state @param {Step} step @returns {CourseState}
 */
export const begunAt = (state, step) => ({ ...state, at: step.id });

/**
 * Whether one of the step's drills is passed.
 * @param {CourseState} state @param {Step} step @param {number} which
 */
export function isDrilled(state, step, which) {
  const { drill, drills } = recordOf(state, step.id);
  return drill !== undefined || (drills?.[which] ?? null) !== null;
}

/**
 * The step's first drill still to pass, by its place; as many as the step has once all are passed.
 * @param {CourseState} state @param {Step} step
 */
export function drilledOf(state, step) {
  const drills = drillsOf(step);
  const at = drills.findIndex((_, which) => !isDrilled(state, step, which));
  return at < 0 ? drills.length : at;
}

/**
 * The course with one of the step's drills passed; the last of them still to pass may be what the
 * step was waiting for. The foot leads from one drill to the next whatever is passed, so each is
 * kept by its place.
 * @param {CourseState} state @param {Step} step @param {number} now @param {number} [which]
 */
export function afterDrill(state, step, now, which = 0) {
  const count = drillsOf(step).length;
  if (which < 0 || which >= count || isDrilled(state, step, which)) return state;
  return withRecord(state, step.id, ({ drills = [], firsts, ...kept }) => {
    const passed = Array.from({ length: Math.max(drills.length, which + 1) }, (_, index) => (index === which ? now : (drills[index] ?? null)));
    if (passed.length === count && !passed.includes(null)) return finished({ ...kept, drill: now }, step, now);
    return firsts ? { ...kept, drills: passed, firsts } : { ...kept, drills: passed };
  });
}

/**
 * Whether a drill that has two rounds begins with its aid: questions, from the stage on where the
 * pieces are long, are asked once, with every answer to choose from.
 * @param {Step} step @param {Drill} drill
 */
export const aidedFirst = (step, drill) => drill.kind !== 'choose' || step.stage < ONE_ROUND.stage;

/**
 * Whether the first round of one of the step's drills, the one with its aid, is behind the player:
 * it was good once, or the drill is passed.
 * @param {CourseState} state @param {Step} step @param {number} which
 */
export function firstRoundDone(state, step, which) {
  return isDrilled(state, step, which) || (recordOf(state, step.id).firsts?.[which] ?? null) !== null;
}

/**
 * The course with the first round of one of the step's drills good: a player who leaves the page
 * then comes back to the second.
 * @param {CourseState} state @param {Step} step @param {number} now @param {number} [which]
 */
export function afterFirstRound(state, step, now, which = 0) {
  if (which < 0 || which >= drillsOf(step).length || firstRoundDone(state, step, which)) return state;
  return withRecord(state, step.id, ({ firsts = [], ...kept }) => ({
    ...kept,
    firsts: Array.from({ length: Math.max(firsts.length, which + 1) }, (_, index) => (index === which ? now : (firsts[index] ?? null))),
  }));
}

/**
 * How a step is done: by what is played and drilled; by its piece played through once, however it
 * went, where the step stands beside the course's way; or, with nothing to play or drill, by the
 * player's word at the foot of Learn.
 * @param {Step} step
 * @returns {'work' | 'through' | 'word'}
 */
export const doneBy = (step) => (pieceOf(step) === null && drillsOf(step).length === 0 ? 'word' : isApart(step) ? 'through' : 'work');

/**
 * The course with a step that is done by the player's word marked done.
 * @param {CourseState} state @param {Step} step @param {number} now
 */
export const afterLearn = (state, step, now) => (doneBy(step) !== 'word' || isDone(state, step) ? state : withRecord(state, step.id, (record) => ({ ...record, read: record.read ?? now, done: now })));

/**
 * The course with the step whose piece is open in its view, or none.
 * @param {CourseState} state @param {string | null} id
 * @returns {CourseState}
 */
export const playing = (state, id) => (state.playing === id ? state : state.at === undefined ? { steps: state.steps, playing: id } : { steps: state.steps, playing: id, at: state.at });

/**
 * The parts a step has, in order: Learn, Drill where it has a drill, Play where it has a piece.
 * @param {Step} step
 * @returns {('learn' | 'drill' | 'play')[]}
 */
export const partsOf = (step) => /** @type {('learn' | 'drill' | 'play')[]} */ (['learn', ...(drillsOf(step).length > 0 ? ['drill'] : []), ...(pieceOf(step) ? ['play'] : [])]);

/**
 * The part a step goes on at: Learn until it is read, then the first part not passed; Learn
 * again once the step is done, and always where it stands beside the course's way or is done by the player's word.
 * @param {CourseState} state @param {Step} step
 * @returns {'learn' | 'drill' | 'play'}
 */
export function partNext(state, step) {
  if (isDone(state, step) || doneBy(step) !== 'work' || recordOf(state, step.id).read === undefined) return 'learn';
  if (drilledOf(state, step) < drillsOf(step).length) return 'drill';
  return rungOf(state, step) < rungsOf(step).length ? 'play' : 'learn';
}
