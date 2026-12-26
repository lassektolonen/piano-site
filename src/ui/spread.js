/**
 * A Learn page of the course laid out for the screen it is on (docs/UI.md §9, *Learn*): its
 * blocks (the title, each paragraph, the figure, the sounds, the pictures …) are measured at the
 * width they will have and dealt out over leaves by src/ui/leaves.js, and the drawings are made
 * the size that leaves them. One leaf is in sight; where there are more, they are turned like
 * pages of the score.
 *
 * The blocks are made once and moved, so a voice reading them and a key sounding go on when the
 * screen is turned. The room over a block is its margin in the style sheet and is read from there.
 */

import { lying, upright } from './leaves.js';

/** @typedef {import('./leaves.js').Block} Block */

/**
 * @typedef {Object} Piece      a block as the page hands it over
 * @property {HTMLElement} el
 * @property {'words' | 'notes' | 'figure' | 'pictures'} kind   `words` are read; `notes` stand by the drawings when the page lies, and in the words' columns when it is upright
 * @property {boolean} [opens]  it begins with a head of its own
 */

/** The shape of every picture of the course: its width to its height. */
const SHAPE = 3 / 2;
/** A picture, px: the narrowest one is made, and the widest. */
const PICTURE = Object.freeze({ least: 300, most: 720 });
/** A figure is made no smaller than this share of its size. */
const FIGURE_LEAST = 0.7;
/** A page set upright and narrower than this has its words in one column, px. */
const NARROW = 560;

/** @param {string} className @param {readonly HTMLElement[]} [inside] */
function box(className, inside = []) {
  const element = document.createElement('div');
  element.className = className;
  element.append(...inside);
  return element;
}

/**
 * @param {Object} given
 * @param {HTMLElement} given.body         what the page stands in: its room is the room of a leaf
 * @param {HTMLElement} given.head         the title
 * @param {(leaf: number) => HTMLElement} given.again   the head of a leaf after the first
 * @param {HTMLElement | null} given.word  the word that stands at the head of whichever leaf is in sight
 * @param {readonly Piece[]} given.pieces  in reading order
 * @param {() => void} given.turned        another leaf is in sight, or there are more of them or fewer
 */
