/**
 * Keeps the screen on while the player is at the page.
 *
 * The rule: the screen is kept on from a sign of the player (the app is opened or returned
 * to, a key of the piano, a touch) until IDLE_MS after the last one. A tablet left on the
 * music desk goes to sleep like any other; one that is played at does not.
 *
 * Two ways to do it, of which a device gets one (`chooseMethod`):
 *  - `lock`: the Screen Wake Lock API. The browser takes the lock back whenever the page is
 *    hidden; it is asked for again when the page returns.
 *  - `video`: a short silent video played in a loop, which is what kept a screen on before
 *    that API. Only for the iPad and iPhone, where an app on the Home Screen got a working
 *    lock with iPadOS 18.4 and older devices stop before that. It has to be started by a
 *    touch, and the device lists it as something that is playing.
 *
 * `createKeepAwake` holds the rule and knows no browser: it is given the device as an object
 * (`browserAwakeDevice()` in the app, a fake in tests/platform.test.js).
 *
 * Untested on device. Whether either way holds on an iPad, in Safari and on the Home Screen,
 * is a question of spike S3 (spikes/s3-tablet).
 */

import { createEmitter } from '../input/source.js';

/** The screen may sleep this long after the last sign of the player. */
export const IDLE_MS = 10 * 60_000;

/** After the device has refused, a note does not ask again sooner than this; a touch always does. */
export const RETRY_MS = 30_000;

/** @typedef {'lock' | 'video' | 'none'} AwakeMethod */

/**
 * @typedef {Object} AwakeFacts
 * @property {boolean} lock                 the browser has the Screen Wake Lock API
 * @property {boolean} video                a video can be played as the stand-in
 * @property {boolean} installed            the app runs from the Home Screen, not in a browser tab
 * @property {boolean} appleTouch           an iPad or iPhone
 * @property {boolean} lockWorksInstalled   on an iPad or iPhone: new enough (18.4) for the lock to work on the Home Screen
 */

/**
 * `on`: the screen is being kept on. `off`: it is not, and nothing is wrong (nobody has played
 * for a while, the page is hidden, or the request is under way). `refused`: the device said no.
 * `unsupported`: this browser has no way to do it.
 * @typedef {'on' | 'off' | 'refused' | 'unsupported'} AwakeState
 */

/**
 * @typedef {Object} AwakeStatus
 * @property {AwakeState} state
 * @property {AwakeMethod} method
 * @property {string} [detail]   what the device said, for `refused`
 */

/**
 * @typedef {Object} AwakeHold   what is held while the screen is kept on
 * @property {() => void} drop
 * @property {(listener: () => void) => void} [onLost]   the device took it back by itself
 */

/**
 * @typedef {Object} AwakeDevice
 * @property {AwakeFacts} facts
 * @property {() => Promise<AwakeHold>} lock      asks for the wake lock; rejects when the device refuses
 * @property {() => Promise<AwakeHold>} video     starts the video; rejects when it may not play (no touch yet)
 * @property {() => boolean} visible
 * @property {(listener: () => void) => void} onVisibility
 */

/**
 * @typedef {Object} KeepAwake
 * @property {AwakeMethod} method
 * @property {(touch?: boolean) => void} activity   a sign of the player; `true` when it is a touch or a key of the device
 * @property {() => void} stop                      lets the screen sleep now
 * @property {() => AwakeStatus} status
 * @property {(callback: (status: AwakeStatus) => void) => () => void} onStatus
 */

/**
 * Which way a device gets.
 * @param {AwakeFacts} facts
 * @returns {AwakeMethod}
 */
export function chooseMethod(facts) {
  const lockIsBroken = facts.appleTouch && facts.installed && !facts.lockWorksInstalled;
  if (facts.lock && !lockIsBroken) return 'lock';
  if (facts.video && facts.appleTouch) return 'video';
  // A lock that is thought not to work is still better than nothing.
  return facts.lock ? 'lock' : 'none';
}

/**
 * @param {AwakeDevice} device
 * @param {Object} [options]
 * @param {AwakeMethod} [options.method]    instead of `chooseMethod`: spike S3 tries each way
 * @param {number} [options.idleMs]
 * @param {() => number} [options.now]      ms; only differences are used
 * @param {{ set: (callback: () => void, ms: number) => unknown, clear: (timer: any) => void }} [options.timers]
 * @returns {KeepAwake}
 */
