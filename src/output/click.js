/**
 * The metronome's click: a short sound on each beat, through Web Audio.
 *
 * The clicks of a run are given with their moments on the page's clock (`performance.now()`,
 * the clock of the input's events). Each is handed to the audio system a little ahead of its
 * time, at the audio clock's reading for that moment; where the browser says how the two
 * clocks stand to each other at the loudspeaker (`getOutputTimestamp`), the way out is
 * counted in, so that a click is heard at its moment as nearly as the browser knows.
 * What the browser does not know (a wireless loudspeaker's delay) is not corrected here: that
 * is what the calibration (src/engine/calibrate.js) takes off.
 *
 * The audio context is made by `start`, which must be called from a touch or a key (iPadOS
 * starts sound only then).
 *
 * Untested on device: no loudspeaker has been listened to. Run in headless Chrome only.
 */

/** How far ahead of its moment a click is handed to the audio system, ms. */
const AHEAD_MS = 150;
/** How often the clicks to come are looked at, ms. */
const EVERY_MS = 25;
/** A click whose moment is longer past than this is left out, ms. */
const TOO_LATE_MS = 40;

/**
 * @typedef {Object} Clicker
 * @property {boolean} supported
 * @property {(clicks: readonly { t: number, accent: boolean }[]) => void} start   the clicks of a run, in order; those of a run before are dropped
 * @property {(clicks: readonly { t: number, accent: boolean }[]) => void} add     more clicks of the run that is on, after those it has: a passage played again goes on without a break. Nothing without a run
 * @property {() => void} stop
 * @property {() => number} sounded   clicks handed to the audio system since the last `start`
 */

/** @returns {Clicker} */
export function createClicker() {
  const supported = typeof AudioContext === 'function';
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} what the clicks of this run sound through; cut off when it stops */
  let out = null;
  /** @type {readonly { t: number, accent: boolean }[]} */
  let queue = [];
  let next = 0;
  let sounded = 0;
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;

  /** @param {AudioContext} audio @param {number} t   a moment on the page's clock @returns {number} on the audio clock */
  function audioTime(audio, t) {
    const stamp = audio.getOutputTimestamp?.();
    if (stamp?.performanceTime && stamp.contextTime) return stamp.contextTime + (t - stamp.performanceTime) / 1000;
    return audio.currentTime + (t - performance.now()) / 1000 - (audio.outputLatency || audio.baseLatency || 0);
  }

  /** A click: a short high tone that dies away at once; the bar's first one higher and a little louder. */
  function sound(/** @type {AudioContext} */ audio, /** @type {GainNode} */ to, /** @type {number} */ at, /** @type {boolean} */ accent) {
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = 'triangle';
    tone.frequency.value = accent ? 1760 : 1175;
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.32, at + 0.002);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    tone.connect(level).connect(to);
    tone.start(at);
    tone.stop(at + 0.06);
  }

  function hand() {
    if (!context || !out) return;
    const now = performance.now();
    while (next < queue.length && /** @type {{ t: number }} */ (queue[next]).t < now + AHEAD_MS) {
      const click = /** @type {{ t: number, accent: boolean }} */ (queue[next]);
      next += 1;
      if (click.t < now - TOO_LATE_MS) continue;
      sound(context, out, Math.max(context.currentTime, audioTime(context, click.t)), click.accent);
      sounded += 1;
    }
    if (next >= queue.length && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function quiet() {
    if (timer !== null) clearInterval(timer);
    timer = null;
    out?.disconnect();
    out = null;
    queue = [];
    next = 0;
  }

  return {
    supported,
    start(clicks) {
      if (!supported) return;
      quiet();
      context ??= new AudioContext({ latencyHint: 'interactive' });
      void context.resume().catch(() => {});
      out = context.createGain();
      out.connect(context.destination);
      queue = clicks;
      sounded = 0;
      hand();
      if (next < queue.length) timer = setInterval(hand, EVERY_MS);
    },
    add(clicks) {
      if (!context || !out || clicks.length === 0) return;
      queue = [...queue.slice(next), ...clicks];
      next = 0;
      hand();
      if (next < queue.length && timer === null) timer = setInterval(hand, EVERY_MS);
    },
    stop: quiet,
    sounded: () => sounded,
  };
}
