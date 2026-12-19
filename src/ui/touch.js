/**
 * What fingers on the page mean (docs/UI.md §8, "Turning and sizing by hand").
 *
 * One finger moved sideways takes the page along and, let go far enough or fast enough, turns
 * it. Two fingers moved apart or together make the notation larger or smaller. Anything else
 * (a finger moved up or down, a third finger) means nothing here. A touch that stays where it
 * is and leaves again is a tap, which the page reads itself.
 *
 * The pencil, the mark of where the music waits, can be taken along: a finger that comes down
 * on it and moves carries it, wherever it goes, and so does a finger that has rested on the
 * music for a moment (the page says when: `hold`), which first brings the pencil to itself.
 * Let go, the pencil stays. A finger that comes down on the pencil and leaves again without
 * moving has tapped, like any other.
 *
 * This module only reads the fingers. It is told where they are and answers with what the
 * page should do; the page (src/app.js) does it.
 *
 * Pure module: no DOM.
 */

/** A finger that has moved less than this has not moved: fingers tremble, and a touch is not a point. */
export const SLOP_PX = 10;

/** Sideways means: at least this many times further sideways than up or down. */
const SIDEWAYS = 1.2;

/** A page let go after this share of its width is turned, */
export const TURN_SHARE = 0.2;
/** or after this far, whichever is less (a wide page is not harder to turn); */
export const TURN_PX = 140;
/** or when the finger was this fast when it left, in px per ms, */
export const FLICK_PX_PER_MS = 0.35;
/** measured over its last moments. */
const FLICK_MS = 120;

/** A finger that has rested this long without moving has asked for the pencil, ms. */
export const HOLD_MS = 450;

/** Two fingers closer together than this say nothing reliable about a size. */
const MIN_SPREAD_PX = 24;

/**
 * @typedef {Object} Point
 * @property {number} id   which finger
 * @property {number} x    px
 * @property {number} y    px
 * @property {number} t    ms
 */

/**
 * @typedef {{ type: 'slide', dx: number }
 *   | { type: 'turn', by: -1 | 0 | 1 }
 *   | { type: 'scale', factor: number }
 *   | { type: 'size', factor: number }
 *   | { type: 'carry', x: number, y: number }
 *   | { type: 'drop', x: number, y: number }} Act
 *   `slide`: the page is this far from its place, in px; negative is towards the next page.
 *   `turn`: the finger let go; the page turns by so many pages, or goes back (0).
 *   `scale`: the notation is shown this many times its size, for the time being.
 *   `size`: the fingers let go; the notation is to be this many times its size (1: as it was).
 *   `carry`: the pencil is in the hand, and the finger is here, in px.
 *   `drop`: the finger let go of the pencil here.
 */

/**
 * @param {Object} page
 * @param {() => number} page.width   px, the width of what is turned
 */
