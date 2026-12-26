/**
 * Is a take usable? The recorder asks this after every take, and `check.js` asks it again of
 * the files on disk.
 *
 * It is not the detector. It only looks at notes that start from silence and asks whether the
 * sound rose where the MIDI says a key went down, and how much later. A take in which that
 * holds has its audio and its MIDI lined up, at a level a detector can work with.
 *
 * Pure.
 */

/** @typedef {import('./clock.js').Clock} Clock */

/**
 * @typedef {Object} Onset
 * @property {number} t            ms, the first key of the group
 * @property {number[]} pitches    keys that went down within `window` ms of it
 * @property {number} velocity     the hardest of them
 * @property {boolean} isolated    nothing was sounding when it began, nor ringing on from a key just let go
 */

/**
 * How long a string goes on ringing once its damper is on it, in ms: a fifth of a second from
 * middle C up, and longer the lower the key, to a second at the bottom. A damper does not
 * stop a bass string at once, and a soft note struck into what is left of one cannot be told
 * from it by its loudness.
 * @param {number} pitch @param {number} quietMs @returns {number}
 */
export const ringsOnMs = (pitch, quietMs = 200) => quietMs + 20 * Math.max(0, 60 - pitch);

/**
 * Groups key presses into onsets and marks the ones that start from silence, following keys
 * and pedal as the piano's dampers do.
 *
 * @param {readonly (readonly number[])[]} messages   `[ms, status, data1, data2]`, any order
 * @param {{ window?: number, quietMs?: number }} [options]   `quietMs`: how long the silence must have lasted after a key from middle C up
 * @returns {Onset[]}
 */
export function onsetsOf(messages, options = {}) {
  const { window = 50, quietMs = 200 } = options;
  const ordered = [...messages].sort((a, b) => /** @type {number} */ (a[0]) - /** @type {number} */ (b[0]));
  /** @type {Onset[]} */
  const onsets = [];
  const held = new Set();
  const sustained = new Set();
  let pedalDown = false;
  let quietFrom = -Infinity; // when the last string let go will have rung out
  /** @type {Onset | null} */
  let group = null;

  for (const [t = 0, status = 0, d1 = 0, d2 = 0] of ordered) {
    const kind = status & 0xf0;
    if (kind === 0x90 && d2 > 0) {
      if (group && t - group.t <= window) {
        group.pitches.push(d1);
        group.velocity = Math.max(group.velocity, d2);
      } else {
        const silent = held.size === 0 && sustained.size === 0;
        group = { t, pitches: [d1], velocity: d2, isolated: silent && t >= quietFrom };
        onsets.push(group);
      }
      held.add(d1);
      sustained.delete(d1);
    } else if (kind === 0x80 || kind === 0x90) {
      if (held.delete(d1)) {
        if (pedalDown) sustained.add(d1);
        else quietFrom = Math.max(quietFrom, t + ringsOnMs(d1, quietMs));
      }
    } else if (kind === 0xb0 && d1 === 64) {
      pedalDown = d2 >= 64;
      if (!pedalDown) {
        for (const key of sustained) quietFrom = Math.max(quietFrom, t + ringsOnMs(key, quietMs));
        sustained.clear();
      }
    }
  }
  return onsets;
}

/**
 * The loudest sample of each stretch of about a millisecond.
 * @param {Float32Array} mono @param {number} sampleRate
 * @returns {{ values: Float32Array, hop: number }} `hop` in frames
 */
export function envelope(mono, sampleRate) {
  const hop = Math.max(1, Math.round(sampleRate / 1000));
  const values = new Float32Array(Math.ceil(mono.length / hop));
  for (let k = 0; k < values.length; k += 1) {
    let peak = 0;
    const end = Math.min(mono.length, (k + 1) * hop);
    for (let i = k * hop; i < end; i += 1) {
      const magnitude = Math.abs(/** @type {number} */ (mono[i]));
      if (magnitude > peak) peak = magnitude;
    }
    values[k] = peak;
  }
  return { values, hop };
}

