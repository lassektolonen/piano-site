/**
 * A recording of a run of the S2 programme as a microphone in a room would make it, played by
 * the stand-in piano of spike S2: the whole way from notes to one long file, for tests and for
 * the rehearsal of the listening page, which has no piano and no tablet to hear it.
 *
 * It is a stand-in, not the instrument: see spike S2's README for what its numbers can and
 * cannot say. What it is good for here is that everything is known: when each key went down,
 * how far the recording's clock drifts, where the slates are.
 *
 * Pure (computes samples; touches nothing).
 */

import { rng } from '../../s2-sound/lib/dsp.js';
import { babble, microphone, modelVoice, renderNotes } from '../../s2-sound/lib/piano.js';
import { buildProgram } from '../../s2-sound/lib/program.js';

/** From a key's MIDI time to its sound, and what the room's air adds to that: 80 ms in all, as measured on the real piano. */
export const STAND_IN_DELAY = Object.freeze({ hammerMs: 62, airMs: 18 });

/**
 * @param {Object} [options]
 * @param {boolean} [options.short]               the short programme
 * @param {import('../../s2-sound/lib/program.js').Take[]} [options.program]   another programme than S2's
 * @param {readonly string[]} [options.takes]     only these takes (ids), in programme order
 * @param {number} [options.sampleRate]
 * @param {number} [options.gapMs]                room noise between takes, as the recorder leaves it
 * @param {number} [options.leadMs]               room noise before the first take
 * @param {number} [options.driftPpm]             the recording's clock runs this much faster (+) or slower than the piano's
 * @param {number} [options.gain]                 the room microphone's level
 * @returns {{ mono: Float32Array, sampleRate: number, program: import('../../s2-sound/lib/program.js').Take[], startsMs: Record<string, number> }}
 *   `startsMs`: where each take began in the recording, on the piano's clock
 */
export function renderRoom(options = {}) {
  const { short = true, takes: only, sampleRate = 48_000, gapMs = 1200, leadMs = 2500, driftPpm = 0, gain = 0.5 } = options;
  const program = options.program ?? buildProgram({ short });
  /** @type {Map<string, import('../../s2-sound/lib/piano.js').Voice>} */
  const voices = new Map();
  /** @param {number} pitch @param {number} velocity */
  const voice = (pitch, velocity) => {
    const name = `${pitch}:${velocity}`;
    let made = voices.get(name);
    if (!made) {
      made = modelVoice(pitch, velocity, sampleRate);
      voices.set(name, made);
    }
    return made;
  };
  const frames = (/** @type {number} */ ms) => Math.round((ms / 1000) * sampleRate);
  /** @param {number} ms @param {number} seed */
  const roomNoise = (ms, seed) => {
    const silence = new Float32Array(frames(ms));
    return microphone(silence, silence, sampleRate, { seed, gain });
  };

  /** @type {Float32Array[]} */
  const parts = [roomNoise(leadMs, 1)];
  /** @type {Record<string, number>} */
  const startsMs = {};
  let at = leadMs;
  program.forEach((take, index) => {
    if (only && !only.includes(take.id)) return;
    startsMs[take.id] = at;
    const messages = take.messages.map((message) => [message.t, ...message.bytes]);
    const sound = renderNotes({ messages, ms: take.ms, sampleRate, voice, delayMs: STAND_IN_DELAY.hammerMs, gain: 0.6 });
    /** @type {Float32Array | undefined} */
    let extra;
    if (take.id === 'noise') {
      extra = new Float32Array(sound.left.length);
      const talk = babble(frames(take.bodyMs), sampleRate, rng(77));
      extra.set(talk.subarray(0, Math.max(0, extra.length - frames(take.bodyStart))), frames(take.bodyStart));
    }
    parts.push(microphone(sound.left, sound.right, sampleRate, { seed: 100 + index, delayMs: STAND_IN_DELAY.airMs, gain, extra }));
    parts.push(roomNoise(gapMs, 200 + index));
    at += take.ms + gapMs;
  });

  let mono = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of parts) {
    mono.set(part, cursor);
    cursor += part.length;
  }
  if (driftPpm) mono = stretched(mono, 1 + driftPpm * 1e-6);
  return { mono, sampleRate, program, startsMs };
}

/**
 * The same sound played back `factor` times as fast, by linear interpolation: a clock that
 * runs fast hears the piano's seconds as shorter ones.
 * @param {Float32Array} mono @param {number} factor
 * @returns {Float32Array}
 */
export function stretched(mono, factor) {
  const out = new Float32Array(Math.floor((mono.length - 1) / factor));
  for (let i = 0; i < out.length; i += 1) {
    const x = i * factor;
    const k = Math.floor(x);
    const part = x - k;
    out[i] = /** @type {number} */ (mono[k]) * (1 - part) + /** @type {number} */ (mono[k + 1]) * part;
  }
  return out;
}
