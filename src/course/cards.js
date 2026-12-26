/**
 * Cards to read at sight (docs/UI.md §9, *Drill*): four bars that nobody has seen before, put
 * together from what the course has taught so far. A known tune is soon played by ear and by
 * memory; a new one can only be read.
 *
 * A card is a line for each hand in the shorthand of src/ui/figures.js (`columnsOf`). Its
 * notes come from the place each hand lies in, its lengths from a list of bars. It moves as a
 * tune does: mostly to the next note, sometimes over one, seldom further, and it comes home at
 * the end.
 *
 * Pure module: no DOM. By chance, unless told what to draw from.
 */

/** Cards in a round; all but one of them pass the drill. */
export const CARDS = 4;

/** Wrong keys a card may have and still be read. */
export const CARD_SLIPS = 1;

/**
 * What a drill's cards are made of.
 * @typedef {Object} CardPlan
 * @property {'R' | 'L' | 'turns' | 'both'} hands   one hand; both, bar by bar in turns; or both at once, the left with long notes
 * @property {string} [right]    the notes the right hand lies on, from the lowest up: `C4 D4 E4 F4 G4`
 * @property {string} [left]     the left hand's
 * @property {string[]} bars     the bars its lengths are taken from: `q q h`, `h. qr`
 * @property {string[]} [under]  both at once: the bars of the left hand's long notes; one note for the bar without it
 * @property {string} home       the letter it ends on
 * @property {number} [widest]   the widest move, in places on the staff; a third (2) without it
 */

/**
 * A card: each hand's bars, `|` between them, `R` for a bar in which the hand waits.
 * @typedef {Object} Card
 * @property {string} right
 * @property {string} left
 */

const BARS = 4;
/** Note values, in quarter notes. */
const VALUE = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };
/** A value's length: `h.` is three quarter notes, `qr` one. @param {string} value */
const lengthOf = (value) => VALUE[/** @type {keyof typeof VALUE} */ (value[0])] * (value.includes('.') ? 1.5 : 1);

const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** @param {string} note */
const pitchOf = (note) => {
  const found = /^([A-G])(#|b)?(\d)/.exec(note);
  if (!found) throw new Error(`Not a note: "${note}"`);
  return (Number(found[3]) + 1) * 12 + PITCH[/** @type {keyof typeof PITCH} */ (found[1])] + (found[2] === '#' ? 1 : found[2] === 'b' ? -1 : 0);
};

/** @template T @param {readonly T[]} list @param {() => number} random @returns {T} */
const oneOf = (list, random) => /** @type {T} */ (list[Math.min(list.length - 1, Math.floor(random() * list.length))]);

/** Which hand has each bar of a card in turns: each hand at least once, and never one hand for three bars. */
const TURNS = ['RLRL', 'LRLR', 'RRLL', 'LLRR', 'RLLR', 'LRRL'];

/** How likely a move is, by how far it goes: the same key again, the next, over one, further. */
const LIKELY = [0.14, 0.5, 0.26, 0.06, 0.04];

/**
 * The next place of a tune, from the last ones.
 * @param {number[]} walked @param {number} places   how many the hand has @param {number} widest @param {() => number} random
 */
function nextPlace(walked, places, widest, random) {
  const last = /** @type {number} */ (walked[walked.length - 1]);
  const again = walked[walked.length - 2] === last;
  /** @type {[number, number][]} */
  const moves = [];
  for (let to = 0; to < places; to += 1) {
    const far = Math.abs(to - last);
    if (far > widest || (far === 0 && again)) continue;
    // After a wide move the tune turns back.
    const before = walked[walked.length - 2];
    const on = before !== undefined && Math.abs(last - before) > 1 && Math.sign(to - last) === Math.sign(last - before);
    moves.push([to, (LIKELY[far] ?? 0.04) * (on ? 0.3 : 1)]);
  }
  let left = random() * moves.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [to, weight] of moves) {
    left -= weight;
    if (left <= 0) return to;
  }
  return moves[moves.length - 1]?.[0] ?? last;
}

/** The notes of a bar's shorthand, and its rests. @param {string} bar */
const valuesIn = (bar) => bar.trim().split(/\s+/);

/**
 * A new card.
 * @param {CardPlan} plan
 * @param {() => number} [random]
 * @returns {Card}
 */
