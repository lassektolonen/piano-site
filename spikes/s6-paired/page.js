/**
 * The page of spike S6: records the keys the piano reports (Web MIDI), the sound of the
 * device's microphone, or both, from Record to Stop, and saves each as one file. Nothing is
 * sent to the piano. Where the piano plays a programme from a USB stick (*Played*), the page
 * says so in the files' names and asks for no run.
 *
 * The piano's inputs are opened as soon as the page has them (`open()`, and a listener added
 * with `addEventListener`, as spike S2's recorder does), and the last key heard is named beside
 * *Keys*, so that the keys can be checked before *Record*. Recording only adds what the chosen
 * input reports to the log. The capture processor is the listening page's (spike S3); the sound is
 * kept as 16-bit samples in blocks, and the file is made of the blocks with a header before
 * them, so that saving does not hold the recording twice.
 */

import { browserAwakeDevice, createKeepAwake } from '../../src/platform/awake.js';
import { RUN_KEYS } from '../../src/input/tuning.js';
import { wavHeader } from '../s2-sound/lib/wav.js';
import { PROGRAMS, createKeysLog, entryOf, fileName, kept, runsOf, stampOf } from './lib/log.js';

const RATE = 44_100; // the rate the bench reads
const WAIT_MS = 10_000; // from Record to the seven keys: the microphone fades in and the room is heard
const LONG_MS = 30 * 60_000; // a tablet keeps this much in memory comfortably
const KEYS_INPUT = 'piano.s6.keys-input';
const SOUND_INPUT = 'piano.s6.sound-input';
const RAW = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };

const el = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const button = (/** @type {string} */ id) => /** @type {HTMLButtonElement} */ (el(id));
const box = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (el(id));
const playedSelect = /** @type {HTMLSelectElement} */ (el('played'));
const keysSelect = /** @type {HTMLSelectElement} */ (el('keys-input'));
const soundSelect = /** @type {HTMLSelectElement} */ (el('sound-input'));

const awake = createKeepAwake(browserAwakeDevice(), { idleMs: 3 * 60 * 60_000 });

/**
 * @typedef {Object} Recording
 * @property {Date} started
 * @property {import('./lib/log.js').Program | null} program   what the piano plays from a USB stick, or null: a person plays
 * @property {number} t0   performance.now() at Record: the log's zero
 * @property {import('./lib/log.js').KeysLog | null} log
 * @property {any} port    the MIDI input listened to
 * @property {{ ctx: AudioContext, node: AudioWorkletNode, stream: MediaStream, blocks: Int16Array[], frames: number, peak: number, clipped: number, rate: number, label: string } | null} sound
 * @property {boolean} stopped
 */

/** @type {{ access: any, recording: Recording | null, saved: { name: string, blob: Blob }[], ticking: number, watched: Set<string>, heard: string, failed: Map<string, string> }} */
const state = { access: null, recording: null, saved: [], ticking: 0, watched: new Set(), heard: '', failed: new Map() };

const PASS_THROUGH = /midi through/i;
const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** @param {number} pitch */
const pitchName = (pitch) => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

// ── The keys: which inputs there are ────────────────────────────────────────────────────────

async function findPianos() {
  if (typeof navigator.requestMIDIAccess !== 'function') {
    el('keys-note').textContent = 'this browser has no Web MIDI (a tablet records the sound; on a computer use Chrome, Edge or Firefox)';
    box('sound-on').checked = true;
    return;
  }
  try {
    state.access = await navigator.requestMIDIAccess({ sysex: false });
  } catch (error) {
    el('keys-note').textContent = `the browser refused the piano: ${error instanceof Error ? error.message : String(error)}`;
    box('sound-on').checked = true;
    return;
  }
  listPianos();
  state.access.onstatechange = () => {
    listPianos();
    const port = state.recording?.port;
    if (port && port.state !== 'connected') warn('The piano is not connected any more: keys after this moment are not in the log.');
  };
}

