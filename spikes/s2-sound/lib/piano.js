/**
 * A stand-in piano that writes sound files: what `render.js` uses to make a session that
 * looks like a recording, before a recording exists.
 *
 * Two ways to get the sound of one struck key:
 * - `modelVoice`: a small physical-ish model (stretched partials, two strings beating, a
 *   decay that is faster for high partials, a hammer thump). Needs nothing but this file,
 *   gives the same samples on every machine, and is what the unit tests use.
 * - `sampledVoice`: recorded notes of a real grand piano, pitched to the key wanted. Closer
 *   to what the Clavinova sends over USB, which is recorded notes too.
 *
 * Around a voice, `renderNotes` does what dampers and the pedal do, and `microphone` turns
 * the direct signal into something a microphone in a room would give: the loudspeaker's
 * band, reflections, reverberation, noise.
 *
 * It is a stand-in. Numbers measured on it say whether the tools work, not how well a
 * detector will do on the instrument.
 *
 * Pure.
 */

import { convolve, hertz, rng } from './dsp.js';

/**
 * @typedef {Object} Voice   one struck key, from the moment the hammer meets the string
 * @property {Float32Array} left
 * @property {Float32Array} right
 */

/** @param {number} pitch @returns {number} cents by which a piano's tuning is stretched at this key */
export const stretchCents = (pitch) => Math.sign(pitch - 60) * ((pitch - 60) / 48) ** 2 * 22;

/** @param {number} pitch @returns {number} the inharmonicity coefficient B of the model's strings */
export const modelInharmonicity = (pitch) => 4.2e-4 * Math.exp(0.088 * (pitch - 60)) + 3.4e-4 * Math.exp(-0.09 * (pitch - 21));

/**
 * @param {number} pitch @param {number} velocity 1–127 @param {number} sampleRate
 * @param {Object} [strings]   the model's strings otherwise than it has them
 * @param {number} [strings.cents]      the key so many cents off its place in the model's tuning
 * @param {number} [strings.stiffness]  the inharmonicity as a multiple of the model's
 * @param {number} [strings.unison]     how far the two strings of a key lie apart, as a multiple of the model's 0.4 to 1.6 cents
 * @returns {Voice}
 */
export function modelVoice(pitch, velocity, sampleRate, { cents: off = 0, stiffness = 1, unison = 1 } = {}) {
  const rand = rng(pitch * 131 + 7);
  const f0 = hertz(pitch) * 2 ** ((stretchCents(pitch) + off) / 1200);
  const B = stiffness * modelInharmonicity(pitch);
  const loud = velocity / 127;
  const tau1 = 8 * 2 ** (-(pitch - 21) / 20); // seconds, the fundamental's slow decay
  const seconds = Math.min(8, Math.max(0.6, 5 * tau1));
  const length = Math.round(seconds * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const pan = Math.max(-1, Math.min(1, (pitch - 64) / 44));
  const gainLeft = 1 - 0.25 * pan;
  const gainRight = 1 + 0.25 * pan;
  const level = 0.5 * loud ** 1.8;
  const rolloff = 1.7 - 0.8 * loud; // a harder blow is brighter
  const STRIKE = 1 / 8.3; // where the hammer meets the string

  const mono = new Float32Array(length);
  const top = Math.min(0.45 * sampleRate, 12_000);
  for (let k = 1; k <= 48; k += 1) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > top) break;
    const board = (fk * fk) / (fk * fk + 95 * 95); // the soundboard gives little below 100 Hz
    const amplitude = (Math.abs(Math.sin(Math.PI * k * STRIKE)) + 0.08) * board / k ** rolloff;
    if (amplitude < 1e-4) continue;
    const tau = tau1 / (1 + 0.22 * (k - 1));
    // Two strings a little apart: they beat, and the pair decays in two stages.
    const detune = unison * (0.4 + 1.2 * rand()) * (rand() < 0.5 ? -1 : 1); // cents
    for (const [cents, share, decay] of /** @type {[number, number, number][]} */ ([[0, 0.68, 0.45 * tau], [detune, 0.32, 1.9 * tau]])) {
      const omega = (2 * Math.PI * fk * 2 ** (cents / 1200)) / sampleRate;
      const cos = Math.cos(omega);
      const sin = Math.sin(omega);
      const phase = 2 * Math.PI * rand();
      let x = Math.sin(phase);
      let y = Math.cos(phase);
      const fall = Math.exp(-1 / (decay * sampleRate));
      let envelope = amplitude * share;
      for (let i = 0; i < length; i += 1) {
        mono[i] = /** @type {number} */ (mono[i]) + envelope * x;
        const next = x * cos + y * sin;
        y = y * cos - x * sin;
        x = next;
        envelope *= fall;
      }
    }
  }
  // The hammer: a few milliseconds of rise, and a thump of low-passed noise.
  const rise = Math.round(0.003 * sampleRate);
  let thump = 0;
  const thumpFall = Math.exp(-1 / (0.012 * sampleRate));
  let thumpLevel = 0.25;
  for (let i = 0; i < length; i += 1) {
    const attack = i < rise ? 0.5 - 0.5 * Math.cos((Math.PI * i) / rise) : 1;
    thump = 0.92 * thump + 0.08 * (rand() * 2 - 1);
    const sample = level * (attack * /** @type {number} */ (mono[i]) + thumpLevel * thump);
    thumpLevel *= thumpFall;
    left[i] = sample * gainLeft;
    right[i] = sample * gainRight;
  }
  return { left, right };
}

