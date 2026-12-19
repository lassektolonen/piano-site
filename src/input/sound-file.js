/**
 * The sound the listening heard as one file: a WAV (16-bit, one channel, at the device's rate)
 * that any player opens, with what the app knew beside it in a chunk of its own, `sfjs`: UTF-8
 * JSON (the entries of sound-log.js, the hearing, the tuning, the learned notes as kept, the
 * app's version). Players pass over a chunk they do not know.
 *
 * Pure module: no DOM, no AudioContext.
 */

/** The four letters of the chunk that holds what the app knew. */
export const INFO_CHUNK = 'sfjs';

/** @param {DataView} view @param {number} at @param {string} text */
const letters = (view, at, text) => {
  for (let i = 0; i < 4; i += 1) view.setUint8(at + i, text.charCodeAt(i));
};

/**
 * @param {{ sampleRate: number, samples: Int16Array, info: unknown }} sound
 * @returns {Uint8Array}
 */
export function soundFile({ sampleRate, samples, info }) {
  const json = new TextEncoder().encode(JSON.stringify(info));
  const dataBytes = samples.length * 2;
  const infoBytes = json.length + (json.length % 2); // a chunk is padded to an even length
  const bytes = new Uint8Array(12 + 24 + 8 + dataBytes + 8 + infoBytes);
  const view = new DataView(bytes.buffer);
  letters(view, 0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  letters(view, 8, 'WAVE');
  letters(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  letters(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i += 1) view.setInt16(44 + i * 2, /** @type {number} */ (samples[i]), true);
  const at = 44 + dataBytes;
  letters(view, at, INFO_CHUNK);
  view.setUint32(at + 4, json.length, true);
  bytes.set(json, at + 8);
  return bytes;
}

/**
 * @param {Uint8Array} bytes   a file made by `soundFile`
 * @returns {{ sampleRate: number, samples: Float32Array, info: any }}
 */
export function readSoundFile(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const name = (/** @type {number} */ at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (name(0) !== 'RIFF' || name(8) !== 'WAVE') throw new Error('not a WAV file');
  let sampleRate = 0;
  /** @type {Float32Array | null} */
  let samples = null;
  let info = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (name(at) === 'fmt ') {
      if (view.getUint16(body, true) !== 1 || view.getUint16(body + 2, true) !== 1 || view.getUint16(body + 14, true) !== 16) throw new Error('not 16-bit PCM in one channel');
      sampleRate = view.getUint32(body + 4, true);
    } else if (name(at) === 'data') {
      samples = new Float32Array(size / 2);
      for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(body + i * 2, true) / 32767;
    } else if (name(at) === INFO_CHUNK) {
      info = JSON.parse(new TextDecoder().decode(bytes.subarray(body, body + size)));
    }
    at = body + size + (size % 2);
  }
  if (!sampleRate || !samples) throw new Error('no sound in the file');
  return { sampleRate, samples, info };
}
