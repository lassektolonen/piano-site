/**
 * The listening worker: the sound of the microphone comes in, "the keys waited for were
 * struck" goes out. The work is done by listening.js and note-listening.js; this file only
 * passes messages, so that the page's own thread does none of the listening (two spectra 172
 * times a second).
 *
 * The listening by the learned notes outlives `init`: what it has learned, and a strike it is
 * still learning, are not lost when the listening begins anew with another tuning or hearing.
 *
 * Messages in:  { type: 'init', sampleRate, hearing, tuning, learned }   'lenient' or 'strict'; the piano's tuning (tuning.js) or null;
 *                                                         what was learned of the piano's notes (notes.js, `Learned`) or null, taken
 *                                                         the first time only; said again, the listening begins anew
 *               { type: 'learned', learned }              what was learned, in place of what the worker has (null: nothing)
 *               { type: 'expect', pitches, sounding }     what the page waits for
 *               { type: 'measure', pitch }                the key a tuning run asks for, or null
 *               { type: 'block', samples, stamp }         one channel of sound (Float32Array, transferred) and when its last sample reached the page
 *               { type: 'run' }                           a run that is judged afterwards begins: the strikes kept are dropped
 *               { type: 'review', id, low, high }         the strikes kept since then are asked for, told as the keys from `low` to `high`
 * Messages out: { type: 'heard', pitches, t }             the keys waited for count as struck
 *               { type: 'key', pitch, cents, stiffness, partials, run, taken }   a key listened for by itself was struck, and where it sounds
 *               { type: 'notes', learned }                what was learned of the notes, when it is new (a copy)
 *               { type: 'level', db, peak, room }         ten times a second
 *               { type: 'strikes', id, events }           the answer to `review`: the strikes of the run as events (run-hearing.js)
 *               { type: 'error', message }
 *
 * Untested on device: run in headless Chrome on a made-up microphone only (tools/smoke.js).
 */

import { HEARING } from './detect.js';
import { createListening } from './listening.js';
import { createNoteListening } from './note-listening.js';
import { createRunHearing } from './run-hearing.js';

/** @type {import('./listening.js').Listening | null} */
let listening = null;
/** @type {import('./note-listening.js').NoteListening | null} */
let notes = null;
/** @type {import('./run-hearing.js').RunHearing | null} the strikes of the run, kept beside the listening, in the room the learned notes measure */
let run = null;
/** What the page waits for, said before the sound began. */
let waiting = { pitches: /** @type {number[]} */ ([]), sounding: /** @type {number[]} */ ([]) };
/** @type {number | null} the key a tuning run asks for, said before the sound began */
let measuring = null;
/** @type {'lenient' | 'strict'} */
let hearing = 'lenient';
/** @type {{ sampleRate: number, tuning: import('./ear.js').Tuning | null } | null} */
let setup = null;

/** The listening begins anew, by the learned notes the worker has. */
function begin() {
  if (!setup) return;
  listening = createListening({ sampleRate: setup.sampleRate, setting: hearing === 'strict' ? HEARING.strict : HEARING.lenient, tuning: setup.tuning, notes, by: hearing === 'strict' ? 'notes' : 'either', run });
  listening.expect(waiting.pitches, waiting.sounding);
  listening.measure(measuring);
}

/** @param {import('./notes.js').Learned} learned @returns {import('./notes.js').Learned} */
const copyOf = (learned) => ({ bins: learned.bins, forms: learned.forms, sums: learned.sums.slice(), strikes: learned.strikes.slice(), run: learned.run.slice() });

/** @param {MessageEvent} event */
self.onmessage = (event) => {
  try {
    const message = event.data;
    if (message.type === 'init') {
      notes ??= createNoteListening({ learned: message.learned ?? null });
      run ??= createRunHearing({ room: notes.room() });
      hearing = message.hearing === 'strict' ? 'strict' : 'lenient';
      setup = { sampleRate: message.sampleRate, tuning: message.tuning ?? null };
      begin();
    } else if (message.type === 'learned') {
      notes = createNoteListening({ learned: message.learned ?? null });
      run = createRunHearing({ room: notes.room() });
      begin();
    } else if (message.type === 'expect') {
      waiting = { pitches: message.pitches, sounding: message.sounding };
      listening?.expect(message.pitches, message.sounding);
    } else if (message.type === 'measure') {
      measuring = message.pitch;
      listening?.measure(measuring);
    } else if (message.type === 'run') {
      run?.reset();
    } else if (message.type === 'review') {
      const events = run && notes ? run.events({ measured: notes.roomKnown(), low: message.low, high: message.high }) : [];
      self.postMessage({ type: 'strikes', id: message.id, events });
    } else if (message.type === 'block' && listening) {
      const { heard, level, key, notes: learned } = listening.push(message.samples, message.stamp);
      if (key) self.postMessage({ type: 'key', ...key });
      if (heard) self.postMessage({ type: 'heard', pitches: heard.pitches, t: heard.t });
      if (learned) self.postMessage({ type: 'notes', learned: copyOf(learned) });
      if (level) self.postMessage({ type: 'level', ...level });
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
  }
};