export function createTouch({ width }) {
  /** @type {'idle' | 'one' | 'take' | 'slide' | 'pinch' | 'carry' | 'over'} `take`: a finger is on the pencil and has not moved yet; `over`: nothing more is read until every finger has left */
  let state = 'idle';
  /** @type {Map<number, Point>} where each finger is */
  const fingers = new Map();
  /** @type {Point | null} where the first finger came down */
  let start = null;
  /** @type {Point[]} the sliding finger's last moments */
  let trail = [];
  /** @type {[number, number]} the two fingers that size */
  let pair = [0, 0];
  let spread = 1;
  let factor = 1;
  /** Whether the two fingers have moved towards or away from each other at all. */
  let sizing = false;

  const distance = () => {
    const a = fingers.get(pair[0]);
    const b = fingers.get(pair[1]);
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  /** @param {Point} now @returns {-1 | 0 | 1} */
  function turnFor(now) {
    if (!start) return 0;
    const dx = now.x - start.x;
    const then = trail.find((point) => now.t - point.t <= FLICK_MS) ?? now;
    const speed = now.t > then.t ? (now.x - then.x) / (now.t - then.t) : 0;
    const far = Math.abs(dx) >= Math.min(width() * TURN_SHARE, TURN_PX);
    const flicked = Math.abs(speed) >= FLICK_PX_PER_MS && Math.abs(dx) > SLOP_PX;
    // A finger that went far one way and left fast the other way has taken the page back.
    if (flicked) return Math.sign(speed) === Math.sign(dx) ? (dx < 0 ? 1 : -1) : 0;
    return far ? (dx < 0 ? 1 : -1) : 0;
  }

  return {
    /**
     * A finger came down.
     * @param {Point} point
     * @param {boolean} [onPencil]   it came down on the pencil
     * @returns {Act | null}
     */
    down(point, onPencil = false) {
      fingers.set(point.id, point);
      if (state === 'idle') {
        state = onPencil ? 'take' : 'one';
        start = point;
        trail = [point];
        return null;
      }
      if (state === 'carry' && start) {
        // A second finger: the pencil is put down where the first one is.
        const first = fingers.get(start.id) ?? start;
        state = 'over';
        return { type: 'drop', x: first.x, y: first.y };
      }
      if ((state === 'one' || state === 'take' || state === 'slide') && fingers.size === 2 && start) {
        const wasSliding = state === 'slide';
        pair = [start.id, point.id];
        spread = distance();
        factor = 1;
        sizing = false;
        state = spread >= MIN_SPREAD_PX ? 'pinch' : 'over';
        return wasSliding ? { type: 'turn', by: 0 } : null;
      }
      if (state === 'pinch') {
        // A third finger: whatever this is, it is not a size.
        state = 'over';
        return { type: 'size', factor: 1 };
      }
      return null;
    },

    /**
     * The one finger on the page has rested there for HOLD_MS (the page keeps the time): if it
     * has not moved and is still alone, it takes the pencil.
     * @returns {Act | null}
     */
    hold() {
      const finger = start && fingers.get(start.id);
      if ((state !== 'one' && state !== 'take') || fingers.size !== 1 || !finger) return null;
      state = 'carry';
      return { type: 'carry', x: finger.x, y: finger.y };
    },

    /**
     * A finger moved.
     * @param {Point} point
     * @returns {Act | null}
     */
    move(point) {
      if (!fingers.has(point.id)) return null;
      fingers.set(point.id, point);
      if (state === 'take' && start && point.id === start.id) {
        // On the pencil: once it moves, in whatever direction, it has the pencil.
        if (Math.hypot(point.x - start.x, point.y - start.y) < SLOP_PX) return null;
        state = 'carry';
      }
      if (state === 'carry') return start && point.id === start.id ? { type: 'carry', x: point.x, y: point.y } : null;
      if (state === 'one' && start && point.id === start.id) {
        const dx = point.x - start.x;
        const dy = point.y - start.y;
        if (Math.hypot(dx, dy) < SLOP_PX) return null;
        state = Math.abs(dx) >= SIDEWAYS * Math.abs(dy) ? 'slide' : 'over';
      }
      if (state === 'slide' && start && point.id === start.id) {
        trail.push(point);
        while (trail.length > 2 && point.t - /** @type {Point} */ (trail[1]).t > FLICK_MS) trail.shift();
        return { type: 'slide', dx: point.x - start.x };
      }
      if (state === 'pinch' && pair.includes(point.id)) {
        // Two fingers laid on the page and lifted again are never quite as far apart as they were.
        sizing ||= Math.abs(distance() - spread) >= SLOP_PX;
        if (!sizing) return null;
        factor = distance() / spread;
        return { type: 'scale', factor };
      }
      return null;
    },

    /**
     * A finger left the page.
     * @param {Pick<Point, 'id' | 't'>} point
     * @returns {Act | null}
     */
    up({ id, t }) {
      const last = fingers.get(id);
      if (!last) return null;
      fingers.delete(id);
      const was = state;
      state = fingers.size === 0 ? 'idle' : 'over';
      if (was === 'slide') return { type: 'turn', by: turnFor({ ...last, t }) };
      if (was === 'pinch') return { type: 'size', factor };
      if (was === 'carry') return { type: 'drop', x: last.x, y: last.y };
      return null;
    },

    /**
     * The system took the touch away (a notification pulled down, the app left).
     * @returns {Act | null}
     */
    cancel() {
      const was = state;
      const first = start && fingers.get(start.id);
      state = 'idle';
      fingers.clear();
      if (was === 'carry') return { type: 'drop', x: (first ?? start)?.x ?? 0, y: (first ?? start)?.y ?? 0 };
      if (was === 'slide') return { type: 'turn', by: 0 };
      if (was === 'pinch') return { type: 'size', factor: 1 };
      return null;
    },
  };
}
