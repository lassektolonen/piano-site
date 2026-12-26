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
 * time; nothing is smoothed. What is asked key by key does not need more.
 *
 * **The same question twice.** The page says what it waits for whenever it paints. The same
 * keys asked for again, with no yes in between, are the same question and change nothing.
 * After a yes, the next keys are a new question even when they are the same keys: a note
 * played twice.
 *
 * **One of several.** Several keys waited for are a chord: they are struck together. Where any
 * one of them will do (`any`: a key of a name, in whatever octave) each is asked about by itself
 * and held against every other key (`detect.js`, `note-follower.js`), by thresholds of their own
 * (`ONE_OF_MANY`); what is heard is the one key that was struck.
 *
 * **Learned notes.** Given a listening by the learned notes of the piano (note-listening.js),
 * the question is put to it as well, and the keys count as struck at the first yes of the two
 * judgements or of the two together (`by: 'either'`), or at its yes alone once it can answer
 * (`by: 'notes'`; until then the rules answer). Whichever answered, the step taken is told to
 * it, so that it learns a key that no run has learned; and the key a calibration asks for, once heard,
 * is learned from its strike.
 *
 * **One strike, one step.** With the learned notes answering, a yes of either judgement is not
 * taken at once where the learned notes say that the new sound is the keys of the step before
 * and not the keys waited for (`note-judge.js`, `createStepBefore`): one strike answering two
 * steps, or the strike of a step that was taken before it was struck. It is held back for
 * `HELD_BACK_MS`: taken if within that time the sound turns out to be this step's own strike,
 * dropped otherwise, and the question is then put anew.
 *
 * **How strictly.** Every question is judged by the thresholds of a strictness (strictness.js):
 * the one the app chooses for the step from its keys, the keys of the step before and the keys
 * that sound, or one that is set for every step. The thresholds say how the rules are asked and
 * when (a time after the step before), how the learned notes are asked, and whether the two
 * count together: the notes meeting looser thresholds while the rules see the keys stir, close
 * in time, where neither says yes by itself.
 *
 * **A run heard afterwards.** Given the hearing of a run (run-hearing.js), every block of sound
 * goes to it as well, at the ear's rate and with its time; what it keeps is asked of it by
 * whoever made it.
 *
 * **Where a key sounds.** Beside the judgement, one key at a time is listened for by itself
 * and measured (key-hearing.js): the key a calibration asks for (`measure`), or else the key
 * that is waited for and has not been taken (of several, the lowest). The answer says where the key sounds
 * (`key`), whatever the judgement made of it: a piano that is not where the ear listens is
 * known by keys that sound, each in its place, and are not taken.
 *
 * **Watched.** While somebody looks at what the listening does (`watch`), it is told some thirty
 * times a second, the keys that the newest strike sounds like and the moment of a yes with it
 * (`sound-view.js`). It judges as it does unwatched; but a key taken then is not learned, since
 * whoever looks on tries out what is taken for what.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { createDetector, LISTENING } from './detect.js';
import { hearingAt, ONE_OF_MANY, strictnessOf } from './strictness.js';
import { createFrontEnd, LISTENING_EAR } from './ear.js';
import { createKeyHearing } from './key-hearing.js';
import { createKeyNaming } from './key-naming.js';
import { createResampler } from './resample.js';
import { createSoundView, SOUND_VIEW } from './sound-view.js';
import { shapeOf } from './note-ear.js';

/** How often the level is reported, in ms of sound. */
/** The rate the detector hears at, Hz: the rate it was measured at (spike S2). Sound at another rate is brought to it. */
export const LISTENING_RATE = 44_100;

export const LEVEL_EVERY_MS = 100;
/** Sound under this is silence, dB under full scale. */
export const SILENCE_DB = -100;
/** Under this nothing sounds that a key could be measured from, dB under full scale. */
const QUIET_DB = -80;
/**
 * A yes that comes while the new sound is the step before's is held back for this long, ms: shorter than the time the
 * learned notes look back over (`JUDGE.stepBeforeMs`), so that the strike it came on is still in view when it ends.
 */
