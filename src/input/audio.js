/**
 * Sound input: the microphone as an `InputSource`. Where there is no MIDI (the iPad) this is
 * how the app follows the playing.
 *
 * It is told which keys are waited for (`expect`) and says when they were struck: one `on`
 * event for every key of the step, all at the time the step was heard. It cannot say when a
 * key is let go, how hard it was struck, or which wrong key was played; its capabilities say
 * so, and the engine adapts (src/engine/wait.js).
 *
 * Beside that, it keeps the strikes of the sound since it was last told that a run begins
 * (`run`), and when asked (`review`) says which keys each of them sounds like: Play, where
 * nothing is waited for and the run is judged afterwards (src/input/run-hearing.js).
 *
 * The parts: the browser hands the microphone to an AudioWorklet (capture-worklet.js), which
 * hands blocks of sound to the page; the page stamps each with the time it arrived and passes
 * it on to a worker (listen-worker.js), where the ear and the judgement run (listening.js).
 * Everything the browser must provide is behind `AudioPlatform`, so that this file's own
 * logic runs in the unit tests against a made-up one.
 *
 * The microphone is asked for with echo cancellation, noise suppression and automatic gain
 * switched off (they are made for speech), and the audio system for 44.1 kHz, the rate the
 * detector was measured at; sound that comes at another rate all the same is brought to it
 * in the worker (docs/TECHNICAL.md §4, *The sample rate*).
 *
 * Which microphone: the system's own choice, or one the player picks from those the browser
 * names (`devices`, `select`): the room's microphone, or the piano's own sound where the
 * piano is plugged in and gives it over USB. A browser names them only once the microphone
 * has been allowed.
 *
 * **Starting.** A browser starts sound for a page only from a touch or a key it counts as the
 * player's, or for a page that is already listening (WebKit: `document.isCapturing()`; a
 * `resume()` asked for too early is not refused but left waiting, for good). So the sound is
 * asked to start twice: at once, which is enough inside a touch, and again when the microphone
 * is open, which is enough without one. It is waited for no longer than `START_WAIT_MS`; a
 * microphone whose sound did not start is let go again and the source says `idle`, so that the
 * next touch tries anew: a microphone left open with no sound would give the app nothing to
 * hear until the app was closed.
 *
 * Untested on device as part of the app. The same capture ran on an iPad Air (M3) in spike
 * S3's listening test (2026-12-12).
 */

import { LISTENING_RATE } from './listening.js';
import { createSoundLog, SOUND_LOG } from './sound-log.js';
import { createEmitter } from './source.js';

/** @typedef {import('./source.js').InputEvent} InputEvent */
/** @typedef {import('./source.js').InputStatus} InputStatus */
/** @typedef {import('./source.js').InputSource} InputSource */
/** @typedef {import('./source.js').InputCaps} InputCaps */
/** @typedef {import('./listening.js').Level} Level */
/** @typedef {import('./listening.js').KeyHeard} KeyHeard */

/**
 * @typedef {Object} SoundDevice   a microphone the browser names
 * @property {string} id
 * @property {string} name
 */

/**
 * @typedef {Object} Microphone   an open microphone
 * @property {number} sampleRate
 * @property {string | null} id                               the browser's id of it, where it says
 * @property {string} label                                   what the browser calls it
 * @property {Record<string, boolean | null>} [processing]    what the browser says of the processing that is asked off: echo cancellation, noise suppression, automatic gain (null: not said)
 * @property {(callback: (samples: Float32Array) => void) => void} onBlock   one channel, as it comes
 * @property {(callback: (reason: string) => void) => void} onLost       the device went away or the system took it
 * @property {() => void} close
 */

/**
 * @typedef {Object} Listener   the listening worker
 * @property {(message: Record<string, unknown>, transfer?: Transferable[]) => void} post
 * @property {(callback: (message: any) => void) => void} onMessage
 * @property {() => void} close
 */

