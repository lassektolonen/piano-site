/**
 * How a Learn page of the course is set so that nothing on it has to be scrolled to
 * (docs/UI.md §9, *Learn*): its blocks, measured by the page, are dealt out over the columns of
 * one leaf, the drawings taking the room the words leave them. What one leaf cannot hold goes
 * on to the next, turned like a page of the score.
 *
 * Two ways to set a leaf. *Lying* (a tablet lying down, a laptop): two columns, the words at the
 * left, the drawings with their sounds at the right; words too long for their column go on at
 * the top of the other. *Upright* (a tablet or a screen standing, a narrow window): the title
 * across the page, the words in two even columns under it, the drawings across the page at the
 * foot.
 *
 * Pure module: heights in, places and sizes out; src/ui/spread.js measures and lays.
 */

/**
 * @typedef {Object} Block      a part of the page that is not divided: a paragraph, a drawing
 * @property {string} id
 * @property {number} height    px, at the width it will have; a drawing at its largest
 * @property {number} above     px, the room over it when it is not the first of its column
 * @property {number} [least]   a drawing: the lowest it may be made
 * @property {boolean} [opens]  the head of a part of the page (*At the keys*): a column begins well with it
 */

/**
 * @typedef {Object} Leaf       the ids of its blocks, by place, in reading order
 * @property {string[]} top     across the page, over the columns (upright)
 * @property {[string[], string[]]} columns
 * @property {string[]} below   across the page, under the columns (upright)
 * @property {Record<string, number>} sizes   the height of each drawing, px
 */

/** Of two columns nearly even, the break before a part's head is taken when it costs no more than this, px. */
const WELL_BROKEN = 56;
/** On a page of several leaves a drawing is not made lower than this share of its largest: there is room on the next. */
const GOOD_SIZE = 0.8;

/** @param {readonly Block[]} blocks @param {(block: Block) => number} [heightOf] */
const stack = (blocks, heightOf = (block) => block.least ?? block.height) => blocks.reduce((sum, block, index) => sum + (index > 0 ? block.above : 0) + heightOf(block), 0);

/** The drawings among these blocks at the sizes their room allows: the last gives way first. @param {readonly Block[]} blocks @param {number} room */
function sized(blocks, room) {
  let over = stack(blocks, (block) => block.height) - room;
  /** @type {Record<string, number>} */
  const sizes = {};
  for (const block of [...blocks].reverse()) {
    if (block.least === undefined) continue;
    const gives = Math.min(Math.max(over, 0), block.height - block.least);
    sizes[block.id] = Math.floor(block.height - gives);
    over -= gives;
  }
  return sizes;
}

/** The least of a drawing on a page of several leaves: a good size, where one can be had. @param {readonly Block[]} blocks @param {number} room @returns {Block[]} */
const wellSized = (blocks, room) => blocks.map((block) => (block.least === undefined ? block : { ...block, least: Math.max(block.least, Math.min(room, Math.round(block.height * GOOD_SIZE))) }));

/** @param {readonly Block[]} blocks */
const ids = (blocks) => blocks.map((block) => block.id);

/** How many of the blocks beside or under the words go on one leaf of several: up to the second drawing, and what the room holds. @param {readonly Block[]} blocks @param {(some: readonly Block[]) => boolean} fits */
function oneDrawing(blocks, fits) {
  let count = 0;
  let drawings = 0;
  for (const block of blocks) {
    if (block.least !== undefined) drawings += 1;
    if (drawings > 1 || !fits(blocks.slice(0, count + 1))) break;
    count += 1;
  }
  return count;
}

/** How many of these blocks, from the first, stand in this room under those before them. @param {readonly Block[]} before @param {readonly Block[]} blocks @param {number} room */
function howMany(before, blocks, room) {
  let count = 0;
  while (count < blocks.length && stack([...before, ...blocks.slice(0, count + 1)]) <= room) count += 1;
  return count;
}

/**
 * @typedef {Object} Page
 * @property {Block} head      the step's number, its title and *Read aloud*
 * @property {Block} again     the head of a leaf after the first
 * @property {Block[]} words   in reading order
 * @property {Block[]} side    lying: what stands beside the words; upright: the drawings under them
 * @property {number} [over]   upright: the room between the title and the columns, px
 * @property {Block} [row]     upright: the drawings side by side as one block, where they can stand so
 */

/**
 * The leaves of a page set lying.
 * @param {Page} page @param {number} room   the height of a leaf, px
 * @returns {Leaf[]}
 */
