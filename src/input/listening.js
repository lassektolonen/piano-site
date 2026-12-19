/**
 * Listening: sound in, "the keys waited for were struck" out. The ear (ear.js) and the
 * judgement (detect.js) put together as the app uses them, with the time of what was heard
 * and the level of the sound. This is what runs in the listening worker
 * (listen-worker.js); it is kept apart from the worker so that it can be tested.
 *
 * **Time.** Sound carries no clock. Whoever hands over a block says when its last sample
 * arrived, in ms on the page's `performance.now()` base; a frame of the ear ends so many
 * samples before the end of the block and is timed from there. So the time of a yes is the
 * time at which the page could first have known, the way of the sound into the page included.
 * A stamp can be late (the page was busy) and is never early. One late stamp makes one late
 * time; nothing is smoothed. Time mode needs the line under the stamps that
 * spike S2 fits; wait mode does not.
 *
 * **The same question twice.** The page says what it waits for whenever it paints. The same
 * keys asked for again, with no yes in between, are the same question and change nothing.
 * After a yes, the next keys are a new question even when they are the same keys: a note
 * played twice.
 *
 * **Learned notes.** Given a listening by the learned notes of the piano (note-listening.js),
 * the question is put to it as well, and the keys count as struck at the first yes of the two
 * judgements (`by: 'either'`), or at its yes alone once it can answer (`by: 'notes'`; until then
 * the rules answer). Whichever answered, the step taken is told to it, so that it learns a key
 * that no run has learned; and the key of a tuning run, once heard, is learned from its strike.
 *
 * **A run heard afterwards.** Given the hearing of a run (run-hearing.js), every block of sound
 * goes to it as well, at the ear's rate and with its time; what it keeps is asked of it by
 * whoever made it.
 *
 * **Where a key sounds.** Beside the judgement, one key at a time is listened for by itself
 * and measured (key-hearing.js): the key a tuning run asks for (`measure`), or else the key
 * that is waited for and has not been taken (of several, the lowest). The answer says where the key sounds
 * (`key`), whatever the judgement made of it: a piano that is not where the ear listens is
 * known by keys that sound, each in its place, and are not taken.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { createDetector, LISTENING } from './detect.js';
import { createFrontEnd, LISTENING_EAR } from './ear.js';
import { createKeyHearing } from './key-hearing.js';
import { createResampler } from './resample.js';

/** How often the level is reported, in ms of sound. */
/** The rate the detector hears at, Hz: the rate it was measured at (spike S2). Sound at another rate is brought to it. */
export const LISTENING_RATE = 44_100;

export const LEVEL_EVERY_MS = 100;
/** Sound under this is silence, dB under full scale. */
export const SILENCE_DB = -100;
/** Under this nothing sounds that a key could be measured from, dB under full scale. */
const QUIET_DB = -80;
/** For this long after a key is taken it is listened for by itself, ms: the lowest keys take 0.7 s of their sound to measure. */
const TAKEN_MS = 800;
/** The room's level follows the sound down at once and up by this many dB a second: what stays loud for long is the room. */
const ROOM_RISE_DB_PER_S = 1.5;
/**
 * With the learned notes beside them, the rules are asked about a step this long after the step
 * before was taken, ms: in that time the sound of the step before still swells and fades
 * (on the recordings, again 0.2–0.3 s after the strike), and the lenient rules can take that for a key.
 * The learned notes are asked at once.
 */
export const RULES_AFTER_MS = 150;

/**
 * @typedef {Object} Heard
 * @property {readonly number[]} pitches   the keys that were waited for and count as struck
 * @property {number} t                    ms, on the base of the stamps
 */

/**
 * @typedef {Object} Level
 * @property {number} db      the loudest tenth of a second's level since the last report, dB under full scale (RMS)
 * @property {number} peak    the largest sample since the last report, 0–1 (1: the input clips)
 * @property {number} room    what the level settles to when nothing is played, dB under full scale
 */

/**
 * @typedef {Object} KeyHeard   a key that has just been struck, and where it sounds
 * @property {number} pitch              MIDI note number
 * @property {number} cents              its fundamental against equal temperament at A 440
 * @property {number | null} stiffness   its string's inharmonicity; null when too few partials told it
 * @property {number[]} partials         the numbers of the partials it was measured from
 * @property {boolean} run               it was asked for by `measure`; otherwise it is the key waited for (of several, the lowest)
 * @property {boolean} taken             the key was waited for and taken, and was measured in the moments after; false: it was not taken when it was measured, or it is a run's
 */