export function createKeepAwake(device, options = {}) {
  const method = options.method ?? chooseMethod(device.facts);
  const idleMs = options.idleMs ?? IDLE_MS;
  const now = options.now ?? (() => Date.now());
  const timers = options.timers ?? { set: (callback, ms) => setTimeout(callback, ms), clear: (timer) => clearTimeout(timer) };

  /** @type {import('../input/source.js').Emitter<AwakeStatus>} */
  const statuses = createEmitter();
  /** Inside the idle window: the screen should be on if the page can be seen. */
  let wanted = false;
  /** @type {AwakeHold | null} */
  let hold = null;
  let asking = false;
  /** @type {{ at: number, detail: string } | null} */
  let refusal = null;
  /** @type {unknown} */
  let idleTimer = null;
  /** @type {AwakeStatus} */
  let last = { state: method === 'none' ? 'unsupported' : 'off', method };

  /** @returns {AwakeStatus} */
  function status() {
    if (method === 'none') return { state: 'unsupported', method };
    if (hold) return { state: 'on', method };
    if (wanted && device.visible() && refusal) return { state: 'refused', method, detail: refusal.detail };
    return { state: 'off', method };
  }

  function report() {
    const next = status();
    if (next.state === last.state && next.detail === last.detail) return;
    last = next;
    statuses.emit(next);
  }

  function drop() {
    const held = hold;
    hold = null;
    held?.drop();
  }

  async function ask() {
    if (method === 'none' || hold || asking || !wanted || !device.visible()) return;
    asking = true;
    /** @type {AwakeHold | null} */
    let got = null;
    try {
      got = await (method === 'lock' ? device.lock() : device.video());
      refusal = null;
    } catch (error) {
      refusal = { at: now(), detail: error instanceof Error ? error.message || error.name : String(error) };
    }
    asking = false;
    if (got) {
      hold = got;
      got.onLost?.(() => {
        if (hold !== got) return;
        hold = null;
        report();
      });
      // The player may have left, or the page been hidden, while the device was answering.
      if (!wanted || !device.visible()) drop();
    }
    report();
  }

  function rest() {
    wanted = false;
    idleTimer = null;
    drop();
    report();
  }

  device.onVisibility(() => {
    if (device.visible()) {
      // Coming back to the app is a sign of the player; the lock was lost while it was hidden.
      if (method !== 'none') activity(false);
    } else {
      drop();
      report();
    }
  });

  /** @param {boolean} [touch] */
  function activity(touch = false) {
    if (method === 'none') return;
    wanted = true;
    if (idleTimer !== null) timers.clear(idleTimer);
    idleTimer = timers.set(rest, idleMs);
    if (refusal && !touch && now() - refusal.at < RETRY_MS) return;
    void ask();
  }

  return {
    method,
    activity,
    stop() {
      if (idleTimer !== null) timers.clear(idleTimer);
      rest();
    },
    status,
    onStatus: statuses.on,
  };
}

/**
 * The silent video of the `video` way, made once and kept: an element that a touch has
 * started may be started again without one.
 * @returns {() => Promise<AwakeHold>}
 */
function silentVideo() {
  /** @type {HTMLVideoElement | null} */
  let video = null;
  return async () => {
    if (!video) {
      const element = document.createElement('video');
      element.setAttribute('playsinline', '');
      element.setAttribute('title', 'soivafermata'); // the device shows this as what is playing
      element.src = new URL('keep-awake.mp4', import.meta.url).href;
      // Not `loop`: at the turn of a loop the device may count the video as stopped for a
      // moment. It is sent back to its beginning well before its end instead, and started
      // again should it end all the same.
      element.addEventListener('timeupdate', () => {
        if (element.currentTime > element.duration / 2) element.currentTime = Math.random();
      });
      element.addEventListener('ended', () => {
        element.currentTime = 0;
        void element.play().catch(() => undefined);
      });
      video = element;
    }
    const playing = video;
    await playing.play();
    return { drop: () => playing.pause() };
  };
}

/** @returns {AwakeDevice} the browser this page runs in */
export function browserAwakeDevice() {
  const nav = /** @type {Navigator & { standalone?: boolean }} */ (navigator);
  // An iPad says it is a Mac; a Mac has no touch screen.
  const appleTouch = /iPad|iPhone|iPod/.test(nav.userAgent) || (/Mac/.test(nav.platform) && nav.maxTouchPoints > 1);
  const hasLock = 'wakeLock' in nav && typeof nav.wakeLock?.request === 'function';
  return {
    facts: {
      lock: hasLock,
      video: document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') !== '',
      installed: matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
      appleTouch,
      // The lock was mended for the Home Screen in Safari 18.4. An app on the Home Screen
      // does not say which Safari it runs in, so this asks for something else that arrived
      // with 18.4 (both are in that version's release notes).
      lockWorksInstalled: typeof (/** @type {any} */ (Error).isError) === 'function',
    },
    async lock() {
      const sentinel = await nav.wakeLock.request('screen');
      return {
        drop: () => void sentinel.release().catch(() => undefined),
        onLost: (listener) => sentinel.addEventListener('release', listener),
      };
    },
    video: silentVideo(),
    visible: () => document.visibilityState === 'visible',
    onVisibility: (listener) => document.addEventListener('visibilitychange', listener),
  };
}