/**
 * @typedef {Object} SampleBank   recorded notes, each cut to start at the hammer
 * @property {number[]} velocities   the MIDI velocity each layer stands for, rising
 * @property {Map<string, { sampleRate: number, left: Float32Array, right: Float32Array }>} notes   by `${pitch}:${layer index}`
 */

/** @param {number} pitch @returns {number} the nearest key of which a bank holds a recording (every third key from A0) */
export const sampledKey = (pitch) => 21 + 3 * Math.round((pitch - 21) / 3);

/**
 * @param {SampleBank} bank @param {number} pitch @param {number} velocity @param {number} sampleRate
 * @param {number} [seconds]   the longest voice wanted
 * @returns {Voice}
 */
export function sampledVoice(bank, pitch, velocity, sampleRate, seconds = 10) {
  const key = sampledKey(pitch);
  let layer = 0;
  bank.velocities.forEach((centre, i) => {
    if (Math.abs(centre - velocity) < Math.abs(/** @type {number} */ (bank.velocities[layer]) - velocity)) layer = i;
  });
  const source = bank.notes.get(`${key}:${layer}`);
  if (!source) throw new Error(`The sample bank has no note ${key} in layer ${layer}`);
  const gain = (velocity / /** @type {number} */ (bank.velocities[layer])) ** 1.3;
  const ratio = (2 ** ((pitch - key) / 12) * source.sampleRate) / sampleRate;
  const length = Math.min(Math.round(seconds * sampleRate), Math.floor((source.left.length - 3) / ratio));
  /** @param {Float32Array} from */
  const pitched = (from) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      const position = i * ratio;
      const base = Math.floor(position);
      const t = position - base;
      // Four-point Hermite interpolation.
      const a = /** @type {number} */ (from[Math.max(0, base - 1)]);
      const b = /** @type {number} */ (from[base]);
      const c = /** @type {number} */ (from[base + 1]);
      const d = /** @type {number} */ (from[base + 2]);
      const c1 = 0.5 * (c - a);
      const c2 = a - 2.5 * b + 2 * c - 0.5 * d;
      const c3 = 0.5 * (d - a) + 1.5 * (b - c);
      out[i] = gain * (((c3 * t + c2) * t + c1) * t + b);
    }
    return out;
  };
  return { left: pitched(source.left), right: pitched(source.right) };
}

/** Keys from here up have no dampers on a piano: they ring whatever the key does. */
const UNDAMPED_FROM = 90;

/** @param {number} pitch @returns {number} seconds in which a damper brings its string to a third */
const damperSeconds = (pitch) => 0.14 * 2 ** (-(pitch - 21) / 40) + 0.03;

/**
 * Plays MIDI messages on the stand-in: keys, their releases and the damper pedal.
 *
 * @param {Object} spec
 * @param {readonly (readonly number[])[]} spec.messages   `[ms, status, data1, data2]`
 * @param {number} spec.ms            length of the sound
 * @param {number} spec.sampleRate
 * @param {(pitch: number, velocity: number) => Voice} spec.voice
 * @param {number} [spec.delayMs]     from a key's MIDI time to its hammer
 * @param {number} [spec.gain]
 * @returns {{ left: Float32Array, right: Float32Array }}
 */
