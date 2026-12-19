/**
 * The app's own piano: the sound where there is no cable to an instrument (decision D3: the
 * instrument's own sound first, a sampler where there is none). On the iPad it is the only
 * way the app can sound a note.
 *
 * It is played like an instrument on the cable: it takes the three messages the app sends one
 * (key down, key up, all keys up), each with its moment on the page's clock, and so it stands
 * behind the same `createMidiOut` (src/output/midi-out.js) as the cable does: what is
 * scheduled, added, followed and stopped is decided there, once.
 *
 * The sound is recorded (lib/salamander/): one recording in every minor third, the keys
 * between played by the nearest one a little faster or slower (src/output/sampling.js). A
 * recording is fetched and unpacked when a piece that needs it is prepared, not before: all
 * thirty unpacked would be more than a tablet should hold. Each is kept as one channel and
 * no longer than a note is ever held here.
 *
 * The audio context is made by `wake`, which must be called from a touch or a key (iPadOS
 * starts sound only then).
 *
 * Untested on device: no loudspeaker has been listened to. Run in headless Chrome only.
 */

import { levelOf, sampleFor, samplesFor } from './sampling.js';
import { PIANO_NAME } from '../ui/text.js';

/** How much of a recording is kept, s: longer than any note the app holds. */
const KEEP_S = 12;
/** The end of what is kept dies away over this long, s. */
const FADE_S = 0.5;
/** A key let go dies away with this time constant, s: a damper falling, not a switch. */
const RELEASE_S = 0.09;
/**
 * All of it, against the recordings' own level. The recordings are quiet (a key's peak lies
 * 8 to 11 dB under full scale, its body 33 to 40 dB under), so the sum is raised and a limiter
 * (`LIMITER`) keeps the loudest chords under full scale. Rendered offline in Chrome over the
 * first 45 s of eight library pieces, both hands and one hand with the other softer: the peaks
 * lie between −0.7 and −5.5 dBFS with no sample over full scale, the average level 14.5 to
 * 15.5 dB above a gain of 0.6 without the limiter.
 */
const MASTER = 2.4;
/** The limiter after the gain: hard (ratio 20, no knee) from 6 dB under full scale, quick to take hold, slow to let go. */
const LIMITER = { threshold: -6, knee: 0, ratio: 20, attack: 0.003, release: 0.25 };

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;


/**
 * @typedef {Object} Piano
 * @property {boolean} supported                 the browser has Web Audio
 * @property {() => void} wake                   from a touch or a key: sound may begin
 * @property {(pitches: Iterable<number>) => Promise<number>} prepare   the recordings these keys need are fetched and unpacked; resolves with how many are ready
 * @property {(pitches: Iterable<number>) => boolean} ready   whether every recording these keys need is there
 * @property {() => Promise<MIDIAccess>} access  the piano as an instrument on the cable would be offered: one output, which takes its messages
 * @property {() => number} sounded              keys struck since the app opened
 * @property {() => number} sounding             keys that sound now
 */

/**
 * @param {Object} from
 * @param {ReadonlyMap<number, string>} from.files   the address of each recording, by its key
 * @returns {Piano}
 */
