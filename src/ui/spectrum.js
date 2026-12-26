/**
 * The page *Sound spectrum* (docs/UI.md §8), from *Technical*: what the listening hears
 * and what it makes of it, while it plays. A picture (the spectrum with the level a sound has
 * to pass and the room as it was measured, the keys of the piano under their frequencies, and
 * the last seconds of the spectrum running down), and beside it the keys that the newest strike
 * sounds like, and what became of a key touched on the strip, which is asked for as Practice
 * asks for the key it waits at.
 *
 * It draws what the listening shows of itself (`Seen`, src/input/listening.js) and measures
 * nothing. What it reckons with is in spectrum-plan.js.
 */

import { columnLevel, columnsOf, createAnswer, createEvening, createPlayed, heatAt, heatOf, HEARD, HIGHEST, isBlack, keyAcross, keySpan, logAxis, LOWEST, PICTURE, takesPlace } from './spectrum-plan.js';
import { MIDDLE_C } from './keys.js';
import { coloursOf, createNotices } from './sound-page.js';
import { keyName, shareText, spectrumAnswerText } from './text.js';

/** Room of the picture, px: left of it for the levels, over it, for the frequencies under the spectrum, the strip of keys, its names, and the space after. */
const ROOM = Object.freeze({ left: 40, top: 12, scale: 24, keys: 30, names: 22, foot: 2 });
/** The spectrum's share of the picture's height. */
const SPECTRUM = 0.54;
/** The least a control measures (docs/UI.md §7), px. */
const TOUCH = 44;
const HZ = [30, 50, 100, 200, 500, 1000, 2000, 5000];
/** The highest frequency at which the app looks for a partial, Hz (`maxHz`, src/input/ear.js): beyond it the ground is darker. */
const HEARD_TO_HZ = 5500;

/** @typedef {import('../input/listening.js').Seen} Seen */

/**
 * @typedef {Object} Spectrum
 * @property {(by: { cable: boolean }) => void} open    the page is shown; `cable`: the keys played come by the cable as well
 * @property {() => void} close   it is left
 * @property {(seen: Seen) => void} see   one look at the listening
 * @property {(event: import('../input/source.js').InputEvent) => void} key   a key played by the cable
 * @property {(said: { text: string, again: boolean }) => void} status   what stands in the way of listening, empty where nothing does; `again`: it can be asked for again
 * @property {() => void} clipped   the sound is louder than the input can take
 * @property {(used: { tuning: string, learned: string }) => void} uses   what the listening goes by, in words
 */

/**
 * @param {Object} with_
 * @param {HTMLElement} with_.root
 * @param {(times: number | null) => void} with_.watch   the listening is watched through a window so many times its own; null: no more
 * @param {(pitch: number | null) => void} with_.ask     a key is asked for as Practice asks, or none
 * @returns {Spectrum}
 */
