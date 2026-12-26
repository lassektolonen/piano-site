/**
 * What the listening heard, kept for a while: the last `seconds` of the sound as it came, and
 * what was asked of the listening and what it answered in that time. Nothing is kept on its own
 * account beyond that, and nothing leaves the worker until it is asked for (`save`); the page
 * then hands it to the player as a file (sound-file.js), to replay through the listening
 * (tools/replay-heard.js) where it went wrong.
 *
 * The sound is kept at the device's rate, as 16-bit numbers. Every entry of `events` carries
 * `at`, the number of samples heard before it, counted from the first sample since `begin`:
 * `block` (`n` samples, and the `stamp` they came with), and whatever is noted (by the listening's messages `init`,
 * `expect`, `measure`, `learned`, `heard`, `key`, …; by the page `microphone`, what the device says of its processing). Entries older than the kept sound are let
 * go, but the last one of each kind that says how the listening stood (`STANDING`) is kept, so
 * that the sound can be replayed from its first sample.
 *
 * Pure module: no DOM, no AudioContext.
 */

export const SOUND_LOG = Object.freeze({
  seconds: 120, // of sound kept
  longSeconds: 300, // while the piano is calibrated (calibration.js)
  beforeS: 3, // of sound before that begins, for the room
});

/** Kinds of entry that say how the listening stands until the next of the same kind. */
export const STANDING = Object.freeze(['init', 'microphone', 'learned', 'expect', 'measure']);

/**
 * @typedef {{ at: number, type: string, [field: string]: unknown }} LogEvent
 * @typedef {Object} SavedSound
 * @property {number} sampleRate
 * @property {number} from          the sample, counted since `begin`, that `samples` starts at
 * @property {Int16Array} samples   the sound kept, oldest first
 * @property {LogEvent[]} events    from `from` on, after the standing entries from before it
 */

/**
 * @param {{ seconds?: number }} [options]
 */
export function createSoundLog({ seconds = SOUND_LOG.seconds } = {}) {
  let rate = 0;
  let ring = new Int16Array(0);
  /** Samples heard since `begin`. */
  let heard = 0;
  /** @type {LogEvent[]} */
  let events = [];
  /** @type {Map<string, LogEvent>} the last standing entry of each kind that is older than the kept sound */
  let before = new Map();

  /** Entries older than the kept sound go, the standing ones into `before`. */
  const prune = () => {
    const from = heard - ring.length;
    let drop = 0;
    while (drop < events.length && /** @type {LogEvent} */ (events[drop]).at < from) {
      const event = /** @type {LogEvent} */ (events[drop]);
      if (STANDING.includes(event.type)) before.set(event.type, event);
      drop += 1;
    }
    // Let go of many at once, not one by one.
    if (drop > 256 || drop === events.length) events = events.slice(drop);
  };

  /** The first sample whose sound is kept. */
  const keptFrom = () => Math.max(0, heard - ring.length);

  return {
    /** So much of the sound is kept from now on; what is kept of it already stays, the newest first. @param {number} length   seconds */
    keep(length) {
      if (length === seconds) return;
      seconds = length;
      if (!rate) return;
      const next = new Int16Array(Math.max(1, Math.round(seconds * rate)));
      for (let i = Math.max(keptFrom(), heard - next.length); i < heard; i += 1) next[i % next.length] = /** @type {number} */ (ring[i % ring.length]);
      ring = next;
      prune();
    },

    /** Samples heard since `begin`. */
    heard: () => heard,

    /** The sound begins anew at this rate: what was kept is let go when the rate is another. @param {number} sampleRate */
    begin(sampleRate) {
      if (sampleRate === rate) return;
      rate = sampleRate;
      ring = new Int16Array(Math.max(1, Math.round(seconds * sampleRate)));
      heard = 0;
      events = [];
      before = new Map();
    },

    /** @param {string} type @param {Record<string, unknown>} [fields] */
    note(type, fields = {}) {
      if (!rate) return;
      events.push({ ...fields, at: heard, type });
    },

    /** @param {Float32Array} samples @param {number} stamp */
    block(samples, stamp) {
      if (!rate) return;
      events.push({ at: heard, type: 'block', n: samples.length, stamp });
      for (let i = 0; i < samples.length; i += 1) {
        const x = /** @type {number} */ (samples[i]);
        ring[(heard + i) % ring.length] = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
      }
      heard += samples.length;
      prune();
    },

    /** @param {number} [since]   no sound from before this sample @returns {SavedSound} */
    save(since = 0) {
      const from = Math.min(heard, Math.max(keptFrom(), since));
      const kept = heard - from;
      const samples = new Int16Array(kept);
      for (let i = 0; i < kept; i += 1) samples[i] = /** @type {number} */ (ring[(from + i) % ring.length]);
      const standing = STANDING.flatMap((type) => {
        const event = events.findLast((one) => one.type === type && one.at < from) ?? before.get(type);
        return event ? [{ ...event, at: from }] : [];
      });
      return { sampleRate: rate, from, samples, events: [...standing, ...events.filter((event) => event.at >= from)] };
    },
  };
}
