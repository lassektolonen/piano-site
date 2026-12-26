/**
 * What fingers on the page mean (docs/UI.md §8, "Turning and sizing by hand").
 *
 * One finger moved sideways far enough or fast enough turns the page, once it has left: the
 * page stays where it is while the finger is on it. Anything else one finger does (a finger
 * moved up or down) means nothing here. A touch that stays where it is and leaves again is a
 * tap, which the page reads itself.
 *
 * Two fingers moved apart or together make the notation larger or smaller. Two fingers that go
 * the same way, that rest, or that only touch the page are the loop's: resting on two bars they
 * take the passage from one to the other, and it follows them until they leave; drawn sideways
 * they send it on, or back; a tap with both puts it away, or takes it up again. A finger that
 * rested first, and so has the pencil, and a second one that comes to rest on another bar take
 * the passage as well. Where the page has no loop to give (`loops`) two fingers only size.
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

/** A finger that left after this share of the page's width turns it, */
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

/** Two fingers that leave again within this time, and have not moved, have tapped, ms. */
export const TAP_MS = 300;

/**
 * @typedef {Object} Point
 * @property {number} id   which finger
 * @property {number} x    px
 * @property {number} y    px
 * @property {number} t    ms
 */

/**
 * @typedef {{ type: 'swipe' }
 *   | { type: 'turn', by: -1 | 1 }
 *   | { type: 'scale', factor: number }
 *   | { type: 'size', factor: number }
 *   | { type: 'carry', x: number, y: number }
 *   | { type: 'drop', x: number, y: number }
 *   | { type: 'span', from: { x: number, y: number }, to: { x: number, y: number } }
 *   | { type: 'take' }
 *   | { type: 'leave' }
 *   | { type: 'pass', by: -1 | 1 }
 *   | { type: 'toggle' }} Act
 *   `swipe`: a finger is on its way across the page. Nothing is to be done for it; it is no tap.
 *   `turn`: that finger has left, far enough or fast enough: the page turns to the next (1) or the one before (-1).
 *   `scale`: the notation is shown this many times its size, for the time being.
 *   `size`: the fingers let go; the notation is to be this many times its size (1: as it was).
 *   `carry`: the pencil is in the hand, and the finger is here, in px.
 *   `drop`: the finger let go of the pencil here.
 *   `span`: two fingers rest on the music, here and here: the passage between them is shown, for the time being.
 *   `take`: they let go: that passage is looped.
 *   `leave`: something else came of it: the loop is to be as it was.
 *   `pass`: two fingers were drawn sideways and have left: the loop goes on to the next bars (1) or back (-1).
 *   `toggle`: two fingers tapped: the loop is put away, or taken up again.
 */

/**
 * @param {Object} page
 * @param {() => number} page.width   px, the width of what is turned
 * @param {() => boolean} [page.loops]   whether two fingers have the loop, beside the size
 */
