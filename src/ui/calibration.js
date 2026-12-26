/**
 * The page *Calibration*, from *Technical* (docs/UI.md §8): the piano's keys, the key to play
 * marked on them, and over the keys a dot for each that was played, as high as it sounds, in the
 * band where the app listens. First the seven Cs on the whole piano, then, for whoever goes on,
 * key by key over three octaves at a time.
 *
 * What is asked for, and what becomes of a key heard, is src/input/calibration.js; this module
 * draws it and hands on what is touched. The microphone, the settings and the file are the app's.
 */

import { createCalibration } from '../input/calibration.js';
import { pitchOfA, RUN_KEYS, tuningOf } from '../input/tuning.js';
import { keyUnder, layKeys, layPiano, PLAN, reachOf } from './calibration-plan.js';
import { MIDDLE_C } from './keys.js';
import { coloursOf, createNotices } from './sound-page.js';
import { HIGHEST, LOWEST } from './spectrum-plan.js';
import { calibrationText, keyName } from './text.js';
import { writeWord } from './words.js';

/** The keys' length: this share of the picture's height, within these bounds, px. */
const KEYS = Object.freeze({ share: 0.26, least: 84, most: 136 });
/** Room, px: over the keys, and at the top of the picture. */
const ROOM = Object.freeze({ over: 20, top: 12 });
/** A remark in the picture: its height, and how far it stands from the edge, px. */
const REMARK = Object.freeze({ height: 16, inset: 4 });
/** The gold on a key that was played, of its length. */
const GOLD = 0.15;

/** @typedef {import('../input/tuning.js').KeptTuning} KeptTuning */
/** @typedef {import('../input/calibration.js').CalibrationState} CalibrationState */
/** @typedef {import('./calibration-plan.js').LaidKey} LaidKey */

/**
 * @typedef {Object} CalibrationPage
 * @property {() => void} open    the page is shown
 * @property {() => void} close   it is left: a run of the seven Cs that is not through has changed nothing
 * @property {() => void} away    the app is put away: the same, and the page begins anew
 * @property {(key: import('../input/calibration.js').KeyMeasured) => void} hear   a key was measured
 * @property {(level: import('../input/listening.js').Level) => void} level
 * @property {import('./sound-page.js').Notices['status']} status
 * @property {() => void} clipped
 */

/**
 * @param {Object} with_
 * @param {HTMLElement} with_.root
 * @param {() => KeptTuning | null} with_.kept             what is kept of the calibration before
 * @param {(kept: KeptTuning | null) => void} with_.keep   it has changed
 * @param {(pitch: number | null, teaches: boolean) => void} with_.measure   this key is listened for, or none; `teaches`: the learned notes learn it
 * @param {{ begin: () => void, giveBack: () => void }} with_.notes   the learned notes are begun anew with the seven Cs, and given back where the run comes to nothing
 * @param {(on: boolean) => void} with_.record             the sound is kept from now on, or no longer
 * @param {() => Promise<string>} with_.save               the file is handed over; what is said of it
 * @returns {CalibrationPage}
 */
