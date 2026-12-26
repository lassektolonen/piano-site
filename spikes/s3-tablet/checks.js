/**
 * The checklist page of spike S3: what this browser has, what it does when asked, how fast.
 * Each check is its own small function that cannot take the others down; the page builds a
 * table from them and a report to copy. Run it on the tablet, in Safari, from the hosted
 * address.
 */

import { browserAwakeDevice, chooseMethod, createKeepAwake } from '../../src/platform/awake.js';
import { layoutKind } from '../../src/ui/layout.js';
import { fitClock } from '../s2-sound/lib/clock.js';

const el = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const button = (/** @type {string} */ id) => /** @type {HTMLButtonElement} */ (el(id));

/** @typedef {'ok' | 'warn' | 'fail' | 'info'} Status */
/** @type {{ group: string, name: string, status: Status, detail: string }[]} */
const rows = [];
/** @type {Record<string, string>} what the tests that need a touch said, by name */
const touched = {};

const MARK = { ok: '✓', warn: '!', fail: '✗', info: '·' };

/** @param {string} group @param {string} name @param {Status} status @param {string} detail */
function add(group, name, status, detail) {
  rows.push({ group, name, status, detail });
  const table = el('checks');
  if (table.lastElementChild?.getAttribute('data-group') !== group) {
    const head = document.createElement('tr');
    head.dataset.group = group;
    head.innerHTML = `<th colspan="3" style="padding-top:14px;color:var(--ink)"></th>`;
    /** @type {HTMLElement} */ (head.firstElementChild).textContent = group;
    table.append(head);
  }
  const row = document.createElement('tr');
  row.dataset.group = group;
  row.innerHTML = '<td class="mark"></td><th></th><td></td>';
  const [mark, label, text] = /** @type {HTMLElement[]} */ ([...row.children]);
  /** @type {HTMLElement} */ (mark).textContent = MARK[status];
  /** @type {HTMLElement} */ (mark).className = `mark ${status}`;
  /** @type {HTMLElement} */ (label).textContent = name;
  /** @type {HTMLElement} */ (text).textContent = detail;
  table.append(row);
  render();
}

