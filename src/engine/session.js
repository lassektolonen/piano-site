/**
 * A practice session: the engine, its recorder, and what the page shows of the playing
 * (docs/UI.md §4): where the music is, and which notes were played in this pass.
 *
 * In Practice the music waits at a step until its keys are struck. In Play (`mode: 'play'`)
 * nothing follows the playing: the run's events are kept, the page has nothing to show, and
 * when a review is asked for (`review`) the whole run is lined up with the music
 * (src/engine/lineup.js), and the tempo of the playing (src/engine/pace.js) and its pulse
 * (src/engine/pulse.js) are measured. The run is then over, and what it came to is on the
 * page: wrong keys, steps not played, and where the playing paused.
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
import { barLengthQuarters, expectedPitches, HELD_BEYOND, nextExpectedStep, writtenEnd } from '../score/model.js';
import { musicTime } from '../score/tempo.js';
import { againstClick } from './beat.js';
import { heardWell, lineUpRun } from './lineup.js';
import { loopEnd, loopSpan } from './loop.js';
import { clickPlan, measureOf } from './metronome.js';
import { BAR_SHARE, createPace } from './pace.js';
import { pulseOf } from './pulse.js';
import { createRecorder } from './recorder.js';
import { sectionsOf } from './sections.js';
import { createWaitEngine, EXACT } from './wait.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {ReadonlyMap<string, { finger: number, from: 'score' | 'set' | 'model' }>} Fingers   as `suggestFingering` gives them (src/score/fingering.js) */
/** @typedef {import('../score/musicxml.js').PrintedBar} PrintedBar */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */
/** @typedef {import('../input/source.js').InputCaps} InputCaps */
/** @typedef {import('./wait.js').Decision} Decision */
/** @typedef {import('./lineup.js').LineDecision} LineDecision */
/** @typedef {import('./recorder.js').Recording} Recording */

/** A step shows this many wrong keys at most; a further one takes the place of the first. */
export const WRONG_SHOWN = 4;

/**
 * @typedef {Object} WrongMark   a wrong key, as the page shows it (docs/UI.md §4)
 * @property {number} step       the step the music waited at
 * @property {number} pitch      the key that was struck
 * @property {string} beside     the note waited for that it is drawn beside: the nearest in pitch
 * @property {readonly string[]} waited   all the notes that were waited for at that step
 * @property {number} lines      how many places on the staff it stands above that note; below it, negative
 * @property {number} line       its own place on the staves, middle C 28 (`staffStep`)
 * @property {'sharp' | 'flat' | 'natural' | null} sign   the sign it needs in the key of its bar
 */

/**
 * @typedef {Object} StepMark   what a review found at a step, as the page shows it over the step (docs/UI.md §8, *Play, as built*)
 * @property {number} step
 * @property {string} above   the note it is drawn above: the step's highest
 * @property {'missed' | 'paused' | 'early' | 'late'} kind   the step was not played whole or was left out, with no wrong key in its place; the playing stopped before it; or it was struck clearly before or after its click
 */

/**
 * @typedef {Object} NowKey   a key to press now, or one to keep down
 * @property {number} pitch
 * @property {number | null} finger   the finger the score gives it
 * @property {boolean} [suggested]    the finger is one worked out for the note, not the score's own
 * @property {boolean} [struck]       of the keys to press now: it is struck and held already, and the music waits for others with it (`View.struck`)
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
 * @property {readonly string[]} struck   of the notes to play now, those whose keys are struck and held while the music waits for the others of the chord; none for an input that cannot say what is held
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
 * @property {readonly NowKey[]} before    the keys the score has down at the step that the run did not strike: struck before the step it began at and not yet at their written end, each with its finger; lowest first, none of the keys to press or of `held`
 * @property {readonly string[]} kept     the notes of those keys on the page, by the renderer's handles: each note struck and what it is tied to so far
 * @property {readonly NowName[]} names    the notes to play now by name, lowest first
 * @property {readonly StepMark[]} marks   Play: what the review found at the steps; another array whenever they change
 * @property {Review | null} review         Play: what the run came to, once it was reviewed; null before, and in Practice
 */