/**
 * Every input of the piano is opened and listened to from the moment it is listed, so that a
 * key struck names itself before anything is recorded; while recording, what the chosen input
 * reports goes into the log.
 * @param {any[]} inputs
 */
function watchPianos(inputs) {
  for (const input of inputs) {
    if (state.watched.has(input.id) || PASS_THROUGH.test(input.name ?? '')) continue;
    state.watched.add(input.id);
    input.addEventListener('midimessage', (/** @type {{ data: Uint8Array, timeStamp: number }} */ event) => onMidi(input, event));
    Promise.resolve()
      .then(() => input.open())
      .then(
        () => {
          state.failed.delete(input.id);
          paintHeard();
        },
        (/** @type {unknown} */ error) => {
          state.failed.set(input.id, error instanceof Error ? `${error.name}: ${error.message}` : String(error));
          paintHeard();
        },
      );
  }
}

/** @param {any} input @param {{ data: Uint8Array, timeStamp: number }} event */
function onMidi(input, event) {
  if (!kept(event.data)) return;
  // The message's own time where the browser gives one on the page's clock, else the moment it is handled.
  const now = performance.now();
  const recording = state.recording;
  if (recording?.log && !recording.stopped && recording.port?.id === input.id) {
    const t = (event.timeStamp > 0 && Math.abs(event.timeStamp - now) < 1000 ? event.timeStamp : now) - recording.t0;
    recording.log.events.push(entryOf(t, event.data));
  }
  const [status = 0, pitch = 0, velocity = 0] = event.data;
  if ((status & 0xf0) === 0x90 && velocity > 0) {
    state.heard = `${pitchName(pitch)} from ${input.name || 'MIDI input'}`;
    paintHeard();
  }
}

/** Beside *Keys*: the last key heard, or how to check, or why the input could not be opened. */
function paintHeard() {
  const chosen = keysSelect.value;
  const failed = chosen ? state.failed.get(chosen) : undefined;
  const line = el('keys-heard');
  if (!state.access || !chosen) line.textContent = '';
  else if (failed) line.textContent = `the piano could not be opened (${failed}): close other programs that use it, then open this page again`;
  else line.textContent = state.heard ? `last key heard: ${state.heard}` : `press a key on the piano: it is named here if the keys arrive (the input is ${state.access.inputs.get(chosen)?.connection ?? 'gone'})`;
  line.className = failed ? 'fail' : state.heard ? 'ok' : 'soft';
}

function listPianos() {
  const inputs = [...state.access.inputs.values()];
  const remembered = localStorage.getItem(KEYS_INPUT) ?? '';
  const chosen = keysSelect.value;
  keysSelect.textContent = '';
  if (inputs.length === 0) keysSelect.append(new Option('no piano found: is the cable in?', ''));
  for (const input of inputs) keysSelect.append(new Option(input.name || 'MIDI input', input.id));
  const named = inputs.find((input) => /clavinova|piano|yamaha|usb/i.test(input.name ?? ''));
  keysSelect.value = inputs.some((input) => input.id === chosen) ? chosen : inputs.some((input) => input.id === remembered) ? remembered : (named ?? inputs[0])?.id ?? '';
  const any = inputs.length > 0;
  keysSelect.disabled = !any || state.recording !== null;
  box('keys-on').disabled = !any || state.recording !== null;
  if (any && !box('keys-on').dataset.touched) box('keys-on').checked = true;
  el('keys-note').textContent = any ? '' : 'join the computer to the piano by its USB cable, then open this page again';
  watchPianos(inputs);
  paintHeard();
}

keysSelect.addEventListener('change', () => {
  localStorage.setItem(KEYS_INPUT, keysSelect.value);
  paintHeard();
});
box('keys-on').addEventListener('change', () => (box('keys-on').dataset.touched = '1'));
soundSelect.addEventListener('change', () => {
  if (soundSelect.value) localStorage.setItem(SOUND_INPUT, soundSelect.value);
  else localStorage.removeItem(SOUND_INPUT);
});