export function createPiano({ files }) {
  const supported = typeof AudioContext === 'function';
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} */
  let master = null;
  /** The recordings, unpacked or on their way, by their key. */
  /** @type {Map<number, AudioBuffer | Promise<AudioBuffer | null>>} */
  const buffers = new Map();
  /** The keys that sound, each with what it sounds through; a key struck again while it sounds has two. */
  /** @type {Map<number, { source: AudioBufferSourceNode, level: GainNode }[]>} */
  const voices = new Map();
  let sounded = 0;

  /** @param {AudioContext} audio @param {number} t   a moment on the page's clock @returns {number} on the audio clock */
  function audioTime(audio, t) {
    const stamp = audio.getOutputTimestamp?.();
    if (stamp?.performanceTime && stamp.contextTime) return stamp.contextTime + (t - stamp.performanceTime) / 1000;
    return audio.currentTime + (t - performance.now()) / 1000 - (audio.outputLatency || audio.baseLatency || 0);
  }

  /**
   * One channel, and no more than is ever heard: the sum of what was recorded left and right,
   * cut after KEEP_S with its end dying away.
   * @param {AudioBuffer} whole
   * @returns {AudioBuffer}
   */
  function trimmed(whole) {
    const length = Math.min(whole.length, Math.round(KEEP_S * whole.sampleRate));
    const kept = new AudioBuffer({ length, sampleRate: whole.sampleRate, numberOfChannels: 1 });
    const out = kept.getChannelData(0);
    for (let channel = 0; channel < whole.numberOfChannels; channel += 1) {
      const data = whole.getChannelData(channel);
      for (let i = 0; i < length; i += 1) out[i] = /** @type {number} */ (out[i]) + /** @type {number} */ (data[i]) / whole.numberOfChannels;
    }
    if (length < whole.length) {
      const fade = Math.round(FADE_S * whole.sampleRate);
      for (let i = 0; i < fade && i < length; i += 1) out[length - 1 - i] = /** @type {number} */ (out[length - 1 - i]) * (i / fade);
    }
    return kept;
  }

  /** @param {number} sample   a recorded key @returns {Promise<AudioBuffer | null>} null where it cannot be had */
  function load(sample) {
    const had = buffers.get(sample);
    if (had) return Promise.resolve(had);
    const address = files.get(sample);
    if (!supported || !address) return Promise.resolve(null);
    const coming = (async () => {
      try {
        const packed = await (await fetch(address)).arrayBuffer();
        // Unpacking needs no sound to be running: before the first touch there is no context yet.
        const unpacker = context ?? new OfflineAudioContext(1, 1, 44_100);
        const buffer = trimmed(await unpacker.decodeAudioData(packed));
        buffers.set(sample, buffer);
        return buffer;
      } catch {
        buffers.delete(sample);
        return null;
      }
    })();
    buffers.set(sample, coming);
    return coming;
  }

  /** @param {number} pitch @param {number} velocity @param {number} at   on the page's clock */
  function strike(pitch, velocity, at) {
    const { sample, rate } = sampleFor(pitch);
    const buffer = buffers.get(sample);
    if (!context || !master || !(buffer instanceof AudioBuffer)) return;
    const when = Math.max(context.currentTime, audioTime(context, at));
    const source = context.createBufferSource();
    const level = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    level.gain.setValueAtTime(levelOf(velocity), when);
    source.connect(level).connect(master);
    source.start(when);
    const voice = { source, level };
    voices.set(pitch, [...(voices.get(pitch) ?? []), voice]);
    source.onended = () => {
      level.disconnect();
      const left = (voices.get(pitch) ?? []).filter((other) => other !== voice);
      if (left.length > 0) voices.set(pitch, left);
      else voices.delete(pitch);
    };
    sounded += 1;
  }

  /** @param {number} pitch @param {number} at   on the page's clock */
  function release(pitch, at) {
    if (!context) return;
    const when = Math.max(context.currentTime, audioTime(context, at));
    for (const { source, level } of voices.get(pitch) ?? []) {
      level.gain.cancelScheduledValues(when);
      level.gain.setTargetAtTime(0, when, RELEASE_S);
      try {
        source.stop(when + 8 * RELEASE_S);
      } catch {
        // Let go twice (a key up, then all keys up): it is stopping already.
      }
    }
  }

  /** The piano's one output, as the Web MIDI interface names its parts. */
  const output = {
    id: 'piano',
    name: PIANO_NAME,
    state: 'connected',
    /** @param {number[]} bytes @param {number} [at] */
    send(bytes, at = performance.now()) {
      const [status = 0, pitch = 0, value = 0] = bytes;
      const kind = status & 0xf0;
      if (kind === NOTE_ON && value > 0) strike(pitch, value, at);
      else if (kind === NOTE_ON || kind === NOTE_OFF) release(pitch, at);
      else if (kind === CONTROL_CHANGE) for (const sounding of [...voices.keys()]) release(sounding, at);
    },
  };
  const offered = /** @type {MIDIAccess} */ (/** @type {unknown} */ ({ outputs: new Map([[output.id, output]]), addEventListener() {}, removeEventListener() {} }));

  return {
    supported,
    wake() {
      if (!supported) return;
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive' });
        master = context.createGain();
        master.gain.value = MASTER;
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = LIMITER.threshold;
        limiter.knee.value = LIMITER.knee;
        limiter.ratio.value = LIMITER.ratio;
        limiter.attack.value = LIMITER.attack;
        limiter.release.value = LIMITER.release;
        master.connect(limiter).connect(context.destination);
      }
      if (context.state !== 'running') void context.resume().catch(() => {});
    },
    async prepare(pitches) {
      const loaded = await Promise.all(samplesFor(pitches).map(load));
      return loaded.filter((buffer) => buffer !== null).length;
    },
    ready: (pitches) => samplesFor(pitches).every((sample) => buffers.get(sample) instanceof AudioBuffer),
    access: () => (supported ? Promise.resolve(offered) : Promise.reject(new Error('no Web Audio'))),
    sounded: () => sounded,
    sounding: () => [...voices.values()].reduce((sum, list) => sum + list.length, 0),
  };
}