/**
 * @typedef {Object} Review   what a run in Play came to (docs/UI.md §8, *Play, as built*)
 * @property {boolean} heard     whether the run was heard well enough to say anything of it (`heardWell`); where not, nothing is marked
 * @property {number} played     steps played
 * @property {number} left       steps not played whole, or left out, with no wrong key in their place
 * @property {number} wrong      wrong keys
 * @property {number} back       times the playing went back
 * @property {boolean} through   the playing reached the last step
 * @property {import('./pace.js').PaceSummary} pace   the tempo of the playing
 * @property {import('./pulse.js').Pulse} pulse       how many of its notes came in their time
 * @property {{ early: number, late: number } | null | undefined} timing
 *   by the cable, of a run with the click: how many notes were struck clearly before their click and how many after it;
 *   null where the run was not played with its click; undefined where there was none, or too little was played to say
 * @property {readonly { ref: string, measure: number, bpm: number }[]} sections
 *   the tempo by sections where it was not one (`sectionsOf`), in the order of the page, each with a note of the bar it
 *   begins in, that bar as printed, and its tempo; none of a run that was played with its click
 */

/**
 * @typedef {Object} Change   what an event changed
 * @property {readonly (Decision | LineDecision)[]} decisions
 * @property {boolean} moved               the music waits somewhere else
 * @property {readonly string[]} added     notes that count as played from now on
 * @property {boolean} cleared             the music went back (a repeat, a da capo): the notes from there on are as printed again
 * @property {boolean} wronged             the wrong keys to show changed
 * @property {boolean} halved              which keys of the step waited for are struck and held changed, and the music still waits there
 * @property {boolean} began               this was the first key of the run
 * @property {boolean} finished            this ended the run
 */

/**
 * For every step whether the music goes back there: to an earlier bar, or to notes of the same
 * bar once more (a bar repeated by itself). Read off the order of the steps, so it does not
 * depend on what was played.
 * @param {readonly import('../score/model.js').Step[]} steps @param {readonly number[]} stepBar   the bar of every step
 * @returns {boolean[]}
 */
function wayBack(steps, stepBar) {
  /** @type {Set<string>} the notes of the bar the music is in, since it came there */
  let here = new Set();
  return steps.map((step, i) => {
    const bar = /** @type {number} */ (stepBar[i]);
    const before = stepBar[i - 1] ?? bar;
    const back = bar < before || (bar === before && step.notes.some((note) => here.has(note.renderRef)));
    if (back || bar !== before) here = new Set();
    for (const note of step.notes) here.add(note.renderRef);
    return back;
  });
}

/**
 * @param {Object} setup
 * @param {string} setup.app                          the app's version, for the recording
 * @param {{ id: string, title: string }} setup.piece
 * @param {Score} setup.score
 * @param {readonly PrintedBar[]} setup.bars          the bars of the file, which say where a note stands
 * @param {Hands} [setup.hands]
 * @param {Partial<InputCaps>} [setup.caps]
 * @param {string} [setup.input]                      what the input calls itself
 * @param {import('./recorder.js').Mode} [setup.mode]   Practice without it
 * @param {import('./loop.js').BarRange} [setup.range]   a passage to loop: the session keeps to these bars
 * @param {Fingers} [setup.fingers]                   the fingers of the notes, by `renderRef`, where they are not the score's own or go before them (`finger`)
 */
