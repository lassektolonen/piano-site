/**
 * Where a page lets the tempo go: the words that slow the music down or press it on (*rit.*,
 * *rallentando*, *accelerando*, …) and the fermata (docs/TECHNICAL.md §4, *Rit., accel. and
 * fermatas*).
 *
 * A word says from where, and seldom how far or how much. How far is read off the page
 * (`bendsOf`): to the word or the number that gives the tempo back, else to a fermata, the
 * double bar or the end where one is near, else for two bars. How much is this project's own
 * choice (`SLOWER` and the numbers after it). A fermata makes its note about twice as long.
 *
 * The bends are laid along the performance, one after another; `musicTime` (tempo.js) makes
 * time of them.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** @typedef {import('./tempo.js').TempoBend} TempoBend */
/** @typedef {import('./tempo.js').TempoSection} TempoSection */

/**
 * @typedef {Object} TempoWord   what the words of a direction say of the tempo
 * @property {'bend' | 'back'} kind   it lets the tempo go, or it names one
 * @property {number} [share]     of a bend: the share of the tempo it comes to
 * @property {true} [atOnce]      it is there at once (*ritenuto*), and not little by little
 * @property {true} [toTheEnd]    it says itself that it goes to the end
 */

/** @typedef {TempoWord & { tick: number }} TempoSign   and where it stands in its bar */

/**
 * @typedef {Object} BarToBend   what is asked of a bar of the file (`PrintedBar` of musicxml.js)
 * @property {number} ticks
 * @property {boolean} fine
 * @property {boolean} repeatStart
 * @property {number} repeatEnd
 * @property {{ tick: number }[]} [tempos]   its tempos that have a number
 * @property {TempoSign[]} [signs]           its words, in order
 * @property {{ from: number, to: number }[]} [holds]   its fermatas, in order: the last stretch of the note each stands over
 * @property {true} [closes]                 a double bar stands at its end
 */

// How much. None of these numbers is on a page; they are this project's own, and moderate.
/** The tempo that *rit.*, *rall.* and their like come to, as a share of the one before. */
export const SLOWER = 0.7;
/** The same with *poco*, and of the words for a sound that dies away (*smorzando*, *morendo*). */
export const A_LITTLE_SLOWER = 0.85;
/** With *molto*. */
export const MUCH_SLOWER = 0.5;
/** *Ritenuto*, held back at once: plain, with *poco*, with *molto*. */
export const HELD_BACK = 0.8;
export const A_LITTLE_HELD = 0.9;
export const MUCH_HELD = 0.65;
/** *Accelerando*, *stringendo*: plain, with *poco*, with *molto*. */
export const QUICKER = 1.25;
export const A_LITTLE_QUICKER = 1.12;
export const MUCH_QUICKER = 1.5;
/** A word that follows on another of its direction goes on from the tempo reached, at least by this share, and no further than `SLOWEST`. */
const FURTHER = 0.85;
const SLOWEST = 0.4;

/** A fermata makes its note twice as long, but by no less than this and no more, seconds at the piece's own tempo. */
export const HOLD_LEAST_S = 1;
export const HOLD_MOST_S = 3;

// How far, in bars, the one the word stands in counted.
/** Where nothing near says how far. */
const OWN_BARS = 2;
/** A double bar, a repeat sign or a fermata so near is where it leads. */
const TO_THE_CLOSE = 4;
/** So near the end of the music it goes to the end. */
const TO_THE_LAST = 6;
/** A word or number that gives the tempo back is looked for so far. */
const LOOK_BARS = 9;

