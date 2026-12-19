/**
 * WAV files, 16-bit PCM: writing them in the recorder page and reading them back in Node.
 *
 * Pure: typed arrays only, so the same code runs in the page, in `check.js` and in the tests.
 *
 * Why 16 bit: the room microphone has less than that to give, and for the piano's USB audio
 * 96 dB between full scale and the quantisation step is more than a detector can use. Samples
 * are rounded with no dither.
 */

const HEADER_BYTES = 44;
const FULL_SCALE = 32767;

/**
 * @param {number} frames
 * @param {number} channels
 * @param {number} sampleRate
 * @returns {Uint8Array} the 44-byte header of a 16-bit PCM WAV file
 */
export function wavHeader(frames, channels, sampleRate) {
  const dataBytes = frames * channels * 2;
  if (dataBytes > 0xffffffff - HEADER_BYTES) throw new Error('Too long for a WAV file (4 GB)');
  const bytes = new Uint8Array(HEADER_BYTES);
  const view = new DataView(bytes.buffer);
  /** @param {number} at @param {string} text */
  const tag = (at, text) => {
    for (let i = 0; i < text.length; i += 1) bytes[at + i] = text.charCodeAt(i);
  };
  tag(0, 'RIFF');
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true); // size of the fmt chunk
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true); // bytes per second
  view.setUint16(32, channels * 2, true); // bytes per frame
  view.setUint16(34, 16, true); // bits per sample
  tag(36, 'data');
  view.setUint32(40, dataBytes, true);
  return bytes;
}

/**
 * Interleaves float channels into 16-bit samples.
 *
 * @param {readonly Float32Array[]} channels   one array per channel, equal lengths
 * @returns {{ pcm: Int16Array, peak: number, clipped: number, sumSquares: number }}
 *   `peak` is the largest magnitude before clipping (above 1 means the input overshot);
 *   `clipped` counts the samples that had to be cut to full scale; `sumSquares` is over all
 *   channels, for an RMS level
 */
export function toPcm16(channels) {
  const count = channels.length;
  const frames = count ? /** @type {Float32Array} */ (channels[0]).length : 0;
  const pcm = new Int16Array(frames * count);
  let peak = 0;
  let clipped = 0;
  let sumSquares = 0;
  for (let c = 0; c < count; c += 1) {
    const channel = /** @type {Float32Array} */ (channels[c]);
    for (let i = 0; i < frames; i += 1) {
      const value = /** @type {number} */ (channel[i]);
      const magnitude = Math.abs(value);
      if (magnitude > peak) peak = magnitude;
      sumSquares += value * value;
      // Halves are rounded away from zero, so a signal and its mirror image stay mirror images.
      let scaled = value < 0 ? -Math.round(-value * FULL_SCALE) : Math.round(value * FULL_SCALE);
      if (scaled > FULL_SCALE) {
        scaled = FULL_SCALE;
        clipped += 1;
      } else if (scaled < -FULL_SCALE) {
        scaled = -FULL_SCALE;
        clipped += 1;
      }
      pcm[i * count + c] = scaled;
    }
  }
  return { pcm, peak, clipped, sumSquares };
}

/**
 * @param {Int16Array} pcm   interleaved
 * @returns {Uint8Array} the samples as little-endian bytes (a view where the machine is little-endian)
 */
export function pcmBytes(pcm) {
  const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  if (littleEndian) return new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const bytes = new Uint8Array(pcm.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pcm.length; i += 1) view.setInt16(i * 2, /** @type {number} */ (pcm[i]), true);
  return bytes;
}

/**
 * A whole file from float channels; the page builds its files piecewise instead, from
 * `wavHeader` and `toPcm16`.
 *
 * @param {readonly Float32Array[]} channels
 * @param {number} sampleRate
 * @returns {Uint8Array}
 */
export function encodeWav(channels, sampleRate) {
  const { pcm } = toPcm16(channels);
  const frames = channels.length ? /** @type {Float32Array} */ (channels[0]).length : 0;
  const file = new Uint8Array(HEADER_BYTES + pcm.byteLength);
  file.set(wavHeader(frames, channels.length, sampleRate), 0);
  file.set(pcmBytes(pcm), HEADER_BYTES);
  return file;
}

/**
 * Reads a 16-bit PCM WAV file.
 *
 * @param {Uint8Array} file
 * @returns {{ sampleRate: number, channels: Float32Array[], frames: number }} samples in −1…1
 */
export function decodeWav(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  /** @param {number} at */
  const tag = (at) => String.fromCharCode(...file.subarray(at, at + 4));
  if (file.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');

  let sampleRate = 0;
  let channelCount = 0;
  let at = 12;
  while (at + 8 <= file.byteLength) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === 'fmt ') {
      const format = view.getUint16(body, true);
      channelCount = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      const bits = view.getUint16(body + 14, true);
      if (format !== 1 || bits !== 16) throw new Error(`Only 16-bit PCM is read here (format ${format}, ${bits} bit)`);
    } else if (id === 'data') {
      if (!channelCount) throw new Error('WAV file has its data before its format');
      const frames = Math.floor(Math.min(size, file.byteLength - body) / (channelCount * 2));
      const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
      for (let i = 0; i < frames; i += 1) {
        for (let c = 0; c < channelCount; c += 1) {
          /** @type {Float32Array} */ (channels[c])[i] = view.getInt16(body + (i * channelCount + c) * 2, true) / FULL_SCALE;
        }
      }
      return { sampleRate, channels, frames };
    }
    at = body + size + (size % 2); // chunks are padded to an even length
  }
  throw new Error('WAV file has no data chunk');
}

/**
 * @param {readonly Float32Array[]} channels
 * @returns {Float32Array} the mean of the channels
 */
export function mixToMono(channels) {
  const first = channels[0];
  if (!first) return new Float32Array(0);
  if (channels.length === 1) return first;
  const mono = new Float32Array(first.length);
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i += 1) mono[i] = /** @type {number} */ (mono[i]) + /** @type {number} */ (channel[i]);
  }
  for (let i = 0; i < mono.length; i += 1) mono[i] = /** @type {number} */ (mono[i]) / channels.length;
  return mono;
}

/** @param {number} amplitude   1 is full scale */
export function dbfs(amplitude) {
  return amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity;
}