export function renderNotes({ messages, ms, sampleRate, voice, delayMs = 0, gain = 1 }) {
  const frames = Math.round((ms / 1000) * sampleRate);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const at = (/** @type {number} */ t) => Math.round(((t + delayMs) / 1000) * sampleRate);
  /** @typedef {{ pitch: number, start: number, voice: Voice, released: number | null, quick: boolean, held: boolean }} Sounding */
  /** @type {Sounding[]} */
  const sounding = [];
  /** @type {Sounding[]} */
  const all = [];
  let pedal = false;

  const ordered = [...messages].sort((a, b) => /** @type {number} */ (a[0]) - /** @type {number} */ (b[0]));
  for (const [t = 0, status = 0, d1 = 0, d2 = 0] of ordered) {
    const kind = status & 0xf0;
    const now = at(t);
    if (kind === 0x90 && d2 > 0) {
      // The same string struck again: what still sounds of it is cut short, unless the pedal
      // holds it, and then only one earlier strike is kept ringing under the new one.
      const earlier = sounding.filter((entry) => entry.pitch === d1 && entry.released === null);
      earlier.forEach((entry, i) => {
        if (!pedal || i < earlier.length - 1) {
          entry.released = now;
          entry.quick = true;
        }
        entry.held = false;
      });
      const entry = { pitch: d1, start: now, voice: voice(d1, d2), released: null, quick: false, held: true };
      sounding.push(entry);
      all.push(entry);
    } else if (kind === 0x80 || kind === 0x90) {
      for (const entry of sounding) {
        if (entry.pitch !== d1 || !entry.held) continue;
        entry.held = false;
        if (!pedal && entry.released === null) entry.released = now;
      }
    } else if (kind === 0xb0 && d1 === 64) {
      pedal = d2 >= 64;
      if (!pedal) {
        for (const entry of sounding) if (!entry.held && entry.released === null) entry.released = now;
      }
    }
    for (let i = sounding.length - 1; i >= 0; i -= 1) {
      const entry = /** @type {Sounding} */ (sounding[i]);
      if (entry.released !== null && !entry.held) sounding.splice(i, 1);
    }
  }

  for (const entry of all) {
    const length = entry.voice.left.length;
    const damped = entry.released !== null && (entry.quick || entry.pitch < UNDAMPED_FROM);
    const seconds = entry.quick ? 0.03 : damperSeconds(entry.pitch);
    const fall = Math.exp(-1 / (seconds * sampleRate));
    const releaseAt = damped ? /** @type {number} */ (entry.released) - entry.start : Infinity;
    let envelope = gain;
    for (let i = 0; i < length; i += 1) {
      const frame = entry.start + i;
      if (frame >= frames) break;
      if (i >= releaseAt) {
        envelope *= fall;
        if (envelope < gain * 1e-3) break;
      }
      if (frame < 0) continue;
      left[frame] = /** @type {number} */ (left[frame]) + envelope * /** @type {number} */ (entry.voice.left[i]);
      right[frame] = /** @type {number} */ (right[frame]) + envelope * /** @type {number} */ (entry.voice.right[i]);
    }
  }
  return { left, right };
}

/**
 * Pink-ish noise, as a quiet room has.
 * @param {number} frames @param {() => number} rand @param {number} rms
 * @returns {Float32Array}
 */
function roomNoise(frames, rand, rms) {
  const out = new Float32Array(frames);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < frames; i += 1) {
    const white = rand() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    out[i] = (b0 + b1 + b2 + white * 0.1848) * 0.25 * rms * 3.2;
  }
  return out;
}

/**
 * What a room adds: a response of a direct path, a handful of reflections and a decaying tail.
 * @param {number} sampleRate @param {() => number} rand
 * @returns {Float32Array}
 */
function roomResponse(sampleRate, rand) {
  const response = new Float32Array(Math.round(0.45 * sampleRate));
  response[0] = 1;
  for (let k = 0; k < 7; k += 1) {
    const at = Math.round((0.004 + 0.034 * rand()) * sampleRate);
    response[at] = /** @type {number} */ (response[at]) + (rand() < 0.5 ? -1 : 1) * (0.45 - 0.04 * k);
  }
  const from = Math.round(0.02 * sampleRate);
  const fall = Math.exp(-6.9 / (0.38 * sampleRate)); // 60 dB down in 0.38 s
  let level = 0.05;
  for (let i = from; i < response.length; i += 1) {
    response[i] = /** @type {number} */ (response[i]) + level * (rand() * 2 - 1);
    level *= fall;
  }
  return response;
}

