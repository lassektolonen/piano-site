/**
 * The calibration of the app to the piano it listens to (the page *Calibration*, docs/UI.md §8):
 * which key is asked for, and what becomes of a key that was heard.
 *
 * It has two parts. **The seven Cs**, from the lowest up: the curve over all the keys is drawn
 * through them (tuning.js, `fitTuning`), and for most pianos that is enough. Then, for a piano
 * that has keys out of line with the others, **key by key**: a stretch of three octaves at a
 * time, always the next key up that has not been measured. A key that sounds near the curve is
 * noted and changes nothing. One that sounds far from it (`OWN`) is asked for once more, and
 * where the second strike agrees with the first the key has a place of its own from then on.
 *
 * Only a key that was measured counts (key-hearing.js): the calibration waits for the key it asks
 * for, and no other sound takes it on. What was measured can be measured again or forgotten, one
 * key or all of them.
 *
 * What came of it is kept as it comes (`kept`): the curve once its run is through, a key played
 * by itself at once. A run that is broken off changes nothing.
 *
 * Pure module: no DOM, no AudioContext. Untested on an acoustic piano, untested on device.
 */

import { fitTuning, offLine, OWN, RUN_KEYS, RUN_LEAST, tuningOf } from './tuning.js';

/** The stretches of the piano that are played key by key, from the left; above C7 a key is often not measured. */
export const STRETCHES = Object.freeze([
  { low: 24, high: 60 },
  { low: 48, high: 84 },
  { low: 60, high: 96 },
]);
/** The one that comes first: C3 to C6. */
export const FIRST_STRETCH = 1;

export const CALIBRATION = Object.freeze({
  loudDb: 15, // a level this far over the room's is something played
  loudTenths: 12, // for this many tenths of a second with no key read, it was not clear
  paceS: 2.5, // a key is taken to need so long until some have been played
  paceKeys: 5, // then the last so many say how long
  pauseS: 10, // a longer time between two keys was a pause
});

/** @typedef {import('./tuning.js').KeptTuning} KeptTuning */
/** @typedef {{ pitch: number, cents: number, stiffness: number | null, partials: number[] }} KeyMeasured */

/**
 * @typedef {Object} Dot   where a key sounds
 * @property {number} cents   against equal temperament
 * @property {boolean} own    it has a place of its own
 * @property {boolean} open   one strike says that it is out of line, and it is asked for once more
 */

/**
 * @typedef {Object} CalibrationState
 * @property {'cs' | 'keys'} part
 * @property {boolean} running          the seven Cs are being played
 * @property {number | null} asked      the key to play; null: none, the part is through
 * @property {number | null} touched    the key the player touched: nothing is listened for until they say what is to become of it
 * @property {boolean} forgetting       it was asked whether all the keys played one by one are to be forgotten
 * @property {{ low: number, high: number } | null} stretch   the keys that are played one by one; null: the whole piano is shown
 * @property {'far' | 'beside' | 'unclear' | null} again   why the key is asked for once more: it sounds far from the curve, it was the key beside it, nothing could be read
 * @property {number} off               with `far`: how far, cents
 * @property {number | null} placed     the key before the one asked for has just been given a place of its own
 * @property {number | null} last       the key measured last, which can be played again
 * @property {number} played            of the keys of this part, those measured
 * @property {number} of
 * @property {number | null} secondsLeft   about how long the rest will take; null: nothing is asked for
 * @property {Map<number, Dot>} dots
 * @property {import('./ear.js').Tuning | null} line   the curve, while the Cs are played the one they give so far; null: none yet
 * @property {number} known             up to this key the curve goes through keys that were measured
 * @property {number[]} own             the keys shown that have places of their own, rising
 * @property {number} single            how many keys were played one by one, on the whole piano
 * @property {{ through: boolean, used: number, odd: number[] } | null} result   the run of the Cs that has just ended; `through`: its curve is kept
 * @property {boolean} forgettable      the key touched can be forgotten
 * @property {boolean} lower            there is a stretch to the left of this one
 * @property {boolean} higher           and one to the right
 */

