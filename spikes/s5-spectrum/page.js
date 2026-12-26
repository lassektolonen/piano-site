/**
 * The spectrum page: the sound of the microphone, or of a piano's USB cable where the device
 * lists it as an input, through the browser's own analyser (an AnalyserNode: a Blackman window
 * over the last `fftSize` samples, its Fourier transform, levels in dB), drawn as it comes.
 *
 * One canvas in three bands: the spectrum on a logarithmic frequency axis, the piano's keys
 * beneath it at the same places, and a waterfall of the last seconds. The peaks are named by
 * their keys; a key touched on the strip, or played over MIDI where the browser has it, has its
 * partials marked. What is read from a spectrum is `lib/spectrum.js`.
 */

import { HIGHEST, LOWEST, columnLevel, columns, findPeaks, hzOfKey, isBlack, keyName, levelOf, logAxis, nearestKey, partialsOf } from './lib/spectrum.js';

const LOW_HZ = 24;
const HIGH_HZ = 12_000;
const LABELLED = 8; // peaks named on the plot
const LISTED = 12; // peaks in the table
const HOLD_FALL = 15; // dB a second, the light line
const WATERFALL_SPEED = 30; // CSS px a second
const STORED = 's5.source';

const INK = '#1B1815';
const SOFT = '#5E574D';
const RULE = '#CBC2AF';
const RED = '#9B2C1F';
const OCHRE = '#C08A2E';
const PLOT = '#FBF8F2';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const canvas = /** @type {HTMLCanvasElement} */ ($('plot'));
const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
const listenButton = /** @type {HTMLButtonElement} */ ($('listen'));
const freezeButton = /** @type {HTMLButtonElement} */ ($('freeze'));
const sourceSelect = /** @type {HTMLSelectElement} */ ($('source'));
const sizeSelect = /** @type {HTMLSelectElement} */ ($('size'));
const smoothingSelect = /** @type {HTMLSelectElement} */ ($('smoothing'));
const floorSelect = /** @type {HTMLSelectElement} */ ($('floor'));
const a4Select = /** @type {HTMLSelectElement} */ ($('a4'));
const status = $('status');

const settings = {
  size: Number(sizeSelect.value),
  smoothing: Number(smoothingSelect.value),
  floor: Number(floorSelect.value),
  a4: Number(a4Select.value),
};

/** The sound: made at the first touch of Listen. */
const audio = {
  /** @type {AudioContext | null} */ context: null,
  /** @type {MediaStream | null} */ stream: null,
  /** @type {MediaStreamAudioSourceNode | null} */ source: null,
  /** @type {AnalyserNode | null} */ analyser: null,
  /** @type {AnalyserNode | null} */ meter: null,
  /** @type {GainNode | null} */ mute: null,
  /** @type {any} */ wakeLock: null,
  running: false,
  label: '',
};

/** What is drawn. */
const view = {
  /** @type {Float32Array} */ db: new Float32Array(settings.size / 2).fill(-Infinity),
  /** @type {Float32Array} */ hold: new Float32Array(settings.size / 2).fill(-Infinity),
  /** @type {Float32Array} */ wave: new Float32Array(2048),
  /** @type {import('./lib/spectrum.js').Peak[]} */ peaks: [],
  rate: 48_000,
  held: false,
  /** @type {number | null} */ key: null, // the key whose partials are marked
  /** @type {Set<number>} */ midiDown: new Set(),
  /** @type {{ x: number, y: number } | null} */ cursor: null,
  last: 0,
  wfCarry: 0,
  tableAt: 0,
  scheduled: false,
};

/** Where things are on the canvas, in CSS px; worked out on every change of size. */
const layout = {
  width: 0, height: 0, dpr: 1,
  left: 44, right: 10, top: 34, specBottom: 0, stripTop: 0, stripBottom: 0, wfTop: 0, wfBottom: 0,
  /** @type {ReturnType<typeof logAxis>} */ axis: logAxis(LOW_HZ, HIGH_HZ, 100),
  /** @type {ReturnType<typeof columns> | null} */ map: null, // device px columns of the plot
  /** @type {HTMLCanvasElement} */ grid: document.createElement('canvas'),
  /** @type {HTMLCanvasElement} */ waterfall: document.createElement('canvas'),
  /** @type {ImageData | null} */ row: null,
};

