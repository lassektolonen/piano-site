/**
 * Listening by the learned notes: sound in, "the keys waited for were struck" out, and the
 * notes learned as the sound comes.
 *
 * The ear of the learned notes (`note-ear.js`) takes the sound at 44.1 kHz; the judgement
 * (`note-follower.js`) asks the question that is open, by the notes in the units of the room.
 * Beside them:
 *
 * - **The room** is measured whenever nothing is played: in the stretches that `room.js` takes
 *   for the room, by their level alone (steady, and at the level the room was last heard at; a
 *   chord that dies away is no room, however quiet). Its spectrum is the mean of the frames of
 *   those stretches, the newest counting most; a room that has become quieter or louder is
 *   measured anew and what was gathered before is dropped. What each key's forms pick up from
 *   it (`levelsOf`) is counted on the last calm frames. The judgement answers once a room has
 *   been measured. A run that comes before that learns in a room guessed from the quietest
 *   frames kept.
 * - **A key of a run over the keys** (`learnRun`): its strike is looked for in the sound kept
 *   since the run asked for it (`runAsks`, at most the last `keptMs`) by the note a typical
 *   piano gives that key (`strikesInOrder`), and learned from once `settleMs` of its sound is
 *   in hand. A run learns its keys anew.
 * - **A key asked for by itself** (`ask`): its strike is looked for in the sound since it was
 *   asked for, every tenth of a second, and taken once it stands `sure` times over the room;
 *   then it is told, and learned as a run's key is once its sound is in hand.
 * - **A key taken while pieces are played** (`taken`): with `playedStrikes` over 0, a step of a
 *   single key that no run has learned is learned from its strike (`strikeNear`), up to that many
 *   strikes a key. Off as set: a step taken on a wrong or an early strike would teach the key that
 *   sound, and the next steps are judged by it. A key learned in a run is never learned so.
 *
 * What was learned is kept by the page (`learned`), and given back when listening begins
 * anew; the room is measured anew every time.
 *
 * Pure module: no DOM, no AudioContext.
 */

import { createEar, fluxOf, shapeOf } from './note-ear.js';
import { createFollower } from './note-follower.js';
import { energyOf, levelsOf } from './note-judge.js';
import { strikeNear, strikesInOrder, STRIKES } from './note-strikes.js';
import { addStrikes, emptyLearned, HIGH, LOW, notesIn, typicalNotes } from './notes.js';
import { createRoom } from './room.js';

export const NOTE_LISTENING = Object.freeze({
  roomSeconds: 20, // the room's spectrum is the mean of about the last this many seconds of calm
  levelMs: 2000, // what the keys' forms pick up from the room is counted on the last this many ms of calm
  keptMs: 1500, // the sound of the last this long is kept, to find a strike in
  settleMs: 250, // a strike is learned once this much of its sound is in hand
  playedStrikes: /** @type {number} */ (0), // a key no run learned is learned from at most this many strikes while pieces are played (0: none; a wrong strike taken would be learned)
  askEveryMs: 100, // a key asked for by itself is looked for this often
});