/**
 * @typedef {Object} Listening
 * @property {(pitches: readonly number[], sounding?: readonly number[]) => void} expect
 * @property {(pitch: number | null) => void} measure
 *   A tuning run asks for this key, until it asks for another or for none. Asked for again, the same key is listened for anew.
 * @property {(pitch: number | null) => void} learnKey
 *   A key to learn by itself (a run over every key): it is looked for until it is struck, and then learned (`learnt`).
 * @property {(samples: Float32Array, stamp: number) => { heard: Heard | null, level: Level | null, key: KeyHeard | null, learnt: number | null, notes: import('./notes.js').Learned | null }} push
 *   One channel of sound, and when its last sample arrived. `level` is given every LEVEL_EVERY_MS of sound.
 *   `key`: the key listened for by itself was struck; for a run once for each asking, otherwise for each strike.
 *   `learnt`: the key asked for by `learnKey` was struck and learned. `notes`: what was learned, when it is new.
 * @property {() => number} seconds   of sound heard
 */

/** @param {number} power   mean square @returns {number} dB under full scale */
const decibels = (power) => (power > 1e-10 ? Math.max(SILENCE_DB, 10 * Math.log10(power)) : SILENCE_DB);

/**
 * @param {Object} setup
 * @param {number} setup.sampleRate
 * @param {Partial<import('./detect.js').DetectorOptions>} [setup.setting]   how strict; the app's by default
 * @param {import('./ear.js').Tuning | null} [setup.tuning]   the piano's own tuning (tuning.js); none: concert pitch
 * @param {import('./note-listening.js').NoteListening | null} [setup.notes]   listening by the learned notes; none: the rules alone
 * @param {'either' | 'notes'} [setup.by]   which judgement takes a step: the first of the two, or the learned notes once they can answer
 * @param {number} [setup.rulesAfterMs]   with the learned notes, the rules are asked about a step this long after the step before was taken
 * @param {import('./run-hearing.js').RunHearing | null} [setup.run]   the hearing of a run that is judged afterwards; none: nothing is kept
 * @returns {Listening}
 */