// The waterfall's colours: paper, ochre, oxblood, ink.
const COLOURS = (() => {
  const stops = /** @type {[number, number[]][]} */ ([[0, [251, 248, 242]], [0.4, [214, 176, 104]], [0.72, [155, 44, 31]], [1, [27, 24, 21]]]);
  const table = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i += 1) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > /** @type {[number, number[]]} */ (stops[k + 1])[0]) k += 1;
    const [t0, c0] = /** @type {[number, number[]]} */ (stops[k]);
    const [t1, c1] = /** @type {[number, number[]]} */ (stops[k + 1]);
    const f = (t - t0) / (t1 - t0);
    for (let c = 0; c < 3; c += 1) table[i * 3 + c] = /** @type {number} */ (c0[c]) + (/** @type {number} */ (c1[c]) - /** @type {number} */ (c0[c])) * f;
  }
  return table;
})();

const binHz = () => view.rate / settings.size;
const yOf = (/** @type {number} */ db) => layout.top + (Math.min(0, Math.max(settings.floor, db)) / settings.floor) * (layout.specBottom - layout.top);
const xOf = (/** @type {number} */ hz) => layout.left + layout.axis.x(hz);
const thousands = (/** @type {number} */ n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const signed = (/** @type {number} */ n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
const hzText = (/** @type {number} */ hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10_000 ? 1 : 2)} kHz` : `${hz.toFixed(hz < 100 ? 2 : 1)} Hz`);

// ————— layout and the parts that do not move —————

function measure() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth);
  const top = canvas.getBoundingClientRect().top + window.scrollY;
  const height = Math.round(Math.min(760, Math.max(380, window.innerHeight - top - 80)));
  if (width === layout.width && height === layout.height && dpr === layout.dpr && layout.map) return;
  Object.assign(layout, { width, height, dpr });
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.height = `${height}px`;
  const plotWidth = width - layout.left - layout.right;
  const free = height - layout.top - 18 - 28 - 16;
  layout.specBottom = layout.top + Math.round(free * 0.6);
  layout.stripTop = layout.specBottom + 18;
  layout.stripBottom = layout.stripTop + 28;
  layout.wfTop = layout.stripBottom + 16;
  layout.wfBottom = height - 2;
  layout.axis = logAxis(LOW_HZ, HIGH_HZ, plotWidth);
  const deviceWidth = Math.round(plotWidth * dpr);
  layout.map = columns(logAxis(LOW_HZ, HIGH_HZ, deviceWidth), binHz(), settings.size / 2);
  const wf = layout.waterfall;
  const wfHeight = Math.max(1, Math.round((layout.wfBottom - layout.wfTop) * dpr));
  if (wf.width !== deviceWidth || wf.height !== wfHeight) {
    wf.width = deviceWidth;
    wf.height = wfHeight;
    const w = /** @type {CanvasRenderingContext2D} */ (wf.getContext('2d'));
    w.fillStyle = PLOT;
    w.fillRect(0, 0, wf.width, wf.height);
    layout.row = w.createImageData(deviceWidth, 1);
  }
  drawGrid();
}

/** The grid, the axes' words and the keys, drawn once for each size and setting. */
function drawGrid() {
  const { width, height, dpr, left, top, specBottom, stripTop, stripBottom, wfTop, wfBottom } = layout;
  const grid = layout.grid;
  grid.width = canvas.width;
  grid.height = canvas.height;
  const g = /** @type {CanvasRenderingContext2D} */ (grid.getContext('2d'));
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = PLOT;
  g.fillRect(0, 0, width, height);
  const right = width - layout.right;
  g.font = '12px Georgia, serif';
  g.lineWidth = 1;

  // Level: a line every 10 dB, a number every 20.
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (let db = 0; db >= settings.floor; db -= 10) {
    const y = Math.round(yOf(db)) + 0.5;
    g.strokeStyle = db % 20 === 0 ? RULE : '#E4DDCF';
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(right, y);
    g.stroke();
    if (db % 20 === 0) {
      g.fillStyle = SOFT;
      g.fillText(db === 0 ? '0 dB' : `−${-db}`, left - 6, y);
    }
  }

  // Frequency: a line at 1, 2 … 9 of each decade, numbered at 1, 2 and 5.
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let decade = 10; decade <= 10_000; decade *= 10) {
    for (let m = 1; m <= 9; m += 1) {
      const hz = decade * m;
      if (hz < LOW_HZ || hz > HIGH_HZ) continue;
      const x = Math.round(xOf(hz)) + 0.5;
      const named = m === 1 || m === 2 || m === 5 || (decade === 10 && m === 3);
      g.strokeStyle = named ? RULE : '#ECE6DA';
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, specBottom);
      g.stroke();
      if (named) {
        g.fillStyle = SOFT;
        g.fillText(hz >= 1000 ? `${hz / 1000}k` : String(hz), x, specBottom + 3);
      }
    }
  }
  g.textAlign = 'right';
  g.fillText('Hz', left - 6, specBottom + 3);

  // The keys: each in the stretch of frequency that is nearer to it than to its neighbours.
  for (let key = LOWEST; key <= HIGHEST; key += 1) {
    const x0 = xOf(hzOfKey(key - 0.5, settings.a4));
    const x1 = xOf(hzOfKey(key + 0.5, settings.a4));
    g.fillStyle = isBlack(key) ? INK : '#FFFFFF';
    g.fillRect(x0, stripTop, x1 - x0, stripBottom - stripTop);
    if (!isBlack(key) && !isBlack(key + 1)) {
      g.fillStyle = RULE;
      g.fillRect(Math.round(x1) - 0.5, stripTop, 1, stripBottom - stripTop);
    }
    if (key % 12 === 0) {
      g.fillStyle = SOFT;
      g.textAlign = 'left';
      g.fillText(keyName(key), x0, stripBottom + 2);
      g.fillStyle = RULE;
      g.fillRect(Math.round(x0) - 0.5, stripTop, 1, stripBottom - stripTop);
    }
  }
  g.strokeStyle = RULE;
  g.strokeRect(left + 0.5, stripTop + 0.5, right - left - 1, stripBottom - stripTop - 1);
  g.strokeRect(left + 0.5, top + 0.5, right - left - 1, specBottom - top - 1);
  g.fillStyle = SOFT;
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  g.fillText(`−${Math.round((wfBottom - wfTop) / WATERFALL_SPEED)} s`, left - 6, wfBottom);
  g.textBaseline = 'top';
  g.fillText('now', left - 6, wfTop);
}

// ————— each frame —————

function read(/** @type {number} */ now) {
  const analyser = /** @type {AnalyserNode} */ (audio.analyser);
  const dt = view.last ? Math.min(0.25, (now - view.last) / 1000) : 0;
  view.last = now;
  analyser.getFloatFrequencyData(/** @type {Float32Array<ArrayBuffer>} */ (view.db));
  const fall = HOLD_FALL * dt;
  for (let i = 0; i < view.db.length; i += 1) {
    const v = /** @type {number} */ (view.db[i]);
    const h = /** @type {number} */ (view.hold[i]) - fall;
    view.hold[i] = v > h ? v : h;
  }
  view.peaks = findPeaks(view.db, binHz(), { low: LOW_HZ, high: HIGH_HZ, count: 32, floor: settings.floor });
  if (audio.meter) {
    audio.meter.getFloatTimeDomainData(/** @type {Float32Array<ArrayBuffer>} */ (view.wave));
    showLevel(levelOf(view.wave));
  }
  addWaterfallRows(dt);
  if (now - view.tableAt > 200) {
    view.tableAt = now;
    showTable();
  }
}

/** New rows at the waterfall's top, as many as the time since the last frame asks for. */
function addWaterfallRows(/** @type {number} */ dt) {
  const wf = layout.waterfall;
  const row = layout.row;
  const map = layout.map;
  if (!row || !map) return;
  view.wfCarry += dt * WATERFALL_SPEED * layout.dpr;
  const rows = Math.min(wf.height, Math.floor(view.wfCarry));
  if (rows < 1) return;
  view.wfCarry -= rows;
  const w = /** @type {CanvasRenderingContext2D} */ (wf.getContext('2d'));
  w.drawImage(wf, 0, 0, wf.width, wf.height - rows, 0, rows, wf.width, wf.height - rows);
  const low = settings.floor + 10;
  const span = -10 - low;
  for (let x = 0; x < wf.width; x += 1) {
    const level = columnLevel(view.db, map, x, settings.floor);
    const t = Math.max(0, Math.min(255, Math.round(((level - low) / span) * 255)));
    row.data[x * 4] = /** @type {number} */ (COLOURS[t * 3]);
    row.data[x * 4 + 1] = /** @type {number} */ (COLOURS[t * 3 + 1]);
    row.data[x * 4 + 2] = /** @type {number} */ (COLOURS[t * 3 + 2]);
    row.data[x * 4 + 3] = 255;
  }
  for (let r = 0; r < rows; r += 1) w.putImageData(row, 0, r);
}

function draw() {
  const { dpr, left, top, specBottom, stripTop, stripBottom, wfTop, wfBottom } = layout;
  const map = layout.map;
  if (!map) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layout.grid, 0, 0);
  ctx.drawImage(layout.waterfall, Math.round(left * dpr), Math.round(wfTop * dpr), layout.waterfall.width, Math.round((wfBottom - wfTop) * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const columnsCount = map.from.length;

  // The light line: each frequency's loudest of late.
  ctx.beginPath();
  for (let x = 0; x < columnsCount; x += 1) {
    const y = yOf(columnLevel(view.hold, map, x, settings.floor));
    if (x === 0) ctx.moveTo(left + x / dpr, y);
    else ctx.lineTo(left + x / dpr, y);
  }
  ctx.strokeStyle = 'rgba(155, 44, 31, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // The spectrum now, filled under.
  ctx.beginPath();
  ctx.moveTo(left, specBottom);
  for (let x = 0; x < columnsCount; x += 1) ctx.lineTo(left + x / dpr, yOf(columnLevel(view.db, map, x, settings.floor)));
  ctx.lineTo(left + (columnsCount - 1) / dpr, specBottom);
  ctx.closePath();
  ctx.fillStyle = 'rgba(27, 24, 21, 0.08)';
  ctx.fill();
  ctx.beginPath();
  for (let x = 0; x < columnsCount; x += 1) {
    const y = yOf(columnLevel(view.db, map, x, settings.floor));
    if (x === 0) ctx.moveTo(left + x / dpr, y);
    else ctx.lineTo(left + x / dpr, y);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // The keys of the loudest peaks, coloured on the strip by how loud.
  const loudest = view.peaks[0]?.db ?? 0;
  for (const peak of view.peaks.slice(0, LISTED)) {
    const { key } = nearestKey(peak.hz, settings.a4);
    if (key < LOWEST || key > HIGHEST) continue;
    const x0 = xOf(hzOfKey(key - 0.5, settings.a4));
    const x1 = xOf(hzOfKey(key + 0.5, settings.a4));
    ctx.globalAlpha = Math.max(0.2, Math.min(1, 1 - (loudest - peak.db) / 40));
    ctx.fillStyle = OCHRE;
    ctx.fillRect(x0, stripTop + 1, x1 - x0, stripBottom - stripTop - 2);
  }
  ctx.globalAlpha = 1;
  for (const key of view.midiDown) {
    const x = (xOf(hzOfKey(key - 0.5, settings.a4)) + xOf(hzOfKey(key + 0.5, settings.a4))) / 2;
    ctx.fillStyle = isBlack(key) ? '#FFFFFF' : INK;
    ctx.beginPath();
    ctx.arc(x, stripBottom - 6, 2.5, 0, 2 * Math.PI);
    ctx.fill();
  }

  // A key's partials: a line at each whole multiple of its fundamental, the peak found there and its cents.
  /** @type {{ x0: number, x1: number, y0: number, y1: number }[]} */
  const taken = [];
  ctx.font = '12px Georgia, serif';
  ctx.textBaseline = 'alphabetic';
  if (view.key !== null) {
    const key = view.key;
    const x0 = xOf(hzOfKey(key - 0.5, settings.a4));
    const x1 = xOf(hzOfKey(key + 0.5, settings.a4));
    ctx.strokeStyle = RED;
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 - 1, stripTop - 1, x1 - x0 + 2, stripBottom - stripTop + 2);
    const { partials } = partialsOf(view.peaks, key, { a4: settings.a4, high: HIGH_HZ });
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.textAlign = 'center';
    // Numbers and cents where they do not run into the last ones: the high partials lie close.
    let numberEnd = -Infinity;
    let centsEnd = -Infinity;
    for (const partial of partials) {
      const x = xOf(partial.hz);
      ctx.strokeStyle = 'rgba(155, 44, 31, 0.55)';
      ctx.beginPath();
      ctx.moveTo(x, top + 14);
      ctx.lineTo(x, specBottom);
      ctx.stroke();
      ctx.fillStyle = RED;
      const number = String(partial.n);
      const numberWidth = ctx.measureText(number).width;
      if (x - numberWidth / 2 > numberEnd + 3) {
        ctx.fillText(number, x, top - 4);
        numberEnd = x + numberWidth / 2;
      }
      if (partial.peak && partial.cents !== null) {
        const px = xOf(partial.peak.hz);
        const py = yOf(partial.peak.db);
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, 2 * Math.PI);
        ctx.fill();
        const words = partial.n === 1 ? '' : signed(partial.cents);
        const wordsWidth = ctx.measureText(words).width;
        if (words && x - wordsWidth / 2 > centsEnd + 3) {
          ctx.fillText(words, x, top + 10);
          centsEnd = x + wordsWidth / 2;
        }
      }
    }
    ctx.setLineDash([]);
    taken.push({ x0: left, x1: layout.width, y0: top - 16, y1: top + 12 });
  }

  // The loudest peaks named, where there is room.
  ctx.textAlign = 'center';
  for (const peak of view.peaks.slice(0, LABELLED)) {
    const near = nearestKey(peak.hz, settings.a4);
    const name = `${near.name} ${signed(near.cents)}`;
    const freq = hzText(peak.hz);
    const x = xOf(peak.hz);
    const textWidth = Math.max(ctx.measureText(name).width, ctx.measureText(freq).width) + 6;
    let y = yOf(peak.db) - 8;
    for (let tries = 0; tries < 3; tries += 1) {
      y = Math.max(top + 40, y);
      const box = { x0: x - textWidth / 2, x1: x + textWidth / 2, y0: y - 28, y1: y + 2 };
      if (!taken.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) {
        taken.push(box);
        ctx.fillStyle = 'rgba(251, 248, 242, 0.85)';
        ctx.fillRect(box.x0, box.y0, textWidth, 30);
        ctx.fillStyle = INK;
        ctx.fillText(name, x, y - 15);
        ctx.fillStyle = SOFT;
        ctx.fillText(freq, x, y);
        break;
      }
      y -= 32;
    }
  }

  // What lies under the finger or the pointer.
  if (view.cursor && view.cursor.x >= left && view.cursor.x <= layout.width - layout.right) {
    const x = view.cursor.x;
    const hz = layout.axis.hz(x - left);
    const column = Math.max(0, Math.min(columnsCount - 1, Math.round((x - left) * dpr)));
    const level = columnLevel(view.db, map, column, settings.floor);
    const near = nearestKey(hz, settings.a4);
    ctx.strokeStyle = 'rgba(27, 24, 21, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, top);
    ctx.lineTo(Math.round(x) + 0.5, specBottom);
    ctx.moveTo(Math.round(x) + 0.5, wfTop);
    ctx.lineTo(Math.round(x) + 0.5, wfBottom);
    ctx.stroke();
    const words = `${hzText(hz)} · ${near.name} ${signed(near.cents)} ¢ · ${Number.isFinite(level) && level > settings.floor ? `${level.toFixed(0).replace('-', '−')} dB` : 'silent'}`;
    ctx.font = '14px Georgia, serif';
    const w = ctx.measureText(words).width + 14;
    const bx = Math.min(layout.width - layout.right - w - 4, Math.max(left + 4, x + 10));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(bx, top + 22, w, 24);
    ctx.strokeStyle = RULE;
    ctx.strokeRect(bx + 0.5, top + 22.5, w - 1, 23);
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.fillText(words, bx + 7, top + 39);
  }
}

function frame(/** @type {number} */ now) {
  view.scheduled = false;
  measure();
  if (audio.running && !view.held && audio.analyser) read(now);
  draw();
  if (audio.running && !view.held) schedule();
}

function schedule() {
  if (view.scheduled) return;
  view.scheduled = true;
  requestAnimationFrame(frame);
}

// ————— the words beside the picture —————

function showLevel(/** @type {{ rms: number, peak: number }} */ level) {
  const meter = $('meter');
  const fill = $('meter-fill');
  fill.style.width = `${Math.max(0, Math.min(100, ((level.rms + 80) / 80) * 100))}%`;
  const clipped = level.peak > -0.1;
  meter.classList.toggle('clipped', clipped);
  $('meter-text').textContent = clipped ? 'clipped' : level.rms < -150 ? 'silent' : `${level.rms.toFixed(0).replace('-', '−')} dB`;
}

function showTable() {
  const body = /** @type {HTMLElement} */ (document.querySelector('#peaks tbody'));
  const listed = view.peaks.slice(0, LISTED).sort((p, q) => p.hz - q.hz);
  const marked = view.key !== null ? partialsOf(view.peaks, view.key, { a4: settings.a4, high: HIGH_HZ }) : null;
  $('partial-head').textContent = view.key !== null ? `Partial of ${keyName(view.key)}` : '';
  body.replaceChildren(...listed.map((peak) => {
    const near = nearestKey(peak.hz, settings.a4);
    const partial = marked?.partials.find((p) => p.peak === peak);
    const row = document.createElement('tr');
    const cells = [
      peak.hz.toFixed(peak.hz < 100 ? 2 : 1),
      near.name,
      signed(near.cents),
      peak.db.toFixed(0).replace('-', '−'),
      partial ? `${partial.n}${partial.n > 1 && partial.cents !== null ? `, ${signed(partial.cents)} ¢` : ''}` : '',
    ];
    for (const text of cells) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  }));
}

function showResolution() {
  const rate = view.rate;
  const line = rate / settings.size;
  const semitone = (/** @type {number} */ key) => hzOfKey(key + 0.5, settings.a4) - hzOfKey(key - 0.5, settings.a4);
  $('resolution').textContent = `${thousands(settings.size)} samples at ${thousands(rate)} Hz${audio.context ? '' : ' (typical)'}: ${(settings.size / rate).toFixed(2)} s of sound, lines ${line.toFixed(1)} Hz apart. A semitone is ${semitone(21).toFixed(1)} Hz wide at A0, ${semitone(69).toFixed(0)} Hz at A4.`;
}

function say(/** @type {string} */ words, bad = false) {
  status.textContent = words;
  status.classList.toggle('bad', bad);
}

// ————— the sound —————

async function open() {
  const context = /** @type {AudioContext} */ (audio.context);
  const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  const wanted = sourceSelect.value;
  /** @type {MediaStream} */
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: wanted ? { ...plain, deviceId: { exact: wanted } } : plain });
  } catch (error) {
    if (!wanted || !(error instanceof Error) || (error.name !== 'OverconstrainedError' && error.name !== 'NotFoundError')) throw error;
    stream = await navigator.mediaDevices.getUserMedia({ audio: plain });
  }
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = settings.size;
  analyser.smoothingTimeConstant = settings.smoothing;
  analyser.minDecibels = -160;
  analyser.maxDecibels = 0;
  const meter = context.createAnalyser();
  meter.fftSize = 2048;
  // An analyser that leads nowhere is not run by every browser: it is led to the output through silence.
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(analyser);
  source.connect(meter);
  analyser.connect(mute).connect(context.destination);
  const track = stream.getAudioTracks()[0];
  Object.assign(audio, { stream, source, analyser, meter, mute, label: track?.label || 'the microphone' });
  if (track) track.onended = () => stop('The input went away.');
}

function close() {
  for (const track of audio.stream?.getTracks() ?? []) track.stop();
  audio.source?.disconnect();
  audio.analyser?.disconnect();
  audio.mute?.disconnect();
  Object.assign(audio, { stream: null, source: null, analyser: null, meter: null, mute: null });
}

async function start() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    say('This page can listen only when opened over https (or from localhost).', true);
    return;
  }
  listenButton.disabled = true;
  try {
    if (!audio.context) audio.context = new AudioContext({ latencyHint: 'interactive' });
    // Asked inside the touch: Safari starts sound only then.
    const resumed = audio.context.resume();
    await open();
    await resumed;
    view.rate = audio.context.sampleRate;
    resetArrays();
    audio.running = true;
    view.last = 0;
    listenButton.textContent = 'Stop';
    freezeButton.disabled = false;
    say(`Listening to ${audio.label} at ${thousands(view.rate)} Hz.${midiWords()}`);
    await listDevices();
    keepAwake();
    startMidi();
    schedule();
  } catch (error) {
    close();
    const name = error instanceof Error ? error.name : '';
    say(name === 'NotAllowedError' ? 'The microphone was not allowed. It can be allowed in the browser’s settings for this site.' : `The sound could not be started: ${error instanceof Error ? error.message : String(error)}`, true);
  } finally {
    listenButton.disabled = false;
  }
}

function stop(/** @type {string} */ words = 'Stopped.') {
  close();
  audio.running = false;
  view.held = false;
  freezeButton.setAttribute('aria-pressed', 'false');
  freezeButton.disabled = true;
  listenButton.textContent = 'Listen';
  void audio.context?.suspend();
  void audio.wakeLock?.release?.().catch(() => {});
  audio.wakeLock = null;
  say(words);
  schedule();
}

async function listDevices() {
  const all = await navigator.mediaDevices.enumerateDevices();
  const inputs = all.filter((device) => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default' && device.deviceId !== 'communications');
  const current = audio.stream?.getAudioTracks()[0]?.getSettings?.().deviceId ?? sourceSelect.value;
  const options = [new Option('The system’s own', '')];
  for (const [i, device] of inputs.entries()) options.push(new Option(device.label || `Input ${i + 1}`, device.deviceId));
  sourceSelect.replaceChildren(...options);
  sourceSelect.value = inputs.some((device) => device.deviceId === current) && sourceSelect.value !== '' ? current : sourceSelect.value;
  if (inputs.some((device) => device.deviceId === current)) sourceSelect.value = current;
}

async function keepAwake() {
  try {
    audio.wakeLock = await /** @type {any} */ (navigator).wakeLock?.request('screen');
  } catch {
    audio.wakeLock = null;
  }
}

function resetArrays() {
  view.db = new Float32Array(settings.size / 2).fill(-Infinity);
  view.hold = new Float32Array(settings.size / 2).fill(-Infinity);
  view.peaks = [];
  layout.map = null;
  showResolution();
}

// ————— MIDI, where the browser has it —————

let midiAsked = false;
let midiName = '';

function midiWords() {
  if (!('requestMIDIAccess' in navigator)) return ' This browser has no MIDI: touch a key on the strip to mark its partials.';
  return midiName ? ` MIDI from ${midiName}: a key played marks its partials.` : ' Touch a key on the strip to mark its partials.';
}

async function startMidi() {
  if (midiAsked || !('requestMIDIAccess' in navigator)) return;
  midiAsked = true;
  try {
    const access = await /** @type {any} */ (navigator).requestMIDIAccess();
    const attach = () => {
      /** @type {string[]} */
      const names = [];
      for (const input of access.inputs.values()) {
        names.push(input.name);
        input.onmidimessage = (/** @type {{ data: Uint8Array }} */ event) => {
          const [command = 0, key = 0, velocity = 0] = event.data;
          const kind = command & 0xf0;
          if (kind === 0x90 && velocity > 0) {
            view.midiDown.add(key);
            view.key = key;
            view.tableAt = 0;
          } else if (kind === 0x80 || kind === 0x90) view.midiDown.delete(key);
          schedule();
        };
      }
      midiName = names.join(', ');
      if (audio.running) say(`Listening to ${audio.label} at ${thousands(view.rate)} Hz.${midiWords()}`);
    };
    access.onstatechange = attach;
    attach();
  } catch {
    midiName = '';
  }
}

// ————— touches and keys —————

function pointer(/** @type {PointerEvent} */ event) {
  const box = canvas.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

canvas.addEventListener('pointerdown', (event) => {
  const at = pointer(event);
  if (at.y >= layout.stripTop - 4 && at.y <= layout.stripBottom + 14 && at.x >= layout.left) {
    const { key } = nearestKey(layout.axis.hz(at.x - layout.left), settings.a4);
    view.key = key === view.key || key < LOWEST || key > HIGHEST ? null : key;
    view.tableAt = 0;
    if (!audio.running || view.held) showTable();
  } else {
    view.cursor = at;
    canvas.setPointerCapture(event.pointerId);
  }
  schedule();
});
canvas.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'mouse' || canvas.hasPointerCapture(event.pointerId)) {
    const at = pointer(event);
    view.cursor = at.y < layout.stripTop - 4 || at.y > layout.stripBottom + 14 ? at : null;
    schedule();
  }
});
canvas.addEventListener('pointerleave', (event) => {
  if (event.pointerType === 'mouse') {
    view.cursor = null;
    schedule();
  }
});

listenButton.addEventListener('click', () => (audio.running ? stop() : void start()));
freezeButton.addEventListener('click', () => {
  view.held = !view.held;
  freezeButton.setAttribute('aria-pressed', String(view.held));
  view.last = 0;
  schedule();
});
window.addEventListener('keydown', (event) => {
  if (event.key === ' ' && audio.running && !(event.target instanceof HTMLElement && /^(SELECT|BUTTON)$/.test(event.target.tagName))) {
    event.preventDefault();
    freezeButton.click();
  } else if (event.key === 'Escape') {
    view.key = null;
    view.cursor = null;
    schedule();
  }
});

sourceSelect.addEventListener('change', async () => {
  try {
    localStorage.setItem(STORED, sourceSelect.value);
  } catch {
    // A browser that keeps nothing: the choice holds for this visit.
  }
  if (!audio.running) return;
  close();
  try {
    await open();
    say(`Listening to ${audio.label} at ${thousands(view.rate)} Hz.${midiWords()}`);
  } catch (error) {
    stop(`That input could not be opened: ${error instanceof Error ? error.message : String(error)}`);
  }
});
sizeSelect.addEventListener('change', () => {
  settings.size = Number(sizeSelect.value);
  if (audio.analyser) audio.analyser.fftSize = settings.size;
  resetArrays();
  schedule();
});
smoothingSelect.addEventListener('change', () => {
  settings.smoothing = Number(smoothingSelect.value);
  if (audio.analyser) audio.analyser.smoothingTimeConstant = settings.smoothing;
});
floorSelect.addEventListener('change', () => {
  settings.floor = Number(floorSelect.value);
  layout.map = null;
  schedule();
});
a4Select.addEventListener('change', () => {
  settings.a4 = Number(a4Select.value);
  layout.map = null;
  view.tableAt = 0;
  showResolution();
  if (!audio.running || view.held) showTable();
  schedule();
});
window.addEventListener('resize', () => schedule());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && audio.running) {
    void audio.context?.resume();
    void keepAwake();
    view.last = 0;
    schedule();
  }
});

// The input chosen last time, offered again once the inputs are listed.
try {
  const kept = localStorage.getItem(STORED);
  if (kept) sourceSelect.append(new Option('The input chosen last time', kept, true, true));
} catch {
  // Nothing kept.
}
showResolution();
schedule();
window.S5 = { view, settings, audio };