export function createTouch({ width, loops = () => false }) {
  /**
   * `take`: a finger is on the pencil and has not moved yet; `two`: two fingers are down and
   * have not said what they do; `pass`: they go the same way, sideways; `span`: they rest, and
   * have the ends of a passage; `over`: nothing more is read until every finger has left.
   * @type {'idle' | 'one' | 'take' | 'swipe' | 'two' | 'pinch' | 'pass' | 'span' | 'carry' | 'over'}
   */
  let state = 'idle';
  /** @type {Map<number, Point>} where each finger is */
  const fingers = new Map();
  /** @type {Point | null} where the first finger came down */
  let start = null;
  /** @type {Point[]} the last moments of the finger that swipes */
  let trail = [];
  /** @type {[number, number]} the two fingers that are read together */
  let pair = [0, 0];
  let spread = 1;
  let factor = 1;
  /** Where the middle between the two fingers was when the second came down, and when that was. */
  let middle = { x: 0, y: 0, t: 0 };
  /** Which of the two has moved since they were last looked at together. */
  const told = new Set();
  /** Where the finger that has the pencil came to rest with it; null once it has carried it, or took it by moving. */
  /** @type {Point | null} */
  let restedAt = null;
  /** Whether the first of the two has the pencil. */
  let withPencil = false;

  const distance = () => {
    const a = fingers.get(pair[0]);
    const b = fingers.get(pair[1]);
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  /** The middle between the two fingers. @param {number} t @returns {Point} */
  const middleNow = (t) => {
    const a = /** @type {Point} */ (fingers.get(pair[0]));
    const b = /** @type {Point} */ (fingers.get(pair[1]));
    return { id: -1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t };
  };

  /** The pencil is put down where the first finger has it. @param {Point | null | undefined} [first] @returns {Act} */
  const dropped = (first = start && fingers.get(start.id)) => ({ type: 'drop', x: (first ?? start)?.x ?? 0, y: (first ?? start)?.y ?? 0 });

  /** The passage between the two fingers. @returns {Act} */
  const spanNow = () => {
    const a = /** @type {Point} */ (fingers.get(pair[0]));
    const b = /** @type {Point} */ (fingers.get(pair[1]));
    return { type: 'span', from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y } };
  };

  /**
   * What two fingers do, once they have moved. Fingers that go the same way move the middle
   * between them and hardly their distance; two that size move their distance, and the middle
   * by half of that at most (one of them kept where it is). With the pencil in the one, the
   * other has only a bar to find.
   */
  function readTwo() {
    if (withPencil) return;
    const apart = Math.abs(distance() - spread);
    const now = middleNow(0);
    const [dx, dy] = [now.x - middle.x, now.y - middle.y];
    const along = Math.hypot(dx, dy);
    if (Math.max(apart, along) < SLOP_PX) return;
    if (apart >= along) {
      state = 'pinch';
      factor = distance() / spread;
    } else if (loops() && Math.abs(dx) >= SIDEWAYS * Math.abs(dy)) {
      state = 'pass';
      start = { ...middle, id: -1 };
      trail = [];
    } else state = 'over';
  }

  /** @param {Point} now @returns {-1 | 0 | 1} */
  function turnFor(now) {
    if (!start) return 0;
    const dx = now.x - start.x;
    const then = trail.find((point) => now.t - point.t <= FLICK_MS) ?? now;
    const speed = now.t > then.t ? (now.x - then.x) / (now.t - then.t) : 0;
    const far = Math.abs(dx) >= Math.min(width() * TURN_SHARE, TURN_PX);
    const flicked = Math.abs(speed) >= FLICK_PX_PER_MS && Math.abs(dx) > SLOP_PX;
    // A finger that went far one way and left fast the other way has thought better of it.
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
        restedAt = null;
        return null;
      }
      if (state === 'carry' && !(restedAt && loops())) {
        // A second finger: the pencil is put down where the first one is.
        state = 'over';
        return dropped();
      }
      if ((state === 'one' || state === 'take' || state === 'swipe' || state === 'carry') && fingers.size === 2 && start) {
        withPencil = state === 'carry';
        pair = [start.id, point.id];
        spread = distance();
        factor = 1;
        middle = middleNow(point.t);
        told.clear();
        state = spread >= MIN_SPREAD_PX ? 'two' : 'over';
        return state === 'over' && withPencil ? dropped() : null;
      }
      if (state === 'two' || state === 'pass' || state === 'span') {
        // A third finger: whatever this is, it is not the loop's.
        const was = state;
        state = 'over';
        if (was === 'span') return { type: 'leave' };
        return was === 'two' && withPencil ? dropped() : null;
      }
      if (state === 'pinch') {
        // A third finger: whatever this is, it is not a size.
        state = 'over';
        return { type: 'size', factor: 1 };
      }
      return null;
    },

    /**
     * The finger that came down last has rested for HOLD_MS (the page keeps the time). One that
     * has not moved and is still alone takes the pencil; two that have not moved take the
     * passage between them.
     * @returns {Act | null}
     */
    hold() {
      if (state === 'two' && fingers.size === 2 && loops()) {
        readTwo();
        if (state !== 'two') return null;
        state = 'span';
        return spanNow();
      }
      const finger = start && fingers.get(start.id);
      if ((state !== 'one' && state !== 'take') || fingers.size !== 1 || !finger) return null;
      state = 'carry';
      restedAt = finger;
      return { type: 'carry', x: finger.x, y: finger.y };
    },

    /**
     * A finger moved.
     * @param {Point} point
     * @returns {Act | null}
     */
    move(point) {
      if (!fingers.has(point.id)) return null;
      // Of two fingers that move the page hears one after the other: they are looked at together
      // once each had its turn, that is when one of them has another.
      if (state === 'two' && told.has(point.id)) {
        told.clear();
        readTwo();
      }
      fingers.set(point.id, point);
      if (state === 'take' && start && point.id === start.id) {
        // On the pencil: once it moves, in whatever direction, it has the pencil.
        if (Math.hypot(point.x - start.x, point.y - start.y) < SLOP_PX) return null;
        state = 'carry';
      }
      if (state === 'carry') {
        if (!start || point.id !== start.id) return null;
        if (restedAt && Math.hypot(point.x - restedAt.x, point.y - restedAt.y) >= SLOP_PX) restedAt = null;
        return { type: 'carry', x: point.x, y: point.y };
      }
      if (state === 'one' && start && point.id === start.id) {
        const dx = point.x - start.x;
        const dy = point.y - start.y;
        if (Math.hypot(dx, dy) < SLOP_PX) return null;
        state = Math.abs(dx) >= SIDEWAYS * Math.abs(dy) ? 'swipe' : 'over';
      }
      if (state === 'swipe' && start && point.id === start.id) {
        trail.push(point);
        while (trail.length > 2 && point.t - /** @type {Point} */ (trail[1]).t > FLICK_MS) trail.shift();
        return { type: 'swipe' };
      }
      if (state === 'two') {
        told.add(point.id);
        return null;
      }
      if (state === 'span') return spanNow();
      if (state === 'pinch') {
        factor = distance() / spread;
        return { type: 'scale', factor };
      }
      if (state === 'pass') {
        trail.push(middleNow(point.t));
        while (trail.length > 2 && point.t - /** @type {Point} */ (trail[1]).t > FLICK_MS) trail.shift();
        return { type: 'swipe' };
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
      if (state === 'two') readTwo();
      const between = state === 'pass' ? middleNow(t) : null;
      const pencil = dropped();
      fingers.delete(id);
      const was = state;
      state = fingers.size === 0 ? 'idle' : 'over';
      if (was === 'swipe') {
        const by = turnFor({ ...last, t });
        return by === 0 ? null : { type: 'turn', by };
      }
      if (was === 'pinch') return { type: 'size', factor };
      if (between) {
        const by = turnFor(between);
        return by === 0 ? null : { type: 'pass', by };
      }
      if (was === 'span') return { type: 'take' };
      if (was === 'carry' || (was === 'two' && withPencil)) return pencil;
      // Two fingers that rested, but not for long enough, have not tapped either.
      if (was === 'two') return loops() && t - middle.t <= TAP_MS ? { type: 'toggle' } : { type: 'swipe' };
      return null;
    },

    /**
     * The system took the touch away (a notification pulled down, the app left).
     * @returns {Act | null}
     */
    cancel() {
      const was = state;
      const pencil = dropped();
      state = 'idle';
      fingers.clear();
      if (was === 'carry' || (was === 'two' && withPencil)) return pencil;
      if (was === 'span') return { type: 'leave' };
      if (was === 'pinch') return { type: 'size', factor: 1 };
      return null;
    },
  };
}