/**
 * @typedef {Object} NoteListening
 * @property {(expected: readonly number[], sounding?: readonly number[], previous?: readonly number[], how?: Partial<import('./note-judge.js').JudgeOptions>, any?: boolean) => void} expect
 *   the question; `how`: how strictly it is judged, where otherwise than the listening was made; `any`: one of the keys,
 *   whichever it is, is enough
 * @property {(samples: Float32Array) => { yes: number | null, struck: readonly number[], nearly: number | null, asked: number | null, changed: boolean }} push
 *   Sound at the ear's rate, from where the last ended. `yes`: the sample (counted from the first pushed) at which the
 *   frame ends in which the keys waited for count as struck; `struck`: the keys of that yes; `nearly`: the sample at which the last frame ends that
 *   met the question's looser thresholds; `asked`: a key asked for by itself was struck and learned;
 *   `changed`: what was learned is new since the last push.
 * @property {(from: number, to?: number) => 'before' | 'this' | null} whose
 *   Whose strike the new sound was at sample `from` of the sound pushed (one of the last quarter second): the step before's
 *   (a yes there is no answer to this step), this step's, or neither's (`createStepBefore`). With `to`: `'this'` where it
 *   was this step's at any frame from `from` to `to`.
 * @property {(pitch: number | null) => void} runAsks   a run asks for this key from now on (or for none): its strike comes after this
 * @property {(pitch: number) => void} learnRun   the key a run asks for was heard: its strike is learned
 * @property {(pitch: number | null) => void} ask   a key to look for by itself, or none
 * @property {(pitches: readonly number[]) => void} taken   the keys waited for were taken (by this judgement or another)
 * @property {() => boolean} ready   notes and a room are in hand: the judgement can answer
 * @property {() => import('./notes.js').Learned} learned
 * @property {() => boolean} roomKnown   a room has been measured
 * @property {() => Float32Array} room   the room's level at every point of the ear's spectrum: one array, changed in place when the room is measured anew
 */

/**
 * @param {Object} [given]
 * @param {import('./notes.js').Learned | null} [given.learned]   what was learned before; none: nothing
 * @param {Partial<import('./note-judge.js').JudgeOptions>} [given.settings]
 * @param {Partial<typeof NOTE_LISTENING>} [given.options]
 * @param {Parameters<typeof createRoom>[0]} [given.room]   when a stretch of sound is the room, otherwise than as set
 * @param {Partial<import('./note-ear.js').EarOptions>} [given.ear]
 * @param {import('./note-ear.js').Spectra} [given.spectra]   where the ear's spectra come from; left out: from the sound
 * @returns {NoteListening}
 */
