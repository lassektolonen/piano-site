/**
 * The keyboard strip under the page (docs/UI.md §4, *Keys*): a line-drawn keyboard. A key to
 * strike next is coloured as a whole, so that it is found at a glance; a key that is down is
 * coloured more strongly, the same for as long as it is down. A coloured key keeps its edges.
 *
 * Over the keys stands the row of fingers. Each hand's five fingers are five places in it,
 * under a line that says where the hand lies: a finger that rests is a small ring, a finger
 * that takes a key is a dot over that key with the finger's number, filled for a key struck
 * for as long as its note lasts, and open for a key the music has down that the run did not
 * strike (a run begun again in the middle of the note). A dot leaves quickly
 * at the note's end, the key's colour with it, and there is a gap before the same key is
 * struck again. Middle C carries its name, always; where it is asked for, every white key does.
 *
 * A key struck that the music did not ask for is hatched in pencil and crossed, for as long
 * as it is down; let go, the hatching and the cross fade. A wrong key the strip does not
 * reach is a cross at that end of the strip.
 *
 * It shows the keys the piece needs, from a C or an F to a C or an F, middle C among them, so
 * the keys keep their places while the piece is played. Its geometry and the dots' timing are src/ui/keys.js; this module draws.
 */

import { BLACK, fingerRowSize, handLines, keyAt, keyboardKeys, keyboardRange, keyboardSize, markStyle, MIDDLE_C, placeOnStrip, stripMarks, stripTints, stripWrongs, tintStyle, wrongStyle } from './keys.js';

/** @typedef {import('./keys.js').StripKey} StripKey */
/** @typedef {import('./keys.js').StripMark} StripMark */
/** @typedef {import('./keys.js').StripTint} StripTint */
/** @typedef {import('./keys.js').WrongKey} WrongKey */

const SVG = 'http://www.w3.org/2000/svg';

/** A coloured black key keeps this much of its ink at its sides and its near end, in px: its edge. */
const BLACK_EDGE_PX = 1.5;

/** The names stand at the near end of the white keys: the strip is this much higher for them, in px. */
const NAMES_PX = 13;
/** The strip begins where the staves begin, so far in from the music's box, and has so much paper over and under it, px (both in style.css). */
const INDENT_PX = 22;
const AROUND_PX = 16;

/** A wrong key's hatching: from one pencil line to the next, in px, measured across the key. */
const HATCH_PX = 4.5;

/** The cross at an end of the strip has an arrowhead beside it where a white key is at least this wide, in px. */
const ARROW_FROM_PX = 27;

/** The strip put away fades in this time, ms. */
const FADE_MS = 200;

/**
 * @param {string} name
 * @param {Record<string, string | number>} attrs
 */
function make(name, attrs) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

/**
 * @param {HTMLElement} container   the strip; its width is the room, its height is set here
 */