/** Below this nothing counts as a note: −70 dB under full scale. */
const FLOOR = 10 ** (-70 / 20);

/**
 * @typedef {Object} OnsetReport
 * @property {number} expected     isolated onsets looked for
 * @property {number} heard        of those, how many showed a rise in the sound
 * @property {number | null} delayMs      median ms from the MIDI time to the rise, on the page's clock
 * @property {number | null} delayLowMs   10th percentile
 * @property {number | null} delayHighMs  90th percentile
 * @property {number | null} peakDb       median peak level of the notes heard, dB under full scale
 * @property {number[]} missed     the keys of the onsets not heard (first key of each)
 */

/**
 * Looks for the rise of the sound at every isolated onset.
 *
 * A note counts as heard when the sound after its MIDI time is at least twice (6 dB) the
 * loudest moment just before it, and above the floor. Its delay is taken where the sound
 * first covers a fifth of that rise.
 *
 * @param {Float32Array} mono
 * @param {number} sampleRate
 * @param {Clock} clock
 * @param {readonly Onset[]} onsets
 * @returns {OnsetReport}
 */
export function measureOnsets(mono, sampleRate, clock, onsets) {
  const { values, hop } = envelope(mono, sampleRate);
  /** @param {number} ms */
  const indexAt = (ms) => Math.round(clock.frameAt(ms) / hop);
  /** @param {number} from @param {number} to */
  const peakBetween = (from, to) => {
    let peak = 0;
    for (let k = Math.max(0, from); k < Math.min(values.length, to); k += 1) {
      if (/** @type {number} */ (values[k]) > peak) peak = /** @type {number} */ (values[k]);
    }
    return peak;
  };

  /** @type {number[]} */
  const delays = [];
  /** @type {number[]} */
  const peaks = [];
  /** @type {number[]} */
  const missed = [];
  let expected = 0;
  onsets.forEach((onset, i) => {
    if (!onset.isolated) return;
    const next = onsets[i + 1];
    const until = Math.min(onset.t + 500, next ? next.t - 30 : Infinity);
    const from = indexAt(onset.t - 30);
    const to = indexAt(until);
    if (from < 0 || to > values.length) return; // not on the recording
    expected += 1;
    const before = peakBetween(indexAt(onset.t - 150), from);
    const peak = peakBetween(from, to);
    if (peak < Math.max(2 * before, FLOOR)) {
      missed.push(/** @type {number} */ (onset.pitches[0]));
      return;
    }
    const threshold = before + 0.2 * (peak - before);
    let k = from;
    while (k < to && /** @type {number} */ (values[k]) < threshold) k += 1;
    delays.push(clock.at(k * hop) - onset.t);
    peaks.push(20 * Math.log10(peak));
  });

  delays.sort((a, b) => a - b);
  peaks.sort((a, b) => a - b);
  /** @param {readonly number[]} sorted @param {number} q */
  const quantile = (sorted, q) => (sorted.length ? /** @type {number} */ (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]) : null);
  return {
    expected,
    heard: delays.length,
    delayMs: quantile(delays, 0.5),
    delayLowMs: quantile(delays, 0.1),
    delayHighMs: quantile(delays, 0.9),
    peakDb: quantile(peaks, 0.5),
    missed,
  };
}

/**
 * @typedef {Object} SourceFacts   what the recorder knows about one audio source of a take
 * @property {string} source       `usb` or `mic`
 * @property {number} frames
 * @property {number} peak         largest magnitude, 1 is full scale
 * @property {number} rms
 * @property {number} clipped      samples cut to full scale
 * @property {OnsetReport} [onsets]
 */

/**
 * @typedef {Object} TakeFacts
 * @property {'machine' | 'human' | 'quiet'} kind
 * @property {string} id
 * @property {number} ms               the planned length
 * @property {number} sampleRate
 * @property {SourceFacts[]} sources
 * @property {Clock} clock
 * @property {number} lateSends        MIDI messages handed over after their own time
 * @property {number} gaps             blocks of sound that did not follow on from the one before
 * @property {number} notesSent
 * @property {number} notesReceived
 * @property {boolean} hidden          the page was in the background at some point
 */

