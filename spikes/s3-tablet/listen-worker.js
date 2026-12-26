/**
 * The listening page's worker: it keeps the recording (16 bits, in memory), watches for the
 * slates while the sound comes in, and when told scores the run. The page only records and
 * shows; nothing heavy runs on its thread.
 *
 * Messages in:  { type: 'init', sampleRate }
 *               { type: 'block', samples }          more sound (Float32Array, transferred)
 *               { type: 'score' }                    score what has been recorded
 *               { type: 'wav' }                      the recording as a WAV file
 * Messages out: { type: 'heard', seconds, peak, clipped, takes, slates }   about every two seconds
 *               { type: 'progress', line }          while scoring
 *               { type: 'result', text, placed, seconds, ms }
 *               { type: 'wav', bytes }              (transferred)
 *               { type: 'error', message }
 */

import { buildProgram } from '../s2-sound/lib/program.js';
import { guessProgram, heard, scoreRecording } from './lib/recording.js';
import { createBandMeter, findHits, findTriples, timeNotes } from './lib/slates.js';
import { createStore } from './lib/store.js';

/** @type {import('./lib/store.js').Store | null} */
let store = null;
/** @type {import('./lib/slates.js').BandMeter | null} */
let meter = null;
/** @type {import('./lib/slates.js').Hit[]} */
let hits = [];
let scanned = 0;
/** @type {Map<string, (number | null)[]>} */
const timed = new Map();
const programs = [buildProgram(), buildProgram({ short: true })];

function scan() {
  if (!meter || !store) return;
  const values = meter.values();
  const around = Math.round(60 / meter.msPerValue);
  const from = Math.max(0, scanned - Math.round(200 / meter.msPerValue));
  const last = hits[hits.length - 1];
  for (const hit of findHits(values, meter.msPerValue, { from })) if (!last || hit.index > last.index) hits.push(hit);
  scanned = Math.max(scanned, values.length - around);
  const triples = findTriples(hits);
  const audio = store;
  // A slate's notes are timed on the sound once, not at every look: the hits keep their place.
  const times = (/** @type {import('./lib/slates.js').Triple} */ triple) => {
    const key = triple.hits.map((hit) => (hit ? hit.index : -1)).join(' ');
    let notes = timed.get(key);
    if (!notes) {
      notes = timeNotes(audio.read, audio.sampleRate, triple);
      timed.set(key, notes);
    }
    return notes;
  };
  const found = programs.map((program) => heard(meter, program, { triples, times }).takes);
  const best = /** @type {string[]} */ (found[0]).length >= /** @type {string[]} */ (found[1]).length ? 0 : 1;
  const { peak, clipped } = store.stats();
  self.postMessage({ type: 'heard', seconds: store.frames() / store.sampleRate, peak, clipped, takes: found[best], short: best === 1, slates: triples.length });
}

/** @param {MessageEvent} event */
self.onmessage = (event) => {
  try {
    const message = event.data;
    if (message.type === 'init') {
      store = createStore(message.sampleRate);
      meter = createBandMeter(message.sampleRate);
      hits = [];
      scanned = 0;
      timed.clear();
    } else if (message.type === 'block' && store && meter) {
      store.push(message.samples);
      meter.push(message.samples);
      if (store.frames() - scanned * (store.sampleRate / 1000) > 2 * store.sampleRate) scan();
    } else if (message.type === 'score' && store && meter) {
      const started = performance.now();
      const { program } = guessProgram(meter, store);
      const { text, placed } = scoreRecording(store, { program, meter, now: () => performance.now(), say: (line) => self.postMessage({ type: 'progress', line }) });
      self.postMessage({
        type: 'result',
        text,
        placed: placed.map((entry) => ({ id: entry.take.id, status: entry.status })),
        seconds: store.frames() / store.sampleRate,
        ms: performance.now() - started,
      });
    } else if (message.type === 'wav' && store) {
      const bytes = store.toWav();
      self.postMessage({ type: 'wav', bytes }, [bytes.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
  }
};