/**
 * @typedef {Object} AudioPlatform
 * @property {boolean} supported             the browser has a microphone to give and a place to listen in
 * @property {(deviceId?: string | null) => Promise<Microphone>} open   asks for the microphone, the one named if it is there. Rejects with an error named `NOT_STARTED` where the browser gave the microphone and would not start the sound without a touch
 * @property {() => Promise<SoundDevice[]>} devices   the microphones the browser names; none before the microphone was allowed
 * @property {(callback: () => void) => void} onDevices   one was plugged in or taken away
 * @property {() => Listener} listener
 * @property {() => number} now              ms, `performance.now()`
 */

/**
 * @typedef {Object} AudioExtras
 * @property {(callback: (level: Level) => void) => () => void} onLevel   ten times a second while listening
 * @property {() => SoundDevice[]} devices            the microphones to choose from, as last told by the browser
 * @property {(callback: (devices: SoundDevice[]) => void) => () => void} onDevices
 * @property {(id: string | null) => void} select     `null` leaves the choice to the system; while listening, the microphone is changed at once
 * @property {() => string | null} selectedId         the microphone in use, or `null`
 * @property {() => number | null} rate               Hz, the rate the sound comes at, while listening
 * @property {(tuning: import('./ear.js').Tuning | null) => void} tune   the piano's own tuning (src/input/tuning.js), or none: concert pitch. While listening, the listening begins anew
 * @property {(pitch: number | null, teaches?: boolean) => void} measure   a calibration asks for this key, or for none; asked for again, the same key is listened for anew. `teaches`: the learned notes learn the key from its strike as well (yes, unless said otherwise)
 * @property {(callback: (key: KeyHeard) => void) => () => void} onKey   a key listened for by itself was struck, and where it sounds: the run's key, or the one key that is waited for and was not taken
 * @property {(on: boolean) => void} name   whether a key is to be named that nothing asked for (src/input/key-naming.js)
 * @property {(callback: (key: import('./key-naming.js').NamedKey) => void) => () => void} onNamed   such a key was struck
 * @property {(learned: import('./notes.js').Learned | null) => void} useNotes   what was learned of the piano's notes (src/input/notes.js), to listen by; null: nothing. While listening, the listening begins anew
 * @property {(callback: (learned: import('./notes.js').Learned) => void) => () => void} onNotes   what was learned of the notes is new: the keys of a run, or a key learned while pieces are played
 * @property {(times: number | null) => void} watch   what the listening hears is shown (`onSeen`), through a window so many times the ear's (src/input/sound-view.js); null: it is not
 * @property {(callback: (seen: import('./listening.js').Seen) => void) => () => void} onSeen   some thirty times a second while it is watched
 * @property {() => void} run   a run that is judged afterwards begins (in Play): the strikes kept of the sound so far are dropped
 * @property {(low: number, high: number) => Promise<import('./source.js').NoteEvent[]>} review
 *   The strikes heard since `run`, each told as the keys from `low` to `high` that it sounds like (src/input/run-hearing.js): for
 *   every key an `on` at the strike's time with its share as `confidence`. None while nothing listens.
 * @property {() => HeardSound | null} saveHeard
 *   The last two minutes of sound as it was given to the listening, and what was asked of it and answered (src/input/sound-log.js),
 *   with the learned notes it listens by now. null when nothing has been heard. While the piano is calibrated: the sound since that began.
 * @property {(on: boolean) => void} record   a calibration begins now, or is over; while it is under way, five minutes of sound are kept
 * @property {(type: string, fields: Record<string, unknown>) => void} note   something for the file, at this moment of the sound
 */

/** @typedef {import('./sound-log.js').SavedSound & { learned: import('./notes.js').Learned | null }} HeardSound */

/** @typedef {InputSource & AudioExtras} AudioSource */

/**
 * How long after a key is struck the microphone says it was, ms: an estimate, taken off the
 * time of every key in time. The sound's way from the piano to a microphone about a metre off
 * (3 ms), the system's way from the microphone into the page, which the blocks' times do not
 * see (about 10 to 15 ms on a tablet), and the hearing's own wait until it is sure, from the
 * strike to the moment its evidence holds (a median of 58 and 59 ms on a person's playing,
 * one recording by a tablet's microphone and one by a laptop's, lined up with the keys the
 * piano reported). Estimated, not measured on each device.
 */
export const SOUND_LATENCY_MS = 75;