export function newCard(plan, random = Math.random) {
  const places = { R: (plan.right ?? '').split(/\s+/).filter(Boolean), L: (plan.left ?? '').split(/\s+/).filter(Boolean) };
  const widest = plan.widest ?? 2;
  const turns = plan.hands === 'turns' ? oneOf(TURNS, random) : (plan.hands === 'L' ? 'L' : 'R').repeat(BARS);
  /** @type {string[]} the bars of the tune */
  const lengths = [];
  for (let at = 0; at < BARS; at += 1) {
    // The last bar ends with a note, and the first begins with one; none comes twice running.
    const fits = plan.bars.filter((bar) => bar !== lengths[at - 1] && (at > 0 || !/^\S*r(\s|$)/.test(bar)) && (at < BARS - 1 || !/r$/.test(bar)));
    lengths.push(oneOf(fits.length > 0 ? fits : plan.bars, random));
  }

  /** Where each hand's tune has been. @type {Record<'R' | 'L', number[]>} */
  const walked = { R: [], L: [] };
  const home = (/** @type {'R' | 'L'} */ hand) => {
    const at = places[hand].findIndex((note) => note.startsWith(plan.home));
    return at < 0 ? 0 : at;
  };
  /** @type {Record<'R' | 'L', string[]>} */
  const bars = { R: [], L: [] };
  /** @type {{ at: number, pitch: number }[][]} the tune's notes in each bar, from its beginning, for the hand under it */
  const tune = [];
  lengths.forEach((bar, at) => {
    const hand = /** @type {'R' | 'L'} */ (turns[at]);
    const other = hand === 'R' ? 'L' : 'R';
    const own = places[hand];
    const values = valuesIn(bar);
    const notes = values.filter((value) => !value.endsWith('r')).length;
    let left = notes;
    let when = 0;
    /** @type {{ at: number, pitch: number }[]} */
    const struck = [];
    const written = values.map((value) => {
      const begins = when;
      when += lengthOf(value);
      if (value.endsWith('r')) return value;
      left -= 1;
      const path = walked[hand];
      const last = at === BARS - 1 && left === 0;
      const nearly = at === BARS - 1 && left === 1;
      const begin = () => oneOf([home(hand), home(hand), Math.min(own.length - 1, home(hand) + 2), Math.min(own.length - 1, home(hand) + 4)], random);
      let to = last ? home(hand) : path.length === 0 ? begin() : nextPlace(path, own.length, widest, random);
      // The note before the last stands next to it, so that the last one is reached.
      if (nearly && Math.abs(to - home(hand)) > 2) to = home(hand) + (home(hand) > 0 && to < home(hand) ? -1 : 1);
      path.push(to);
      const note = /** @type {string} */ (own[to]);
      struck.push({ at: begins, pitch: pitchOf(note) });
      return `${value} ${note}`;
    });
    tune.push(struck);
    bars[hand].push(written.join(' '));
    if (plan.hands !== 'both') bars[other].push('R');
  });

  if (plan.hands === 'both') {
    // Under the tune the left hand has long notes that sound well with what begins above them; at the end it is home.
    /** @type {number | null} */
    let before = null;
    tune.forEach((struck, at) => {
      const last = at === BARS - 1;
      const whole = valuesIn(String(plan.bars[0])).reduce((sum, value) => sum + lengthOf(value), 0);
      const under = last || !plan.under ? (whole === 3 ? 'h.' : 'w') : oneOf(plan.under, random);
      let when = 0;
      bars.L.push(
        valuesIn(under)
          .map((value) => {
            const above = [...struck].reverse().find((note) => note.at <= when) ?? struck[0];
            when += lengthOf(value);
            const sweet = places.L.map((note, index) => ({ index, apart: (((above?.pitch ?? 0) - pitchOf(note)) % 12 + 12) % 12 })).filter(({ index, apart }) => [0, 3, 4, 7, 8, 9].includes(apart) && index !== before);
            const to = last ? home('L') : (oneOf(sweet.length > 0 ? sweet : [{ index: home('L'), apart: 0 }], random).index);
            before = to;
            return `${value} ${places.L[to]}`;
          })
          .join(' '),
      );
    });
  }
  return { right: bars.R.join(' | '), left: bars.L.join(' | ') };
}
