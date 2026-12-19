/**
 * A practice session: the engine, its recorder, and what the page shows of the playing
 * (docs/UI.md §4): where the music is, and which notes were played in this pass.
 *
 * In wait mode the music waits at a step until its keys are struck. In time (`mode: 'time'`)
 * a run is begun by the page (`begin`, with the moment and the tempo), the music moves by the
 * clock the page tells (`tick`), and every step that is settled gets a timing mark: how far
 * from its moment it was struck. In free mode (`mode: 'free'`) nothing follows the playing:
 * the run's events are kept, the page has nothing to show, and when a review is asked for
 * (`review`) the whole run is lined up with the music (src/engine/lineup.js) and the tempo of
 * the playing is measured (src/engine/pace.js). The run is then over, and what it came to is
 * on the page: wrong keys, steps not played, steps not heard clearly, and where the playing
 * paused.
 *
 * It is told the input's events and answers with what changed, so that the page touches only
 * the notes that changed. It knows notes by the renderer's handles (`renderRef`) and bars by
 * their place in the file, and nothing of how either is drawn.
 *
 * A run begins where the session is put (the top of the piece, the top of a page) with the
 * first key struck, and ends with the last step. Put somewhere else, the session begins a new
 * run, with a new recording.
 *
 * With a passage to loop (`range`, a range of bars) the piece is, for the session, that
 * passage: a run begins in it and ends with its last step, and the session is never put
 * outside it. To play it again the page puts the session at its top (`fromTheTop`), like for
 * any new run.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { accidentalIn, spellInKey, staffStep, writtenName } from '../score/pitch.js';
import { barLengthQuarters, nextExpectedStep } from '../score/model.js';
import { lineUpRun } from './lineup.js';
import { loopEnd, loopSpan } from './loop.js';
import { clickPlan } from './metronome.js';
import { createPace } from './pace.js';
import { createRecorder } from './recorder.js';
import { createTimeEngine, ON_TIME_MS, REACH_MS } from './time.js';
import { createWaitEngine, EXACT } from './wait.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {ReadonlyMap<string, { finger: number, from: 'score' | 'set' | 'model' }>} Fingers   as `suggestFingering` gives them (src/score/fingering.js) */
/** @typedef {import('../score/musicxml.js').PrintedBar} PrintedBar */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */
/** @typedef {import('../input/source.js').InputCaps} InputCaps */
/** @typedef {import('./wait.js').Decision} Decision */
/** @typedef {import('./lineup.js').LineDecision} LineDecision */
/** @typedef {import('./time.js').TimeDecision} TimeDecision */
/** @typedef {import('./time.js').RunTime} RunTime */
/** @typedef {import('./time.js').TimeSummary} TimeSummary */
/** @typedef {import('./recorder.js').Recording} Recording */

/** Free mode: a run's slowest bar is marked when its tempo is under this share of the run's. */
export const SLOW_SHARE = 0.85;

/** A step shows this many wrong keys at most; a further one takes the place of the first. */
export const WRONG_SHOWN = 4;

/**
 * @typedef {Object} WrongMark   a wrong key, as the page shows it (docs/UI.md §4)
 * @property {number} step       the step the music waited at
 * @property {number} pitch      the key that was struck
 * @property {string} beside     the note waited for that it is drawn beside: the nearest in pitch
 * @property {readonly string[]} waited   all the notes that were waited for at that step
 * @property {number} lines      how many places on the staff it stands above that note; below it, negative
 * @property {'sharp' | 'flat' | 'natural' | null} sign   the sign it needs in the key of its bar
 * @property {boolean} certain   the input knows its keys; a key that was only heard may be a mishearing
 */

/**
 * @typedef {Object} TimingMark   how a step fell against its moment, as the page shows it (docs/UI.md §4)
 * @property {number} step
 * @property {string} above      the note it is drawn above: the step's highest
 * @property {number | null} ms  from the moment, early negative; null: no note of the step was struck
 * @property {import('./time.js').Verdict | 'unclear' | 'paused'} verdict
 *   In the review of a run in free mode: `missed`, the step was not played whole or was left out; `unclear`, its strike was
 *   heard and its keys were not made out; `paused`, the playing stopped before it.
 * @property {number} missed     notes of the step that were not struck
 * @property {number} share      `ms` as a share of the reach, -1 (as early as a key is still taken) to 1; 0 when missed
 */

/**
 * @typedef {Object} NowKey   a key to press now, or one to keep down
 * @property {number} pitch
 * @property {number | null} finger   the finger the score gives it
 * @property {boolean} [suggested]    the finger is one worked out for the note, not the score's own
 */