export function createKeyboard(container) {
  let range = keyboardRange(MIDDLE_C, MIDDLE_C);
  /** The keys struck or kept down, with their fingers and their timing. */
  /** @type {readonly StripMark[]} */
  let marks = [];
  /** The keys coloured as a whole: those to strike next, and those that are down. */
  /** @type {readonly StripTint[]} */
  let tints = [];
  /** Whether the row of fingers stands over the keys. */
  let fingered = false;
  /** Where the fingers of each hand lie (src/score/fingering.js, `handRows`). */
  /** @type {readonly (readonly number[])[]} */
  let rows = [];
  /** The keys struck that the music did not ask for: down, or let go a moment ago. */
  /** @type {readonly WrongKey[]} */
  let wrong = [];
  let names = false;
  let width = 0;
  /** @type {SVGElement | null} the row of fingers, the wrong keys' crosses and the colour of the black keys: drawn anew whenever the keys change */
  let dots = null;
  /** @type {SVGElement | null} the colour of the white keys, under the lines between the keys and under the black keys */
  let washes = null;
  /** What the strip was last drawn for: the keys stay as they are while this does. */
  let drawnFor = '';
  let size = { key: 0, height: 0, left: 0 };
  /** The row of fingers as it is drawn; its height is 0 where there is none. */
  let row = { ...fingerRowSize(0), height: 0 };

  /** @param {number} x @param {boolean} black @returns {{ x: number, y: number }} where a finger's dot stands, the keys' far end at 0 */
  const dotAt = (x, black) => ({ x, y: -row.rise - (black ? row.black : 0) });

  /** @param {number} pitch @returns {{ x: number, black: boolean } | null} the middle of a key, in px */
  function middleOf(pitch) {
    const key = keyboardKeys(range.from, range.to).keys.find((one) => one.pitch === pitch);
    return key ? { x: size.left + (key.x + key.width / 2) * size.key, black: key.black } : null;
  }

  function drawDots() {
    if (!dots || !washes) return;
    dots.replaceChildren();
    washes.replaceChildren();
    const { key, height } = size;
    const blackEnd = BLACK.length * height;
    const radius = Math.min(key * 0.34, 10);
    // A wrong white key's cross lies under the black keys; the names, if there are names, under it.
    const whiteY = blackEnd + (height - blackEnd) / 2;
    const now = performance.now();
    const layout = keyboardKeys(range.from, range.to).keys;
    /** @param {number} pitch @param {boolean} black */
    const place = (pitch, black) => {
      const at = /** @type {{ x: number }} */ (middleOf(pitch));
      return { x: at.x, y: black ? blackEnd - Math.min(key * BLACK.width * 0.5, radius) - 3 : whiteY, r: black ? Math.min(radius, key * BLACK.width * 0.5 - 0.5) : radius };
    };

    // The keys coloured as a whole. A white key's colour lies under the lines that part the keys; a black key's leaves
    // the key's edge in ink.
    for (const tint of tints) {
      const style = tintStyle(tint, now);
      const one = layout.find((other) => other.pitch === tint.pitch);
      if (style === null || !one) continue;
      const edge = one.black ? BLACK_EDGE_PX : 0;
      const colour = make('rect', {
        class: `tint${tint.down ? ' down' : ''}${one.black ? ' on-black' : ''}`,
        'data-pitch': tint.pitch,
        x: (size.left + one.x * key + edge).toFixed(2),
        y: one.black ? 1 : 0,
        width: (one.width * key - 2 * edge).toFixed(2),
        height: (one.black ? blackEnd - 1 - edge : size.height + (names ? NAMES_PX : 0)).toFixed(2),
      });
      if (style) colour.setAttribute('style', style);
      (one.black ? dots : washes).append(colour);
    }

    // The wrong keys: pencil lines across the key, and a cross on a ground of the key's own colour.
    // A white key's lines lie under the lines between the keys and under the black keys, as its colour would.
    /** @param {number} x @param {number} y @param {number} arm */
    const cross = (x, y, arm) => make('path', { class: 'cross', d: `M${(x - arm).toFixed(2)} ${(y - arm).toFixed(2)} l${(2 * arm).toFixed(2)} ${(2 * arm).toFixed(2)} m0 ${(-2 * arm).toFixed(2)} l${(-2 * arm).toFixed(2)} ${(2 * arm).toFixed(2)}` });
    // What the strip says of a key comes first: a key that is coloured now, or will be, is not drawn as wrong.
    const taken = new Set(tints.filter((tint) => tintStyle(tint, now) !== null).map((tint) => tint.pitch));
    for (const stray of stripWrongs(wrong, taken, range)) {
      const style = wrongStyle(stray, now);
      if (style === null) continue;
      const group = make('g', { class: 'wrong', 'data-pitch': stray.pitch, 'data-where': stray.where });
      if (style) group.setAttribute('style', style);
      if (stray.where !== 'key') {
        // Beyond the strip: a small cross in the free corner of the end key, with an arrowhead that points outwards.
        const out = stray.where === 'below' ? -1 : 1;
        const edge = stray.where === 'below' ? size.left : size.left + layout.filter((other) => !other.black).length * key;
        const arm = Math.min(4, key * 0.16);
        const arrow = key >= ARROW_FROM_PX;
        const x = arrow ? edge - out * (8.5 + arm) : edge - out * key * 0.3;
        const y = blackEnd / 2;
        group.append(cross(x, y, arm));
        if (arrow) group.append(make('path', { class: 'arrow', d: `M${(edge - out * 5.5).toFixed(2)} ${(y - 3.5).toFixed(2)} l${(out * 3.5).toFixed(2)} 3.5 l${(-out * 3.5).toFixed(2)} 3.5` }));
        dots.append(group);
        continue;
      }
      const one = layout.find((other) => other.pitch === stray.pitch);
      if (!one) continue;
      const edge = one.black ? BLACK_EDGE_PX : 0.5;
      const x0 = size.left + one.x * key + edge;
      const x1 = size.left + (one.x + one.width) * key - edge;
      const y0 = 1;
      const y1 = one.black ? blackEnd - edge : size.height + (names ? NAMES_PX : 0) - 1;
      // Lines that rise to the right, each cut to the key.
      const lines = [];
      for (let sum = x0 + y0 + HATCH_PX / 2; sum < x1 + y1; sum += HATCH_PX) {
        const from = Math.max(x0, sum - y1);
        const to = Math.min(x1, sum - y0);
        if (to - from > 0.5) lines.push(`M${from.toFixed(2)} ${(sum - from).toFixed(2)} L${to.toFixed(2)} ${(sum - to).toFixed(2)}`);
      }
      const hatch = make('path', { class: `hatch${one.black ? ' on-black' : ''}`, 'data-pitch': stray.pitch, d: lines.join(' ') });
      if (one.black) {
        group.append(hatch);
      } else {
        if (style) hatch.setAttribute('style', style);
        washes.append(hatch);
      }
      const { x, y, r } = place(stray.pitch, one.black);
      if (one.black) group.classList.add('on-black');
      group.append(make('circle', { class: 'ground', cx: x, cy: y, r: (r * 0.95).toFixed(2) }), cross(x, y, r * 0.62));
      dots.append(group);
    }
    if (!fingered) return;

    // The hands: over each a line from its first finger to its fifth, and a ring where a finger lies. A finger that takes a
    // key has its dot over the ring.
    const ends = { low: size.left, high: size.left + layout.filter((other) => !other.black).length * key };
    const hands = rows
      .map((places) => places.map((at) => ({ x: size.left + placeOnStrip(range.from, at) * key, black: !Number.isInteger(at) })).filter((finger) => finger.x > ends.low && finger.x < ends.high))
      .filter((fingers) => fingers.length > 0);
    const lines = handLines(hands.map((fingers) => ({ low: Math.min(...fingers.map((finger) => finger.x)), high: Math.max(...fingers.map((finger) => finger.x)) })), row.ring + 5, 5);
    /** @type {number[]} where a ring is drawn already: two hands that share a key share its ring */
    const ringed = [];
    hands.forEach((fingers, index) => {
      const line = /** @type {{ low: number, high: number }} */ (lines[index]);
      const low = Math.max(ends.low, line.low);
      const high = Math.min(ends.high, line.high);
      if (high - low > 2) dots?.append(make('path', { class: 'hand', d: `M${low.toFixed(2)} ${(-row.line + row.ends).toFixed(2)} V${(-row.line).toFixed(2)} H${high.toFixed(2)} V${(-row.line + row.ends).toFixed(2)}` }));
      for (const finger of fingers) {
        if (ringed.some((x) => Math.abs(x - finger.x) < 1)) continue;
        ringed.push(finger.x);
        const at = dotAt(finger.x, finger.black);
        dots?.append(make('circle', { class: 'rest', cx: at.x.toFixed(2), cy: at.y.toFixed(2), r: row.ring.toFixed(2) }));
      }
    });

    // The fingers that take a key: a ground of paper, the fill, the edge, the number.
    for (const mark of marks) {
      const style = markStyle(mark, now);
      const one = layout.find((other) => other.pitch === mark.pitch);
      if (style === null || !one || mark.finger === null) continue;
      const { x, y } = dotAt(size.left + (one.x + one.width / 2) * key, one.black);
      const group = make('g', { class: `key${mark.open ? ' kept' : ''}${one.black ? ' on-black' : ''}`, 'data-pitch': mark.pitch });
      if (style) group.setAttribute('style', style);
      const number = make('text', { class: `finger${mark.suggested ? ' suggested' : ''}`, x, y, 'font-size': row.digit.toFixed(2), 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      number.textContent = String(mark.finger);
      group.append(make('circle', { class: 'ground', cx: x, cy: y, r: row.dot }), make('circle', { class: 'dot', cx: x, cy: y, r: row.dot }), make('circle', { class: 'rim', cx: x, cy: y, r: row.dot - 0.75 }), number);
      dots.append(group);
    }
  }

  function draw() {
    width = container.clientWidth;
    if (container.hidden || width === 0) return;
    const { keys, whites } = keyboardKeys(range.from, range.to);
    size = keyboardSize(width, whites);
    row = fingered ? fingerRowSize(size.key) : { ...fingerRowSize(size.key), height: 0 };
    const key = `${range.from}-${range.to}/${width}/${names}/${row.height}`;
    if (key !== drawnFor) {
      drawnFor = key;
      const { key: unit, left } = size;
      const height = size.height + (names ? NAMES_PX : 0);
      container.style.height = `${row.height + height}px`;
      const svg = make('svg', { width, height: row.height + height, viewBox: `0 0 ${width} ${row.height + height}`, 'aria-hidden': 'true' });
      // The keys lie under the row of fingers: what is drawn is measured from the keys' far end.
      const frame = make('g', { class: 'frame', transform: `translate(0 ${row.height})` });
      // White keys are the lines between them; black keys are inked.
      const lines = keys.filter((one) => !one.black).map((one) => `M${(left + one.x * unit).toFixed(2)} 0 V${height}`);
      lines.push(`M${(left + whites * unit).toFixed(2)} 0 V${height}`, `M${left.toFixed(2)} 0.5 H${(left + whites * unit).toFixed(2)}`, `M${left.toFixed(2)} ${height - 0.5} H${(left + whites * unit).toFixed(2)}`);
      // The colour of a white key lies under the lines, so that a coloured key keeps its edges.
      washes = make('g', { class: 'washes' });
      frame.append(washes, make('path', { class: 'whites', d: lines.join(' ') }));
      for (const one of keys.filter((other) => other.black)) frame.append(make('rect', { class: 'black', x: (left + one.x * unit).toFixed(2), y: 0, width: (one.width * unit).toFixed(2), height: (BLACK.length * size.height).toFixed(2) }));
      // Middle C has its name on it, by which the strip is found; where names are asked for every white key has.
      for (const one of keys.filter((other) => !other.black && (names || other.pitch === MIDDLE_C))) {
        const letter = make('text', { class: 'name', x: left + (one.x + 0.5) * unit, y: height - 4, 'font-size': Math.min(12, unit * 0.6), 'text-anchor': 'middle' });
        letter.textContent = one.letter;
        frame.append(letter);
      }
      dots = make('g', { class: 'dots' });
      // A dot or a colour that has left is taken off the strip, so that what the strip holds is what it shows.
      for (const group of [dots, washes]) {
        group.addEventListener('animationend', (event) => {
          const gone = /** @type {AnimationEvent} */ (event).animationName;
          if ((gone === 'key-lifts' || gone === 'wrong-leaves') && event.target instanceof Element) event.target.remove();
        });
      }
      frame.append(dots);
      svg.append(frame);
      container.replaceChildren(svg);
    }
    drawDots();
  }

  /** A copy of the strip as it stands, over the place it leaves, that fades. Nothing of it is there for a touch or a reader. */
  function fade() {
    const around = container.offsetParent;
    if (!around || container.clientWidth === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const copy = /** @type {HTMLElement} */ (container.cloneNode(true));
    copy.removeAttribute('id');
    copy.setAttribute('aria-hidden', 'true');
    copy.classList.add('leaving');
    // The room below the strip stays; what is above it moves.
    copy.style.bottom = `${around.clientHeight - container.offsetTop - container.offsetHeight}px`;
    copy.style.left = `${container.offsetLeft}px`;
    copy.style.width = getComputedStyle(container).width;
    container.after(copy);
    copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' }).finished.then(() => copy.remove(), () => copy.remove());
  }

  new ResizeObserver(() => container.clientWidth !== width && draw()).observe(container);

  return {
    /**
     * The compass of the piece on the page, for which the strip has its range.
     * @param {{ low: number, high: number } | null} compass   null: nothing is known, the narrowest strip is shown
     */
    compass(compass) {
      range = compass ? keyboardRange(compass.low, compass.high) : keyboardRange(MIDDLE_C, MIDDLE_C);
      draw();
    },

    /**
     * The height the strip takes from the page with all it can have (the row of fingers, the names), whether it is there or not.
     * @param {number} page   px, the width of the music's box
     */
    room(page) {
      const whole = keyboardSize(page - INDENT_PX, keyboardKeys(range.from, range.to).whites);
      return fingerRowSize(whole.key).height + whole.height + NAMES_PX + AROUND_PX;
    },

    /**
     * @param {readonly StripKey[]} keys   the keys struck and kept down, with their fingers. A key with the moments its note begins and ends leaves by them; one without stays
     * @param {Object} [how]
     * @param {boolean} [how.names]     the white keys carry their names
     * @param {boolean} [how.strikes]   the clock strikes the keys (the app plays): a key to strike is down from the moment its note begins. Without, a key is down once the player struck it
     * @param {boolean} [how.fingers]   the row of fingers stands over the keys
     * @param {readonly (readonly number[])[]} [how.rows]   where the five fingers of each hand lie (src/score/fingering.js, `handRows`)
     * @param {readonly { pitch: number }[]} [how.next]   the keys to strike next: coloured as a whole
     * @param {readonly WrongKey[]} [how.wrong]   the keys struck that the music did not ask for, with the moment each was let go
     */
    show(keys, how = {}) {
      marks = stripMarks(keys, how.strikes ?? false);
      tints = stripTints(how.next ?? [], marks);
      rows = how.rows ?? [];
      wrong = how.wrong ?? [];
      if ((how.names ?? false) !== names || (how.fingers ?? false) !== fingered) {
        names = how.names ?? false;
        fingered = how.fingers ?? false;
        draw();
      } else {
        drawDots();
      }
    },

    /** Shown or put away; the page gets the room back at once, and the drawing fades where it stood. @param {boolean} on */
    shown(on) {
      if (!on && !container.hidden) fade();
      container.hidden = !on;
      if (on) draw();
    },

    /**
     * The key under a point of the window, for a touch on the strip: the key touched, or the key of the finger's dot touched.
     * @param {number} clientX
     * @param {number} clientY
     * @returns {{ pitch: number, x: number, top: number } | null} the key, the middle of it across the window and the strip's upper edge, in px; none beside the keys and the dots, or while the strip is put away
     */
    keyAt(clientX, clientY) {
      const drawing = container.firstElementChild;
      if (container.hidden || size.key === 0 || !drawing) return null;
      // The strip is the drawing, without the room round it; under the white keys' near end the names belong to their keys.
      const box = drawing.getBoundingClientRect();
      if (clientY < box.top || clientY > box.bottom) return null;
      const x = clientX - box.left;
      const y = clientY - box.top - row.height;
      const middle = (/** @type {import('./keys.js').Key} */ key) => size.left + (key.x + key.width / 2) * size.key;
      const { keys } = keyboardKeys(range.from, range.to);
      // Over the keys: the nearest dot within a finger's breadth of the touch.
      const dotted = keys.filter((key) => marks.some((mark) => mark.pitch === key.pitch && mark.finger !== null)).sort((a, b) => Math.abs(middle(a) - x) - Math.abs(middle(b) - x))[0];
      const key = y < 0 ? (dotted && Math.abs(middle(dotted) - x) <= row.dot + 6 ? dotted : null) : keyAt(range.from, range.to, (x - size.left) / size.key, Math.min(1, y / size.height));
      return key ? { pitch: key.pitch, x: box.left + middle(key), top: box.top } : null;
    },

    /** The first and the last key shown, for the checks. */
    range: () => ({ ...range }),
  };
}