const HELD = /\b(?:riten(?:uto|ente)?|retenu|retenez|en retenant)(?![a-zà-ÿ])/;
const SLOWING = /(?:\b(?:rit(?:ard[a-z]*)?|rall(?:ent[a-z]*)?|allarg[a-z]*|slarg[a-z]*|slent[a-z]*|ralenti[a-z]*|zur[uü]ckhalt[a-z]*|verlangsam[a-z]*)|\bc[eé]dez)(?![a-zà-ÿ])/;
const DYING = /\b(?:smorz[a-z]*|calando|moren[a-z]*|perden[a-z]*)(?![a-zà-ÿ])/;
const QUICKENING = /\b(?:accel[a-z]*|string(?=\.)|stringendo|affrett[a-z]*|stretto|en animant|animez|serrez|en serrant|pressez|en pressant|beschleunig[a-z]*)(?![a-zà-ÿ])/;
/** A word that names a tempo: the one before (*a tempo*), or a new one. */
const NAMES_A_TEMPO = /\b(?:tempo|mosso|mouv[a-z]*|animato|vivo|vivace|allegr[a-z]*|andant[a-z]*|adagio|largo|larghetto|lento|lent|presto|moderato|grave|tranquillo|calmato|vite|slow(?:ly|er)?|quick(?:ly|er)?|fast(?:er)?)(?![a-zà-ÿ])|\banimé/;
const LITTLE = '(?:un )?(?:poco|pochissimo|peu|etwas)';
const MUCH = '(?:molto|assai|très|beaucoup|sehr)';

/**
 * What the words of a direction say of the tempo, if anything.
 * @param {string} words
 * @returns {TempoWord | null}
 */