/**
 * @typedef {Object} KeySpan   a key with the span of its note, going by the score
 * @property {number} pitch
 * @property {number | null} finger   the finger it is struck with
 * @property {boolean} [suggested]    the finger is one worked out for the note, not the score's own
 * @property {number} from            where its note begins, in quarter notes
 * @property {number} until           where its note ends as written, with what it is tied to
 * @property {boolean} held           struck before the step asked about, and down since
 */

/**
 * @typedef {Object} NowName   a note to play now, by name
 * @property {string} ref
 * @property {string} letter
 * @property {'sharp' | 'flat' | 'double-sharp' | 'double-flat' | null} sign   as written, key signature included
 */

/**
 * @typedef {Object} View   what the page shows of the session
 * @property {number} step                 the step the music waits at; -1 when the piece is through
 * @property {readonly string[]} now       the notes to play now, by the renderer's handles
 * @property {readonly number[]} pitches   their keys, lowest first
 * @property {readonly number[]} sounding  the keys that sound already, going by the score (held from earlier steps, or struck in the step before)
 * @property {number | null} bar           the bar they stand in, counted from 0 along the file
 * @property {ReadonlySet<string>} played  the notes that lie behind the playing: played, and not to be played again
 * @property {boolean} started             a key was struck since the session was put where it is
 * @property {boolean} finished
 * @property {number} steps                steps done in this run
 * @property {number} wrong                wrong keys in this run
 * @property {readonly WrongMark[]} wrongs the wrong keys to show; another array whenever they change
 * @property {readonly NowKey[]} keys      the keys to press now with their fingers, lowest first
 * @property {readonly NowKey[]} held      the keys to keep down meanwhile, going by the score: struck earlier by a hand that is practised and not yet at their written end, each with the finger it was struck with; lowest first, none of the keys to press
 * @property {readonly string[]} kept     the notes of those keys on the page, by the renderer's handles: each note struck and what it is tied to so far
 * @property {readonly NowName[]} names    the notes to play now by name, lowest first
 * @property {boolean} running              in time: a run is on, the clock moves the music
 * @property {readonly TimingMark[]} timings   in time: the steps settled, to show; another array whenever they change
 * @property {TimeSummary | null} timed    in time: what the run was so far; null in wait mode and before a run
 * @property {Review | null} review         free mode: what the run came to, once it was reviewed; null before, and in the other modes
 */

/**
 * @typedef {Object} Review   what a run in free mode came to (docs/UI.md §4, *Free*)
 * @property {number} played     steps played
 * @property {number} left       steps not played whole, or left out
 * @property {number} unclear    steps whose strike was heard and whose keys were not made out
 * @property {number} wrong      wrong keys
 * @property {number} back       times the playing went back
 * @property {boolean} through   the playing reached the last step
 * @property {import('./pace.js').PaceSummary} pace   the tempo of the playing
 * @property {{ bars: readonly string[], measure: number, bpm: number } | null} slow
 *   the slowest bar, where it was clearly slower than the run (`SLOW_SHARE`): a note of every bar of the file that has its number, the number, and its tempo
 */

/**
 * @typedef {Object} Change   what an event changed
 * @property {readonly (Decision | TimeDecision | LineDecision)[]} decisions
 * @property {boolean} moved               the music waits somewhere else
 * @property {readonly string[]} added     notes that count as played from now on
 * @property {boolean} cleared             the music went back (a repeat, a da capo): the notes from there on are as printed again
 * @property {boolean} wronged             the wrong keys to show changed
 * @property {boolean} timed               the timing marks to show changed
 * @property {boolean} began               this was the first key of the run
 * @property {boolean} finished            this ended the run
 */


/**
 * @param {Object} setup
 * @param {string} setup.app                          the app's version, for the recording
 * @param {{ id: string, title: string }} setup.piece
 * @param {Score} setup.score
 * @param {readonly PrintedBar[]} setup.bars          the bars of the file, which say where a note stands
 * @param {Hands} [setup.hands]
 * @param {Partial<InputCaps>} [setup.caps]
 * @param {string} [setup.input]                      what the input calls itself
 * @param {'wait' | 'time' | 'free'} [setup.mode]
 * @param {import('./loop.js').BarRange} [setup.range]   a passage to loop: the session keeps to these bars
 * @param {Fingers} [setup.fingers]                   the fingers of the notes, by `renderRef`, where they are not the score's own or go before them (`finger`)
 */