/**
 * Something like people talking and moving about: voiced syllables through three formants,
 * and a few knocks. Harmonic, like a note, which is why it is a fair thing to throw at a
 * detector; it is not speech.
 * @param {number} frames @param {number} sampleRate @param {() => number} rand
 * @returns {Float32Array}
 */
export function babble(frames, sampleRate, rand) {
  const out = new Float32Array(frames);
  let cursor = Math.round(0.3 * sampleRate);
  while (cursor < frames) {
    const length = Math.round((0.12 + 0.25 * rand()) * sampleRate);
    const pitch = 95 + 150 * rand();
    const glide = 0.8 + 0.4 * rand();
    const formants = [300 + 500 * rand(), 900 + 1400 * rand(), 2500 + 500 * rand()];
    const level = 0.02 + 0.05 * rand();
    const state = formants.map(() => [0, 0]);
    const coefficients = formants.map((f, i) => {
      const r = Math.exp((-Math.PI * (60 + 40 * i)) / sampleRate);
      return [2 * r * Math.cos((2 * Math.PI * f) / sampleRate), -r * r];
    });
    let phase = 0;
    for (let i = 0; i < length && cursor + i < frames; i += 1) {
      const f = pitch * (1 + (glide - 1) * (i / length));
      phase += f / sampleRate;
      let pulse = 0;
      if (phase >= 1) {
        phase -= 1;
        pulse = 1;
      }
      let sum = 0;
      formants.forEach((_, k) => {
        const [a1 = 0, a2 = 0] = /** @type {number[]} */ (coefficients[k]);
        const memory = /** @type {number[]} */ (state[k]);
        const y = pulse + a1 * /** @type {number} */ (memory[0]) + a2 * /** @type {number} */ (memory[1]);
        memory[1] = /** @type {number} */ (memory[0]);
        memory[0] = y;
        sum += y / (k + 1);
      });
      const envelope = Math.sin((Math.PI * i) / length) ** 0.5;
      out[cursor + i] = /** @type {number} */ (out[cursor + i]) + level * envelope * sum * 0.2;
    }
    cursor += length + Math.round((0.04 + (rand() < 0.2 ? 0.9 : 0.25) * rand()) * sampleRate);
    if (rand() < 0.12) {
      // A knock: the stool, a page, a cup.
      const knock = Math.round(0.03 * sampleRate);
      let low = 0;
      for (let i = 0; i < knock && cursor + i < frames; i += 1) {
        low = 0.8 * low + 0.2 * (rand() * 2 - 1);
        out[cursor + i] = /** @type {number} */ (out[cursor + i]) + 0.15 * low * Math.exp(-i / (0.006 * sampleRate));
      }
    }
  }
  return out;
}

/**
 * The same performance as a microphone in the room hears it from the piano's loudspeakers.
 *
 * @param {Float32Array} left @param {Float32Array} right @param {number} sampleRate
 * @param {Object} [options]
 * @param {number} [options.seed]
 * @param {number} [options.delayMs]    the air, and the second sound card
 * @param {number} [options.noiseDb]    level of the room's own noise, dB under full scale
 * @param {number} [options.gain]
 * @param {Float32Array} [options.extra]   other sound in the room, added as it is
 * @returns {Float32Array} one channel
 */
export function microphone(left, right, sampleRate, options = {}) {
  const { seed = 1, delayMs = 12, noiseDb = -58, gain = 0.5, extra } = options;
  const rand = rng(seed);
  const frames = left.length;
  const speaker = new Float32Array(frames);
  // The loudspeakers: little below 70 Hz, less above 9 kHz.
  const high = Math.exp((-2 * Math.PI * 70) / sampleRate);
  const low = 1 - Math.exp((-2 * Math.PI * 9000) / sampleRate);
  let previous = 0;
  let passed = 0;
  let smooth = 0;
  for (let i = 0; i < frames; i += 1) {
    const x = 0.5 * (/** @type {number} */ (left[i]) + /** @type {number} */ (right[i]));
    passed = high * (passed + x - previous);
    previous = x;
    smooth += low * (passed - smooth);
    speaker[i] = smooth;
  }
  const wet = convolve(speaker, roomResponse(sampleRate, rand));
  const noise = roomNoise(frames, rand, 10 ** (noiseDb / 20));
  const shift = Math.round((delayMs / 1000) * sampleRate);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const direct = i >= shift ? /** @type {number} */ (wet[i - shift]) : 0;
    out[i] = gain * direct + /** @type {number} */ (noise[i]) + (extra ? /** @type {number} */ (extra[i]) : 0);
  }
  return out;
}