export function createSession(setup) {
  const whole = setup.score;
  /** Where a note stands in the time of the music, whose sections may have tempos of their own. */
  const time = musicTime(whole);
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
  /** Whether the music goes back at a step (a repeat, a da capo): to an earlier bar, or to notes of the same bar once more. */
  const goesBack = wayBack(whole.steps, stepBar);
  /** The steps the session keeps to: the passage that is looped, or the piece. */
  const span = setup.range ? loopSpan(stepBar, setup.range) : { from: 0, until: whole.steps.length };
  /** The piece as far as a run goes: it ends where the passage ends. */
  const score = span.until === whole.steps.length ? whole : { ...whole, steps: whole.steps.slice(0, span.until) };
  /** Where the passage's last bar ends, in quarter notes: there the metronome stops; the piece ends with its last note. */
  const ends = setup.range ? loopEnd(whole, stepBar, setup.range, span) : undefined;
  /** What a recording of the passage says beside the piece: where it ends. */
  const cut = span.until === whole.steps.length ? {} : { until: span.until };

  /** @type {Set<string>} */
  const played = new Set();
  /** @type {WrongMark[]} */
  let wrongs = [];
  let started = false;
  let from = span.from;
  const plays = setup.mode === 'play';
  /** Play: the events of the run, as they came. */
  /** @type {InputEvent[]} */
  let kept = [];
  /** Play: what the run came to, once it was reviewed, and the tempo of its playing. */
  /** @type {Review | null} */
  let reviewed = null;
  /** @type {import('./pace.js').Pace | null} */
  let pace = null;
  /** Practice: the tempo of the steps taken in the run, and the step that comes after the last of them. */
  /** @type {import('./pace.js').Pace | null} */
  let waitPace = null;
  /** @type {number | null} */
  let waitNext = null;
  /** And that last one. */
  /** @type {number | null} */
  let waitLast = null;
  /** @type {StepMark[]} */
  let marks = [];
  let engine = createWaitEngine(score, { hands, caps, from });
  let recorder = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, input: setup.input, ...cut });

  /** @param {number} step @returns {import('../score/model.js').ScoreNote[]} the notes the step asks for */
  const asked = (step) => (step === -1 ? [] : /** @type {import('../score/model.js').Step} */ (score.steps[step]).notes.filter((note) => mine(note) && !note.tiedFrom));

  /** @param {number} step */
  const nowOf = (step) => asked(step).map((note) => note.renderRef);

  /** How far back a note that still sounds is looked for, in steps. */
  const SOUNDING_STEPS = 32;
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
   * and what it is tied to as far as the step. Only what the run has struck counts, nothing
   * before the step it began at, unless asked from another step.
   * @param {number} step
   * @param {number} [since]   the step from which keys count as struck: the one the run began at
   * @returns {(NowKey & { notes: string[] })[]} lowest first; none of the keys the step asks for
   */
  const downAt = (step, since = from) => {
    if (step < 0) return [];
    const steps = score.steps;
    const here = /** @type {import('../score/model.js').Step} */ (steps[step]);
    const pressed = new Set(asked(step).map((note) => note.pitch));
    /** @type {Map<number, { finger: number | null, suggested?: boolean, notes: string[] }>} how each key was last struck, and the notes it has sounded since */
    const struck = new Map();
    /** @type {Set<number>} the keys down */
    const down = new Set();
    for (let i = Math.max(0, since, step - SOUNDING_STEPS); i < step; i += 1) {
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
      if (since > step - SOUNDING_STEPS && !struck.has(note.pitch)) continue;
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
   * @param {{ step: number, pitch: number }} decision
   * @returns {WrongMark | null} null where the file does not say how the note is written
   */
  function wrongMark(decision) {
    const near = asked(decision.step).toSorted((a, b) => Math.abs(a.pitch - decision.pitch) - Math.abs(b.pitch - decision.pitch) || a.pitch - b.pitch)[0];
    const anchor = near && written.get(near.renderRef);
    if (!near || !anchor) return null;
    const fifths = setup.bars[barOf.get(near.renderRef) ?? -1]?.fifths ?? score.meta.keySig;
    const spelling = spellInKey(decision.pitch, fifths);
    return { step: decision.step, pitch: decision.pitch, beside: near.renderRef, waited: asked(decision.step).map((note) => note.renderRef), lines: staffStep(spelling) - anchor.line, line: staffStep(spelling), sign: accidentalIn(spelling, fifths) };
  }

  /** @param {number} step   a new run from this step, or the first after it that asks for something */
  function put(step) {
    // A passage that is looped is not left: from outside it the run begins at its top.
    from = setup.range && (step < span.from || step >= span.until) ? span.from : Math.max(0, step);
    const keys = engine.keys();
    engine = createWaitEngine(score, { hands, caps, from, keys });
    recorder = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, keys, input: setup.input, ...cut });
    kept = [];
    reviewed = null;
    pace = null;
    waitPace = null;
    waitNext = null;
    waitLast = null;
    played.clear();
    wrongs = [];
    started = false;
    marks = [];
  }

  /**
   * The music comes to a step. Where it goes back there (a repeat, a da capo), the page is as
   * printed again from that bar on, whatever was played or missed the time before, and what
   * lies before it stays played.
   * @param {number} next   the step the music is at now
   * @returns {{ cleared: boolean, wronged: boolean }}
   */
  function goneBack(next) {
    if (!goesBack[next]) return { cleared: false, wronged: false };
    const back = stepBar[next] ?? 0;
    for (const ref of [...played]) {
      if ((barOf.get(ref) ?? back) >= back) played.delete(ref);
    }
    const stay = wrongs.filter((mark) => (barOf.get(mark.beside) ?? back) < back);
    const wronged = stay.length !== wrongs.length;
    wrongs = stay;
    return { cleared: true, wronged };
  }

  /** @param {{ step: number, pitch: number }} decision @returns {boolean} whether the wrong keys to show changed */
  function showWrong(decision) {
    if (wrongs.some((mark) => mark.step === decision.step && mark.pitch === decision.pitch)) return false;
    const mark = wrongMark(decision);
    if (!mark) return false;
    const here = wrongs.filter((other) => other.step === mark.step);
    wrongs = [...wrongs.filter((other) => here.length < WRONG_SHOWN || other !== here[0]), mark];
    return true;
  }

  /** The keys of the step waited for that are struck and held: what an input that cannot say what is held heard has passed. */
  const struckOf = () => (caps.noteOff ? engine.struck() : []);

  /** @type {Change} */
  const NOTHING = Object.freeze({ decisions: [], moved: false, added: [], cleared: false, wronged: false, halved: false, began: false, finished: false });

  /**
   * Whether the page lets the tempo go between two steps, the first played before the second.
   * @param {number | undefined} before @param {number} step
   */
  const freeBetween = (before, step) => {
    const [left, right] = [before, step].map((index) => score.steps[index ?? -1]?.tQuarter);
    return left !== undefined && right !== undefined && time.bendsIn(left, right);
  };
  /** The same for each step of a run, on the way to it from the one played before it. @param {import('./lineup.js').LineUp['visits']} visits */
  const freeOf = (visits) => visits.map(({ step }, i) => freeBetween(visits[i - 1]?.step, step));

  /**
   * Play: the run lined up with the music, its recording, and the tempo and the pulse of its playing. Nothing of the session changes.
   * @param {readonly InputEvent[]} events
   * @param {import('./beat.js').RunClick | null} [click]   the click that went on through the run, for the recording
   */
  function judge(events, click = null) {
    const line = lineUpRun(events, score, { hands, since: span.from, from, certain: caps.wrongNotes === 'exact' });
    const made = createRecorder({ app: setup.app, piece: setup.piece, score: whole, hands, from, caps, input: setup.input, mode: 'play', ...(span.from > 0 ? { since: span.from } : {}), ...cut, ...(click ? { click } : {}) });
    /** @type {Map<number, LineDecision[]>} */
    const answers = new Map();
    for (const { event, ...decision } of line.decisions) answers.set(event, [...(answers.get(event) ?? []), decision]);
    events.forEach((event, index) => made.record(event, answers.get(index) ?? []));
    const tempo = createPace();
    const free = freeOf(line.visits);
    line.visits.forEach((visit, i) => {
      // From a step to the next, or past a note or two, is a pace; from anywhere else it is not.
      if (visit.kind !== 'next' && visit.kind !== 'skip') tempo.rest();
      const here = /** @type {import('../score/model.js').Step} */ (score.steps[visit.step]);
      tempo.add(visit.t, here.tQuarter, here.measure, barLengthQuarters({ ...score.meta, timeSig: here.timeSig ?? score.meta.timeSig }), visit.step, time.placeOf(here.tQuarter), free[i]);
    });
    const pulse = pulseOf(line.visits.map(({ t, step, kind }, i) => ({ t, quarter: time.placeOf(/** @type {import('../score/model.js').Step} */ (score.steps[step]).tQuarter), goesOn: kind === 'next' || kind === 'skip', free: free[i] })));
    return { line, made, tempo, pulse };
  }

  /**
   * Play: how the steps of a run fell against its click, by step: of a step played more than once, the last time.
   * @param {import('./lineup.js').LineUp} line @param {ReadonlySet<number>} stops   the steps the playing stopped before
   * @param {import('./beat.js').RunClick} click
   * @returns {Map<number, 'on' | 'early' | 'late' | null> | null | undefined} null where the run was not played with the click, undefined where too little was played to say
   */
  function heldToClick(line, stops, click) {
    const free = freeOf(line.visits);
    const timing = againstClick(
      line.visits.map(({ t, step, kind }, i) => {
        const here = /** @type {import('../score/model.js').Step} */ (score.steps[step]);
        return { t, quarter: time.placeOf(here.tQuarter), beat: measureOf(here.timeSig ?? score.meta.timeSig).every * time.shareAt(here.tQuarter), goesOn: (kind === 'next' || kind === 'skip') && !stops.has(step), free: free[i] };
      }),
      { ...click, startQuarter: time.placeOf(click.startQuarter) },
    );
    if (!timing) return undefined;
    return timing.with ? new Map(line.visits.map(({ step }, i) => [step, timing.notes[i] ?? null])) : null;
  }

  /**
   * Play: the tempo of a run by the sections of the page. A step played more than once counts the last time, and a bar
   * that the music comes to twice (a repeat) with both.
   * @param {import('./pace.js').Pace} tempo
   * @returns {Review['sections']} none where the tempo was one
   */
  function sectionsPlayed(tempo) {
    /** @type {Map<number, { from: number, quarters: number, ms: number }>} */
    const last = new Map();
    for (const one of tempo.paces()) if (!one.pause) last.set(one.from, one);
    /** @type {Map<number, { bar: number, quarters: number, ms: number }>} */
    const bars = new Map();
    for (const { from: step, quarters, ms } of last.values()) {
      const bar = /** @type {number} */ (stepBar[step]);
      const sum = bars.get(bar) ?? { bar, quarters: 0, ms: 0 };
      bars.set(bar, { bar, quarters: sum.quarters + quarters, ms: sum.ms + ms });
    }
    const long = (/** @type {number} */ bar) => barLengthQuarters({ ...score.meta, timeSig: score.steps[stepBar.indexOf(bar)]?.timeSig ?? score.meta.timeSig });
    const sections = sectionsOf([...bars.values()].filter((one) => one.quarters >= BAR_SHARE * long(one.bar)).sort((a, b) => a.bar - b.bar));
    if (sections.length < 2) return [];
    return sections.flatMap(({ first, bpm }) => {
      const bar = setup.bars.find((one) => one.index === first);
      return bar?.notes[0] ? [{ ref: bar.notes[0].ref, measure: bar.number, bpm }] : [];
    });
  }

  /** The note a mark over a step stands above: its highest. @param {number} step */
  const topOf = (step) => asked(step).toSorted((a, b) => b.pitch - a.pitch)[0]?.renderRef ?? null;

  /** @param {number} step @returns {KeySpan[]} the keys a step strikes, with the span of their notes; lowest first */
  const spansOf = (step) =>
    asked(step)
      .map((note) => ({ pitch: note.pitch, ...fingerOf(note), from: /** @type {import('../score/model.js').Step} */ (score.steps[step]).tQuarter, until: writtenEnd(score, step, note), held: false }))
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
     * Where the metronome clicks for a run from where the session was put: one bar counted in, then every beat, to the end
     * of the piece or of the passage. In quarter notes; `startQuarter` is the first click of the count-in.
     * @returns {import('./metronome.js').ClickPlan}
     */
    clicks: () => clickPlan(score, from, ends),

    /**
     * @param {InputEvent} event
     * @returns {Change}
     */
    feed(event) {
      if (plays) {
        // Nothing follows the playing: the event is kept. After a review the run is over.
        if (reviewed) return NOTHING;
        kept.push({ ...event });
        const began = !started && event.type === 'on';
        if (event.type === 'on') started = true;
        return began ? { ...NOTHING, began: true } : NOTHING;
      }
      const struckBefore = struckOf().join();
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
      for (const decision of decisions) {
        if (decision.type === 'finished') finished = true;
        if (decision.type === 'wrong') wronged = showWrong(decision) || wronged;
        if (decision.type !== 'step') continue;
        moved = true;
        // The player's tempo: from a step to the one that came next is a pace; across a step put elsewhere it is not.
        waitPace ??= createPace();
        if (waitNext !== null && decision.step !== waitNext) waitPace.rest();
        const here = /** @type {import('../score/model.js').Step} */ (score.steps[decision.step]);
        waitPace.add(decision.t, here.tQuarter, here.measure, barLengthQuarters({ ...score.meta, timeSig: here.timeSig ?? score.meta.timeSig }), decision.step, time.placeOf(here.tQuarter), freeBetween(waitLast ?? undefined, decision.step));
        waitLast = decision.step;
        waitNext = decision.next;
        const turn = (/** @type {number} */ step) => {
          const back = goneBack(step);
          wronged = wronged || back.wronged;
          cleared = cleared || back.cleared;
        };
        // What lies between the step done and the next one asked for (ties, the other hand's notes) is passed with it.
        const until = decision.next === -1 ? score.steps.length : decision.next;
        for (let index = decision.step; index < until; index += 1) {
          if (index > decision.step) turn(index);
          for (const note of /** @type {import('../score/model.js').Step} */ (score.steps[index]).notes) {
            if (!mine(note) || played.has(note.renderRef)) continue;
            played.add(note.renderRef);
            added.push(note.renderRef);
          }
        }
        if (decision.next !== -1) turn(decision.next);
      }
      // A page cleared is painted anew, from all that is played.
      if (cleared) added.length = 0;
      return { decisions, moved, added, cleared, wronged, halved: !moved && struckOf().join() !== struckBefore, began, finished };
    },

    /**
     * Play: the run is over and is lined up with the music; what it came to is the session's view from now on (`view`,
     * `review`, the wrong keys and the marks over the steps). Asked again, or with nothing played, nothing happens.
     * @param {readonly InputEvent[]} [heard]   where the input only hears: the strikes it found in the run's sound, as events
     * @param {import('./beat.js').RunClick | null} [click]   the click that went on through the run
     * @returns {Change} `finished` when there is a review
     */
    review(heard, click = null) {
      if (!plays || reviewed) return NOTHING;
      const events = heard ? heard.map((event) => ({ ...event })) : kept;
      const { line, made, tempo, pulse } = judge(events, click);
      if (line.visits.length === 0) return NOTHING;
      kept = events;
      recorder = made;
      pace = tempo;
      started = true;
      wrongs = [];
      marks = [];
      // Not heard well enough: that is all there is to say, and nothing is marked.
      const well = heardWell(line.decisions);
      // A mistake is told once: a step with a wrong key in its place has the wrong key, and is not left out as well.
      const count = { played: 0, left: 0, wrong: 0 };
      for (const decision of well ? line.decisions : []) {
        if (decision.type === 'wrong') {
          count.wrong += 1;
          showWrong(decision);
        } else if (decision.type === 'step') count.played += 1;
        else if (decision.type === 'skip' && decision.wrong === 0) {
          count.left += 1;
          const above = topOf(decision.step);
          if (above) marks.push({ step: decision.step, above, kind: 'missed' });
        }
      }
      const stops = new Set(well ? tempo.pauses() : []);
      for (const step of stops) {
        const above = topOf(step);
        if (above) marks.push({ step, above, kind: 'paused' });
      }
      // Early and late: of the steps played whole with no wrong key, and not of the one a stop came before, which says it already.
      const held = well && click && caps.wrongNotes === 'exact' ? heldToClick(line, stops, click) : undefined;
      const fell = { early: 0, late: 0 };
      for (const decision of held ? line.decisions : []) {
        if (decision.type !== 'step' || decision.wrong > 0 || stops.has(decision.step)) continue;
        const kind = held?.get(decision.step);
        const above = topOf(decision.step);
        if (!above || (kind !== 'early' && kind !== 'late')) continue;
        fell[kind] += 1;
        marks.push({ step: decision.step, above, kind });
      }
      reviewed = {
        heard: well,
        ...count,
        back: line.back,
        through: line.decisions.some((decision) => decision.type === 'finished'),
        pace: tempo.summary(),
        pulse,
        timing: held ? fell : held,
        sections: well && !held ? sectionsPlayed(tempo) : [],
      };
      return { decisions: line.decisions, moved: false, added: [], cleared: false, wronged: true, halved: false, began: false, finished: true };
    },

    /** @returns {View} */
    view() {
      if (plays) {
        // Nothing of the playing: the place the run was put at (where the app's own playing begins), and nothing to strike
        // or to listen for. After a review, what the run came to.
        const place = reviewed ? -1 : engine.step();
        return { step: place, now: nowOf(place), pitches: [], struck: [], sounding: [], bar: place === -1 ? null : (stepBar[place] ?? null), played, started, finished: reviewed !== null, steps: reviewed?.played ?? 0, wrong: reviewed?.wrong ?? 0, wrongs, marks, review: reviewed, keys: [], held: [], before: [], kept: [], names: [] };
      }
      const step = engine.step();
      const summary = engine.summary();
      const down = downAt(step);
      // The keys the score has down here that the run did not strike: begun again in the middle of a note.
      const before = from > 0 ? downAt(step, 0).filter((key) => !down.some((one) => one.pitch === key.pitch)) : [];
      const pitches = engine.expected();
      const struck = new Set(struckOf());
      return {
        step,
        now: nowOf(step),
        pitches,
        struck: asked(step).filter((note) => struck.has(note.pitch)).map((note) => note.renderRef),
        sounding: soundingAt(step),
        bar: step === -1 ? null : (stepBar[step] ?? null),
        played,
        started,
        finished: step === -1 && summary.steps > 0,
        steps: summary.steps,
        wrong: summary.wrong,
        wrongs,
        marks,
        review: null,
        keys: pitches.map((pitch) => ({ pitch, ...fingerOf(fingered(asked(step).filter((note) => note.pitch === pitch))), ...(struck.has(pitch) ? { struck: true } : {}) })),
        held: down.map(({ pitch, finger, suggested }) => (suggested ? { pitch, finger, suggested } : { pitch, finger })),
        before: before.map(({ pitch, finger, suggested }) => (suggested ? { pitch, finger, suggested } : { pitch, finger })),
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
     * @returns {import('../score/model.js').ScoreNote | null} none where the step strikes no such key, and in Play
     */
    noteOn(pitch) {
      if (plays) return null;
      const notes = asked(engine.step()).filter((note) => note.pitch === pitch);
      return fingered(notes) ?? notes[0] ?? null;
    },

    /** The piece as far as a run goes: whole, or to the end of the passage that is looped. */
    score,

    /** The step a run begins at as the session stands. */
    from: () => from,

    /** How many steps ask for keys from there to the end of the piece, or of the passage. */
    asks: () => score.steps.reduce((sum, _, index) => sum + (index >= from && asked(index).length > 0 ? 1 : 0), 0),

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

    /** The keys that a run from a bar (`startAt`) would wait for first, lowest first. @param {number} bar */
    firstAt(bar) {
      const at = stepBar.findIndex((of, index) => index >= span.from && of >= bar);
      const step = at === -1 ? -1 : nextExpectedStep(score, at, hands);
      return step === -1 ? [] : expectedPitches(score, step, hands);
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
     * Play, before the review: the page that was open when the run's first key was struck begins at this bar, so the
     * run is taken to have begun about there (the line-up may still find that it began elsewhere). The run stays as it is.
     * @param {number} bar   counted from 0 along the file
     */
    beganAt(bar) {
      if (!plays || reviewed) return;
      const step = stepBar.findIndex((at, index) => index >= span.from && index < span.until && at >= bar);
      if (step !== -1) from = step;
    },

    /** The time of the music, for whoever plays or clicks it by a clock. */
    time,

    /**
     * The piece's own tempo at the top of a page, or where the music waits; the main one once it is over.
     * @param {number | null} [bar]   the page's first bar, counted from 0 along the file
     */
    tempoAt(bar = null) {
      const at = bar === null ? engine.step() : stepBar.findIndex((other) => other >= bar);
      const step = score.steps[at];
      return step ? time.bpmAt(step.tQuarter) : score.meta.tempoBpm;
    },

    /** What the run was, bar by bar, for the words after it. */
    summary: () => engine.summary(),

    /**
     * The tempo of the run's playing, over all of it and bar by bar, as at the piece's main tempo. In Play: of a run not reviewed, as it would be lined
     * up now. In Practice: of the steps taken so far; null before any.
     * @param {readonly InputEvent[]} [heard]   Play, where the input only hears, and the run is not reviewed: its strikes
     */
    pace: (heard) => (plays ? (pace ?? judge(heard ?? kept).tempo).summary() : (waitPace?.summary() ?? null)),

    /** Play: how many of the run's notes came in their time; of a run not reviewed, as it would be lined up now. Null in Practice. */
    pulse: () => (plays ? (reviewed?.pulse ?? judge(kept).pulse) : null),

    /** Practice: the tempo of the latest steps taken (`recent` in pace.js), quarter notes to the minute, as it is where the music waits; null while too few were, and in Play. */
    tempoNow() {
      const recent = plays ? null : (waitPace?.recent() ?? null);
      const here = score.steps[engine.step()] ?? score.steps.at(-1);
      return recent === null || !here ? null : recent / time.shareAt(here.tQuarter);
    },

    /**
     * The run so far, to be saved and replayed; null while nothing was played. Of a run in Play that is not reviewed: as
     * it would be lined up now.
     * @param {readonly InputEvent[]} [heard]   Play, where the input only hears, and the run is not reviewed: its strikes
     * @returns {Recording | null}
     */
    recording(heard) {
      if (plays && !reviewed) {
        const events = heard ?? kept;
        return events.length === 0 ? null : judge(events).made.recording();
      }
      return recorder.length() === 0 ? null : recorder.recording();
    },
  };
}