/**
 * @typedef {Object} Calibration
 * @property {() => CalibrationState} state
 * @property {() => KeptTuning | null} kept       what is kept now: another object once it has changed
 * @property {() => void} begin                   the seven Cs, from the first
 * @property {() => void} keyByKey                the first stretch of the piano, key by key
 * @property {(by: -1 | 1) => void} move          the stretch beside this one
 * @property {(key: KeyMeasured, at: number) => boolean} hear   a key was measured, at so many ms; whether it was the one asked for
 * @property {(level: { db: number, room: number }) => boolean} level   ten times a second; whether it says something new
 * @property {() => void} skip
 * @property {() => void} back                    the key measured last is asked for again
 * @property {(pitch: number) => boolean} touch   a key or its dot was touched; whether anything came of it
 * @property {() => void} again                   the key touched is asked for again
 * @property {() => void} forget                  the key touched is forgotten
 * @property {() => void} goOn                    the key touched stays as it is
 * @property {(sure?: boolean) => void} forgetAll  every key played one by one is forgotten, once it was said twice
 * @property {() => void} keepAll                 or is not
 */

/**
 * @param {KeptTuning | null} before   what is kept
 * @param {() => number} [now]         ms since 1970
 * @returns {Calibration}
 */
export function createCalibration(before, now = Date.now) {
  let kept = before;
  /** @type {'cs' | 'keys'} */
  let part = 'cs';
  let stretch = FIRST_STRETCH;
  /** @type {Map<number, KeyMeasured> | null} the Cs of the run that is on */
  let run = null;
  /** Whether one of them was measured or forgotten since it began. */
  let changed = false;
  /** @type {number | null} */
  let asked = null;
  /** @type {number | null} */
  let touched = null;
  let forgetting = false;
  /** @type {{ pitch: number, off: number } | null} the key asked for, struck once and out of line */
  let far = null;
  /** @type {'beside' | 'unclear' | null} */
  let trouble = null;
  /** @type {number | null} */
  let placed = null;
  /** @type {number[]} the keys measured since the part began, the newest last */
  let done = [];
  /** @type {Set<number>} */
  let skipped = new Set();
  /** @type {CalibrationState['result']} */
  let result = null;
  /** For how many tenths of a second something has sounded; −1: not counted yet, the key before may still ring. */
  let loud = -1;
  /** @type {number[]} seconds from one key to the next, the newest last */
  let paces = [];
  /** @type {number | null} */
  let heardAt = null;

  const single = () => kept?.single ?? [];
  const span = () => /** @type {{ low: number, high: number }} */ (STRETCHES[stretch]);
  const keysHere = () => (part === 'cs' ? RUN_KEYS : Array.from({ length: span().high - span().low + 1 }, (_, i) => span().low + i));
  /** @param {number} pitch */
  const measured = (pitch) => (run ? run.has(pitch) : (kept?.keys.some((key) => key.pitch === pitch) ?? false) || single().some((key) => key.pitch === pitch));
  /** The next key up that is still to be played, and after the last the first. @param {number} after */
  const next = (after) => {
    const open = keysHere().filter((pitch) => !measured(pitch) && !skipped.has(pitch));
    return open.find((pitch) => pitch > after) ?? open[0] ?? null;
  };

  /** @param {number | null} pitch */
  function ask(pitch) {
    asked = pitch;
    touched = null;
    forgetting = false;
    far = null;
    trouble = null;
    loud = -1;
  }

  /** On from the key that was measured or passed over. @param {number} from */
  function advance(from) {
    ask(next(from));
    if (asked === null && run) endRun(run);
  }

  /** The Cs are through: their curve is kept where enough of them agree. @param {Map<number, KeyMeasured>} of */
  function endRun(of) {
    run = null;
    done = [];
    result = null;
    if (!changed && kept) return;
    const fitted = fitTuning([...of.values()]);
    const used = fitted?.used ?? [];
    const through = used.length >= RUN_LEAST;
    // Kept is what the curve goes through: drawn again from it, the curve is the same.
    if (through) keep([...of.values()].filter((key) => used.includes(key.pitch)).sort((a, b) => a.pitch - b.pitch), single(), now());
    result = { through, used: used.length, odd: fitted?.odd ?? [] };
  }

  /** A calibration is listened by, also where concert pitch had been chosen over the last one. @param {KeptTuning['keys']} keys @param {NonNullable<KeptTuning['single']>} one @param {number} at */
  function keep(keys, one, at) {
    kept = { at, keys, ...(one.length ? { single: one } : {}) };
  }
  /** @param {number} pitch @param {number | null} off   null: forgotten */
  function keepSingle(pitch, off) {
    if (!kept) return;
    const others = single().filter((key) => key.pitch !== pitch);
    keep(kept.keys, off === null ? others : [...others, { pitch, off }].sort((a, b) => a.pitch - b.pitch), kept.at);
  }

  /** One of the Cs is played again after the run: the others stand as they were measured. */
  function openRun() {
    if (part !== 'cs' || run) return;
    changed = false;
    run = new Map(kept?.keys.map((key) => [key.pitch, key]));
    skipped = new Set(RUN_KEYS.filter((pitch) => !run?.has(pitch)));
    result = null;
  }

  /** @param {number} index */
  function openStretch(index) {
    if (!tuningOf(kept)) return;
    part = 'keys';
    stretch = Math.max(0, Math.min(STRETCHES.length - 1, index));
    run = null;
    result = null;
    placed = null;
    done = [];
    skipped = new Set();
    paces = [];
    heardAt = null;
    ask(next(span().low - 1));
  }

  return {
    kept: () => kept,

    begin() {
      part = 'cs';
      run = new Map();
      changed = false;
      result = null;
      placed = null;
      done = [];
      skipped = new Set();
      ask(/** @type {number} */ (RUN_KEYS[0]));
    },

    keyByKey: () => openStretch(FIRST_STRETCH),
    move: (by) => openStretch(stretch + by),

    hear(key, at) {
      if (asked === null || touched !== null || forgetting || key.pitch !== asked) return false;
      const { pitch } = key;
      if (run) {
        run.set(pitch, { pitch, cents: key.cents, stiffness: key.stiffness, partials: key.partials });
        changed = true;
      } else {
        const line = tuningOf(kept)?.line;
        if (!line) return false;
        const off = offLine(line, key);
        loud = -1;
        if (Math.abs(off) > OWN.mostCents) {
          trouble = 'beside';
          far = null;
          return true;
        }
        trouble = null;
        const out = Math.abs(off) > OWN.fromCents;
        if (out && !(far && Math.abs(far.off - off) <= OWN.agreeCents)) {
          far = { pitch, off };
          return true;
        }
        keepSingle(pitch, off);
        placed = out ? pitch : null;
      }
      if (heardAt !== null && (at - heardAt) / 1000 < CALIBRATION.pauseS) paces = [...paces, (at - heardAt) / 1000].slice(-CALIBRATION.paceKeys);
      heardAt = at;
      done.push(pitch);
      advance(pitch);
      return true;
    },

    level({ db, room }) {
      if (asked === null || touched !== null || trouble !== null || far) return false;
      // The key before may still ring when the next is asked for: what counts begins after a quiet moment.
      if (db < room + CALIBRATION.loudDb) loud = 0;
      else if (loud >= 0) loud += 1;
      if (loud < CALIBRATION.loudTenths) return false;
      trouble = 'unclear';
      return true;
    },

    skip() {
      if (asked === null) return;
      skipped.add(asked);
      placed = null;
      advance(asked);
    },

    back() {
      const last = done.pop();
      if (last === undefined) return;
      placed = null;
      ask(last);
    },

    touch(pitch) {
      if (forgetting) return false;
      if (part === 'cs' && !RUN_KEYS.includes(pitch)) {
        // On the whole piano a key that was played by itself leads to its stretch.
        if (run || !single().some((key) => key.pitch === pitch)) return false;
        const first = /** @type {{ low: number, high: number }} */ (STRETCHES[FIRST_STRETCH]);
        openStretch(FIRST_STRETCH + (pitch < first.low ? -1 : pitch > first.high ? 1 : 0));
        touched = pitch;
        return true;
      }
      if (!keysHere().includes(pitch) || (part === 'cs' && !run && !tuningOf(kept))) return false;
      if (measured(pitch)) touched = touched === pitch ? null : pitch;
      else {
        openRun();
        skipped.delete(pitch);
        placed = null;
        ask(pitch);
      }
      return true;
    },

    again() {
      if (touched === null) return;
      const pitch = touched;
      openRun();
      done = done.filter((one) => one !== pitch);
      placed = null;
      ask(pitch);
    },

    forget() {
      if (touched === null) return;
      const pitch = touched;
      if (run) {
        run.delete(pitch);
        changed = true;
      } else keepSingle(pitch, null);
      done = done.filter((one) => one !== pitch);
      if (placed === pitch) placed = null;
      touched = null;
      // Of what is still to be played, the key asked for stays asked for.
      loud = -1;
    },

    goOn() {
      touched = null;
      loud = -1;
    },

    forgetAll(sure = false) {
      if (single().length === 0) return;
      if (!sure) {
        forgetting = true;
        touched = null;
        return;
      }
      if (kept) keep(kept.keys, [], kept.at);
      part = 'cs';
      result = null;
      done = [];
      ask(null);
    },

    keepAll() {
      forgetting = false;
      loud = -1;
    },

    state() {
      const here = keysHere();
      const curve = run ? (run.size ? fitTuning([...run.values()])?.tuning ?? null : null) : (tuningOf(kept)?.line ?? null);
      /** @type {Map<number, Dot>} */
      const dots = new Map();
      const shown = (/** @type {number} */ pitch) => part === 'cs' || (pitch >= span().low && pitch <= span().high);
      for (const key of run ? run.values() : (kept?.keys ?? [])) if (shown(key.pitch)) dots.set(key.pitch, { cents: key.cents, own: false, open: false });
      const lineAt = (/** @type {number} */ pitch) => /** @type {number} */ (curve?.cents[pitch - 21] ?? 0);
      for (const key of run ? [] : single()) if (shown(key.pitch)) dots.set(key.pitch, { cents: lineAt(key.pitch) + key.off, own: Math.abs(key.off) > OWN.fromCents, open: false });
      if (far && asked !== null) dots.set(asked, { cents: lineAt(asked) + far.off, own: false, open: true });
      const left = here.filter((pitch) => !measured(pitch) && !skipped.has(pitch)).length;
      const pace = paces.length < CALIBRATION.paceKeys ? CALIBRATION.paceS : paces.reduce((sum, one) => sum + one, 0) / paces.length;
      return {
        part,
        running: run !== null,
        asked,
        touched,
        forgetting,
        stretch: part === 'cs' ? null : span(),
        again: far ? 'far' : trouble,
        off: far?.off ?? 0,
        placed,
        last: done.at(-1) ?? null,
        played: here.filter(measured).length,
        of: here.length,
        secondsLeft: asked === null ? null : left * pace,
        dots,
        line: curve,
        known: run ? Math.max(0, ...run.keys()) : 108,
        own: [...dots].filter(([, dot]) => dot.own).map(([pitch]) => pitch).sort((a, b) => a - b),
        single: single().length,
        result,
        forgettable: touched !== null && (run !== null || single().some((key) => key.pitch === touched)),
        lower: part === 'keys' && stretch > 0,
        higher: part === 'keys' && stretch < STRETCHES.length - 1,
      };
    },
  };
}