export function createSpectrum({ root, watch, ask }) {
  const part = (/** @type {string} */ id) => /** @type {HTMLElement} */ (root.querySelector(`#spectrum-${id}`));
  const canvas = /** @type {HTMLCanvasElement} */ (part('picture'));
  const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const strip = part('keys');
  /** The waterfall: its rows in a ring, the newest at `head`. */
  const fall = document.createElement('canvas');
  const fallPen = /** @type {CanvasRenderingContext2D} */ (fall.getContext('2d'));

  /** What the player set; as it was left while the app is open. */
  const set = { window: 1, smooth: false, floor: -130 };
  let shown = false;
  let cable = false;
  /** @type {number | null} the key touched */
  let touched = null;
  /** @type {import('./spectrum-plan.js').Strike | null} the strike whose keys are listed */
  let listed = null;
  const answer = createAnswer();
  const evening = createEvening();
  const played = createPlayed();
  /** @type {Seen | null} the newest look, and its spectrum as it is drawn */
  let last = null;
  /** @type {Float32Array | null} */
  let line = null;
  let drawing = 0;
  const notices = createNotices(part);

  /** What the picture is measured by; null until it has a size. */
  let layout = /** @type {ReturnType<typeof measured>} */ (null);
  /** @type {import('./sound-page.js').Colours} */
  let colours = { paper: '', desk: '', ink: '', graphite: '', rule: '', red: '', heard: '', white: '', black: '', font: '', name: '', remark: '' };
  /** @type {Uint8ClampedArray} */
  let heat = new Uint8ClampedArray(768);

  /** The colours of the paper that lies there. */
  function readColours() {
    const style = getComputedStyle(root);
    const token = (/** @type {string} */ name) => style.getPropertyValue(name).trim();
    colours = coloursOf(root);
    heat = heatOf([token('--paper'), token('--heat-faint'), token('--heat-loud'), token('--ink')]);
  }

  /** Where everything lies in the picture, in px of the page. */
  function measured() {
    const { width, height } = canvas.getBoundingClientRect();
    if (width < 200 || height < 200) return null;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const wide = width - ROOM.left - 1;
    const bottom = Math.round(height * SPECTRUM);
    const keysTop = bottom + ROOM.scale;
    const keysBottom = keysTop + ROOM.keys;
    const fallTop = keysBottom + ROOM.names;
    // One column for every pixel of the screen.
    fall.width = Math.floor(wide * ratio);
    fall.height = Math.max(1, Math.floor(height - fallTop - ROOM.foot));
    const axis = logAxis(wide);
    const low = keySpan(axis, LOWEST).from;
    const high = keySpan(axis, HIGHEST).to;
    Object.assign(strip.style, { left: `${ROOM.left + low}px`, width: `${high - low}px`, top: `${(keysTop + keysBottom - TOUCH) / 2}px`, height: `${TOUCH}px` });
    return { width, height, ratio, wide, bottom, keysTop, keysBottom, fallTop, axis, fine: logAxis(fall.width), columns: /** @type {ReturnType<typeof columnsOf> | null} */ (null), columnsFor: 0, head: 0, rows: 0, rowAt: -1 };
  }

  /** The columns of a spectrum with its points so far apart. @param {NonNullable<typeof layout>} at @param {Float32Array} db @param {number} binHz */
  function columnsIn(at, db, binHz) {
    if (!at.columns || at.columnsFor !== binHz) {
      at.columns = columnsOf(at.fine, binHz, db.length);
      at.columnsFor = binHz;
    }
    return at.columns;
  }

  /** The waterfall goes on to this moment: as many rows as belong to the time since the last. @param {number} now   seconds of sound */
  function pour(now) {
    if (!layout || !line || !last) return;
    const row = Math.floor(now * PICTURE.rows);
    const count = layout.rowAt < 0 || row < layout.rowAt ? 1 : Math.min(fall.height, row - layout.rowAt);
    layout.rowAt = row;
    if (count === 0) return;
    const columns = columnsIn(layout, line, last.binHz);
    const picture = fallPen.createImageData(fall.width, 1);
    for (let x = 0; x < fall.width; x += 1) {
      const colour = heatAt(columnLevel(line, columns, x), set.floor) * 3;
      for (let c = 0; c < 3; c += 1) picture.data[x * 4 + c] = /** @type {number} */ (heat[colour + c]);
      picture.data[x * 4 + 3] = 255;
    }
    for (let i = 0; i < count; i += 1) {
      layout.head = (layout.head + fall.height - 1) % fall.height;
      fallPen.putImageData(picture, 0, layout.head);
    }
    layout.rows = Math.min(fall.height, layout.rows + count);
  }

  function draw() {
    drawing = 0;
    if (!shown || !layout) return;
    const { width, ratio, wide, bottom, keysBottom, fallTop, axis } = layout;
    const { left, top } = ROOM;
    const x = (/** @type {number} */ hz) => left + axis.x(hz);
    const y = (/** @type {number} */ db) => top + Math.min(1, Math.max(0, db / set.floor)) * (bottom - top);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, layout.height);
    pen.font = colours.font;
    pen.lineWidth = 1;
    pen.setLineDash([]);

    // The ground: beyond the highest partial the app looks at it is darker; the levels, and the frequencies under it.
    pen.fillStyle = colours.desk;
    pen.globalAlpha = 0.55;
    pen.fillRect(x(HEARD_TO_HZ), top, left + wide - x(HEARD_TO_HZ), bottom - top);
    pen.globalAlpha = 1;
    pen.strokeStyle = colours.rule;
    pen.fillStyle = colours.graphite;
    pen.textAlign = 'right';
    pen.textBaseline = 'middle';
    pen.beginPath();
    for (let db = 0; db >= set.floor; db -= 20) {
      const at = Math.round(y(db)) + 0.5;
      pen.moveTo(left, at);
      pen.lineTo(left + wide, at);
      pen.fillText(db ? `−${-db}` : '0 dB', left - 8, at);
    }
    pen.textBaseline = 'top';
    pen.fillText('Hz', left - 8, bottom + 4);
    pen.textAlign = 'center';
    for (const hz of HZ) {
      const at = Math.round(x(hz)) + 0.5;
      pen.moveTo(at, top);
      pen.lineTo(at, bottom);
      pen.fillText(hz >= 1000 ? `${hz / 1000}k` : String(hz), at, bottom + 4);
    }
    pen.stroke();

    if (last && line) drawSound(last, line, x, y);
    drawKeys();

    // The waterfall, from the ring: the newest row at the top.
    const { head } = layout;
    const { height } = fall;
    if (layout.rows > 0) {
      const first = Math.min(layout.rows, height - head);
      pen.imageSmoothingEnabled = false;
      pen.drawImage(fall, 0, head, fall.width, first, left, fallTop, wide, first);
      if (layout.rows > first) pen.drawImage(fall, 0, 0, fall.width, layout.rows - first, left, fallTop + first, wide, layout.rows - first);
    }
    pen.fillStyle = colours.graphite;
    pen.textAlign = 'right';
    pen.textBaseline = 'top';
    pen.fillText('now', left - 8, fallTop);
    pen.textBaseline = 'bottom';
    pen.fillText(`−${Math.round(height / PICTURE.rows)} s`, left - 8, fallTop + height);
    pen.fillStyle = colours.graphite;
    pen.textAlign = 'center';
    pen.textBaseline = 'top';
    for (let key = 24; key <= HIGHEST; key += 12) {
      const { from, to } = keySpan(axis, key);
      pen.fillText(keyName(key), left + (from + to) / 2, keysBottom + 4);
    }
  }

  /**
   * The spectrum, and what the app holds against it.
   * @param {Seen} seen @param {Float32Array} db @param {(hz: number) => number} x @param {(db: number) => number} y
   */
  function drawSound(seen, db, x, y) {
    const at = /** @type {NonNullable<typeof layout>} */ (layout);
    const { left, top } = ROOM;
    const columns = columnsIn(at, db, seen.binHz);
    const wave = new window.Path2D();
    for (let c = 0; c < fall.width; c += 1) wave.lineTo(left + c / at.ratio, y(columnLevel(db, columns, c)));
    const under = new window.Path2D(wave);
    under.lineTo(left + (fall.width - 1) / at.ratio, at.bottom);
    under.lineTo(left, at.bottom);
    pen.fillStyle = colours.ink;
    pen.globalAlpha = 0.07;
    pen.fill(under);
    pen.globalAlpha = 1;

    if (seen.room) {
      const { low, db: room } = seen.room;
      pen.beginPath();
      room.forEach((level, i) => pen.lineTo(x(Math.max(PICTURE.lowHz, (low + i) * seen.binHz)), y(level)));
      pen.strokeStyle = colours.graphite;
      pen.setLineDash([3, 3]);
      pen.stroke();
      pen.setLineDash([]);
    }
    if (seen.counts) {
      pen.beginPath();
      for (const { from, to, db: level } of seen.counts) {
        pen.lineTo(x(from), y(level));
        pen.lineTo(x(to), y(level));
      }
      pen.strokeStyle = colours.red;
      pen.lineWidth = 1.25;
      pen.stroke();
    }
    pen.strokeStyle = colours.ink;
    pen.lineWidth = 1.4;
    pen.lineJoin = 'round';
    pen.stroke(wave);

    const key = seen.touched;
    if (!key || key.pitch !== touched) return;
    pen.textAlign = 'center';
    pen.lineWidth = 1;
    let numbered = -Infinity;
    for (const partial of key.partials) {
      const over = x(partial.hz);
      pen.strokeStyle = colours.red;
      pen.globalAlpha = 0.5;
      pen.setLineDash([2, 3]);
      pen.beginPath();
      pen.moveTo(over, top + 16);
      pen.lineTo(over, at.bottom);
      pen.stroke();
      pen.setLineDash([]);
      pen.globalAlpha = 1;
      pen.fillStyle = colours.red;
      pen.textBaseline = 'top';
      // The high partials of a low key lie close: a number is left out where it would run into the last.
      if (over - numbered > 12) {
        pen.fillText(String(partial.k), over, top + 2);
        numbered = over;
      }
      if (partial.db === null) continue;
      pen.beginPath();
      pen.arc(over, y(partial.db), 3.8, 0, 2 * Math.PI);
      pen.fillStyle = partial.clear ? colours.red : colours.paper;
      pen.fill();
      pen.stroke();
    }
    pen.fillStyle = colours.ink;
    pen.textBaseline = 'bottom';
    // Its name stands over its fundamental, clear of what is loud beside it.
    const about = { from: at.axis.x(key.hz) - 8, to: at.axis.x(key.hz) + 8 };
    let loudest = set.floor;
    for (let c = Math.max(0, Math.round(about.from * at.ratio)); c < Math.min(fall.width, about.to * at.ratio); c += 1) loudest = Math.max(loudest, columnLevel(db, columns, c));
    pen.fillText(keyName(key.pitch), x(key.hz), Math.max(top + 32, y(loudest) - 8));
  }

  /** The strip of keys: those the last strike sounds like by their shares, the one touched, those played by the cable. */
  function drawKeys() {
    const { axis, keysTop, keysBottom } = /** @type {NonNullable<typeof layout>} */ (layout);
    const { left } = ROOM;
    const height = keysBottom - keysTop;
    const heard = new Map(listed?.keys.map((key) => [key.pitch, key.share]));
    for (let key = LOWEST; key <= HIGHEST; key += 1) {
      const { from, to } = keySpan(axis, key);
      pen.fillStyle = isBlack(key) ? colours.black : colours.white;
      pen.fillRect(left + from, keysTop, to - from, height);
      const share = heard.get(key) ?? 0;
      if (share >= 0.02) {
        pen.fillStyle = colours.heard;
        pen.globalAlpha = Math.min(1, 0.25 + share * 1.5);
        pen.fillRect(left + from, keysTop, to - from, height);
        pen.globalAlpha = 1;
      }
      if (!isBlack(key) && !isBlack(key + 1) && key < HIGHEST) {
        pen.fillStyle = colours.rule;
        pen.fillRect(left + to - 0.5, keysTop, 1, height);
      }
    }
    const ends = { from: keySpan(axis, LOWEST).from, to: keySpan(axis, HIGHEST).to };
    pen.strokeStyle = colours.rule;
    pen.lineWidth = 1;
    pen.strokeRect(left + ends.from - 0.5, keysTop - 0.5, ends.to - ends.from + 1, height + 1);
    if (cable) {
      pen.fillStyle = colours.ink;
      for (const key of played.keys()) {
        const { from, to } = keySpan(axis, key);
        const middle = left + (from + to) / 2;
        pen.beginPath();
        pen.moveTo(middle - 4, keysTop - 8);
        pen.lineTo(middle + 4, keysTop - 8);
        pen.lineTo(middle, keysTop - 2);
        pen.closePath();
        pen.fill();
      }
    }
    if (touched !== null) {
      const { from, to } = keySpan(axis, touched);
      pen.strokeStyle = colours.red;
      pen.lineWidth = 2;
      pen.strokeRect(left + from - 1, keysTop - 1, to - from + 2, height + 2);
    }
  }

  const drawSoon = () => {
    if (shown && !drawing) drawing = requestAnimationFrame(draw);
  };

  const rows = Array.from({ length: HEARD.listed }, () => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    const bar = document.createElement('i');
    const share = document.createElement('span');
    row.append(name, bar, share);
    return { row, name, bar, share };
  });
  part('heard').replaceChildren(...rows.map((one) => one.row));
  function paintHeard() {
    part('none').hidden = listed !== null;
    rows.forEach(({ row, name, bar, share }, i) => {
      const key = listed?.keys[i];
      const there = key !== undefined && key.share >= 0.005;
      row.toggleAttribute('data-empty', !there);
      name.textContent = there ? keyName(key.pitch) : '';
      share.textContent = there ? shareText(key.share) : '';
      bar.style.setProperty('--share', String(there ? key.share : 0));
    });
  }

  /** @type {import('./spectrum-plan.js').Answer} */
  let answered = { state: 'asked', after: null, like: null };
  function paintTouched() {
    part('touched-name').textContent = touched === null ? 'A key' : `${keyName(touched)}, touched`;
    const text = spectrumAnswerText(touched, answered);
    if (part('answer').textContent !== text) part('answer').textContent = text;
    strip.setAttribute('aria-valuenow', String(touched ?? MIDDLE_C));
    strip.setAttribute('aria-valuetext', touched === null ? 'no key' : keyName(touched));
  }

  /** @param {number | null} pitch */
  function touch(pitch) {
    if (pitch === touched) return;
    touched = pitch;
    answer.ask();
    answered = { state: 'asked', after: null, like: null };
    ask(pitch);
    paintTouched();
    drawSoon();
  }

  // A finger on the strip takes the key under it, and slides on to others; a touch on the key touched lets it go.
  const under = (/** @type {PointerEvent} */ event) => keyAcross(/** @type {NonNullable<typeof layout>} */ (layout).axis, event.clientX - canvas.getBoundingClientRect().left - ROOM.left);
  let letGo = false;
  strip.addEventListener('pointerdown', (event) => {
    if (!layout) return;
    strip.setPointerCapture(event.pointerId);
    letGo = under(event) === touched;
    touch(under(event));
  });
  strip.addEventListener('pointermove', (event) => {
    if (!layout || !strip.hasPointerCapture(event.pointerId)) return;
    const pitch = under(event);
    if (pitch !== touched) letGo = false;
    touch(pitch);
  });
  strip.addEventListener('pointerup', () => letGo && touch(null));
  strip.addEventListener('keydown', (event) => {
    const by = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
    if (by === 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    touch(touched === null ? MIDDLE_C : Math.max(LOWEST, Math.min(HIGHEST, touched + by)));
  });

  /** The words the player sets the picture by. */
  function paintSet() {
    for (const choice of /** @type {NodeListOf<HTMLButtonElement>} */ (root.querySelectorAll('[data-look] button'))) {
      const key = /** @type {HTMLElement} */ (choice.closest('[data-look]')).dataset.look;
      const now = key === 'window' ? String(set.window) : key === 'smooth' ? String(set.smooth) : String(set.floor);
      choice.setAttribute('aria-pressed', String(choice.dataset.value === now));
    }
    // What the app holds against its own spectrum it does not hold against another.
    root.toggleAttribute('data-longer', set.window !== 1);
  }
  root.addEventListener('click', (event) => {
    const choice = event.target instanceof Element ? /** @type {HTMLButtonElement | null} */ (event.target.closest('[data-look] button')) : null;
    if (!choice) return;
    const key = /** @type {HTMLElement} */ (choice.closest('[data-look]')).dataset.look;
    const value = choice.dataset.value ?? '';
    if (key === 'window') {
      set.window = Number(value);
      watch(set.window);
    } else if (key === 'smooth') set.smooth = value === 'true';
    else set.floor = Number(value);
    paintSet();
    drawSoon();
  });

  const sized = new ResizeObserver(() => {
    if (!shown) return;
    layout = measured();
    draw();
  });
  sized.observe(canvas);

  return {
    open(by) {
      shown = true;
      cable = by.cable;
      last = null;
      line = null;
      listed = null;
      touched = null;
      played.forget();
      part('lines-played').hidden = !cable;
      readColours();
      layout = measured();
      paintSet();
      paintHeard();
      paintTouched();
      draw();
      watch(set.window);
    },

    close() {
      if (!shown) return;
      shown = false;
      watch(null);
      ask(null);
      last = null;
      line = null;
    },

    see(seen) {
      if (!shown) return;
      last = seen;
      line = evening.next(seen.db, seen.at, set.smooth);
      if (seen.strike && takesPlace(listed, seen.strike)) {
        listed = seen.strike;
        paintHeard();
      }
      if (touched !== null) {
        const mine = seen.taken?.pitches.includes(touched) ? seen.taken : null;
        answered = answer.hear({ at: seen.at, strike: seen.strike, taken: mine });
        // Asked for again, as Practice does where the same note comes twice.
        if (seen.taken) ask(touched);
        paintTouched();
      }
      const known = seen.room !== null;
      if (set.window === 1) root.toggleAttribute('data-room', known);
      pour(seen.at);
      drawSoon();
    },

    key(event) {
      if (!shown || !cable || !('pitch' in event)) return;
      played.key(event);
      drawSoon();
    },

    status: notices.status,

    clipped() {
      if (shown) notices.clipped();
    },

    uses({ tuning, learned }) {
      part('tuning').textContent = tuning;
      part('learned').textContent = learned;
    },
  };
}