export function tempoWord(words) {
  // *Poco a poco* says little by little, and nothing of how much.
  const text = words
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/poco a poco|peu à peu/g, '')
    .trim();
  /** @type {[RegExp, number, number, number][]} the words with what they come to: plain, a little, much */
  const table = [
    [HELD, HELD_BACK, A_LITTLE_HELD, MUCH_HELD],
    [SLOWING, SLOWER, A_LITTLE_SLOWER, MUCH_SLOWER],
    [DYING, A_LITTLE_SLOWER, A_LITTLE_SLOWER, SLOWER],
    [QUICKENING, QUICKER, A_LITTLE_QUICKER, MUCH_QUICKER],
  ];
  for (const [pattern, plain, little, much] of table) {
    const found = pattern.exec(text);
    if (!found) continue;
    const before = text.slice(0, found.index);
    const after = text.slice(found.index + found[0].length);
    if (/\b(?:senza|non|sans|ohne) $/.test(before)) continue;
    const said = (/** @type {string} */ how) => new RegExp(`(?:^|[^a-zà-ÿ])${how} $`).test(before) || new RegExp(`^[. ]+${how}(?![a-zà-ÿ])`).test(after);
    const share = said(LITTLE) ? little : said(MUCH) ? much : plain;
    return { kind: 'bend', share, ...(pattern === HELD ? { atOnce: /** @type {const} */ (true) } : {}), ...(/\bal fine\b|jusqu'à la fin/.test(after) ? { toTheEnd: /** @type {const} */ (true) } : {}) };
  }
  return NAMES_A_TEMPO.test(text) ? { kind: 'back' } : null;
}

/**
 * The fermatas of a bar: for each the last stretch of its note, from the last note that begins under it to its end. Of
 * fermatas over notes that sound together (both hands, two voices) the one that ends first counts.
 * @param {readonly { from: number, to: number }[]} over   the notes and rests that have one, in ticks of the bar
 * @param {readonly number[]} onsets   where the bar's notes begin
 * @returns {{ from: number, to: number }[]} in order, none within another
 */
export function holdsOf(over, onsets) {
  /** @type {{ from: number, to: number }[]} */
  const holds = [];
  for (const { from, to } of over.toSorted((a, b) => a.to - b.to || a.from - b.from)) {
    const before = holds.at(-1);
    if (before && from < before.to) continue;
    holds.push({ from: Math.max(from, ...onsets.filter((tick) => tick < to)), to });
  }
  return holds;
}

/**
 * The bends of a performance.
 *
 * A word at a place that has a number of its own is left to the number. A fermata in the bar of
 * the *Fine* counts only the last time, when the music ends there.
 * @param {readonly BarToBend[]} bars
 * @param {readonly number[]} order        the bars' indices in the order they are played
 * @param {readonly TempoSection[]} sections   the tempos of the performance; at least one
 * @param {number} ticksPerQuarter
 * @returns {TempoBend[]} in order, none within another
 */
export function bendsOf(bars, order, sections, ticksPerQuarter) {
  const played = order.map((index) => /** @type {BarToBend} */ (bars[index]));
  /** @type {number[]} where each bar played begins, in ticks, and last where the music ends */
  const begins = [0];
  for (const bar of played) begins.push(/** @type {number} */ (begins.at(-1)) + bar.ticks);
  const at = (/** @type {number} */ n, tick = 0) => /** @type {number} */ (begins[n]) + tick;
  const last = played.length - 1;
  /** Whether the music comes to a close with a bar played: a double bar, a repeat sign, a way back, the end. */
  const closes = (/** @type {number} */ n) => n === last || played[n]?.closes === true || /** @type {BarToBend} */ (played[n]).repeatEnd > 0 || played[n + 1]?.repeatStart === true || /** @type {number} */ (order[n + 1]) <= /** @type {number} */ (order[n]);

  /** @typedef {{ n: number, tick: number, bend?: TempoSign, hold?: { from: number, to: number } }} Happening   a word, a number or a fermata where it is played; neither: a tempo is named */
  /** @type {Happening[]} */
  const all = played.flatMap((bar, n) => {
    /** @type {Happening[]} */
    const here = (bar.tempos ?? []).map(({ tick }) => ({ n, tick }));
    for (const sign of bar.signs ?? []) if (!here.some((one) => one.tick === sign.tick && !one.bend)) here.push(sign.kind === 'bend' ? { n, tick: sign.tick, bend: sign } : { n, tick: sign.tick });
    if (!bar.fine || n === last) for (const hold of bar.holds ?? []) here.push({ n, tick: hold.from, hold });
    return here.sort((a, b) => a.tick - b.tick);
  });

  /** Where the bend that begins at a happening ends, in ticks of the performance. @param {number} i @param {number} share @param {boolean} toTheEnd */
  const endOf = (i, share, toTheEnd) => {
    const { n, tick } = /** @type {Happening} */ (all[i]);
    const nearEnd = toTheEnd || last - n < TO_THE_LAST;
    let close = n;
    while (!closes(close)) close += 1;
    // Unless something comes before it: to the end where it is near, else to the double bar where that is, else its own two bars.
    const own = nearEnd ? last : close - n < TO_THE_CLOSE ? close : n + OWN_BARS - 1;
    for (const next of all.slice(i + 1)) {
      if (next.n === n && next.tick <= tick) continue;
      const far = next.n - n;
      if (next.hold) {
        if (next.n <= own || far < TO_THE_CLOSE) return at(next.n, next.tick);
      } else if (next.bend && /** @type {number} */ (next.bend.share) < 1 === share < 1) {
        if (next.n <= own) return at(next.n, next.tick);
      } else if (far < LOOK_BARS || nearEnd) return at(next.n, next.tick);
      break;
    }
    return at(own + 1);
  };

  const bpmAt = (/** @type {number} */ ticks) => /** @type {TempoSection} */ (sections.findLast((section) => section.tQuarter * ticksPerQuarter <= ticks + 1) ?? sections[0]).bpm;
  /** @type {{ from: number, to: number, begins: number, ends: number }[]} in ticks */
  const laid = [];
  /** Those of them that are fermatas. */
  const held = new Set();
  all.forEach((one, i) => {
    const before = laid.at(-1);
    const from = Math.max(at(one.n, one.tick), before?.to ?? 0);
    // What follows on a bend at once goes on from the tempo it came to; after a fermata the tempo is there again.
    const reached = before && before.to === from && !held.has(before) ? before.ends : 1;
    if (one.hold) {
      const to = at(one.n, one.hold.to);
      if (to <= from) return;
      const seconds = (((to - from) / ticksPerQuarter) * 60) / (bpmAt(from) * reached);
      const share = (reached * seconds) / (seconds + Math.min(HOLD_MOST_S, Math.max(HOLD_LEAST_S, seconds)));
      const hold = { from, to, begins: share, ends: share };
      held.add(hold);
      laid.push(hold);
    } else if (one.bend) {
      const share = /** @type {number} */ (one.bend.share);
      const to = endOf(i, share, one.bend.toTheEnd === true);
      if (to <= from) return;
      const goesOn = reached !== 1 && reached < 1 === share < 1;
      const ends = !goesOn ? share : share < 1 ? Math.max(SLOWEST, Math.min(share, reached * FURTHER)) : Math.max(share, reached / FURTHER);
      laid.push({ from, to, begins: one.bend.atOnce ? ends : reached, ends });
    }
  });
  return laid.map(({ from, to, begins: first, ends }) => ({ from: from / ticksPerQuarter, to: to / ticksPerQuarter, begins: first, ends }));
}