export function lying({ head, again, words, side }, room) {
  /** @param {readonly Block[]} left @param {readonly Block[]} right @returns {Leaf} */
  const leaf = (left, right) => ({ top: [], columns: [ids(left), ids(right)], below: [], sizes: sized(right, room) });
  // One leaf: the last of the words may go over to the other column, as few as need to.
  for (let over = 0; over < words.length; over += 1) {
    const left = [head, ...words.slice(0, words.length - over)];
    const right = [...words.slice(words.length - over), ...side];
    if (stack(left) > room) continue;
    if (stack(right) <= room) return [leaf(left, right)];
    // What closes the right column may stand under the words instead.
    const last = side[side.length - 1];
    if (last && last.least === undefined && stack([...left, last]) <= room && stack(right.slice(0, -1)) <= room) return [leaf([...left, last], right.slice(0, -1))];
    break;
  }
  // More: each is filled before the next is begun, with one drawing beside its words.
  /** @type {Leaf[]} */
  const leaves = [];
  let rest = words;
  let beside = wellSized(side, room);
  while (rest.length > 0 || beside.length > 0) {
    const top = leaves.length === 0 ? head : again;
    const count = rest.length === 0 ? 0 : Math.max(1, howMany([top], rest, room));
    const left = [top, ...rest.slice(0, count)];
    rest = rest.slice(count);
    let right = beside.slice(0, beside.length === 0 ? 0 : Math.max(1, oneDrawing(beside, (some) => stack(some) <= room)));
    beside = beside.slice(right.length);
    if (right.length === 0) {
      right = rest.slice(0, howMany([], rest, room));
      rest = rest.slice(right.length);
    }
    leaves.push(leaf(left, right));
  }
  return leaves;
}

/**
 * Words in two columns as even as they go, broken before a part's head where that is nearly as
 * even; in one where `columns` is 1.
 * @param {readonly Block[]} words @param {1 | 2} columns
 * @returns {{ left: Block[], right: Block[], height: number }}
 */
export function even(words, columns) {
  if (columns === 1 || words.length < 2) return { left: [...words], right: [], height: stack(words) };
  let best = { left: [...words], right: /** @type {Block[]} */ ([]), height: stack(words), cost: Infinity };
  for (let at = 1; at < words.length; at += 1) {
    const left = words.slice(0, at);
    const right = words.slice(at);
    const height = Math.max(stack(left), stack(right));
    const cost = height - (right[0]?.opens ? WELL_BROKEN : 0) + (stack(right) > stack(left) ? 1 : 0);
    if (cost < best.cost) best = { left, right, height, cost };
  }
  return best;
}

/**
 * The leaves of a page set upright.
 * @param {Page} page @param {number} room   the height of a leaf, px
 * @param {1 | 2} [columns]                  the columns of its words
 * @returns {Leaf[]}
 */
export function upright({ head, again, words, side, row, over = 0 }, room, columns = 2) {
  /** @param {Block} top @param {readonly Block[]} said @param {readonly Block[]} drawn */
  const tall = (top, said, drawn) => stack([top, ...(said.length > 0 ? [{ id: '', height: even(said, columns).height, above: over }] : []), ...drawn]);
  /** @param {Block} top @param {readonly Block[]} said @param {readonly Block[]} drawn @returns {Leaf} */
  const leaf = (top, said, drawn) => {
    const { left, right } = even(said, columns);
    const taken = tall(top, said, drawn) - stack(drawn);
    return { top: [top.id], columns: [ids(left), ids(right)], below: ids(drawn), sizes: sized(drawn, room - taken) };
  };
  // One leaf: the drawings one under the other, or, lower, side by side.
  for (const drawn of row ? [side, [row]] : [side]) if (tall(head, words, drawn) <= room) return [leaf(head, words, drawn)];
  /** @type {Leaf[]} */
  const leaves = [];
  let rest = words;
  let drawings = wellSized(side, room - head.height - side.reduce((sum, block) => Math.max(sum, block.above), 0));
  while (rest.length > 0 || drawings.length > 0) {
    const top = leaves.length === 0 ? head : again;
    const first = rest.slice(0, 1);
    const drawn = oneDrawing(drawings, (some) => tall(top, first, some) <= room);
    const below = drawings.slice(0, drawn === 0 && first.length === 0 ? 1 : drawn);
    let count = first.length;
    while (count < rest.length && tall(top, rest.slice(0, count + 1), below) <= room) count += 1;
    leaves.push(leaf(top, rest.slice(0, count), below));
    rest = rest.slice(count);
    drawings = drawings.slice(below.length);
  }
  return leaves;
}