export function createCalibrationPage({ root, kept, keep, measure, notes, record, save }) {
  const part = (/** @type {string} */ id) => /** @type {HTMLElement} */ (root.querySelector(`#calibration-${id}`));
  const canvas = /** @type {HTMLCanvasElement} */ (part('picture'));
  const strip = /** @type {HTMLCanvasElement} */ (part('strip'));
  const field = part('keys');
  const notices = createNotices((name) => part(name === 'again' ? 'ask-again' : name));
  let shown = false;
  let run = createCalibration(null);
  /** Whether the learned notes were begun anew for the run that is on. */
  let teaching = false;
  /** What is said of the file, until something else happens. */
  let said = '';
  /** @type {{ keys: LaidKey[], top: number, length: number } | null} where the keys lie in the picture */
  let layout = null;

  // ── What is said, and what can be touched ──

  function paint() {
    const now = run.state();
    const line = tuningOf(run.kept())?.line ?? null;
    const words = calibrationText(now, { hz: line && pitchOfA(line), at: run.kept()?.at ?? null, now: Date.now() });
    const write = (/** @type {string} */ id, /** @type {string} */ text) => {
      if (part(id).textContent !== text) part(id).textContent = text;
      part(id).hidden = text === '';
    };
    write('label', words.label);
    write('key', words.key);
    part('ask').hidden = words.key === '';
    write('head', words.head);
    write('say', words.say);
    write('foot', said || words.foot);

    const { asked, touched, forgetting, part: at, last } = now;
    const asks = asked !== null && touched === null && !forgetting;
    const rests = asked === null && touched === null && !forgetting;
    const back = part('back');
    if (last !== null) writeWord(back, `‹ ${keyName(last)} again`);
    /** @type {Record<string, boolean>} */
    const there = {
      back: asks && last !== null,
      skip: asks,
      again: touched !== null,
      forget: touched !== null && now.forgettable,
      on: touched !== null,
      single: rests && at === 'cs' && line !== null,
      lower: rests && now.lower,
      higher: rests && now.higher,
      'forget-yes': forgetting,
      'forget-no': forgetting,
      anew: rests && at === 'cs',
      'forget-all': rests && now.single > 0,
      save: rests && at === 'keys',
    };
    const held = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement : null;
    for (const [id, is] of Object.entries(there)) part(id).hidden = !is;
    // The word that was touched has gone: the keyboard goes on from the keys.
    if (held && !held.checkVisibility()) field.focus({ preventScroll: true });

    const name = touched ?? asked;
    field.setAttribute('aria-valuenow', String(name ?? MIDDLE_C));
    field.setAttribute('aria-valuetext', name === null ? 'no key' : `${keyName(name)}, ${touched === null ? 'to play' : 'touched'}`);
    draw(now);
  }

  // ── The picture ──

  /** @param {HTMLCanvasElement} on @returns {{ pen: CanvasRenderingContext2D, width: number, height: number } | null} the canvas, empty and as large as it is seen */
  function sheet(on) {
    const { width, height } = on.getBoundingClientRect();
    if (width < 40 || height < 8) return null;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    on.width = Math.round(width * ratio);
    on.height = Math.round(height * ratio);
    const pen = /** @type {CanvasRenderingContext2D} */ (on.getContext('2d'));
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    return { pen, width, height };
  }

  /**
   * The keys, those played with gold at their front end.
   * @param {CanvasRenderingContext2D} pen @param {import('./sound-page.js').Colours} ink @param {readonly LaidKey[]} keys
   * @param {{ top: number, length: number, played: ReadonlySet<number>, gold: number, line: number }} how
   */
  function drawKeys(pen, ink, keys, { top, length, played, gold, line }) {
    for (const black of [false, true]) {
      for (const key of keys) {
        if (key.black !== black) continue;
        const long = black ? length * PLAN.blackLength : length;
        pen.fillStyle = black ? ink.black : ink.white;
        pen.fillRect(key.x, top, key.width, long);
        if (played.has(key.pitch)) {
          pen.fillStyle = ink.heard;
          const deep = Math.min(long, (black && gold < 1 ? gold * 0.8 : gold) * length);
          pen.fillRect(key.x, top + long - deep, key.width, deep);
        }
        pen.strokeStyle = ink.rule;
        pen.lineWidth = line;
        pen.strokeRect(key.x, top, key.width, long);
      }
    }
  }

  /** The edge of a key as it lies between its neighbours. @param {CanvasRenderingContext2D} pen @param {readonly LaidKey[]} keys @param {number} i @param {number} top @param {number} length */
  function edgeOf(pen, keys, i, top, length) {
    const key = /** @type {LaidKey} */ (keys[i]);
    const before = keys[i - 1];
    const after = keys[i + 1];
    const [left, right, foot] = [key.x + 1.5, key.x + key.width - 1.5, top + (key.black ? length * PLAN.blackLength : length) - 1.5];
    const neck = top + length * PLAN.blackLength + 1.5;
    const from = !key.black && before?.black ? before.x + before.width + 1.5 : left;
    const to = !key.black && after?.black ? after.x - 1.5 : right;
    pen.beginPath();
    pen.moveTo(from, top + 1.5);
    pen.lineTo(to, top + 1.5);
    if (to !== right) {
      pen.lineTo(to, neck);
      pen.lineTo(right, neck);
    }
    pen.lineTo(right, foot);
    pen.lineTo(left, foot);
    if (from !== left) {
      pen.lineTo(left, neck);
      pen.lineTo(from, neck);
    }
    pen.closePath();
  }

  /** @param {CalibrationState} now */
  function draw(now) {
    if (!shown) return;
    const ink = coloursOf(root);
    drawStrip(now, ink);
    const on = sheet(canvas);
    if (!on) return;
    const { pen, width, height } = on;
    const { dots, line, stretch, asked, touched, known } = now;
    const keys = stretch ? layKeys(stretch.low, stretch.high, width - 1) : layPiano(width - 1);
    for (const key of keys) for (const side of /** @type {const} */ (['x', 'mid', 'from', 'to'])) key[side] += 0.5;
    const length = Math.min(KEYS.most, Math.max(KEYS.least, height * KEYS.share));
    const top = height - length - 0.5;
    layout = { keys, top, length };

    // How high a number of cents lies: concert pitch in the middle.
    const [highest, lowest] = [ROOM.top, top - ROOM.over];
    const lineAt = (/** @type {number} */ pitch) => line?.cents[pitch - LOWEST] ?? 0;
    const listensAt = (/** @type {number} */ pitch) => (dots.get(pitch)?.own ? /** @type {{ cents: number }} */ (dots.get(pitch)).cents : lineAt(pitch));
    const reach = reachOf([...keys.flatMap(({ pitch }) => [listensAt(pitch) - PLAN.reachCents, listensAt(pitch) + PLAN.reachCents]), ...[...dots.values()].map((dot) => dot.cents)]);
    const y = (/** @type {number} */ cents) => (highest + lowest) / 2 - (cents / reach) * ((lowest - highest) / 2);

    // The band where the app listens, paler where no key has told yet; and the curve in it.
    pen.fillStyle = ink.red;
    for (const told of [true, false]) {
      pen.globalAlpha = told ? 0.17 : 0.07;
      pen.beginPath();
      for (const key of keys) {
        if (key.pitch <= known !== told) continue;
        pen.rect(key.from, y(listensAt(key.pitch) + PLAN.reachCents), key.to - key.from, y(-PLAN.reachCents) - y(PLAN.reachCents));
      }
      pen.fill();
    }
    pen.globalAlpha = 1;
    pen.lineWidth = 1;
    pen.strokeStyle = ink.graphite;
    pen.globalAlpha = 0.5;
    pen.setLineDash([3, 4]);
    pen.beginPath();
    pen.moveTo(0, y(0));
    pen.lineTo(width, y(0));
    pen.stroke();
    pen.setLineDash([]);
    pen.globalAlpha = 1;
    if (line) {
      pen.strokeStyle = ink.red;
      pen.lineWidth = 1.25;
      pen.beginPath();
      for (const key of keys) if (key.pitch <= known) pen.lineTo(key.mid, y(lineAt(key.pitch)));
      pen.stroke();
    }

    // What the picture means, in the remarks' italics, at its right edge; left out where a dot, the curve or another line of it lies there.
    pen.font = ink.remark;
    pen.fillStyle = ink.graphite;
    pen.textAlign = 'right';
    pen.textBaseline = 'top';
    /** @type {{ from: number, to: number }[]} */
    const written = [];
    const remark = (/** @type {string} */ text, /** @type {number} */ from, /** @type {number} */ inset = REMARK.inset) => {
      const [left, to] = [width - inset - pen.measureText(text).width - 8, from + REMARK.height];
      const stands = (/** @type {number} */ at) => at > from - 6 && at < to + 6;
      const meets = keys.some(({ pitch, mid }) => mid > left && ((dots.has(pitch) && stands(y(/** @type {{ cents: number }} */ (dots.get(pitch)).cents))) || (line !== null && pitch <= known && stands(y(lineAt(pitch))))));
      if (meets || written.some((one) => from < one.to && to > one.from)) return false;
      written.push({ from, to });
      pen.fillText(text, width - inset, from);
      return true;
    };
    remark('higher', highest, 0);
    remark('lower', lowest - REMARK.height, 0);
    remark('where the app listens', y(lineAt(/** @type {LaidKey} */ (keys.at(-1)).pitch) - PLAN.reachCents) - REMARK.height - 4);
    if (!remark('concert pitch', y(0) - REMARK.height - 1)) remark('concert pitch', y(0) + 3);

    // The key to play, and the way up from it.
    const askedAt = touched === null && !now.forgetting ? keys.findIndex((key) => key.pitch === asked) : -1;
    if (askedAt >= 0) {
      const { mid } = /** @type {LaidKey} */ (keys[askedAt]);
      const open = dots.get(/** @type {number} */ (asked));
      pen.strokeStyle = ink.red;
      pen.lineWidth = 1.25;
      pen.setLineDash([2, 5]);
      pen.beginPath();
      pen.moveTo(mid, top - 4);
      pen.lineTo(mid, open ? y(open.cents) + 7 : highest + 16);
      pen.stroke();
      pen.setLineDash([]);
    }

    for (const key of keys) {
      const dot = dots.get(key.pitch);
      if (!dot) continue;
      const small = !stretch && !RUN_KEYS.includes(key.pitch);
      const out = dot.own || dot.open;
      if (out) {
        pen.strokeStyle = ink.ink;
        pen.lineWidth = 1;
        pen.beginPath();
        pen.moveTo(key.mid, y(lineAt(key.pitch)));
        pen.lineTo(key.mid, y(dot.cents));
        pen.stroke();
      }
      pen.beginPath();
      pen.arc(key.mid, y(dot.cents), small ? (out ? 4 : 2.5) : out ? 5.5 : 4.5, 0, 2 * Math.PI);
      pen.fillStyle = dot.open ? ink.paper : dot.own ? ink.red : ink.ink;
      pen.fill();
      if (dot.open) {
        pen.strokeStyle = ink.red;
        pen.lineWidth = 2;
        pen.stroke();
      }
      const isTouched = key.pitch === touched;
      if (isTouched) {
        pen.strokeStyle = ink.red;
        pen.lineWidth = 1.75;
        pen.beginPath();
        pen.arc(key.mid, y(dot.cents), 11, 0, 2 * Math.PI);
        pen.stroke();
      }
      if (out || isTouched) {
        // Its name beside it: on the left where the way up from the next key or the picture's edge is on the right.
        const left = key.pitch + 1 === asked || key.mid > width - 48;
        pen.font = ink.name;
        pen.fillStyle = ink.ink;
        pen.textBaseline = 'middle';
        pen.textAlign = left ? 'right' : 'left';
        pen.fillText(keyName(key.pitch), key.mid + (left ? -1 : 1) * (isTouched ? 16 : 11), y(dot.cents));
      }
    }

    drawKeys(pen, ink, keys, { top, length, played: new Set([...dots].filter(([, dot]) => !dot.open).map(([pitch]) => pitch)), gold: GOLD, line: 1 });
    if (askedAt >= 0) {
      const { black } = /** @type {LaidKey} */ (keys[askedAt]);
      edgeOf(pen, keys, askedAt, top, length);
      pen.fillStyle = ink.red;
      pen.globalAlpha = black ? 0.55 : 0.16;
      pen.fill();
      pen.globalAlpha = 1;
      pen.strokeStyle = ink.red;
      pen.lineWidth = 2.5;
      pen.stroke();
    }
    // Every C has its name, over the gold.
    pen.font = ink.font;
    pen.fillStyle = ink.black;
    pen.textAlign = 'center';
    pen.textBaseline = 'bottom';
    for (const key of keys) if (key.pitch % 12 === 0) pen.fillText(keyName(key.pitch), key.mid, top + length * (1 - GOLD) - 4);
  }

  /** The whole piano, small, with the stretch that is played framed. @param {CalibrationState} now @param {import('./sound-page.js').Colours} ink */
  function drawStrip({ stretch }, ink) {
    strip.hidden = stretch === null;
    if (!stretch) return;
    const on = sheet(strip);
    if (!on) return;
    const { pen, width, height } = on;
    const keys = layPiano(width - 4);
    for (const key of keys) key.x += 2;
    const tuning = run.kept();
    const played = new Set([...(tuning?.keys ?? []), ...(tuning?.single ?? [])].map((key) => key.pitch));
    drawKeys(pen, ink, keys, { top: 3, length: height - 6, played, gold: 1, line: 0.5 });
    const [first, last] = [stretch.low, stretch.high].map((pitch) => /** @type {LaidKey} */ (keys[pitch - LOWEST]));
    if (!first || !last) return;
    pen.strokeStyle = ink.ink;
    pen.lineWidth = 1.25;
    pen.strokeRect(first.x - 1, 1, last.x + last.width - first.x + 2, height - 2);
  }

  // ── What is played and touched ──

  /** Something was done: what is kept is handed on, the key asked for is listened for, and the page says how it stands. */
  function changed() {
    const { asked, touched, forgetting, running, result, part: at } = run.state();
    if (teaching && !running) {
      teaching = false;
      if (!result?.through) notes.giveBack();
    }
    if (run.kept() !== kept()) keep(run.kept());
    const now = touched === null && !forgetting ? asked : null;
    measure(now, at === 'cs');
    // For the smoke test and for a look from the tablet's console.
    Object.assign(window, { pianoCalibration: { asked: now } });
    said = '';
    paint();
  }

  function begin() {
    if (!teaching) notes.begin();
    teaching = true;
    run.begin();
  }

  /** The page as it is opened: what is kept, or where nothing is, the first of the seven Cs. */
  function anew() {
    run = createCalibration(kept());
    if (!tuningOf(kept())) begin();
    changed();
  }

  /** A run that is on is broken off. */
  function breakOff() {
    if (teaching) notes.giveBack();
    teaching = false;
  }

  /** @type {Record<string, () => void>} */
  const words = {
    back: () => run.back(),
    skip: () => run.skip(),
    again: () => run.again(),
    forget: () => run.forget(),
    on: () => run.goOn(),
    single: () => run.keyByKey(),
    lower: () => run.move(-1),
    higher: () => run.move(1),
    'forget-all': () => run.forgetAll(),
    'forget-yes': () => run.forgetAll(true),
    'forget-no': () => run.keepAll(),
    anew: begin,
  };
  for (const [id, act] of Object.entries(words)) {
    part(id).addEventListener('click', () => {
      act();
      changed();
    });
  }
  part('save').addEventListener('click', async () => {
    said = await save();
    paint();
  });

  field.addEventListener('pointerup', (event) => {
    if (!layout) return;
    const box = canvas.getBoundingClientRect();
    const now = run.state();
    // On the whole piano the keys are small: a finger means one of the Cs, or a dot.
    const only = now.stretch ? null : [...new Set([...RUN_KEYS, ...now.dots.keys()])];
    const pitch = keyUnder(layout.keys, { x: event.clientX - box.left, y: event.clientY - box.top - layout.top }, layout.length, only);
    if (pitch !== null && run.touch(pitch)) changed();
  });
  // By the keyboard: from one key that was played to the next.
  field.addEventListener('keydown', (event) => {
    const by = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
    if (by === 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const { dots, touched, asked } = run.state();
    const from = touched ?? asked ?? (by > 0 ? LOWEST - 1 : HIGHEST + 1);
    const played = [...dots.keys()].filter((pitch) => (pitch - from) * by > 0).sort((a, b) => (a - b) * by);
    if (played[0] !== undefined && run.touch(played[0])) changed();
  });
  new ResizeObserver(() => draw(run.state())).observe(canvas);

  return {
    open() {
      shown = true;
      record(true);
      anew();
    },

    close() {
      if (!shown) return;
      shown = false;
      breakOff();
      measure(null, true);
      record(false);
    },

    away() {
      if (!shown || !run.state().running) return;
      breakOff();
      anew();
    },

    hear(key) {
      if (shown && run.hear(key, performance.now())) changed();
    },

    level(level) {
      if (shown && run.level(level)) paint();
    },

    status: notices.status,

    clipped() {
      if (shown) notices.clipped();
    },
  };
}