export function createNoteListening({ learned: before = null, settings = {}, options: overrides = {}, room: roomOptions, ear: earOptions, spectra } = {}) {
  const options = { ...NOTE_LISTENING, ...overrides };
  const shape = shapeOf(earOptions);
  const { bins, hop, rate } = shape;
  const framesOf = (/** @type {number} */ ms) => Math.max(1, Math.round(((ms / 1000) * rate) / hop));
  const learned = before && before.bins === bins ? before : emptyLearned(bins);
  const follower = createFollower({ settings, ear: earOptions });

  // The room the ear divides by: changed in place when it is measured anew. `measured`: from a calm stretch, not guessed.
  const room = new Float32Array(bins).fill(1);
  let roomKnown = false;
  let measured = false;
  const ear = createEar(room, earOptions, spectra);

  // The last `keptMs` of flux and spectra, in rings, by frame.
  const keptFrames = framesOf(options.keptMs);
  const fluxRing = new Float32Array(keptFrames * bins);
  const spectrumRing = new Float32Array(keptFrames * bins);
  // The spectra of the last calm stretch, for the keys' levels.
  const levelFrames = framesOf(options.levelMs);
  const calmSpectra = new Float32Array(levelFrames * bins);
  let calmCount = 0;
  // The room's spectrum: sums that fade, so that the newest calm counts most.
  const roomSums = new Float64Array(bins);
  let roomWeight = 0;
  const fade = 1 - 1 / Math.max(1, options.roomSeconds * (rate / hop));

  // The level of every tenth of a second.
  const tenth = Math.round(rate / 10);
  let tenthSum = 0;
  let tenthCount = 0;
  /** Which stretches are the room, by their level. */
  const stretches = createRoom(roomOptions);
  /** The frame at which the stretch that is on began. */
  let calmFrom = 0;
  /** The frames counted into the room so far in this stretch: from this one on. */
  let calmCounted = 0;

  /** @type {{ notes: import('./notes.js').Notes, levels: Float64Array } | null} */
  let current = null;
  let dirty = learned.strikes.some((count) => count > 0);
  let changed = false;
  /**
   * Strikes to learn once their sound is in hand (`settleMs` after `frame`): found in the sound from frame `since` on by a
   * typical note (`search`), or near `frame` by the key's learned note (`near`).
   * @type {{ key: number, frame: number, run: boolean, how: 'search' | 'near', since: number }[]}
   */
  const pending = [];
  /** The key a run asks for, and the frame from which on its strike is looked for. */
  let runAsked = { key: /** @type {number | null} */ (null), since: 0 };
  /** @type {number | null} */
  let askedKey = null;
  let askedSince = 0;
  let lookedAt = 0;
  /** The keys waited for. @type {number[]} */
  let question = [];

  let frames = 0;

  /** The kept flux from frame `from` to the newest, as one stretch. @param {number} from */
  const keptFlux = (from) => {
    const first = Math.max(from, frames - keptFrames, 0);
    const count = frames - first;
    const data = new Float32Array(count * bins);
    for (let f = 0; f < count; f += 1) data.set(fluxRing.subarray(((first + f) % keptFrames) * bins, ((first + f) % keptFrames + 1) * bins), f * bins);
    return { flux: { frames: count, bins, data }, first };
  };

  /** The flux of the last calm frames, in the units of the room as it is now. They lie at the end of `calmSpectra`. */
  const calmFlux = () => {
    if (calmCount < 2) return [];
    return [fluxOf({ frames: calmCount, bins, data: calmSpectra.subarray((levelFrames - calmCount) * bins) }, room, earOptions)];
  };

  /**
   * What the keys of a typical piano pick up from the room, to find a strike by. Where the room is digital silence (a cable)
   * they pick up nothing, and a rise is counted in the flux's own units.
   * @param {import('./notes.js').Notes} typical
   */
  const typicalLevels = (typical) => {
    const calm = calmFlux();
    const levels = calm.length ? levelsOf(typical, calm) : new Float64Array(HIGH - LOW + 1).fill(1);
    return levels.map((level) => (level > 1e-12 && Number.isFinite(level) ? level : 1));
  };

  /** With no room measured: the quietest quarter of the frames kept stand for it. */
  const guessRoom = () => {
    const count = Math.min(frames, keptFrames);
    if (count < 4) return;
    const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => energyOf(spectrumRing, a * bins, bins) - energyOf(spectrumRing, b * bins, bins));
    const quiet = order.slice(0, Math.max(1, Math.floor(count / 4)));
    room.fill(0);
    for (const i of quiet) for (let b = 0; b < bins; b += 1) room[b] = /** @type {number} */ (room[b]) + /** @type {number} */ (spectrumRing[i * bins + b]) / quiet.length;
    for (let b = 0; b < bins; b += 1) room[b] = /** @type {number} */ (room[b]) + 1e-7;
    calmCount = Math.min(quiet.length, levelFrames);
    for (let i = 0; i < calmCount; i += 1) calmSpectra.set(spectrumRing.subarray(/** @type {number} */ (quiet[i]) * bins, /** @type {number} */ (quiet[i] + 1) * bins), (levelFrames - calmCount + i) * bins);
    roomKnown = true;
  };

  /** Notes and levels in the room as it is now, given to the judgement: only in a room measured. */
  const renew = () => {
    if (!measured) return;
    dirty = false;
    const notes = notesIn(learned, room, earOptions);
    if (!notes) return;
    const calm = calmFlux();
    const levels = calm.length ? levelsOf(notes, calm) : new Float64Array(notes.strikes.length).fill(1);
    const energy = calm.length ? calm.reduce((sum, stretch) => sum + energyOf(stretch.data), 0) / calm.reduce((sum, stretch) => sum + stretch.frames, 0) : 0;
    current = { notes, levels };
    follower.use(notes, levels, energy);
  };

  /** The strikes that wait for their sound, learned once it is in hand. */
  const learnPending = () => {
    const settle = framesOf(options.settleMs);
    for (let i = 0; i < pending.length; ) {
      const strike = /** @type {(typeof pending)[number]} */ (pending[i]);
      if (frames < strike.frame + settle) {
        i += 1;
        continue;
      }
      pending.splice(i, 1);
      if (!roomKnown) guessRoom();
      const { flux, first } = keptFlux(strike.how === 'search' ? strike.since : 0);
      let sample;
      if (strike.how === 'near') {
        if (!current) continue;
        sample = strikeNear(flux, current.notes, strike.key, strike.frame - first, { ear: earOptions }).sample;
      } else {
        const typical = typicalNotes(room, earOptions);
        const [found] = strikesInOrder(flux, [strike.key], typical, typicalLevels(typical), { ear: earOptions });
        if (!found) continue;
        sample = found.sample;
      }
      if (addStrikes(learned, flux, [{ key: strike.key, sample }], room, { run: strike.run, fresh: strike.run, ear: earOptions }) > 0) {
        dirty = true;
        changed = true;
      }
    }
  };

  /** Is the key asked for by itself struck in the sound kept? */
  const lookForAsked = () => {
    if (askedKey === null || frames - askedSince < framesOf(STRIKES.overMs * 2)) return false;
    if (!roomKnown) guessRoom();
    const { flux, first } = keptFlux(askedSince);
    const typical = typicalNotes(room, earOptions);
    const [found] = strikesInOrder(flux, [askedKey], typical, typicalLevels(typical), { ear: earOptions });
    if (!found || !found.found) return false;
    // Learned once its sound is in hand, from the strike as it is found then: seen this early, its foot is not sure yet.
    const frame = first + Math.max(0, Math.round((found.sample - shape.window) / hop));
    pending.push({ key: askedKey, frame, run: true, how: 'search', since: askedSince });
    return true;
  };

  /** For each of the last frames, by its number: whose strike the new sound was in it (`follower.whose`): 1 the step before's, 2 this step's. */
  const whoseIn = new Uint8Array(64);
  /** @type {number | null} the frame of this push in which the judgement said yes */
  let yesFrame = null;
  /** @type {number | null} the last frame of this push that met the looser thresholds */
  let nearlyFrame = null;
  /** One frame of the ear: the rings, the question. @param {Float32Array} flux @param {number} frame @param {Float32Array} spectrum */
  const heard = (flux, frame, spectrum) => {
    fluxRing.set(flux, (frame % keptFrames) * bins);
    spectrumRing.set(spectrum, (frame % keptFrames) * bins);
    frames = frame + 1;
    if (follower.weigh(flux, frame) && yesFrame === null) yesFrame = frame;
    if (follower.nearly()) nearlyFrame = frame;
    const whose = follower.whose();
    whoseIn[frame % whoseIn.length] = whose === 'before' ? 1 : whose === 'this' ? 2 : 0;
  };

  /** The frame at which the tenth before ended. */
  let tenthFrom = 0;
  /** A tenth of a second has passed: is it part of a stretch that is the room? @param {number} heardDb */
  const tenthHeard = (heardDb) => {
    const tenthBegan = tenthFrom;
    tenthFrom = frames;
    const { began, room: calm, anew, ended } = stretches.tenth(heardDb);
    if (ended) dirty = true; // a stretch of the room ended: the notes are counted in the room as it is now
    if (began) {
      // A stretch begins with this tenth: its frames are those that begin after the tenth before ended.
      calmFrom = tenthBegan;
      calmCounted = tenthBegan;
    }
    if (!calm) return;
    if (anew) {
      // Another room: nothing gathered before counts.
      roomSums.fill(0);
      roomWeight = 0;
      calmCount = 0;
    }
    // The frames that lie wholly in the stretch, and are still kept, count into the room.
    const from = Math.max(calmCounted, calmFrom + Math.ceil(shape.window / hop), frames - keptFrames);
    for (let f = from; f < frames; f += 1) {
      const row = spectrumRing.subarray((f % keptFrames) * bins, (f % keptFrames + 1) * bins);
      for (let b = 0; b < bins; b += 1) roomSums[b] = /** @type {number} */ (roomSums[b]) * fade + /** @type {number} */ (row[b]);
      roomWeight = roomWeight * fade + 1;
      calmSpectra.copyWithin(0, bins);
      calmSpectra.set(row, (levelFrames - 1) * bins);
      calmCount = Math.min(levelFrames, calmCount + 1);
    }
    calmCounted = frames;
    if (roomWeight === 0) return;
    for (let b = 0; b < bins; b += 1) room[b] = /** @type {number} */ (roomSums[b]) / roomWeight + 1e-7;
    if (!measured || anew) {
      measured = true;
      roomKnown = true;
      dirty = true;
    }
  };

  return {
    ready: () => measured && (follower.ready() || (dirty && learned.strikes.some((count) => count > 0))),
    learned: () => learned,
    roomKnown: () => measured,
    room: () => room,

    expect(expected, sounding = [], previous = [], how = {}, any = false) {
      question = [...expected];
      if (dirty) renew();
      follower.wait(question, sounding, previous, how, any);
      // What the question before was told of the step before it says nothing of this one.
      whoseIn.fill(0);
    },

    whose(from, to) {
      // The frame that ends at a sample, or the last one that ends before it.
      const frameAt = (/** @type {number} */ sample) => Math.min(frames - 1, Math.floor((sample - shape.window) / hop));
      const kept = (/** @type {number} */ frame) => (frame >= 0 && frame > frames - 1 - whoseIn.length ? /** @type {number} */ (whoseIn[frame % whoseIn.length]) : 0);
      if (to === undefined) return /** @type {const} */ ([null, 'before', 'this'])[kept(frameAt(from))] ?? null;
      for (let frame = frameAt(from); frame <= frameAt(to); frame += 1) if (kept(frame) === 2) return 'this';
      return null;
    },

    runAsks(pitch) {
      runAsked = { key: pitch, since: frames };
    },

    learnRun(pitch) {
      if (pitch < LOW || pitch > HIGH) return;
      // Looked for since the run asked for it; a key heard that was not asked for is looked for in all that is kept.
      pending.push({ key: pitch, frame: frames, run: true, how: 'search', since: runAsked.key === pitch ? runAsked.since : 0 });
    },

    ask(pitch) {
      askedKey = pitch;
      askedSince = frames;
      lookedAt = frames;
    },

    taken(pitches) {
      if (pitches.length !== 1 || !current) return;
      const key = /** @type {number} */ (pitches[0]);
      if (key < LOW || key > HIGH || learned.run[key - LOW] || /** @type {number} */ (learned.strikes[key - LOW]) >= options.playedStrikes) return;
      if (pending.some((strike) => strike.key === key)) return;
      pending.push({ key, frame: Math.max(0, frames - 1), run: false, how: 'near', since: 0 });
    },

    push(samples) {
      yesFrame = null;
      nearlyFrame = null;
      /** @type {number | null} */
      let asked = null;
      // A tenth of a second at a time, so that the frames are heard up to where each tenth ends.
      for (let at = 0; at < samples.length; ) {
        const piece = samples.subarray(at, Math.min(samples.length, at + tenth - tenthCount));
        ear.push(piece, heard);
        for (let i = 0; i < piece.length; i += 1) tenthSum += /** @type {number} */ (piece[i]) ** 2;
        tenthCount += piece.length;
        at += piece.length;
        if (tenthCount === tenth) {
          tenthHeard(tenthSum > 1e-14 * tenth ? 10 * Math.log10(tenthSum / tenth) : -140);
          tenthSum = 0;
          tenthCount = 0;
        }
      }
      if (askedKey !== null && frames - lookedAt >= framesOf(options.askEveryMs)) {
        lookedAt = frames;
        if (lookForAsked()) {
          asked = askedKey;
          askedKey = null;
        }
      }
      learnPending();
      if (dirty && !question.length) renew();
      const told = changed;
      changed = false;
      return { yes: yesFrame === null ? null : yesFrame * hop + shape.window, struck: yesFrame === null ? [] : follower.struck(), nearly: nearlyFrame === null ? null : nearlyFrame * hop + shape.window, asked, changed: told };
    },
  };
}