export function createSession(setup) {
  const whole = setup.score;
  const hands = setup.hands ?? 'both';
  /** @type {InputCaps} */
  const caps = { ...EXACT, ...setup.caps };
  const mine = (/** @type {import('../score/model.js').ScoreNote} */ note) => hands === 'both' || note.hand === hands;

  /** @type {Fingers | null} */
  let fingers = setup.fingers ?? null;
  /**
   * The finger of a note as the strip is told it: the one handed in for the note, else the
   * score's own; and whether it was worked out for the note (`suggested`).
   * @param {import('../score/model.js').ScoreNote | undefined} note
   * @returns {{ finger: number | null, suggested?: boolean }}
   */
  const fingerOf = (note) => {
    if (!note) return { finger: null };
    const given = fingers?.get(note.renderRef);
    if (given) return given.from === 'model' ? { finger: given.finger, suggested: true } : { finger: given.finger };
    return { finger: note.finger ?? null };
  };
  /**
   * Of the notes that meet on one key, the one whose finger counts: one with a finger that
   * was not worked out before one with a finger that was.
   * @param {readonly import('../score/model.js').ScoreNote[]} notes
   */
  const fingered = (notes) => notes.find((note) => fingerOf(note).finger !== null && !fingerOf(note).suggested) ?? notes.find((note) => fingerOf(note).finger !== null);

  /** The bar of every note, counted from 0 along the file. */
  const barOf = new Map(setup.bars.flatMap((bar) => bar.notes.map((note) => /** @type {[string, number]} */ ([note.ref, bar.index]))));
  /** Every notehead of the file, as it is written. */
  const written = new Map(setup.bars.flatMap((bar) => bar.notes.map((note) => /** @type {[string, import('../score/musicxml.js').PrintedNote]} */ ([note.ref, note]))));
  /** The bar of every step; a step whose notes the file does not know stands in the bar of the step before. */
  /** @type {number[]} */
  const stepBar = [];
  for (const step of whole.steps) {
    const found = step.notes.map((note) => barOf.get(note.renderRef)).find((bar) => bar !== undefined);
    stepBar.push(found ?? stepBar.at(-1) ?? 0);
  }
  /** The steps the session keeps to: the passage that is looped, or the piece. */
  const span = setup.range ? loopSpan(stepBar, setup.range) : { from: 0, until: whole.steps.length };
  /** The piece as far as a run goes: it ends where the passage ends. */
  const score = span.until === whole.steps.length ? whole : { ...whole, steps: whole.steps.slice(0, span.until) };
  /** Where the passage's last bar ends, in quarter notes; the piece ends with its last note. */
  const ends = setup.range ? loopEnd(whole, stepBar, setup.range, span) : undefined;
  /** What a recording of the passage says beside the piece: where it ends. */
  const cut = span.until === whole.steps.length ? {} : { until: span.until };

  /** @type {Set<string>} */
  const played = new Set();
  /** @type {WrongMark[]} */
  let wrongs = [];
  let started = false;
  let from = span.from;
  const inTime = setup.mode === 'time';
  const free = setup.mode === 'free';
  /** Free mode: the events of the run, as they came. */
  /** @type {InputEvent[]} */
  let freeEvents = [];
  /** Free mode: what the run came to, once it was reviewed, and the tempo of its playing. */
  /** @type {Review | null} */
  let reviewed = null;
  /** @type {import('./pace.js').Pace | null} */
  let pace = null;
  /** In time: the engine of the run that was begun; none before `begin`. */
  /** @type {import('./time.js').TimeEngine | null} */
  let timer = null;
  /** In time: the last time the page told, and the step the music is at. */
  let clock = 0;
  let position = inTime ? nextExpectedStep(score, from, hands) : -1;
  /** @type {TimingMark[]} */
  let timings = [];
  /** In time: the step at which the music last went back (a repeat, a da capo); -1 while it has not. */
  let wentBack = -1;
  let engine = createWaitEngine(score, { hands, caps, from });
  let recorder = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, input: setup.input, ...cut });

  /** @param {number} step @returns {import('../score/model.js').ScoreNote[]} the notes the step asks for */
  const asked = (step) => (step === -1 ? [] : /** @type {import('../score/model.js').Step} */ (score.steps[step]).notes.filter((note) => mine(note) && !note.tiedFrom));

  /** @param {number} step */
  const nowOf = (step) => asked(step).map((note) => note.renderRef);

  /** How far back a note that still sounds is looked for, in steps. */
  const SOUNDING_STEPS = 32;
  /** A note counts as held into a step when it is written to last this much beyond the step's beginning, in quarter notes: a rounding in the file is no holding. */
  const HELD_BEYOND = 1 / 64;
  /**
   * The keys that sound when a step is waited for, going by the score: struck in an earlier
   * step and still held (whichever hand, since the other hand may be played along), tied
   * over into this step, or struck in the step before, which rings on. An input that listens
   * to sound needs them: their overtones lie where overtones of the keys waited for lie.
   * @param {number} step
   * @returns {number[]} lowest first; none of the keys waited for
   */
  const soundingAt = (step) => {
    if (step < 0) return [];
    const steps = score.steps;
    const here = /** @type {import('../score/model.js').Step} */ (steps[step]);
    const waited = new Set(asked(step).map((note) => note.pitch));
    /** @type {Set<number>} */
    const keys = new Set();
    for (const note of here.notes) if (note.tiedFrom) keys.add(note.pitch);
    for (let i = Math.max(0, step - SOUNDING_STEPS); i < step; i += 1) {
      const earlier = /** @type {import('../score/model.js').Step} */ (steps[i]);
      for (const note of earlier.notes) if (i === step - 1 || earlier.tQuarter + note.durQuarter > here.tQuarter) keys.add(note.pitch);
    }
    return [...keys].filter((pitch) => !waited.has(pitch)).sort((a, b) => a - b);
  };

  /**
   * The keys a hand that is practised keeps down while a step is played, going by the score:
   * struck in an earlier step and written to last beyond the beginning of this one, or tied
   * over into it. A note that ends where the step begins is let go there. The finger is the
   * one the key was struck with (a tie carries none of its own); the notes are the one struck
   * and what it is tied to as far as the step. Only what the run has struck counts: nothing
   * before the step it began at.
   * @param {number} step
   * @returns {(NowKey & { notes: string[] })[]} lowest first; none of the keys the step asks for
   */
  const downAt = (step) => {
    if (step < 0) return [];
    const steps = score.steps;
    const here = /** @type {import('../score/model.js').Step} */ (steps[step]);
    const pressed = new Set(asked(step).map((note) => note.pitch));
    /** @type {Map<number, { finger: number | null, suggested?: boolean, notes: string[] }>} how each key was last struck, and the notes it has sounded since */
    const struck = new Map();
    /** @type {Set<number>} the keys down */
    const down = new Set();
    for (let i = Math.max(0, from, step - SOUNDING_STEPS); i < step; i += 1) {
      const earlier = /** @type {import('../score/model.js').Step} */ (steps[i]);
      for (const note of earlier.notes) {
        if (!mine(note)) continue;
        if (!note.tiedFrom) struck.set(note.pitch, { ...fingerOf(note), notes: [note.renderRef] });
        else struck.get(note.pitch)?.notes.push(note.renderRef);
        // What a tie carries on lasts as long as its own note is written.
        if (earlier.tQuarter + note.durQuarter > here.tQuarter + HELD_BEYOND) down.add(note.pitch);
        else down.delete(note.pitch);
      }
    }
    // A tie that arrives with this step: the key stays down, and is not asked for.
    for (const note of here.notes) {
      if (!mine(note) || !note.tiedFrom) continue;
      // Tied from a note the run did not strike.
      if (from > step - SOUNDING_STEPS && !struck.has(note.pitch)) continue;
      down.add(note.pitch);
      struck.get(note.pitch)?.notes.push(note.renderRef);
    }
    return [...down]
      .filter((pitch) => !pressed.has(pitch))
      .sort((a, b) => a - b)
      .map((pitch) => ({ pitch, finger: null, notes: [], ...struck.get(pitch) }));
  };

  /**
   * A wrong key as the page shows it: beside the nearest of the notes waited for, as many
   * places above or below it as the key lies from it when written in the key of the bar.
   * The place is counted from that note as it is written, so whatever clef or octave sign the
   * note stands under holds for the wrong one too (a file names a note under an octave sign by
   * its sound, and the page moves it).
   * @param {{ step: number, pitch: number, certain: boolean }} decision
   * @returns {WrongMark | null} null where the file does not say how the note is written
   */
  function wrongMark(decision) {
    const near = asked(decision.step).toSorted((a, b) => Math.abs(a.pitch - decision.pitch) - Math.abs(b.pitch - decision.pitch) || a.pitch - b.pitch)[0];
    const anchor = near && written.get(near.renderRef);
    if (!near || !anchor) return null;
    const fifths = setup.bars[barOf.get(near.renderRef) ?? -1]?.fifths ?? score.meta.keySig;
    const spelling = spellInKey(decision.pitch, fifths);
    return { step: decision.step, pitch: decision.pitch, beside: near.renderRef, waited: asked(decision.step).map((note) => note.renderRef), lines: staffStep(spelling) - anchor.line, sign: accidentalIn(spelling, fifths), certain: decision.certain };
  }

  /** @param {number} step   a new run from this step, or the first after it that asks for something */
  function put(step) {
    // A passage that is looped is not left: from outside it the run begins at its top.
    from = setup.range && (step < span.from || step >= span.until) ? span.from : Math.max(0, step);
    const keys = engine.keys();
    engine = createWaitEngine(score, { hands, caps, from, keys });
    recorder = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, keys, input: setup.input, ...cut });
    freeEvents = [];
    reviewed = null;
    pace = null;
    played.clear();
    wrongs = [];
    started = false;
    timer = null;
    timings = [];
    wentBack = -1;
    position = inTime ? nextExpectedStep(score, from, hands) : -1;
  }

  /**
   * The music goes back to notes played before (a repeat, a da capo): from that bar on the
   * page is as printed again, and what lies before it stays played.
   * @param {number} next   the step the music is at now
   * @returns {{ cleared: boolean, wronged: boolean, timed: boolean }}
   */
  function goneBack(next) {
    if (!nowOf(next).some((ref) => played.has(ref))) return { cleared: false, wronged: false, timed: false };
    const back = stepBar[next] ?? 0;
    for (const ref of [...played]) {
      if ((barOf.get(ref) ?? back) >= back) played.delete(ref);
    }
    const kept = wrongs.filter((mark) => (barOf.get(mark.beside) ?? back) < back);
    const wronged = kept.length !== wrongs.length;
    wrongs = kept;
    const keptTimings = timings.filter((mark) => (barOf.get(mark.above) ?? back) < back);
    const timed = keptTimings.length !== timings.length;
    timings = keptTimings;
    return { cleared: true, wronged, timed };
  }

  /** @param {{ step: number, pitch: number, certain: boolean }} decision @returns {boolean} whether the wrong keys to show changed */
  function showWrong(decision) {
    if (wrongs.some((mark) => mark.step === decision.step && mark.pitch === decision.pitch)) return false;
    const mark = wrongMark(decision);
    if (!mark) return false;
    const here = wrongs.filter((other) => other.step === mark.step);
    wrongs = [...wrongs.filter((other) => here.length < WRONG_SHOWN || other !== here[0]), mark];
    return true;
  }

  /** @type {Change} */
  const NOTHING = Object.freeze({ decisions: [], moved: false, added: [], cleared: false, wronged: false, timed: false, began: false, finished: false });

  /**
   * Free mode: the run lined up with the music, its recording, and the tempo of its playing. Nothing of the session changes.
   * @param {readonly InputEvent[]} events
   */
  function judge(events) {
    const line = lineUpRun(events, score, { hands, since: span.from, from, certain: caps.wrongNotes === 'exact' });
    const made = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, input: setup.input, free: true, ...(span.from > 0 ? { since: span.from } : {}), ...cut });
    /** @type {Map<number, LineDecision[]>} */
    const answers = new Map();
    for (const { event, ...decision } of line.decisions) answers.set(event, [...(answers.get(event) ?? []), decision]);
    events.forEach((event, index) => made.record(event, answers.get(index) ?? []));
    const tempo = createPace();
    for (const visit of line.visits) {
      // From a step to the next, or past a note or two, is a pace; from anywhere else it is not.
      if (visit.kind !== 'next' && visit.kind !== 'skip') tempo.rest();
      const here = /** @type {import('../score/model.js').Step} */ (score.steps[visit.step]);
      tempo.add(visit.t, here.tQuarter, here.measure, barLengthQuarters({ ...score.meta, timeSig: here.timeSig ?? score.meta.timeSig }), visit.step);
    }
    return { line, made, tempo };
  }

  /** The note a mark over a step stands above: its highest. @param {number} step */
  const topOf = (step) => asked(step).toSorted((a, b) => b.pitch - a.pitch)[0]?.renderRef ?? null;

  /**
   * Where a note that is struck ends as written, in quarter notes: its own end, or the end of
   * what it is tied to.
   * @param {number} index   the step that strikes it
   * @param {import('../score/model.js').ScoreNote} note
   */
  const writtenEnd = (index, note) => {
    const steps = score.steps;
    let end = /** @type {import('../score/model.js').Step} */ (steps[index]).tQuarter + note.durQuarter;
    for (let i = index + 1; i < steps.length; i += 1) {
      const later = /** @type {import('../score/model.js').Step} */ (steps[i]);
      if (later.tQuarter > end + HELD_BEYOND) break;
      const tie = later.notes.find((one) => one.tiedFrom && one.pitch === note.pitch && one.hand === note.hand && Math.abs(later.tQuarter - end) <= HELD_BEYOND);
      if (tie) end = later.tQuarter + tie.durQuarter;
    }
    return end;
  };

  /** @param {number} step @returns {KeySpan[]} the keys a step strikes, with the span of their notes; lowest first */
  const spansOf = (step) =>
    asked(step)
      .map((note) => ({ pitch: note.pitch, ...fingerOf(note), from: /** @type {import('../score/model.js').Step} */ (score.steps[step]).tQuarter, until: writtenEnd(step, note), held: false }))
      .sort((a, b) => a.pitch - b.pitch);

  /**
   * The keys of the practised hands that are down at a place in the music, going by the
   * score: struck before a step and written to last beyond the place.
   * @param {number} before    the step before which they were struck
   * @param {number} quarter   the place, in quarter notes
   * @param {number} since     the step the playing began at: keys struck before it were not struck
   * @returns {KeySpan[]} lowest first
   */
  const downBy = (before, quarter, since) => {
    /** @type {Map<number, KeySpan>} */
    const down = new Map();
    for (let i = Math.max(0, since, before - SOUNDING_STEPS); i < before; i += 1) {
      for (const key of spansOf(i)) {
        if (key.until > quarter + HELD_BEYOND) down.set(key.pitch, { ...key, held: true });
        else down.delete(key.pitch);
      }
    }
    return [...down.values()].sort((a, b) => a.pitch - b.pitch);
  };

  /**
   * In time: what the engine decided, put on the page; and the music moved on if it is time.
   * @param {readonly TimeDecision[]} decisions
   * @returns {Change}
   */
  function timeChange(decisions) {
    const run = /** @type {import('./time.js').TimeEngine} */ (timer);
    /** @type {string[]} */
    const added = [];
    let wronged = false;
    let timed = false;
    let finished = false;
    /** A step of the pass before a repeat, settled after the music went back: its bar is as printed again. */
    const stale = (/** @type {number} */ step) => step < wentBack && (stepBar[step] ?? 0) >= (stepBar[wentBack] ?? 0);
    for (const decision of decisions) {
      if (decision.type === 'finished') finished = true;
      else if (decision.type === 'wrong') wronged = showWrong(decision) || wronged;
      else if (decision.type === 'hit' && !stale(decision.step)) {
        for (const note of asked(decision.step)) {
          if (note.pitch !== decision.pitch || played.has(note.renderRef)) continue;
          played.add(note.renderRef);
          added.push(note.renderRef);
        }
      } else if (decision.type === 'step' && !stale(decision.step)) {
        const above = asked(decision.step).toSorted((a, b) => b.pitch - a.pitch)[0];
        if (above) {
          timings = [...timings, { step: decision.step, above: above.renderRef, ms: decision.ms, verdict: decision.verdict, missed: decision.missed, share: decision.ms === null ? 0 : Math.max(-1, Math.min(1, decision.ms / REACH_MS)) }];
          timed = true;
        }
      }
    }
    // When the last step is settled the run is over, wherever the clock stands.
    const next = run.finished() ? -1 : run.at(clock);
    let moved = false;
    let cleared = false;
    if (next !== position) {
      moved = true;
      position = next;
      if (next !== -1) {
        const back = goneBack(next);
        cleared = back.cleared;
        if (cleared) wentBack = next;
        wronged = wronged || back.wronged;
        timed = timed || back.timed;
        if (cleared) added.length = 0;
      }
    }
    return { decisions, moved, added, cleared, wronged, timed, began: false, finished };
  }

  return {
    /**
     * The fingers of the notes from now on: what the keys carry is read from them when it is
     * asked for, so the run goes on as it is.
     * @param {Fingers | null} next
     */
    finger(next) {
      fingers = next;
    },

    /**
     * In time: a run begins, from where the session was put, with one bar counted in. Told
     * again, a new run begins there.
     * @param {{ t0: number, msPerQuarter: number }} start   the moment of the first click of the count-in, and how fast
     * @returns {import('./metronome.js').ClickPlan | null} where the metronome clicks, in quarter notes; `t0` is the moment of its `startQuarter`. Null in wait mode
     */
    begin(start) {
      if (!inTime) return null;
      const plan = clickPlan(score, from, ends);
      /** @type {Required<RunTime>} */
      const time = { t0: start.t0, msPerQuarter: start.msPerQuarter, startQuarter: plan.startQuarter, onTimeMs: ON_TIME_MS, reachMs: REACH_MS };
      timer = createTimeEngine(score, { ...time, hands, caps, from });
      recorder = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, input: setup.input, time, ...cut });
      played.clear();
      wrongs = [];
      timings = [];
      wentBack = -1;
      started = true;
      clock = time.t0;
      position = timer.at(clock);
      return plan;
    },
    /** In time: whether a run is on. */
    running: () => timer !== null && !timer.finished(),
    /**
     * In time: the page says what time it is.
     * @param {number} now   ms, on the clock of the input's events
     * @returns {Change}
     */
    tick(now) {
      if (!timer || timer.finished()) return NOTHING;
      const decisions = timer.advance(now);
      if (decisions.length > 0) recorder.record({ type: 'tick', t: now }, decisions);
      clock = Math.max(clock, now);
      return timeChange(decisions);
    },
    /**
     * @param {InputEvent} event
     * @returns {Change}
     */
    feed(event) {
      if (free) {
        // Nothing follows the playing: the event is kept. After a review the run is over.
        if (reviewed) return NOTHING;
        freeEvents.push({ ...event });
        const began = !started && event.type === 'on';
        if (event.type === 'on') started = true;
        return began ? { ...NOTHING, began: true } : NOTHING;
      }
      if (inTime) {
        // Before a run is begun, and after it, a key is not played to the music.
        if (!timer || timer.finished()) return NOTHING;
        const made = timer.feed(event);
        recorder.record(event, made);
        clock = Math.max(clock, event.t);
        return timeChange(made);
      }
      const decisions = engine.feed(event);
      recorder.record(event, decisions);
      const began = !started && event.type === 'on' && engine.step() !== -1;
      if (event.type === 'on') started = true;
      /** @type {string[]} */
      const added = [];
      let cleared = false;
      let moved = false;
      let finished = false;
      let wronged = false;
      let timed = false;
      for (const decision of decisions) {
        if (decision.type === 'finished') finished = true;
        if (decision.type === 'wrong') wronged = showWrong(decision) || wronged;
        if (decision.type !== 'step') continue;
        moved = true;
        // What lies between the step done and the next one asked for (ties, the other hand's notes) is passed with it.
        const until = decision.next === -1 ? score.steps.length : decision.next;
        for (let index = decision.step; index < until; index += 1) {
          for (const note of /** @type {import('../score/model.js').Step} */ (score.steps[index]).notes) {
            if (!mine(note) || played.has(note.renderRef)) continue;
            played.add(note.renderRef);
            added.push(note.renderRef);
          }
        }
        const back = goneBack(decision.next);
        if (back.cleared) {
          wronged = wronged || back.wronged;
          timed = timed || back.timed;
          added.length = 0;
          cleared = true;
        }
      }
      return { decisions, moved, added, cleared, wronged, timed, began, finished };
    },

    /**
     * Free mode: the run is over and is lined up with the music; what it came to is the session's view from now on (`view`,
     * `review`, the wrong keys and the marks over the steps). Asked again, or with nothing played, nothing happens.
     * @param {readonly InputEvent[]} [heard]   where the input only hears: the strikes it found in the run's sound, as events
     * @returns {Change} `finished` when there is a review
     */
    review(heard) {
      if (!free || reviewed) return NOTHING;
      const events = heard ? heard.map((event) => ({ ...event })) : freeEvents;
      const { line, made, tempo } = judge(events);
      if (line.visits.length === 0) return NOTHING;
      freeEvents = events;
      recorder = made;
      pace = tempo;
      started = true;
      wrongs = [];
      timings = [];
      const count = { played: 0, left: 0, unclear: 0, wrong: 0 };
      for (const decision of line.decisions) {
        if (decision.type === 'wrong') {
          count.wrong += 1;
          showWrong(decision);
        } else if (decision.type === 'step') count.played += 1;
        else if (decision.type === 'skip' || decision.type === 'unclear') {
          count[decision.type === 'skip' ? 'left' : 'unclear'] += 1;
          const above = topOf(decision.step);
          if (above) timings.push({ step: decision.step, above, ms: null, verdict: decision.type === 'skip' ? 'missed' : 'unclear', missed: decision.type === 'skip' ? decision.missed.length : 0, share: 0 });
        }
      }
      for (const step of tempo.pauses()) {
        const above = topOf(step);
        if (above) timings.push({ step, above, ms: null, verdict: 'paused', missed: 0, share: 0 });
      }
      const summary = tempo.summary();
      const slowest = summary.slowest && summary.bpm !== null && summary.slowest.bpm < SLOW_SHARE * summary.bpm ? summary.slowest : null;
      reviewed = {
        ...count,
        back: line.back,
        through: line.decisions.some((decision) => decision.type === 'finished'),
        pace: summary,
        slow: slowest ? { bars: setup.bars.filter((bar) => bar.number === slowest.measure).flatMap((bar) => bar.notes[0]?.ref ?? []), measure: slowest.measure, bpm: slowest.bpm } : null,
      };
      return { decisions: line.decisions, moved: false, added: [], cleared: false, wronged: true, timed: true, began: false, finished: true };
    },

    /** @returns {View} */
    view() {
      if (free) {
        // Nothing of the playing: the place the run was put at (where the app's own playing begins), and nothing to strike
        // or to listen for. After a review, what the run came to.
        const place = reviewed ? -1 : engine.step();
        return { step: place, now: nowOf(place), pitches: [], sounding: [], bar: place === -1 ? null : (stepBar[place] ?? null), played, started, finished: reviewed !== null, steps: reviewed?.played ?? 0, wrong: reviewed?.wrong ?? 0, wrongs, running: false, timings, timed: null, review: reviewed, keys: [], held: [], kept: [], names: [] };
      }
      const step = inTime ? position : engine.step();
      const summary = engine.summary();
      const timed = timer?.summary() ?? null;
      // In time the input is told the step whose keys may come now, which is not always the one the page points at.
      const asking = inTime ? (timer && !timer.finished() ? timer.asking(clock) : { step: -1, pitches: [] }) : { step, pitches: engine.expected() };
      const down = downAt(step);
      const toPress = inTime ? asked(step).map((note) => note.pitch).sort((a, b) => a - b) : asking.pitches;
      return {
        step,
        now: nowOf(step),
        pitches: asking.pitches,
        sounding: soundingAt(asking.step),
        bar: step === -1 ? null : (stepBar[step] ?? null),
        played,
        started,
        finished: inTime ? (timer?.finished() ?? false) : step === -1 && summary.steps > 0,
        steps: timed ? timed.steps : summary.steps,
        wrong: timed ? timed.wrong : summary.wrong,
        wrongs,
        running: timer !== null && !timer.finished(),
        timings,
        timed,
        review: null,
        keys: toPress.map((pitch) => ({ pitch, ...fingerOf(fingered(asked(step).filter((note) => note.pitch === pitch))) })),
        held: down.map(({ pitch, finger, suggested }) => (suggested ? { pitch, finger, suggested } : { pitch, finger })),
        kept: down.flatMap((key) => key.notes),
        names: asked(step)
          .toSorted((a, b) => a.pitch - b.pitch)
          .flatMap((note) => {
            const as = written.get(note.renderRef);
            return as ? [{ ref: note.renderRef, ...writtenName(as.line, as.alter) }] : [];
          }),
      };
    },

    /**
     * The notehead the music waits for on a key: of the notes of the practised hands that the
     * step strikes there, the one whose finger the key carries.
     * @param {number} pitch
     * @returns {import('../score/model.js').ScoreNote | null} none where the step strikes no such key, and in free mode
     */
    noteOn(pitch) {
      if (free) return null;
      const notes = asked(inTime ? position : engine.step()).filter((note) => note.pitch === pitch);
      return fingered(notes) ?? notes[0] ?? null;
    },

    /** The piece as far as a run goes: whole, or to the end of the passage that is looped. */
    score,

    /** The step a run begins at as the session stands. */
    from: () => from,

    /**
     * For a keyboard that goes by a clock: the keys of the practised hands with the span of
     * their notes, going by the score. Those the step strikes, and those struck before it that
     * are written to last beyond a place in the music (a tie lasts to the end of what it is tied
     * to). A key struck before and struck again by the step is there twice. Keys struck before
     * the playing began are not there: a run begun in the middle of the piece has not struck them.
     * @param {number} step      an index into the piece's steps; -1 after the last
     * @param {number} quarter   the place the music is at, in quarter notes
     * @param {number} [since]   the step the playing began at; the run's own beginning without it
     * @returns {KeySpan[]} the keys kept down first, then the keys struck, each lowest first
     */
    spans: (step, quarter, since = from) => [...downBy(step < 0 ? score.steps.length : step, quarter, since), ...spansOf(step)],

    /** Where a step stands in the music, in quarter notes. @param {number} step */
    quarterOf: (step) => score.steps[step]?.tQuarter ?? 0,

    /** A new run from the beginning of the piece, or of the passage that is looped. */
    fromTheTop() {
      put(span.from);
    },

    /**
     * A new run from a bar: from the first time the piece comes to it, or to a bar after it.
     * @param {number} bar   counted from 0 along the file
     */
    startAt(bar) {
      const step = stepBar.findIndex((at, index) => index >= span.from && at >= bar);
      put(step === -1 ? score.steps.length : step);
    },

    /**
     * A new run from a step: from it, or from the first after it that asks for something. The
     * player moved the place by hand, or the app moves it while it plays the piece.
     * @param {number} step   an index into the piece's steps
     */
    startAtStep(step) {
      put(Math.min(score.steps.length, Math.max(span.from, step)));
    },

    /**
     * Free mode, before the review: the page that was open when the run's first key was struck begins at this bar, so the
     * run is taken to have begun about there (the line-up may still find that it began elsewhere). The run stays as it is.
     * @param {number} bar   counted from 0 along the file
     */
    beganAt(bar) {
      if (!free || reviewed) return;
      const step = stepBar.findIndex((at, index) => index >= span.from && index < span.until && at >= bar);
      if (step !== -1) from = step;
    },

    /** What the run was, bar by bar, for the words after it. */
    summary: () => engine.summary(),

    /**
     * Free mode: the tempo of the run's playing, over all of it and bar by bar; of a run not reviewed, as it would be
     * lined up now. Null in the other modes.
     * @param {readonly InputEvent[]} [heard]   where the input only hears, and the run is not reviewed: its strikes
     */
    pace: (heard) => (!free ? null : (pace ?? judge(heard ?? freeEvents).tempo).summary()),

    /**
     * The run so far, to be saved and replayed; null while nothing was played. Of a run in free mode that is not reviewed: as
     * it would be lined up now.
     * @param {readonly InputEvent[]} [heard]   free mode, where the input only hears, and the run is not reviewed: its strikes
     * @returns {Recording | null}
     */
    recording(heard) {
      if (free && !reviewed) {
        const events = heard ?? freeEvents;
        return events.length === 0 ? null : judge(events).made.recording();
      }
      return recorder.length() === 0 ? null : recorder.recording();
    },
  };
}
