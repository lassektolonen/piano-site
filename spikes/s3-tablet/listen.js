/**
 * The listening page of spike S3: records the tablet's microphone while the piano plays the
 * S2 programme, shows whether the slates are being heard, and scores the run at the end.
 * The sound goes from the audio thread to a worker (`listen-worker.js`), which keeps it and
 * does all the work; this file only records, shows and exports.
 */

import { browserAwakeDevice, createKeepAwake } from '../../src/platform/awake.js';
import { buildProgram } from '../s2-sound/lib/program.js';
import { framedTakes } from './lib/align.js';

const params = new URLSearchParams(location.search);
const rateParam = params.get('rate') ?? '44100';
const askedRate = rateParam === 'native' ? 0 : Number(rateParam) || 44_100;

const el = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const button = (/** @type {string} */ id) => /** @type {HTMLButtonElement} */ (el(id));

const worker = new Worker(new URL('./listen-worker.js', import.meta.url), { type: 'module' });
// The screen has to stay on for a quarter of an hour without a touch.
const awake = createKeepAwake(browserAwakeDevice(), { idleMs: 90 * 60_000 });

/** @type {{ ctx: AudioContext | null, node: AudioWorkletNode | null, stream: MediaStream | null, startedAt: number, heard: any, facts: string, result: string }} */
const state = { ctx: null, node: null, stream: null, startedAt: 0, heard: null, facts: '', result: '' };

// ── What the programme is, for the chips ───────────────────────────────────────────────────

/** @param {boolean} short */
function drawTakes(short) {
  const list = el('takes');
  list.textContent = '';
  for (const { take } of framedTakes(buildProgram({ short }))) {
    const item = document.createElement('li');
    item.dataset.id = take.id;
    item.textContent = take.id;
    if (take.id === 'free') {
      item.classList.add('skip');
      item.title = 'played by hand: heard, not scored';
    }
    list.append(item);
  }
}
drawTakes(false);

/** @param {string[]} takes */
function markTakes(takes) {
  for (const item of /** @type {HTMLElement[]} */ ([...el('takes').children])) item.classList.toggle('found', takes.includes(item.dataset.id ?? ''));
}

// ── Messages from the worker ───────────────────────────────────────────────────────────────

worker.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'heard') {
    state.heard = message;
    drawTakes(message.short);
    markTakes(message.takes);
    el('line-heard').textContent = `${message.takes.length} of 13 takes have both slates so far${message.short ? ' (this looks like the short programme)' : ''}.`;
    if (message.clipped > 20) warn('The microphone is clipping. Move the tablet further from the piano, or turn the piano down a step.');
    else if (message.seconds > 20 && message.peak < 0.003) warn('Almost nothing is coming in. Is the microphone allowed, and is the piano playing?');
    else warn('');
  } else if (message.type === 'progress') {
    el('line-progress').textContent = message.line;
  } else if (message.type === 'result') {
    state.result = `${state.facts}\n\n${message.text}`;
    el('result').textContent = state.result;
    el('line-progress').textContent = `Scored in ${(message.ms / 1000).toFixed(0)} s on this device.`;
    for (const id of ['copy', 'share', 'save']) button(id).disabled = false;
    button('start').disabled = false;
    button('start').textContent = 'Listen again';
  } else if (message.type === 'wav') {
    const url = URL.createObjectURL(new Blob([message.bytes], { type: 'audio/wav' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `s3-listening-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.wav` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    button('save').disabled = false;
  } else if (message.type === 'error') {
    el('line-progress').textContent = `Something broke in the worker: ${message.message}`;
    el('line-progress').className = 'fail';
  }
};
worker.onerror = (event) => {
  el('line-progress').textContent = `The worker did not start: ${event.message || 'no message'}. This browser may not run module workers.`;
  el('line-progress').className = 'fail';
};

/** @param {string} text */
function warn(text) {
  el('warning').textContent = text;
}

// ── Starting and stopping ──────────────────────────────────────────────────────────────────

/** @param {number} seconds */
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

let ticking = 0;

// ── Which input: the tablet's microphone, or a piano's own sound where its cable gives one ──

const INPUT_KEY = 'piano.s3.input';
const RAW = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const select = /** @type {HTMLSelectElement} */ (el('input'));

/** The input chosen on the page, or the device's own where none is or the chosen one has gone. */
async function openInput() {
  const wanted = select.value || localStorage.getItem(INPUT_KEY) || '';
  if (wanted) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, deviceId: { exact: wanted } } });
    } catch {
      warn('The chosen input is not there now: listening through the device\'s own choice.');
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: RAW });
}

/**
 * The inputs by name: a browser names them only once the microphone is allowed.
 * @param {MediaStream} stream   the one that is open
 */
async function listInputs(stream) {
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audioinput' && device.deviceId);
  const open = stream.getAudioTracks()[0]?.getSettings().deviceId ?? '';
  const kept = localStorage.getItem(INPUT_KEY) ?? '';
  select.textContent = '';
  select.append(new Option('the device\'s own choice', ''));
  inputs.forEach((device, i) => select.append(new Option(device.label || `input ${i + 1}`, device.deviceId)));
  select.value = inputs.some((device) => device.deviceId === kept) ? kept : '';
  select.disabled = inputs.length === 0;
  select.dataset.open = open;
}

select.addEventListener('change', () => {
  if (select.value) localStorage.setItem(INPUT_KEY, select.value);
  else localStorage.removeItem(INPUT_KEY);
});