export function createSpread({ body, head, again, word, pieces, turned }) {
  const page = box('learn');
  /** @type {HTMLElement[]} */
  let leaves = [];
  let at = 0;
  /** The room the leaves were made for. */
  let madeFor = '';

  /** @param {number} to */
  function turn(to) {
    at = Math.min(Math.max(to, 0), Math.max(leaves.length - 1, 0));
    leaves.forEach((leaf, index) => {
      leaf.hidden = index !== at;
    });
    if (word) leaves[at]?.querySelector('.learn-head, .learn-again')?.append(word);
    turned();
  }

  /** Makes the leaves for the room there is; nothing while the page is out of sight, or when the room is as it was and nothing asks for them `anew`. */
  function lay(anew = false) {
    if (!page.isConnected || body.clientWidth === 0) return;
    const style = getComputedStyle(body);
    const room = Math.floor(body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
    const width = Math.floor(body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    const standing = document.documentElement.dataset.layout === 'tablet-portrait';
    const now = `${width} ${room} ${standing}`;
    if (now === madeFor && !anew) return;
    madeFor = now;
    // What stands on the leaf in sight is in sight afterwards.
    const kept = leaves[at]?.querySelector('.block:not(.learn-head, .learn-again)') ?? null;

    const setting = standing ? 'upright' : 'lying';
    const ruler = box(`learn-ruler ${setting}`);
    page.replaceChildren(ruler);
    // The room between two columns.
    const gap = parseFloat(getComputedStyle(ruler).columnGap);
    const columns = standing && width < NARROW ? 1 : 2;
    const column = Math.floor(columns === 1 ? width : (width - gap) / 2);
    /** How wide a title and a drawing are. */
    const across = standing ? width : column;
    /** @param {HTMLElement} element @param {number} wide */
    const measure = (element, wide) => {
      ruler.style.width = `${wide}px`;
      return { height: Math.ceil(element.getBoundingClientRect().height), above: parseFloat(getComputedStyle(element).marginTop) };
    };
    if (word) head.append(word);
    const [first, second] = [box('learn-column'), again(1)];
    for (const { el } of pieces) el.style.removeProperty('--drawn');
    ruler.append(first, head, second, ...pieces.map(({ el }) => el));

    /** How wide a figure is at its largest. @type {Map<string, number>} */
    const wide = new Map();
    /** The room between two pictures: side by side upright, one over the other lying. */
    let between = 0;
    /** The height of `count` pictures, each this wide. @param {number} count @param {number} each */
    const picturesHigh = (count, each) => Math.floor(standing ? each / SHAPE : count * (each / SHAPE) + (count - 1) * between);
    /** @param {Piece} piece @param {number} index @returns {Block} */
    const asBlock = (piece, index) => {
      const id = String(index);
      const drawn = piece.kind === 'figure' || piece.kind === 'pictures';
      const size = measure(piece.el, drawn ? across : column);
      if (piece.kind === 'figure') {
        wide.set(id, piece.el.querySelector('svg')?.getBoundingClientRect().width ?? across);
        return { id, ...size, least: Math.round(size.height * FIGURE_LEAST) };
      }
      if (piece.kind !== 'pictures') return { id, ...size, opens: piece.opens };
      const count = piece.el.childElementCount;
      between = parseFloat(getComputedStyle(piece.el).rowGap);
      const most = Math.min(standing ? (across - (count - 1) * between) / count : across, PICTURE.most);
      const least = Math.min(PICTURE.least, most);
      return { id, above: size.above, height: picturesHigh(count, most), least: picturesHigh(count, least) };
    };
    const blocks = pieces.map(asBlock);
    /** @param {(kind: Piece['kind']) => boolean} of */
    const those = (of) => blocks.filter((_, index) => of(/** @type {Piece} */ (pieces[index]).kind));
    const words = those((kind) => kind === 'words' || (standing && kind === 'notes'));
    const side = those((kind) => kind !== 'words' && !(standing && kind === 'notes'));
    const figure = blocks.find((_, index) => pieces[index]?.kind === 'figure');
    const picture = blocks.find((_, index) => pieces[index]?.kind === 'pictures' && pieces[index]?.el.childElementCount === 1);

    // Upright, a figure and a picture can stand side by side: the figure as wide as leaves the picture its least.
    /** @type {Block | undefined} */
    let row;
    const inRow = { figure: 0, picture: 0 };
    if (standing && figure && picture) {
      const most = /** @type {number} */ (wide.get(figure.id));
      inRow.figure = Math.floor(Math.min(most, width - gap - PICTURE.least));
      inRow.picture = Math.min(width - gap - inRow.figure, PICTURE.most);
      if (inRow.figure >= most * FIGURE_LEAST) row = { id: 'row', above: figure.above, height: Math.ceil(Math.max((figure.height * inRow.figure) / most, inRow.picture / SHAPE)) };
    }

    const set = { head: { id: 'head', ...measure(head, across) }, again: { id: 'again', ...measure(second, across) }, words, side };
    const plan = standing ? upright({ ...set, row, over: measure(first, column).above }, room, columns) : lying(set, room);

    /** @param {string} id @param {number} px */
    const makeWide = (id, px) => pieces[Number(id)]?.el.style.setProperty('--drawn', `${Math.floor(px)}px`);
    leaves = plan.map((leaf, index) => {
      /** @param {string} id @returns {HTMLElement[]} */
      const elements = (id) => {
        if (id === 'row') return [figure, picture].flatMap((block) => (block ? elements(block.id) : []));
        return [id === 'head' ? head : id === 'again' ? (index === 1 ? second : again(index)) : /** @type {Piece} */ (pieces[Number(id)]).el];
      };
      /** @param {string} className @param {readonly string[]} ids */
      const part = (className, ids) => box(className, ids.flatMap(elements));
      const sheet = box(`learn-leaf ${setting}${columns === 1 ? ' single' : ''}`);
      if (leaf.top.length > 0) sheet.append(part('learn-top', leaf.top));
      sheet.append(...leaf.columns.slice(0, columns).map((ids) => part('learn-column', ids)));
      if (leaf.below.length > 0) sheet.append(part(leaf.below[0] === 'row' ? 'learn-below row' : 'learn-below', leaf.below));
      if (leaf.below[0] === 'row' && figure && picture) {
        makeWide(figure.id, inRow.figure);
        makeWide(picture.id, inRow.picture);
      }
      for (const [id, height] of Object.entries(leaf.sizes)) {
        const count = pieces[Number(id)]?.kind === 'pictures' ? (pieces[Number(id)]?.el.childElementCount ?? 1) : 0;
        if (count > 0) makeWide(id, (standing ? height : (height - (count - 1) * between) / count) * SHAPE);
        else makeWide(id, ((wide.get(id) ?? across) * height) / (blocks[Number(id)]?.height ?? height));
      }
      return sheet;
    });
    page.replaceChildren(...leaves);
    turn(kept ? leaves.findIndex((leaf) => leaf.contains(kept)) : at);
  }

  return {
    page,
    lay,
    turn,
    /** The leaf in sight, from 0. */
    at: () => at,
    count: () => leaves.length,
    /** The leaf an element stands on, from 0; -1 for none. @param {Element} element */
    leafOf: (element) => leaves.findIndex((leaf) => leaf.contains(element)),
  };
}