const HELD_BACK_MS = 50;
/** The point of the ear's spectrum at which the room's level begins. */
const ROOM_LOW = shapeOf().low;
/** The room's level follows the sound down at once and up by this many dB a second: what stays loud for long is the room. */
const ROOM_RISE_DB_PER_S = 1.5;

/**
 * @typedef {Object} Heard
 * @property {readonly number[]} pitches   the keys that were waited for and count as struck; of several any one of which was enough, that one
 * @property {number} t                    ms, on the base of the stamps
 * @property {'notes' | 'rules' | 'together'} by   which judgement took them: the learned notes, the rules, or the two together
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
 * @property {boolean} run               it was asked for by `measure`; otherwise it is the key waited for (of several, the lowest), not taken when it was measured
 */

/**
 * @typedef {import('./sound-view.js').Look & {
 *   strike: { at: number, keys: { pitch: number, share: number }[] } | null,
 *   taken: { at: number, pitches: readonly number[] } | null,
 * }} Seen
 *   One look at the listening. `strike`: a strike told since the last look, when it began to sound (seconds of sound, on the
 *   same count as the look's `at`) and the keys it sounds like with their shares, the largest first; `taken`: the keys waited
 *   for were taken since the last look, and when.
 */

/**
 * @typedef {Object} Listening
 * @property {(pitches: readonly number[], sounding?: readonly number[], any?: boolean) => void} expect   `any`: one of the keys, whichever it is, is enough
 * @property {() => number | null} strictness   how strictly the question that is open is judged, 0 to 1; null: nothing is asked, or the thresholds were given as they are
 * @property {(pitch: number | null, teaches?: boolean) => void} measure
 *   A calibration asks for this key, until it asks for another or for none. Asked for again, the same key is listened for anew.
 *   `teaches`: the learned notes learn the key from its strike as well (yes, unless said otherwise).
 * @property {(pitch: number | null) => void} learnKey
 *   A key to learn by itself (a run over every key): it is looked for until it is struck, and then learned (`learnt`).
 * @property {(samples: Float32Array, stamp: number) => { heard: Heard | null, level: Level | null, key: KeyHeard | null, learnt: number | null, notes: import('./notes.js').Learned | null, named: import('./key-naming.js').NamedKey | null, seen: Seen | null }} push
 *   One channel of sound, and when its last sample arrived. `level` is given every LEVEL_EVERY_MS of sound.
 *   `key`: the key listened for by itself was struck; for a run once for each asking, otherwise for each strike.
 *   `learnt`: the key asked for by `learnKey` was struck and learned. `notes`: what was learned, when it is new.
 *   `named`: while keys are named (`name`), the key that was struck, whatever was waited for.
 *   `seen`: while it is watched (`watch`), what it hears, every `SOUND_VIEW.everyMs`.
 * @property {(on: boolean) => void} name   whether a key is to be named that nothing asked for (key-naming.js); it needs the hearing of a run
 * @property {(times: number | null) => void} watch   what it hears is told, through a window so many times the ear's; null: it is not
 * @property {() => number} seconds   of sound heard
 */

/** @param {number} power   mean square @returns {number} dB under full scale */
const decibels = (power) => (power > 1e-10 ? Math.max(SILENCE_DB, 10 * Math.log10(power)) : SILENCE_DB);

/**
 * @param {Object} setup
 * @param {number} setup.sampleRate
 * @param {import('./ear.js').Tuning | null} [setup.tuning]   the piano's own tuning (tuning.js); none: concert pitch
 * @param {import('./note-listening.js').NoteListening | null} [setup.notes]   listening by the learned notes; none: the rules alone
 * @param {'auto' | number | ((step: import('./strictness.js').Step) => import('./strictness.js').Hearing)} [setup.strictness]
 *   how strictly a step is judged: as the app chooses for each step (`strictnessOf`), at one strictness from 0 to 1 for
 *   every step, or by thresholds given for each step as they are (a bench)
 * @param {'either' | 'notes'} [setup.by]   which judgement takes a step: the first of the two (the app's), or the learned
 *   notes alone once they can answer (a bench: what the notes hear by themselves)
 * @param {import('./run-hearing.js').RunHearing | null} [setup.run]   the hearing of a run that is judged afterwards; none: nothing is kept
 * @param {{ frontEnd?: typeof createFrontEnd, keyHearing?: typeof createKeyHearing }} [setup.parts]
 *   the ear of the rules and the hearing of one key, made otherwise than from the sound (a bench that hears one recording many times)
 * @returns {Listening}
 */