async function start() {
  button('start').disabled = true;
  el('line-progress').textContent = '';
  el('line-progress').className = 'soft';
  el('result').textContent = '';
  for (const id of ['copy', 'share', 'save']) button(id).disabled = true;
  try {
    // The context is made and resumed first: iPadOS lets that happen only inside the touch.
    const ctx = new AudioContext({ latencyHint: 'interactive', ...(askedRate ? { sampleRate: askedRate } : {}) });
    const resumed = ctx.resume();
    awake.activity(true);
    await ctx.audioWorklet.addModule(new URL('./listen-worklet.js', import.meta.url));
    const stream = await openInput();
    await resumed;
    await listInputs(stream);
    const node = new AudioWorkletNode(ctx, 'listen', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const source = ctx.createMediaStreamSource(stream);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    // The processor writes nothing; the connection only keeps it running.
    source.connect(node);
    node.connect(mute).connect(ctx.destination);
    node.port.onmessage = onAudio;
    state.ctx = ctx;
    state.node = node;
    state.stream = stream;
    ctx.onstatechange = () => {
      if (ctx.state !== 'running' && state.node) warn(`The audio system is "${ctx.state}": something interrupted it (a call, another app). The recording has a gap.`);
    };

    const track = /** @type {MediaStreamTrack} */ (stream.getAudioTracks()[0]);
    const settings = track.getSettings();
    const processed = ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter((key) => /** @type {any} */ (settings)[key] === true);
    el('line-audio').textContent = `${ctx.sampleRate} Hz${askedRate && ctx.sampleRate !== askedRate ? ` (asked for ${askedRate}, got this)` : askedRate ? ' (asked for)' : ' (the device\'s own)'} · base latency ${Math.round(ctx.baseLatency * 1000)} ms`;
    el('line-mic').textContent = `${track.label || 'microphone'}${processed.length ? ` · processing is on: ${processed.join(', ')}` : ' · raw'}`;
    el('line-mic').className = processed.length ? 'warn' : '';
    state.facts = [
      `S3 listening page · ${new Date().toISOString()}`,
      navigator.userAgent,
      `standalone: ${matchMedia('(display-mode: standalone)').matches} · secure context: ${isSecureContext}`,
      `audio: ${ctx.sampleRate} Hz${askedRate ? ` (asked for ${askedRate})` : ' (native)'} · base latency ${Math.round(ctx.baseLatency * 1000)} ms`,
      `microphone: "${track.label}"${select.value ? ' (chosen on the page)' : ''} ${JSON.stringify(settings)}`,
    ].join('\n');

    worker.postMessage({ type: 'init', sampleRate: ctx.sampleRate });
    node.port.postMessage({ type: 'start' });
    state.startedAt = performance.now();
    button('stop').disabled = false;
    drawTakes(false);
    markTakes([]);
    ticking = window.setInterval(() => {
      el('line-time').textContent = clock((performance.now() - state.startedAt) / 1000);
      awake.activity();
    }, 1000);
  } catch (error) {
    el('line-progress').textContent = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    el('line-progress').className = 'fail';
    button('start').disabled = false;
  }
}

/** @param {MessageEvent} event */
function onAudio(event) {
  const message = event.data;
  if (message.type === 'meter') {
    const level = Math.min(1, message.peak);
    const db = level > 0 ? 20 * Math.log10(level) : -Infinity;
    /** @type {HTMLElement} */ (el('meter').firstElementChild).style.width = `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;
    el('meter').classList.toggle('hot', level >= 0.98);
    el('level').textContent = Number.isFinite(db) ? `${db.toFixed(0)} dB` : 'silent';
  } else if (message.type === 'block') {
    worker.postMessage({ type: 'block', samples: message.samples }, [message.samples.buffer]);
  } else if (message.type === 'stopped') {
    finish();
  }
}

function stop() {
  button('stop').disabled = true;
  el('line-progress').textContent = 'Stopping…';
  state.node?.port.postMessage({ type: 'stop' });
}

function finish() {
  clearInterval(ticking);
  for (const track of state.stream?.getTracks() ?? []) track.stop();
  state.ctx?.close().catch(() => {});
  state.node = null;
  state.ctx = null;
  awake.stop();
  el('line-progress').textContent = 'Scoring… this takes a minute or two on a tablet; keep the page open.';
  worker.postMessage({ type: 'score' });
}

button('start').addEventListener('click', start);
button('stop').addEventListener('click', stop);
button('save').addEventListener('click', () => {
  button('save').disabled = true;
  worker.postMessage({ type: 'wav' });
});
button('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.result);
    el('line-progress').textContent = 'Copied. Paste it into the chat.';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(el('result'));
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    el('line-progress').textContent = 'The browser would not copy by itself: the text is selected, copy it by hand.';
  }
});
button('share').addEventListener('click', async () => {
  try {
    await navigator.share({ title: 'S3 listening test', text: state.result });
  } catch {
    // dismissed
  }
});
if (typeof navigator.share !== 'function') button('share').hidden = true;

awake.onStatus((status) => {
  const text = { on: 'kept on', off: 'not kept on at the moment', refused: `the device refused (${status.detail ?? ''})`, unsupported: 'this browser cannot keep it on: stop the tablet from locking in Settings › Display & Brightness › Auto-Lock' }[status.state];
  el('line-awake').textContent = `${text} · by ${status.method === 'lock' ? 'the wake lock' : status.method === 'video' ? 'a silent video' : 'nothing'}`;
  el('line-awake').className = status.state === 'on' ? 'ok' : status.state === 'unsupported' || status.state === 'refused' ? 'warn' : '';
});
const first = awake.status();
el('line-awake').textContent = `by ${first.method === 'lock' ? 'the wake lock' : first.method === 'video' ? 'a silent video' : 'nothing'}, from the first touch`;