export function createListening({ sampleRate, setting = LISTENING, tuning = null, notes = null, by = 'either', rulesAfterMs = RULES_AFTER_MS, run: runHearing = null }) {
  // The detector hears one rate, whatever the device gives (resample.js).
  const resampler = createResampler(sampleRate, LISTENING_RATE);
  const ear = createFrontEnd(LISTENING_RATE, LISTENING_EAR, tuning);
  const detector = createDetector(ear.table, setting);
  const levelEvery = Math.max(1, Math.round((LEVEL_EVERY_MS / 1000) * sampleRate));

  let samplesHeard = 0;
  /** Samples given to the ear, at its rate. */
  let earHeard = 0;
  /** @type {readonly number[]} what is waited for */
  let asked = [];
  /** Whether the question that is open has been answered: then the next one is new whatever it asks for. */
  let answered = true;
  /** @type {readonly number[]} the keys of the question answered last, while the next follows it: the step before */
  let before = [];
  /** The question the rules are asked later (`RULES_AFTER_MS`): from this sample of the ear on. */
  let rulesLater = /** @type {{ at: number, keys: number[], previous: readonly number[], sounding: readonly number[] } | null} */ (null);
  const rulesAfter = Math.round((rulesAfterMs / 1000) * LISTENING_RATE);

  let sum = 0;
  let counted = 0;
  let peak = 0;
  let room = SILENCE_DB;
  let roomKnown = false;
  /** The level of the last tenth of a second: where there is nothing at all, no key is measured. */
  let lately = 0;

  const keys = createKeyHearing(LISTENING_RATE);
  // A second hearing, of the same sound, for the key that has just been taken: where it sounds says whether the piano
  // is still where the app listens. It is listened for from the yes for `TAKEN_MS`; the first hearing is by then with
  // the next key that is waited for.
  const takenKeys = createKeyHearing(LISTENING_RATE);
  /** Samples of the ear for which the key just taken is still listened for. */
  let takenLeft = 0;
  /** @type {KeyHeard[]} keys heard and not yet told: one is told with each block */
  const told = [];
  /** @type {number | null} the key a tuning run asks for */
  let run = null;
  /** The key to listen for by itself: the run's, or else the key that is waited for, the lowest of several (the one whose partials the others cover least). */
  const listenFor = () => keys.ask(run ?? (asked.length > 0 && !answered ? /** @type {number} */ (asked[0]) : null));

  return {
    seconds: () => samplesHeard / sampleRate,

    measure(pitch) {
      run = pitch;
      notes?.runAsks(pitch);
      if (run !== null) {
        takenKeys.ask(null);
        takenLeft = 0;
      }
      listenFor();
    },

    expect(pitches, sounding = []) {
      const wanted = [...new Set(pitches)].sort((a, b) => a - b);
      const same = wanted.length === asked.length && wanted.every((pitch, i) => pitch === asked[i]);
      if (same && !answered) return;
      // The step before is the one just answered; a question put otherwise (the place moved) has none.
      const previous = answered ? before : [];
      const askedBefore = asked;
      asked = wanted;
      answered = wanted.length === 0;
      before = [];
      // A step that follows one just taken: with the learned notes answering, the rules wait for the sound of that one to settle.
      rulesLater = null;
      if (by === 'either' && rulesAfter > 0 && notes?.ready() && previous.length > 0 && wanted.length > 0) {
        detector.expect([]);
        rulesLater = { at: earHeard + rulesAfter, keys: wanted, previous: askedBefore, sounding };
      } else detector.expect(wanted, askedBefore, sounding);
      notes?.expect(wanted, sounding, previous);
      if (run === null) listenFor();
    },

    learnKey(pitch) {
      notes?.ask(pitch);
    },

    push(samples, stamp) {
      /** @type {Heard | null} */
      let heard = null;
      /** @type {Level | null} */
      let level = null;
      const forEar = resampler.push(samples);
      earHeard += forEar.length;
      runHearing?.push(forEar, stamp - resampler.lagMs());
      // Before the judgement hears this sound: a key that is taken in it was not measured as one that is not.
      const measured = keys.push(forEar, lately > QUIET_DB);
      // A run's key, heard: the learned notes learn it from its strike.
      if (measured && run !== null) notes?.learnRun(measured.pitch);
      if (measured) {
        told.push({ pitch: measured.pitch, cents: measured.cents, stiffness: measured.stiffness, partials: measured.partials, run: run !== null, taken: false });
        // A key that is waited for and not taken may be struck again and again: each strike is told. A run asks anew itself.
        if (run === null) keys.again();
      }
      const after = takenKeys.push(forEar, lately > QUIET_DB);
      if (after) told.push({ pitch: after.pitch, cents: after.cents, stiffness: after.stiffness, partials: after.partials, run: false, taken: true });
      if (takenLeft > 0) {
        takenLeft -= forEar.length;
        if (takenLeft <= 0 || after) {
          takenKeys.ask(null);
          takenLeft = 0;
        }
      }
      // Both judgements hear the same sound, counted from the same first sample: the frame of each yes ends at a sample of it.
      const byNotes = notes ? notes.push(forEar) : null;
      const notesAnswer = notes !== null && notes.ready();
      /** @type {number | null} */
      let rulesYes = null;
      for (const frame of ear.push(forEar)) {
        if (rulesLater && frame.end >= rulesLater.at) {
          detector.expect(rulesLater.keys, rulesLater.previous, rulesLater.sounding);
          rulesLater = null;
        }
        if (detector.push(frame) && rulesYes === null) rulesYes = frame.end;
      }
      const notesYes = notesAnswer && byNotes ? byNotes.yes : null;
      const rulesCount = by === 'either' || !notesAnswer;
      const yes = notesYes !== null && (!rulesCount || rulesYes === null || notesYes < rulesYes) ? notesYes : rulesCount ? rulesYes : null;
      if (yes !== null && !answered && !heard) {
        // The frame ends so many of the ear's samples before the end of what the ear was
        // given, and that end lies behind the end of this block by the resampler's reach.
        heard = { pitches: asked, t: stamp - resampler.lagMs() - ((earHeard - yes) / LISTENING_RATE) * 1000 };
        answered = true;
        before = asked;
        notes?.taken(asked);
        if (run === null) {
          // The key that was listened for is taken: where it sounds is heard in the moments that follow.
          if (asked.length > 0) {
            takenKeys.ask(/** @type {number} */ (asked[0]));
            takenLeft = Math.round((TAKEN_MS / 1000) * LISTENING_RATE);
          }
          listenFor();
        }
      }
      const key = told.shift() ?? null;
      samplesHeard += samples.length;

      for (let i = 0; i < samples.length; i += 1) {
        const x = /** @type {number} */ (samples[i]);
        sum += x * x;
        if (x > peak) peak = x;
        else if (-x > peak) peak = -x;
        counted += 1;
        if (counted === levelEvery) {
          const db = decibels(sum / counted);
          room = !roomKnown || db < room ? db : Math.min(db, room + ROOM_RISE_DB_PER_S * (LEVEL_EVERY_MS / 1000));
          roomKnown = true;
          lately = db;
          level = { db: level ? Math.max(level.db, db) : db, peak: level ? Math.max(level.peak, peak) : peak, room };
          sum = 0;
          counted = 0;
          peak = 0;
        }
      }
      return { heard, level, key, learnt: byNotes?.asked ?? null, notes: byNotes?.changed && notes ? notes.learned() : null };
    },
  };
}