/**
 * The verdict on a take: `fail` means record it again, `warn` means look at it.
 *
 * @param {TakeFacts} facts
 * @returns {{ verdict: 'ok' | 'warn' | 'fail', notes: string[] }}
 */
export function judgeTake(facts) {
  /** @type {string[]} */
  const fails = [];
  /** @type {string[]} */
  const warns = [];
  const db = (/** @type {number} */ amplitude) => (amplitude > 0 ? `${(20 * Math.log10(amplitude)).toFixed(0)} dB` : 'digital silence');

  if (!facts.sources.length) fails.push('no sound source was recorded');
  for (const source of facts.sources) {
    const seconds = source.frames / facts.sampleRate;
    if (Math.abs(seconds * 1000 - facts.ms) > 250) fails.push(`${source.source}: ${seconds.toFixed(2)} s recorded, ${(facts.ms / 1000).toFixed(2)} s planned`);
    if (source.clipped > 20) warns.push(`${source.source}: clipped (${source.clipped} samples at full scale): turn the input down`);
    const sounding = facts.kind === 'machine' || (facts.kind === 'human' && facts.notesReceived > 0);
    if (sounding && source.peak < FLOOR) fails.push(`${source.source}: no sound (peak ${db(source.peak)})`);
    else if (sounding && source.peak < 10 ** (-40 / 20)) warns.push(`${source.source}: very quiet (peak ${db(source.peak)})`);
    const onsets = source.onsets;
    if (onsets && onsets.expected > 0) {
      const share = onsets.heard / onsets.expected;
      // A take fails only when sound and MIDI plainly do not belong together. A few notes
      // lost is something to look at: this test was made on a stand-in, and a take sent back
      // to be recorded again for a fault of the test costs a person at the piano more than a
      // warning does. A microphone may lose soft notes to the room.
      const [fail, warn] = source.source === 'usb' ? [0.8, 0.98] : [0.5, 0.9];
      if (share < fail) fails.push(`${source.source}: only ${onsets.heard} of ${onsets.expected} notes found in the sound`);
      else if (share < warn) warns.push(`${source.source}: ${onsets.heard} of ${onsets.expected} notes found in the sound`);
      if (onsets.delayLowMs !== null && onsets.delayHighMs !== null && onsets.delayHighMs - onsets.delayLowMs > 40) {
        warns.push(`${source.source}: the delay from MIDI to sound wanders (${onsets.delayLowMs.toFixed(0)} to ${onsets.delayHighMs.toFixed(0)} ms)`);
      }
    }
  }
  if (facts.clock.steps.length) {
    const largest = Math.max(...facts.clock.steps.map((step) => Math.abs(step.ms)));
    const times = facts.clock.steps.length === 1 ? 'once' : `${facts.clock.steps.length} times`;
    warns.push(`the sound's timing jumped ${times} during the take (${largest.toFixed(0)} ms at most): a buffer was lost or made up, and the sound may have a break there`);
  }
  if (facts.clock.lateMs.max > 500) warns.push(`the page stalled for ${facts.clock.lateMs.max.toFixed(0)} ms while recording`);
  if (facts.gaps > 0) warns.push(`${facts.gaps} breaks in the sound as it was handed to the page`);
  if (facts.lateSends > 0) warns.push(`${facts.lateSends} MIDI messages were sent late`);
  if (facts.hidden) warns.push('the page was in the background during the take');
  if (facts.kind === 'machine' && facts.notesReceived > 0) warns.push(`${facts.notesReceived} keys were played by hand while the piano was playing`);
  if (facts.kind === 'human' && facts.id !== 'noise' && facts.notesReceived === 0) fails.push('no key press arrived over MIDI');
  if (facts.id === 'noise' && facts.notesReceived > 0) warns.push(`${facts.notesReceived} keys were played in the take meant for room noise`);

  if (fails.length) return { verdict: 'fail', notes: [...fails, ...warns] };
  return { verdict: warns.length ? 'warn' : 'ok', notes: warns };
}