// ── The sound ───────────────────────────────────────────────────────────────────────────────

/** The input chosen, or the device's own where none is or the chosen one has gone. */
async function openMicrophone() {
  const wanted = soundSelect.value || localStorage.getItem(SOUND_INPUT) || '';
  if (wanted) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, deviceId: { exact: wanted } } });
    } catch {
      warn("The chosen microphone is not there now: recording through the device's own.");
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: RAW });
}

/**
 * The inputs by name, which a browser gives only once the microphone is allowed: with the
 * stream just opened, or as the page opens where it was allowed before (then the one remembered).
 * @param {MediaStream | null} stream
 */
async function listMicrophones(stream) {
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audioinput' && device.deviceId);
  if (!stream && !inputs.some((device) => device.label)) return;
  const open = stream ? (stream.getAudioTracks()[0]?.getSettings().deviceId ?? '') : (localStorage.getItem(SOUND_INPUT) ?? '');
  soundSelect.textContent = '';
  soundSelect.append(new Option("the device's own microphone", ''));
  inputs.forEach((device, i) => soundSelect.append(new Option(device.label || `input ${i + 1}`, device.deviceId)));
  soundSelect.value = inputs.some((device) => device.deviceId === open) && localStorage.getItem(SOUND_INPUT) === open ? open : '';
  if (!stream && !state.recording) soundSelect.disabled = false;
}