/** @param {string} group @param {string} name @param {() => Promise<[Status, string]> | [Status, string]} check */
async function run(group, name, check) {
  try {
    const [status, detail] = await check();
    add(group, name, status, detail);
  } catch (error) {
    add(group, name, 'fail', error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  }
}

const stage0 = /** @type {{ ua: string, safari: string | null, ipad: boolean, modules: boolean } | undefined} */ (/** @type {any} */ (window).__stage0);

// ── The report ─────────────────────────────────────────────────────────────────────────────

function reportText() {
  const lines = [`S3 tablet checklist · ${new Date().toISOString()}`, stage0?.ua ?? navigator.userAgent, `${location.href}`, ''];
  let group = '';
  for (const row of rows) {
    if (row.group !== group) {
      group = row.group;
      lines.push(`── ${group}`);
    }
    lines.push(`${MARK[row.status]} ${row.name}: ${row.detail}`);
  }
  for (const [name, text] of Object.entries(touched)) lines.push('', `── ${name}`, text);
  return lines.join('\n');
}
function render() {
  el('report').textContent = reportText();
}

// ── Automatic checks ───────────────────────────────────────────────────────────────────────

/** @param {string} css @returns {string} the computed padding of an element with this padding */
function measuredPadding(css) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;padding:${css}`;
  document.body.append(probe);
  const value = getComputedStyle(probe).paddingTop;
  probe.remove();
  return value;
}

async function automatic() {
  const G = 'The page';
  await run(G, 'Secure context', () => (isSecureContext ? ['ok', `yes, ${location.origin}`] : ['fail', `no (${location.origin}): the microphone, the service worker and the wake lock need https`]));
  await run(G, 'Opened as', () => {
    const standalone = matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true;
    return ['info', standalone ? 'an app on the Home Screen' : 'a page in the browser'];
  });
  await run(G, 'Screen and page', () => {
    const kind = layoutKind({ width: innerWidth, height: innerHeight, finePointer: matchMedia('(pointer: fine)').matches });
    return ['info', `${innerWidth} × ${innerHeight} points in the page, ${screen.width} × ${screen.height} the screen, ${devicePixelRatio}×; the app would use the layout "${kind}"`];
  });
  await run(G, 'Safe areas', () => ['info', `top ${measuredPadding('env(safe-area-inset-top)')}, bottom ${measuredPadding('env(safe-area-inset-bottom)')}, left ${measuredPadding('env(safe-area-inset-left)')}, right ${measuredPadding('env(safe-area-inset-right)')}`]);
  await run(G, 'Dynamic viewport units', () => (CSS.supports('height', '100dvh') ? ['ok', '100dvh is understood'] : ['warn', '100dvh is not understood: the page height has to come from script']));
  await run(G, 'Pointer', () => ['info', `${matchMedia('(pointer: coarse)').matches ? 'coarse (touch)' : 'fine'}, hover ${matchMedia('(hover: hover)').matches ? 'yes' : 'no'}, ${navigator.maxTouchPoints} touch points`]);
  await run(G, 'Fullscreen', () => {
    const doc = /** @type {any} */ (document);
    return doc.fullscreenEnabled || doc.webkitFullscreenEnabled ? ['ok', `available${doc.fullscreenEnabled ? '' : ' (prefixed)'}`] : ['warn', 'not available: the "Full page" mode of the app would only hide its own chrome'];
  });
  await run(G, 'Font files (WOFF2)', async () => {
    const face = new FontFace('S3Probe', `url(${new URL('../../lib/fonts/old-standard-tt/old-standard-tt-latin-400-normal.woff2', import.meta.url).href})`);
    await face.load();
    return ['ok', 'the app\'s own face loads'];
  });
  await run(G, 'Timer resolution', () => {
    let least = Infinity;
    let last = performance.now();
    for (let i = 0; i < 20_000 && least > 0.001; i += 1) {
      const next = performance.now();
      if (next > last) least = Math.min(least, next - last);
      last = next;
    }
    return [least <= 1 ? 'ok' : 'warn', `performance.now() steps of ${least.toFixed(3)} ms: ${least <= 1 ? 'fine for timing a note' : 'coarse: note times would carry that much error'}`];
  });
  await run(G, 'Share and copy', () => ['info', `navigator.share: ${typeof navigator.share === 'function' ? 'yes' : 'no'} · clipboard.writeText: ${navigator.clipboard && typeof navigator.clipboard.writeText === 'function' ? 'yes' : 'no'}`]);

  const O = 'Offline and storage';
  await run(O, 'Service worker', async () => {
    if (!('serviceWorker' in navigator)) return ['fail', 'not available: the app could not be used without a network'];
    const found = await navigator.serviceWorker.getRegistrations();
    return ['ok', `available · ${found.length ? `registered here: ${found.map((entry) => entry.scope).join(', ')}` : 'none registered yet (open the app once to register its worker)'}`];
  });
  await run(O, 'Cache storage', async () => {
    if (!('caches' in self)) return ['fail', 'not available'];
    const names = await caches.keys();
    const app = names.filter((name) => name.startsWith('piano-app-'));
    let files = 0;
    for (const name of app) files += (await (await caches.open(name)).keys()).length;
    return ['ok', `available · the app's copy: ${app.length ? `${app.join(', ')}, ${files} files` : 'not there yet (open the app once)'}`];
  });
  await run(O, 'Local storage', () => {
    localStorage.setItem('s3-probe', '1');
    const ok = localStorage.getItem('s3-probe') === '1';
    localStorage.removeItem('s3-probe');
    return [ok ? 'ok' : 'fail', ok ? 'reads back' : 'does not read back'];
  });
  await run(O, 'IndexedDB', async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('s3-probe', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const database = /** @type {IDBDatabase} */ (db);
    await new Promise((resolve, reject) => {
      const tx = database.transaction('kv', 'readwrite');
      tx.objectStore('kv').put('x', 'k');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    database.close();
    indexedDB.deleteDatabase('s3-probe');
    return ['ok', 'writes and reads'];
  });
  await storageLine();

  const S = 'Screen';
  await run(S, 'Wake lock API', () => ['info', `${'wakeLock' in navigator ? 'present' : 'absent'} (Safari 16.4 has it in a tab; on the Home Screen it works from 18.4)`]);
  await run(S, 'Safari 18.4 marker', () => ['info', `Error.isError is ${typeof (/** @type {any} */ (Error).isError) === 'function' ? 'present: Safari 18.4 or newer, if this is Safari' : 'absent: older than Safari 18.4, if this is Safari'}`]);
  await run(S, 'What the app would do', () => {
    const device = browserAwakeDevice();
    const method = chooseMethod(device.facts);
    return ['info', `it would keep the screen on by ${method === 'lock' ? 'the wake lock' : method === 'video' ? 'a silent video' : 'nothing (this browser offers neither)'}; facts: ${JSON.stringify(device.facts)}`];
  });

  const A = 'Sound and MIDI';
  await run(A, 'Audio rate', async () => {
    const ctx = new AudioContext();
    const out = `${ctx.sampleRate} Hz native · base latency ${Math.round(ctx.baseLatency * 1000)} ms${Number.isFinite(/** @type {any} */ (ctx).outputLatency) ? ` · output latency ${Math.round(/** @type {any} */ (ctx).outputLatency * 1000)} ms` : ''}`;
    await ctx.close();
    return ['info', `${out} (the detector's tuning is from 44100 Hz: at 48000 the lowest octave and a half is weaker, and the listening test asks for 44100)`];
  });
  await run(A, 'Rate that can be asked for', async () => {
    const ctx = new AudioContext({ sampleRate: 44_100 });
    const got = ctx.sampleRate;
    await ctx.close();
    return [got === 44_100 ? 'ok' : 'warn', got === 44_100 ? 'a context at 44100 Hz is given' : `asked for 44100, got ${got}`];
  });
  await run(A, 'AudioWorklet', () => (typeof AudioWorkletNode === 'function' ? ['ok', 'available'] : ['fail', 'not available: the sound input could not be read']));
  await run(A, 'Microphone API', () => (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' ? ['ok', 'available (the permission is asked for at the test below)'] : ['fail', 'not available']));
  await run(A, 'Audio session', () => ['info', `navigator.audioSession: ${'audioSession' in navigator ? `present, type "${/** @type {any} */ (navigator).audioSession.type}"` : 'absent'}`]);
  await run(A, 'Web MIDI', () => ['info', `${typeof navigator.requestMIDIAccess === 'function' ? 'present' : 'absent'} (Safari has none: the tablet hears the piano, it does not read its keys)`]);

  const W = 'Computing';
  await run(W, 'Module workers', async () => {
    const worker = new Worker(new URL('./bench-worker.js', import.meta.url), { type: 'module' });
    const facts = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the worker did not answer in 10 s')), 10_000);
      worker.onmessage = (event) => {
        if (event.data.type === 'facts') {
          clearTimeout(timer);
          resolve(event.data);
        }
      };
      worker.onerror = (event) => reject(new Error(event.message || 'the worker failed to start'));
    });
    worker.terminate();
    const f = /** @type {any} */ (facts);
    return ['ok', `a worker made from a module runs · WebAssembly ${f.webassembly ? 'yes' : 'no'}, with SIMD ${f.simd ? 'yes' : 'no'} · ${f.cores ?? '?'} cores reported · timer step in a worker ${f.timerMs.toFixed(3)} ms`];
  });
  el('auto-note').textContent = 'Checked. ✓ works · ! look at · ✗ missing · · for information.';
}

async function storageLine() {
  const area = 'Offline and storage';
  await run(area, 'Storage quota', async () => {
    if (!navigator.storage || !navigator.storage.estimate) return ['info', 'the browser does not say'];
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : null;
    return ['info', `${(usage / 1e6).toFixed(1)} MB used of ${(quota / 1e6).toFixed(0)} MB allowed · persistent: ${persisted === null ? 'not asked' : persisted ? 'yes' : 'no (the browser may clear it)'}`];
  });
  await run(area, 'Marker from the first visit', () => {
    const key = 's3-first-visit';
    const first = localStorage.getItem(key);
    if (!first) {
      localStorage.setItem(key, String(Date.now()));
      return ['info', 'written now; open this page again in a week: if it is still here, the browser has kept the page\'s storage'];
    }
    const days = (Date.now() - Number(first)) / 86_400_000;
    return ['info', `written ${days < 1 ? `${(days * 24).toFixed(1)} hours` : `${days.toFixed(1)} days`} ago (${new Date(Number(first)).toISOString().slice(0, 16)}Z) and still here`];
  });
}

// ── Tests that need a touch ────────────────────────────────────────────────────────────────

/** @param {string} id @param {string} name @param {string} text */
function say(id, name, text) {
  el(id).textContent = text;
  touched[name] = text;
  render();
}

button('mic').addEventListener('click', async () => {
  button('mic').disabled = true;
  const name = 'Microphone test';
  say('out-mic', name, 'Asking for the microphone…');
  /** @type {MediaStream | null} */
  let stream = null;
  /** @type {AudioContext | null} */
  let ctx = null;
  try {
    ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 44_100 });
    const resumed = ctx.resume();
    await ctx.audioWorklet.addModule(new URL('./listen-worklet.js', import.meta.url));
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    await resumed;
    const track = /** @type {MediaStreamTrack} */ (stream.getAudioTracks()[0]);
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audioinput').map((device) => device.label || '(no name)');
    const node = new AudioWorkletNode(ctx, 'listen', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const mute = ctx.createGain();
    mute.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(mute).connect(ctx.destination);
    /** @type {[number, number][]} */
    const stamps = [];
    let frames = 0;
    let peak = 0;
    let sumSquares = 0;
    node.port.onmessage = (event) => {
      if (event.data.type === 'block') {
        const samples = /** @type {Float32Array} */ (event.data.samples);
        frames += samples.length;
        stamps.push([frames, performance.now()]);
        for (const x of samples) {
          peak = Math.max(peak, Math.abs(x));
          sumSquares += x * x;
        }
      }
    };
    node.port.postMessage({ type: 'start' });
    say('out-mic', name, 'Listening for 5 seconds. Make a little noise (talk, tap the desk).');
    await new Promise((done) => setTimeout(done, 5000));
    node.port.postMessage({ type: 'stop' });
    await new Promise((done) => setTimeout(done, 300));
    const settings = track.getSettings();
    const db = (/** @type {number} */ x) => (x > 0 ? `${(20 * Math.log10(x)).toFixed(0)} dB` : 'silence');
    let clock = 'too little recorded to fit a clock';
    if (stamps.length > 8) {
      const fit = fitClock(stamps, ctx.sampleRate);
      clock = `blocks arrived up to ${fit.lateMs.max.toFixed(0)} ms late (median ${fit.lateMs.median.toFixed(1)}, 99th ${fit.lateMs.p99.toFixed(0)}), ${fit.steps.length} jumps of the audio clock`;
    }
    const processed = ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter((key) => /** @type {any} */ (settings)[key] === true);
    say('out-mic', name, [
      `${track.label || 'microphone'} · ${ctx.sampleRate} Hz context · ${stamps.length ? (frames / ctx.sampleRate).toFixed(1) : '0'} s of sound handed to the page`,
      `processing: ${processed.length ? `ON (${processed.join(', ')}): the page asked for it to be off and the device kept it on` : 'off, as asked'} · settings ${JSON.stringify(settings)}`,
      `level: peak ${db(peak)}, rms ${db(Math.sqrt(sumSquares / Math.max(1, frames)))}`,
      `${clock}`,
      `sound inputs the browser lists: ${devices.join(' | ') || 'none'}`,
    ].join('\n'));
  } catch (error) {
    say('out-mic', name, `Failed: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
  } finally {
    for (const track of stream?.getTracks() ?? []) track.stop();
    ctx?.close().catch(() => {});
    button('mic').disabled = false;
  }
});

button('bench').addEventListener('click', () => {
  button('bench').disabled = true;
  const name = 'Detector timing';
  const lines = ['Starting the worker…'];
  say('out-bench', name, lines.join('\n'));
  const worker = new Worker(new URL('./bench-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (event) => {
    const m = event.data;
    if (m.type === 'facts') {
      worker.postMessage({ type: 'run', sampleRate: 44_100 });
      lines[0] = `worker: WebAssembly ${m.webassembly ? 'yes' : 'no'}, SIMD ${m.simd ? 'yes' : 'no'}, ${m.cores ?? '?'} cores, timer step ${m.timerMs.toFixed(3)} ms`;
    } else if (m.type === 'step') {
      lines.push(m.line);
    } else if (m.type === 'done') {
      lines.push(
        `the detector (ear and judgement, strict and lenient) took ${(m.computeMs / 1000).toFixed(2)} s for ${m.audioSeconds.toFixed(0)} s of sound: ${((100 * m.computeMs) / 1000 / m.audioSeconds).toFixed(0)} % of real time, both settings together`,
        `lined up ${m.placed} of 3 takes · lenient steps heard: ${m.counts.join(', ')}  (the same on every device that computes alike)`,
        `for scale: on the laptop of the S2 recordings (one core of a 2.1 GHz Xeon) the detector takes about 4 to 6 % of real time`,
      );
      worker.terminate();
      button('bench').disabled = false;
    } else if (m.type === 'error') {
      lines.push(`failed: ${m.message}`);
      worker.terminate();
      button('bench').disabled = false;
    }
    say('out-bench', name, lines.join('\n'));
  };
  worker.onerror = (event) => {
    lines.push(`the worker failed: ${event.message || 'no message'}`);
    say('out-bench', name, lines.join('\n'));
    button('bench').disabled = false;
  };
});

// The screen: a timer that ticks once a second; a gap in the ticks is the screen (or the page) having slept.
/** @type {{ stop: () => void } | null} */
let holding = null;
/** @param {'app' | 'lock' | 'video'} which */
function keepAwakeTest(which) {
  const name = 'Screen test';
  holding?.stop();
  for (const id of ['awake-app', 'awake-lock', 'awake-video']) button(id).disabled = true;
  button('awake-stop').disabled = false;
  const method = which === 'app' ? undefined : which;
  const awake = createKeepAwake(browserAwakeDevice(), { ...(method ? { method } : {}), idleMs: 60 * 60_000 });
  awake.activity(true);
  const startedAt = Date.now();
  let lastTick = Date.now();
  /** @type {{ at: number, gap: number }[]} */
  const gaps = [];
  const hidden = [];
  const onVisible = () => hidden.push(`${document.hidden ? 'hidden' : 'visible'} at ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  document.addEventListener('visibilitychange', onVisible);
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastTick > 4000) gaps.push({ at: (lastTick - startedAt) / 1000, gap: (now - lastTick) / 1000 });
    lastTick = now;
    awake.activity();
    const status = awake.status();
    say('out-awake', name, [
      `method asked of the page: ${which === 'app' ? `the app's choice, which is ${awake.method}` : which} · state: ${status.state}${status.detail ? ` (${status.detail})` : ''}`,
      `running for ${((now - startedAt) / 1000).toFixed(0)} s (${Math.floor((now - startedAt) / 60_000)} min) · ${gaps.length ? `PAUSED: ${gaps.map((gap) => `at ${gap.at.toFixed(0)} s for ${gap.gap.toFixed(0)} s`).join('; ')}: the screen or the page slept` : 'no pause so far'}`,
      hidden.length ? `visibility: ${hidden.join(', ')}` : '',
    ].filter(Boolean).join('\n'));
  }, 1000);
  holding = {
    stop() {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      awake.stop();
      for (const id of ['awake-app', 'awake-lock', 'awake-video']) button(id).disabled = false;
      button('awake-stop').disabled = true;
      holding = null;
    },
  };
}
button('awake-app').addEventListener('click', () => keepAwakeTest('app'));
button('awake-lock').addEventListener('click', () => keepAwakeTest('lock'));
button('awake-video').addEventListener('click', () => keepAwakeTest('video'));
button('awake-stop').addEventListener('click', () => holding?.stop());

button('persist').addEventListener('click', async () => {
  const name = 'Persistent storage';
  try {
    const granted = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : null;
    say('out-storage', name, granted === null ? 'The browser has no way to ask.' : granted ? 'Granted: the browser will not clear this site\'s storage by itself.' : 'Not granted (Safari decides by its own rules: use of the site, whether it is on the Home Screen).');
  } catch (error) {
    say('out-storage', name, `Failed: ${error instanceof Error ? error.message : String(error)}`);
  }
});

button('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(reportText());
    button('copy').textContent = 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(el('report'));
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    button('copy').textContent = 'Selected: copy by hand';
  }
});
if (typeof navigator.share === 'function') {
  button('share').addEventListener('click', () => navigator.share({ title: 'S3 tablet checklist', text: reportText() }).catch(() => {}));
} else {
  button('share').hidden = true;
}

render();
automatic();