export function createListening({ sampleRate, tuning = null, notes = null, strictness = 'auto', by = 'either', run: runHearing = null, parts = {} }) {
  // The detector hears one rate, whatever the device gives (resample.js).
  const resampler = createResampler(sampleRate, LISTENING_RATE);
  const ear = (parts.frontEnd ?? createFrontEnd)(LISTENING_RATE, LISTENING_EAR, tuning);
  const detector = createDetector(ear.table, LISTENING);
  const levelEvery = Math.max(1, Math.round((LEVEL_EVERY_MS / 1000) * sampleRate));

  let samplesHeard = 0;
  /** Samples given to the ear, at its rate. */
  let earHeard = 0;
  /** @type {readonly number[]} what is waited for */
  let asked = [];
  /** Whether one of them, whichever it is, is enough. */
  let anyOf = false;
  /** Whether the question that is open has been answered: then the next one is new whatever it asks for. */
  let answered = true;
  /** @type {readonly number[]} the keys of the question answered last, while the next follows it: the step before */
  let before = [];
  /** The question the rules are asked later (`rulesAfterMs` of the step's hearing): from this sample of the ear on. */
  let rulesLater = /** @type {{ at: number, keys: number[], previous: readonly number[], sounding: readonly number[], how: import('./strictness.js').Hearing['rules'], any: boolean } | null} */ (null);
  /** @type {number | null} how strictly the open question is judged */
  let judgedAt = null;
  /** The two judgements together: how close the notes' nearly and the rules' stirring must lie, in samples of the ear (0: not asked), and when each was last seen. */
  let together = 0;
  let nearlyAt = -Infinity;
  let stirAt = -Infinity;
  /**
   * The question as it was put: the keys, the keys that count only when struck anew (those asked for until then), the keys
   * of the step just taken, the keys that sound, how it is judged, and whether any one of the keys is enough.
   * @typedef {{ keys: readonly number[], struckBefore: readonly number[], previous: readonly number[], sounding: readonly number[], how: import('./strictness.js').Hearing, any: boolean }} Put
   */
  /** @type {Put | null} the question that is open, to be put again as it was */
  let put = null;
  /** A yes that came on the strike of the step before, held back: since which sample of the ear, and whose it was. */
  let held = /** @type {{ from: number, by: Heard['by'] } | null} */ (null);
  const heldFor = Math.round((HELD_BACK_MS / 1000) * LISTENING_RATE);
  /**
   * A question is put to the two judgements: from this moment on, whatever they heard before.
   * @param {Put} question
   */
  const ask = ({ keys, struckBefore, previous, sounding, how, any }) => {
    rulesLater = null;
    // Of several keys any of which will do, one could be nearly heard by the one judgement and another stir for the other: that is no strike.
    together = !any && how.notes.loose && how.togetherMs ? Math.round((how.togetherMs / 1000) * LISTENING_RATE) : 0;
    nearlyAt = -Infinity;
    stirAt = -Infinity;
    // A step that follows one just taken: with the learned notes answering, the rules wait for the sound of that one to settle.
    const rulesAfter = Math.round((how.rulesAfterMs / 1000) * LISTENING_RATE);
    if (by === 'either' && rulesAfter > 0 && notes?.ready() && previous.length > 0) {
      detector.expect([]);
      rulesLater = { at: earHeard + rulesAfter, keys: [...keys], previous: struckBefore, sounding, how: how.rules, any };
    } else detector.expect(keys, struckBefore, sounding, how.rules, any);
    notes?.expect(keys, sounding, previous, how.notes, any);
  };

  /**
   * How a step is judged.
   * @param {import('./strictness.js').Step} step @param {boolean} any   any one of the keys is enough @returns {import('./strictness.js').Hearing}
   */
  const hearingOf = (step, any) => {
    if (typeof strictness === 'function' || any) {
      judgedAt = null;
      return typeof strictness === 'function' ? strictness(step) : ONE_OF_MANY;
    }
    judgedAt = typeof strictness === 'number' && Number.isFinite(strictness) ? strictness : strictnessOf(step);
    return hearingAt(judgedAt);
  };

  let sum = 0;
  let counted = 0;
  let peak = 0;
  let room = SILENCE_DB;
  let roomKnown = false;
  /** The level of the last tenth of a second: where there is nothing at all, no key is measured. */
  let lately = 0;

  /** What is told while it is watched, and at which sample of the ear it was told last. */
  let view = /** @type {import('./sound-view.js').SoundView | null} */ (null);
  let seenAt = -Infinity;
  const seenEvery = Math.round((SOUND_VIEW.everyMs / 1000) * LISTENING_RATE);
  /** @type {Seen['strike']} a strike and a yes not yet told to whoever watches */
  let strikeSeen = null;
  /** @type {Seen['taken']} */
  let takenSeen = null;
  /** Whether keys are named: then the newest strikes are the naming's. */
  let names = false;

  const naming = runHearing ? createKeyNaming({ sampleRate: LISTENING_RATE, run: runHearing, tuning }) : null;
  const keys = (parts.keyHearing ?? createKeyHearing)(LISTENING_RATE);
  /** @type {number | null} the key a calibration asks for */
  let run = null;
  /** Whether its strike teaches the learned notes as well. */
  let runTeaches = true;
  /**
   * The key to listen for by itself: the run's, or else the key that is waited for, the lowest of several (the one whose
   * partials the others cover least). None where any one of several will do: which is struck is not known.
   */
  const listenFor = () => keys.ask(run ?? (asked.length > 0 && !answered && !(anyOf && asked.length > 1) ? /** @type {number} */ (asked[0]) : null));

  return {
    seconds: () => samplesHeard / sampleRate,
    strictness: () => (answered ? null : judgedAt),

    measure(pitch, teaches = true) {
      run = pitch;
      runTeaches = teaches;
      if (teaches) notes?.runAsks(pitch);
      listenFor();
    },

    expect(pitches, sounding = [], any = false) {
      const wanted = [...new Set(pitches)].sort((a, b) => a - b);
      const same = any === anyOf && wanted.length === asked.length && wanted.every((pitch, i) => pitch === asked[i]);
      if (same && !answered) return;
      // The step before is the one just answered; a question put otherwise (the place moved) has none.
      const previous = answered ? before : [];
      const askedBefore = asked;
      asked = wanted;
      anyOf = any;
      answered = wanted.length === 0;
      before = [];
      held = null;
      put = wanted.length === 0 ? null : { keys: wanted, struckBefore: askedBefore, previous, sounding, how: hearingOf({ keys: wanted, previous, sounding }, any), any };
      if (put) ask(put);
      else {
        judgedAt = null;
        rulesLater = null;
        detector.expect([]);
        notes?.expect([]);
      }
      if (run === null) listenFor();
    },

    name(on) {
      names = on;
      naming?.listen(on);
    },

    watch(times) {
      if (times === null) {
        view = null;
        return;
      }
      if (!view) {
        view = createSoundView(ear.table, earHeard);
        strikeSeen = null;
        takenSeen = null;
        // What was struck before is not told.
        if (!names) runHearing?.latest({ measured: false });
      }
      view.use(times);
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
      const named = naming?.push(forEar, notes?.roomKnown() ?? false) ?? null;
      // Before the judgement hears this sound: a key that is taken in it was not measured as one that is not.
      const measured = keys.push(forEar, lately > QUIET_DB);
      // A run's key, heard: the learned notes learn it from its strike.
      if (measured && run !== null && runTeaches) notes?.learnRun(measured.pitch);
      /** @type {KeyHeard | null} */
      let key = null;
      if (measured) {
        key = { pitch: measured.pitch, cents: measured.cents, stiffness: measured.stiffness, partials: measured.partials, run: run !== null };
        // A key that is waited for and not taken may be struck again and again: each strike is told. A run asks anew itself.
        if (run === null) keys.again();
      }
      // Both judgements hear the same sound, counted from the same first sample: the frame of each yes ends at a sample of it.
      const byNotes = notes ? notes.push(forEar) : null;
      const notesAnswer = notes !== null && notes.ready();
      /** @type {number | null} */
      let rulesYes = null;
      view?.push(forEar);
      const frames = ear.push(forEar);
      for (const frame of frames) {
        if (rulesLater && frame.end >= rulesLater.at) {
          detector.expect(rulesLater.keys, rulesLater.previous, rulesLater.sounding, rulesLater.how, rulesLater.any);
          rulesLater = null;
        }
        if (detector.push(frame) && rulesYes === null) rulesYes = frame.end;
        if (together > 0 && detector.stirs()) stirAt = frame.end;
      }
      const notesYes = notesAnswer && byNotes ? byNotes.yes : null;
      const rulesCount = by === 'either' || !notesAnswer;
      let yes = notesYes !== null && (!rulesCount || rulesYes === null || notesYes < rulesYes) ? notesYes : rulesCount ? rulesYes : null;
      /** @type {Heard['by']} */
      let took = yes !== null && yes === notesYes ? 'notes' : 'rules';
      // Neither by itself: the notes nearly, and the rules seeing the keys stir, close together.
      if (together > 0 && notesAnswer && byNotes?.nearly !== null && byNotes?.nearly !== undefined) nearlyAt = byNotes.nearly;
      if (yes === null && together > 0 && by === 'either' && Math.abs(nearlyAt - stirAt) <= together && Math.max(nearlyAt, stirAt) > earHeard - forEar.length - together) {
        yes = Math.min(earHeard, Math.max(nearlyAt, stirAt));
        took = 'together';
      }
      // The strike is the step before's, still coming in or come only now (the page was a step ahead): whichever judgement
      // took it for these keys, it is no answer to them yet. The yes is held back for a moment: taken if the sound turns
      // out to be this step's own strike after all, and otherwise dropped, the keys asked for anew as after a step.
      if (yes !== null && !answered && put && notesAnswer && !held && notes.whose(yes) === 'before') held = { from: yes, by: took };
      if (held && (answered || !notesAnswer)) held = null;
      if (held) {
        const until = held.from + heldFor;
        yes = null;
        if (notes?.whose(held.from, Math.min(earHeard, until)) === 'this') {
          yes = Math.min(earHeard, until);
          took = held.by;
          held = null;
        } else if (earHeard >= until) {
          held = null;
          ask(/** @type {Put} */ (put));
        }
      }
      if (yes !== null && !answered && !heard) {
        // The frame ends so many of the ear's samples before the end of what the ear was
        // given, and that end lies behind the end of this block by the resampler's reach.
        if (anyOf) asked = took === 'notes' && byNotes ? byNotes.struck : detector.struck();
        heard = { pitches: asked, t: stamp - resampler.lagMs() - ((earHeard - yes) / LISTENING_RATE) * 1000, by: took };
        answered = true;
        before = asked;
        if (view) takenSeen = { at: yes / LISTENING_RATE, pitches: asked };
        else notes?.taken(asked);
        if (run === null) listenFor();
      }
      samplesHeard += samples.length;

      /** @type {Seen | null} */
      let seen = null;
      const newest = frames.at(-1);
      if (view) {
        const strike = names ? null : (runHearing?.latest({ measured: notes?.roomKnown() ?? false }) ?? null);
        if (strike) strikeSeen = { at: (earHeard - strike.ago) / LISTENING_RATE, keys: strike.keys };
        if (newest && newest.end - seenAt >= seenEvery) {
          seenAt = newest.end;
          const looked = view.look({
            frame: newest,
            limits: ear.limits(),
            room: notes?.roomKnown() ? notes.room() : null,
            roomLow: ROOM_LOW,
            key: asked.length === 1 ? /** @type {number} */ (asked[0]) : null,
          });
          seen = { ...looked, strike: strikeSeen, taken: takenSeen };
          strikeSeen = null;
          takenSeen = null;
        }
      }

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
      return { heard, level, key, learnt: byNotes?.asked ?? null, notes: byNotes?.changed && notes ? notes.learned() : null, named, seen };
    },
  };
}
