/**
 * The checklist page's timing worker: the whole of the listening test's scoring on a recording
 * made here, in the worker, so that what is timed is what the tablet would do after a run, and
 * the answer is known (the same recording gives the same counts on every device).
 *
 * Messages in:  { type: 'run', sampleRate }
 * Messages out: { type: 'facts', ... }  once, as soon as the worker is up
 *               { type: 'step', line }  as the stages finish
 *               { type: 'done', ... }
 */

import { renderRoom } from './lib/room.js';
import { meterOf, place, scoreTakes } from './lib/recording.js';
import { fromFloats } from './lib/store.js';

// A tiny WebAssembly module that uses a SIMD instruction: valid only where SIMD is supported.
const SIMD = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11);

/** @param {() => number} now */
function resolution(now) {
  let least = Infinity;
  let last = now();
  for (let i = 0; i < 20_000 && least > 0.001; i += 1) {
    const next = now();
    if (next > last) least = Math.min(least, next - last);
    last = next;
  }
  return least;
}

self.postMessage({
  type: 'facts',
  module: true,
  webassembly: typeof WebAssembly === 'object',
  simd: typeof WebAssembly === 'object' && WebAssembly.validate(SIMD),
  cores: navigator.hardwareConcurrency ?? null,
  timerMs: resolution(() => performance.now()),
});

/** @param {MessageEvent} event */
self.onmessage = (event) => {
  if (event.data.type !== 'run') return;
  try {
    const sampleRate = event.data.sampleRate;
    /** @param {string} line */
    const step = (line) => self.postMessage({ type: 'step', line });
    const take = ['singles-mf', 'chords', 'menuet'];
    let t = performance.now();
    const room = renderRoom({ short: true, takes: take, sampleRate, leadMs: 2500, gapMs: 1500 });
    const renderMs = performance.now() - t;
    const seconds = room.mono.length / sampleRate;
    step(`made ${seconds.toFixed(0)} s of piano with the stand-in piano in ${(renderMs / 1000).toFixed(1)} s (this is not what the app does; it is how the test gets its sound)`);

    const audio = fromFloats(room.mono, sampleRate);
    t = performance.now();
    const meter = meterOf(audio);
    const meterMs = performance.now() - t;
    step(`slate meter: ${meterMs.toFixed(0)} ms`);
    t = performance.now();
    const { placed } = place(audio, room.program, meter);
    const placeMs = performance.now() - t;
    step(`slates found and takes lined up: ${placeMs.toFixed(0)} ms`);
    const results = scoreTakes(audio, placed, { now: () => performance.now() });
    const scored = results.filter((result) => result.status === 'scored');
    const computeMs = scored.reduce((sum, result) => sum + (result.computeMs ?? 0), 0);
    const audioSeconds = scored.reduce((sum, result) => sum + (result.seconds ?? 0), 0);
    // The answer key: how many of each take's steps the lenient detector said yes to.
    const counts = scored.map((result) => {
      const played = (result.answers?.lenient ?? []).filter((answer) => answer.question.kind === 'played');
      return `${result.id} ${played.filter((answer) => answer.yes).length}/${played.length}`;
    });
    self.postMessage({
      type: 'done',
      seconds,
      renderMs,
      meterMs,
      placeMs,
      computeMs,
      audioSeconds,
      placed: placed.filter((entry) => entry.status === 'placed').length,
      counts,
    });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
  }
};