/** @returns {Promise<NonNullable<Recording['sound']>>} */
async function startSound() {
  // The context is made and resumed first: iPadOS lets that happen only inside the touch.
  const ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE });
  const resumed = ctx.resume();
  await ctx.audioWorklet.addModule(new URL('../s3-tablet/listen-worklet.js', import.meta.url));
  const stream = await openMicrophone();
  await resumed;
  await listMicrophones(stream);
  const node = new AudioWorkletNode(ctx, 'listen', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  const mute = ctx.createGain();
  mute.gain.value = 0;
  // The processor writes nothing; the connection only keeps it running.
  ctx.createMediaStreamSource(stream).connect(node);
  node.connect(mute).connect(ctx.destination);
  const track = /** @type {MediaStreamTrack} */ (stream.getAudioTracks()[0]);
  const settings = /** @type {Record<string, unknown>} */ (track.getSettings());
  const processed = ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter((key) => settings[key] === true);
  el('line-sound').textContent = `${track.label || 'microphone'} · ${ctx.sampleRate} Hz${processed.length ? ` · processing is on: ${processed.join(', ')}` : ' · raw'}`;
  el('line-sound').className = processed.length || ctx.sampleRate !== RATE ? 'warn' : '';
  const sound = { ctx, node, stream, blocks: /** @type {Int16Array[]} */ ([]), frames: 0, peak: 0, clipped: 0, rate: ctx.sampleRate, label: track.label };
  node.port.onmessage = (event) => {
    const message = event.data;
    if (message.type === 'meter') {
      const level = Math.min(1, message.peak);
      const db = level > 0 ? 20 * Math.log10(level) : -Infinity;
      /** @type {HTMLElement} */ (el('meter').firstElementChild).style.width = `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;
      el('meter').classList.toggle('hot', level >= 0.98);
      el('level').textContent = Number.isFinite(db) ? `${db.toFixed(0)} dB` : 'silent';
    } else if (message.type === 'block') {
      const samples = /** @type {Float32Array} */ (message.samples);
      const block = new Int16Array(samples.length);
      for (let i = 0; i < samples.length; i += 1) {
        const x = /** @type {number} */ (samples[i]);
        const magnitude = Math.abs(x);
        if (magnitude > sound.peak) sound.peak = magnitude;
        if (magnitude >= 1) sound.clipped += 1;
        block[i] = Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
      }
      sound.blocks.push(block);
      sound.frames += block.length;
    } else if (message.type === 'stopped') {
      finish();
    }
  };
  ctx.onstatechange = () => {
    if (ctx.state !== 'running' && state.recording && !state.recording.stopped) warn(`The audio system is "${ctx.state}": something interrupted it (a call, another app). The sound has a gap here.`);
  };
  node.port.postMessage({ type: 'start' });
  return sound;
}

// ── Record and Stop ─────────────────────────────────────────────────────────────────────────

/** @param {string} text */
function warn(text) {
  el('warning').textContent = text;
}

/** @param {number} ms */
const clock = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;

const NAMES = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];

function drawRun() {
  const list = el('run');
  list.textContent = '';
  for (const name of NAMES) {
    const item = document.createElement('li');
    item.textContent = name;
    list.append(item);
  }
}
drawRun();

async function record() {
  const keys = box('keys-on').checked && !box('keys-on').disabled;
  const sound = box('sound-on').checked;
  if (!keys && !sound) {
    warn('Tick what this device records: the keys, the sound, or both.');
    return;
  }
  button('record').disabled = true;
  warn('');
  state.saved = [];
  button('save').disabled = true;
  el('line-saved').textContent = 'Each device saves one file when it is stopped.';
  const program = /** @type {import('./lib/log.js').Program | null} */ (Object.hasOwn(PROGRAMS, playedSelect.value) ? playedSelect.value : null);
  /** @type {Recording} */
  const recording = { started: new Date(), program, t0: performance.now(), log: null, port: null, sound: null, stopped: false };
  try {
    awake.activity(true);
    if (sound) recording.sound = await startSound();
    if (keys) {
      const port = state.access.inputs.get(keysSelect.value);
      if (!port) throw new Error('the piano chosen is not connected');
      watchPianos([port]);
      await port.open();
      recording.log = createKeysLog({ started: recording.started, input: port.name ?? 'MIDI input', device: navigator.userAgent });
      recording.port = port;
    }
  } catch (error) {
    warn(`Could not start: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
    stopSound(recording);
    awake.stop();
    button('record').disabled = false;
    return;
  }
  state.recording = recording;
  for (const id of ['keys-on', 'sound-on']) box(id).disabled = true;
  keysSelect.disabled = true;
  soundSelect.disabled = true;
  playedSelect.disabled = true;
  button('stop').disabled = false;
  el('run').hidden = !keys || program !== null;
  for (const item of el('run').children) item.classList.remove('found');
  el('line-keys').textContent = keys ? `from ${recording.log?.input}` : 'not on this device';
  if (!sound) el('line-sound').textContent = 'not on this device';
  tick();
  state.ticking = window.setInterval(tick, 500);
}

function tick() {
  const recording = state.recording;
  if (!recording) return;
  const ms = performance.now() - recording.t0;
  el('line-time').textContent = clock(ms);
  awake.activity();
  const events = recording.log?.events ?? [];
  const struck = events.filter((event) => ((/** @type {number} */ (event[1])) & 0xf0) === 0x90 && /** @type {number} */ (event[3]) > 0).length;
  if (recording.log) el('line-keys').textContent = `${struck} keys struck · from ${recording.log.input}`;
  if (recording.log && !recording.program && struck === 0 && ms > WAIT_MS + 20_000) warn('No keys have come from the piano yet. If you have been playing, the keys are not being recorded: stop, check that a key is named beside Keys, then record again.');
  if (recording.sound) {
    const { frames, rate, clipped } = recording.sound;
    el('line-sound').textContent = `${(frames / rate / 60).toFixed(1)} min kept, ${((frames * 2) / 1e6).toFixed(0)} MB${clipped ? ` · clipped ${clipped} times: move the tablet back a little` : ''}`;
    el('line-sound').className = clipped > 20 ? 'warn' : '';
    if (ms > LONG_MS) warn('Over half an hour: stop and save soon, then record again.');
  }
  // The run, as the keys show it: the longest so far.
  const run = recording.log ? runsOf(events).reduce((best, each) => (best && best.strikes.length >= each.strikes.length ? best : each), /** @type {import('./lib/log.js').Run | null} */ (null)) : null;
  const found = new Set(run?.strikes.map((strike) => strike.pitch) ?? []);
  [...el('run').children].forEach((item, i) => item.classList.toggle('found', found.has(/** @type {number} */ (RUN_KEYS[i]))));
  const program = recording.program;
  el('say').textContent =
    ms < WAIT_MS
      ? `Wait… ${Math.ceil((WAIT_MS - ms) / 1000)}${program ? ', then start the programme on the piano.' : ''}`
      : program
        ? `Start the ${program} programme on the piano now. Stop and save when it has ended (about ${PROGRAMS[program].minutes} minutes).`
        : recording.log && found.size >= 4 && struck > found.size + 2
        ? 'Play whatever you like. Pause between pieces.'
        : recording.log && found.size >= 7
          ? 'Now play whatever you like.'
          : 'Play the seven Cs one at a time, from the lowest. Then whatever you like.';
}

function stop() {
  const recording = state.recording;
  if (!recording || recording.stopped) return;
  recording.stopped = true;
  button('stop').disabled = true;
  if (recording.sound) recording.sound.node.port.postMessage({ type: 'stop' });
  else finish();
}

/** @param {Recording} recording */
function stopSound(recording) {
  for (const track of recording.sound?.stream.getTracks() ?? []) track.stop();
  recording.sound?.ctx.close().catch(() => {});
}

/** After the last block of sound, or at once with keys only: the files are saved. */
function finish() {
  const recording = state.recording;
  if (!recording) return;
  clearInterval(state.ticking);
  stopSound(recording);
  awake.stop();
  const stamp = stampOf(recording.started);
  /** @type {{ name: string, blob: Blob }[]} */
  const files = [];
  if (recording.log) files.push({ name: fileName('keys', stamp, recording.program), blob: new Blob([JSON.stringify(recording.log)], { type: 'application/json' }) });
  if (recording.sound) {
    const { frames, rate, blocks } = recording.sound;
    files.push({ name: fileName('sound', stamp, recording.program), blob: new Blob([wavHeader(frames, 1, rate), ...blocks], { type: 'audio/wav' }) });
    recording.sound.blocks = [];
  }
  state.saved = files;
  state.recording = null;
  saveAll();
  el('say').textContent = 'Stopped.';
  el('line-saved').textContent = `Saved: ${files.map((file) => `${file.name} (${file.blob.size < 1e6 ? `${Math.ceil(file.blob.size / 1e3)} kB` : `${(file.blob.size / 1e6).toFixed(1)} MB`})`).join(', ')}. If the browser did not save them, press Save again: this page keeps them until the next Record.`;
  button('save').disabled = false;
  button('record').disabled = false;
  button('record').textContent = 'Record again';
  box('sound-on').disabled = false;
  soundSelect.disabled = false;
  playedSelect.disabled = false;
  if (state.access) listPianos();
}

function saveAll() {
  for (const { name, blob } of state.saved) {
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
  }
}

button('record').addEventListener('click', record);
button('stop').addEventListener('click', stop);
button('save').addEventListener('click', saveAll);
window.addEventListener('beforeunload', (event) => {
  if (!state.recording) return;
  event.preventDefault();
  event.returnValue = '';
});

awake.onStatus((status) => {
  const text = { on: 'kept on', off: 'not kept on at the moment', refused: `the device refused (${status.detail ?? ''})`, unsupported: 'this browser cannot keep it on: stop the tablet from locking in Settings › Display & Brightness › Auto-Lock' }[status.state];
  el('line-awake').textContent = text;
  el('line-awake').className = status.state === 'on' ? 'ok' : status.state === 'unsupported' || status.state === 'refused' ? 'warn' : '';
});
el('line-awake').textContent = 'kept on from Record';

findPianos();
listMicrophones(null).catch(() => {});