/** @type {Readonly<InputCaps>} */
export const SOUND_CAPS = Object.freeze({ noteOff: false, velocity: false, wrongNotes: 'none', latencyMs: SOUND_LATENCY_MS });

/**
 * What a track's settings say of the processing a voice call would want, which the listening asks off.
 * @param {MediaTrackSettings} settings
 * @returns {Record<string, boolean | null>}
 */
export function processingOf(settings) {
  /** @param {unknown} value */
  const said = (value) => (typeof value === 'boolean' ? value : null);
  return { echoCancellation: said(settings.echoCancellation), noiseSuppression: said(settings.noiseSuppression), autoGainControl: said(settings.autoGainControl) };
}

/** The sample rate the audio system is asked for: the detector's. */
export const SAMPLE_RATE = LISTENING_RATE;

/** How long an open microphone waits for the sound to start, ms. Inside a touch it has started long before. */
export const START_WAIT_MS = 2000;

/** The name of the error of a microphone that was opened without its sound starting: a touch is needed. */
export const NOT_STARTED = 'NotStartedError';

/**
 * Asks the sound to start and says whether it runs, after `ms` at the latest. A browser that
 * will not start it yet leaves the asking unanswered: that is not waited for.
 * @param {Pick<AudioContext, 'state' | 'resume' | 'addEventListener' | 'removeEventListener'>} context
 * @param {number} [ms]
 * @returns {Promise<boolean>}
 */
export function soundStarted(context, ms = START_WAIT_MS) {
  if (context.state === 'running') return Promise.resolve(true);
  return new Promise((resolve) => {
    const settle = () => {
      clearTimeout(timer);
      context.removeEventListener('statechange', look);
      resolve(context.state === 'running');
    };
    const look = () => {
      if (context.state === 'running') settle();
    };
    const timer = setTimeout(settle, ms);
    context.addEventListener('statechange', look);
    context.resume().then(look, () => {});
  });
}

/** @returns {AudioPlatform} the browser's */
export function browserAudioPlatform() {
  const supported =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioContext === 'function' &&
    typeof AudioWorkletNode === 'function' &&
    typeof Worker === 'function';
  return {
    supported,
    now: () => performance.now(),
    listener() {
      const worker = new Worker(new URL('./listen-worker.js', import.meta.url), { type: 'module' });
      return {
        post: (message, transfer = []) => worker.postMessage(message, transfer),
        onMessage(callback) {
          worker.onmessage = (event) => callback(event.data);
          worker.onerror = (event) => callback({ type: 'error', message: event.message || 'the listening worker failed' });
        },
        close: () => worker.terminate(),
      };
    },
    async devices() {
      if (!supported || typeof navigator.mediaDevices.enumerateDevices !== 'function') return [];
      const all = await navigator.mediaDevices.enumerateDevices();
      // Before the microphone is allowed a browser lists inputs without a name or an id.
      return all.filter((device) => device.kind === 'audioinput' && device.deviceId && device.label && device.deviceId !== 'default' && device.deviceId !== 'communications').map((device) => ({ id: device.deviceId, name: device.label }));
    },
    onDevices(callback) {
      if (supported) navigator.mediaDevices.addEventListener?.('devicechange', callback);
    },
    async open(deviceId = null) {
      const context = new AudioContext({ latencyHint: 'interactive', sampleRate: SAMPLE_RATE });
      /** @type {MediaStream | null} */
      let stream = null;
      try {
        // Inside a touch the sound starts here. Without one the browser leaves this unanswered: it is asked again below.
        void context.resume().catch(() => {});
        await context.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
        const plain = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { ...plain, deviceId: { exact: deviceId } } : plain });
        } catch (error) {
          // The microphone that was chosen is not there (unplugged, or its id was made anew): the system's own.
          if (!deviceId || !(error instanceof Error) || (error.name !== 'OverconstrainedError' && error.name !== 'NotFoundError')) throw error;
          stream = await navigator.mediaDevices.getUserMedia({ audio: plain });
        }
        // Now the page listens, and a browser starts sound for such a page without a touch. One that
        // still does not is not waited for: the microphone is let go (below) and the next touch tries again.
        if (!(await soundStarted(context))) throw Object.assign(new Error('the sound did not start without a touch'), { name: NOT_STARTED });
        const node = new AudioWorkletNode(context, 'capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
        // A node that leads nowhere is not run by every browser: it is led to the output through silence.
        const mute = context.createGain();
        mute.gain.value = 0;
        context.createMediaStreamSource(stream).connect(node);
        node.connect(mute).connect(context.destination);
        const track = stream.getAudioTracks()[0];
        const tracks = stream;
        let closed = false;
        return {
          sampleRate: context.sampleRate,
          id: track?.getSettings?.().deviceId ?? null,
          label: track?.label || 'Microphone',
          processing: processingOf(track?.getSettings?.() ?? {}),
          onBlock(callback) {
            node.port.onmessage = (event) => {
              if (event.data?.type === 'block') callback(event.data.samples);
            };
          },
          onLost(callback) {
            track?.addEventListener('ended', () => closed || callback('the microphone went away'));
            context.addEventListener('statechange', () => {
              // "interrupted" is iPadOS's word for a call or another app taking the sound.
              if (!closed && context.state !== 'running') callback('the sound was taken by the system');
            });
          },
          close() {
            closed = true;
            node.port.onmessage = null;
            for (const one of tracks.getTracks()) one.stop();
            void context.close().catch(() => {});
          },
        };
      } catch (error) {
        for (const one of stream?.getTracks() ?? []) one.stop();
        void context.close().catch(() => {});
        throw error;
      }
    },
  };
}

/**
 * @param {Object} [options]
 * @param {AudioPlatform} [options.platform]   defaults to the browser's
 * @returns {AudioSource}
 */
export function createAudioSource(options = {}) {
  const platform = options.platform ?? browserAudioPlatform();

  /** @type {import('./source.js').Emitter<InputEvent>} */
  const events = createEmitter();
  /** @type {import('./source.js').Emitter<InputStatus>} */
  const statuses = createEmitter();
  /** @type {import('./source.js').Emitter<Level>} */
  const levels = createEmitter();
  /** @type {import('./source.js').Emitter<SoundDevice[]>} */
  const deviceLists = createEmitter();
  /** @type {import('./source.js').Emitter<KeyHeard>} */
  const keysHeard = createEmitter();
  /** @type {import('./source.js').Emitter<import('./notes.js').Learned>} */
  const notesLearned = createEmitter();
  /** @type {import('./source.js').Emitter<import('./key-naming.js').NamedKey>} */
  const keysNamed = createEmitter();
  /** @type {import('./source.js').Emitter<import('./listening.js').Seen>} */
  const looks = createEmitter();

  /** @type {InputStatus} */
  let status = { state: 'idle' };
  /** @type {import('./audio.js').Microphone | null} */
  let microphone = null;
  /** @type {import('./audio.js').Listener | null} */
  let listener = null;
  /** @type {Promise<void> | null} */
  let starting = null;
  /** False once `stop()` was called, so a microphone still being opened is closed when it arrives. */
  let wanted = false;
  /** What the engine waits for; said again to a new worker. */
  let waiting = { pitches: /** @type {number[]} */ ([]), sounding: /** @type {number[]} */ ([]), any: false };
  /** The microphone the player chose, or null: the system's. */
  /** @type {string | null} */
  let chosen = null;
  /** @type {import('./ear.js').Tuning | null} */
  let tuning = null;
  /** @type {{ pitch: number | null, teaches: boolean }} the key a calibration asks for; said again to a new worker */
  let measuring = { pitch: null, teaches: true };
  /** Whether a key is to be named that nothing asked for; said again to a new worker. */
  let naming = false;
  /** @type {number | null} whether what is heard is shown, and through which window; said again to a new worker */
  let watched = null;
  /** @type {import('./notes.js').Learned | null} what was learned of the notes, as last told; given to a new worker */
  let learned = null;
  /** @type {SoundDevice[]} */
  let known = [];
  let watching = false;
  /** The reviews asked of the worker and not yet answered, by their numbers. */
  /** @type {Map<number, (events: import('./source.js').NoteEvent[]) => void>} */
  const reviews = new Map();
  let reviewsAsked = 0;
  /** The last two minutes of the sound given to the listening, and what was asked of it and answered: kept here, so that a new worker loses none of it. */
  const log = createSoundLog();
  /** @type {number | null} the sample a calibration begins at */
  let recordedFrom = null;

  /** Asks the browser which microphones there are, and says so if the list changed. */
  async function look() {
    let list;
    try {
      list = await platform.devices();
    } catch {
      return;
    }
    const same = list.length === known.length && list.every((device, i) => device.id === known[i]?.id && device.name === known[i]?.name);
    known = list;
    if (!same) deviceLists.emit(known);
  }

  /** @param {InputStatus} next */
  function setStatus(next) {
    status = next;
    statuses.emit(status);
  }

  function release() {
    microphone?.close();
    listener?.close();
    microphone = null;
    listener = null;
    // What was asked of a worker that is gone is answered with nothing.
    for (const answer of reviews.values()) answer([]);
    reviews.clear();
  }

  /**
   * The listening worker, with all that is told to it noted in the log first (a block before it is handed over).
   * @param {Listener} worker @returns {Listener}
   */
  function logged(worker) {
    return {
      onMessage: (callback) => worker.onMessage(callback),
      close: () => worker.close(),
      post(message, transfer) {
        if (message.type === 'block') log.block(/** @type {Float32Array} */ (message.samples), Number(message.stamp));
        else if (message.type === 'init') {
          log.begin(Number(message.sampleRate));
          log.note('init', { tuning: message.tuning });
        } else if (message.type === 'expect') log.note('expect', { pitches: message.pitches, sounding: message.sounding, any: message.any });
        else if (message.type === 'measure') log.note('measure', { pitch: message.pitch, teaches: message.teaches });
        else if (message.type === 'learned') log.note('learned', { none: !message.learned });
        worker.post(message, transfer);
      },
    };
  }

  /** @param {any} message   from the listening worker */
  function onListener(message) {
    if (message.type === 'heard') log.note('heard', { pitches: message.pitches, t: message.t, by: message.by });
    else if (message.type === 'key') log.note('key', { pitch: message.pitch, cents: message.cents, run: message.run });
    if (message.type === 'heard') {
      // Every key of the step, at the one moment the step was heard.
      for (const pitch of message.pitches) events.emit({ type: 'on', pitch, t: message.t });
    } else if (message.type === 'key') {
      keysHeard.emit({ pitch: message.pitch, cents: message.cents, stiffness: message.stiffness, partials: message.partials, run: message.run });
    } else if (message.type === 'named') {
      keysNamed.emit({ pitch: message.pitch, cents: message.cents });
    } else if (message.type === 'notes') {
      learned = message.learned;
      notesLearned.emit(message.learned);
    } else if (message.type === 'strikes') {
      reviews.get(message.id)?.(message.events);
      reviews.delete(message.id);
    } else if (message.type === 'seen') {
      looks.emit(message.seen);
    } else if (message.type === 'level') {
      levels.emit({ db: message.db, peak: message.peak, room: message.room });
    } else if (message.type === 'error') {
      release();
      setStatus({ state: 'error', detail: String(message.message) });
    }
  }

  async function connect() {
    if (!platform.supported) {
      setStatus({ state: 'unsupported' });
      return;
    }
    setStatus({ state: 'starting' });
    let opened;
    try {
      opened = await platform.open(chosen);
    } catch (error) {
      if (!wanted) return;
      const name = error instanceof Error ? error.name : '';
      // The microphone was given and the sound did not start: nothing is wrong, the next touch starts both.
      if (name === NOT_STARTED) setStatus({ state: 'idle' });
      else if (name === 'NotAllowedError' || name === 'SecurityError') setStatus({ state: 'denied' });
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') setStatus({ state: 'no-device' });
      else setStatus({ state: 'error', detail: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (!wanted) {
      opened.close();
      return;
    }
    microphone = opened;
    const worker = logged(platform.listener());
    listener = worker;
    worker.onMessage(onListener);
    worker.post({ type: 'init', sampleRate: opened.sampleRate, tuning, learned });
    // Kept with the sound, so that a saved file says whether the device really left the sound unprocessed.
    log.note('microphone', { label: opened.label, ...opened.processing });
    worker.post({ type: 'expect', ...waiting });
    worker.post({ type: 'measure', ...measuring });
    if (naming) worker.post({ type: 'name', on: true });
    if (watched !== null) worker.post({ type: 'watch', times: watched });
    opened.onBlock((samples) => {
      // Stamped here, where the sound reaches the page: late if the page was busy, never early.
      if (listener === worker) worker.post({ type: 'block', samples, stamp: platform.now() }, [samples.buffer]);
    });
    opened.onLost((reason) => {
      if (microphone !== opened) return;
      release();
      setStatus({ state: 'no-device', device: opened.label, detail: reason });
    });
    setStatus({ state: 'ready', device: opened.label });
    // Now that the microphone is allowed the browser names the others.
    if (!watching) {
      watching = true;
      platform.onDevices(() => void look());
    }
    void look();
  }

  return {
    id: 'sound',
    label: 'Microphone',
    caps: { ...SOUND_CAPS },
    start() {
      wanted = true;
      if (microphone) return Promise.resolve();
      starting ??= connect().finally(() => {
        starting = null;
      });
      return starting;
    },
    stop() {
      wanted = false;
      release();
      setStatus({ state: 'idle' });
    },
    expect(pitches, sounding = [], any = false) {
      waiting = { pitches: [...pitches], sounding: [...sounding], any };
      listener?.post({ type: 'expect', ...waiting });
    },
    onEvent: events.on,
    onStatus: statuses.on,
    status: () => status,
    onLevel: levels.on,
    devices: () => known,
    onDevices: deviceLists.on,
    select(id) {
      // The one chosen before may have been away when the listening began (its cable out), and another was taken: chosen again, it is asked for.
      const back = id !== null && microphone !== null && microphone.id !== id && known.some((device) => device.id === id);
      if (id === chosen && !back) return;
      chosen = id;
      // While listening the microphone is changed at once; otherwise the next start takes it.
      const change = () => {
        if (!wanted || !microphone || chosen !== id || (id !== null && microphone.id === id)) return;
        release();
        starting = connect().finally(() => {
          starting = null;
        });
      };
      // One that is being opened is waited for first.
      if (starting) void starting.then(change);
      else change();
    },
    selectedId: () => microphone?.id ?? null,
    rate: () => microphone?.sampleRate ?? null,
    tune(next) {
      if (next === tuning) return;
      tuning = next;
      // Said to the worker as a new beginning: the listening starts anew, with what is waited for.
      if (microphone && listener) {
        listener.post({ type: 'init', sampleRate: microphone.sampleRate, tuning, learned });
      }
    },
    useNotes(next) {
      if (next === learned) return;
      learned = next;
      listener?.post({ type: 'learned', learned });
    },
    onNotes: notesLearned.on,
    measure(pitch, teaches = true) {
      measuring = { pitch, teaches };
      listener?.post({ type: 'measure', ...measuring });
    },
    onKey: keysHeard.on,
    name(on) {
      if (on === naming) return;
      naming = on;
      listener?.post({ type: 'name', on });
    },
    onNamed: keysNamed.on,
    watch(times) {
      if (times === watched) return;
      watched = times;
      listener?.post({ type: 'watch', times });
    },
    onSeen: looks.on,
    run() {
      listener?.post({ type: 'run' });
    },
    review(low, high) {
      const worker = listener;
      if (!worker) return Promise.resolve([]);
      reviewsAsked += 1;
      const id = reviewsAsked;
      return new Promise((resolve) => {
        reviews.set(id, resolve);
        worker.post({ type: 'review', id, low, high });
      });
    },
    record(on) {
      log.keep(on ? SOUND_LOG.longSeconds : SOUND_LOG.seconds);
      recordedFrom = on ? Math.max(0, log.heard() - Math.round(SOUND_LOG.beforeS * (microphone?.sampleRate ?? 0))) : null;
    },
    note(type, fields) {
      log.note(type, fields);
    },
    saveHeard() {
      const saved = log.save(recordedFrom !== null && recordedFrom <= log.heard() ? recordedFrom : 0);
      return saved.samples.length ? { ...saved, learned } : null;
    },
  };
}
