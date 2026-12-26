/**
 * Three of the course's drills (docs/UI.md §9, *Drill*), as pages:
 *
 * - *How long?* (`hold`): a bar is counted, its notes are pressed and held, and both the
 *   pressing and the letting go are judged (src/course/rhythms.js). On the pad, the space bar
 *   or a key on the cable; the microphone cannot be asked when a key was let go.
 * - Cards at sight (`cards`): four bars made anew (src/course/cards.js), with no names, no
 *   keys and no mark where the music is. They wait for the right key.
 * - Finger numbers (`fingers`): rows of numbers for one hand in its place on C, no notes yet;
 *   or the lines of a tune, played through.
 *
 * Each gives its page and what it does with what is played; src/ui/lesson.js puts the page up
 * and brings what is played.
 *
 * Untested on device: run in headless Chrome only.
 */

import { CARD_SLIPS, CARDS, newCard } from '../course/cards.js';
import { landmarksAt } from '../course/course.js';
import { countWord, LINES, lineDone, linesOf, mark, momentsOf, newLine, newRound, parseNote, roundDone, roundEnd, slipText, strike } from '../course/drill.js';
import { holdRound, holdsIn, judgeHolds } from '../course/rhythms.js';
import { staffStep } from '../score/pitch.js';
import { cardSvg, columnsOf, keyboardSvg, lengthsSvg } from './figures.js';
import { act, capital, drillText, make, roundPane, stretchOf, touchWord } from './lesson-parts.js';

/** @typedef {import('./lesson.js').DrillAt} DrillAt */

/**
 * What a drill needs of the page around it.
 * @typedef {Object} With
 * @property {(pitches: number[], sounding?: number[]) => void} listen   what the microphone listens for now
 * @property {(keys: number[][], how?: { gap?: number }) => void} sound  keys touched on the page sound
 * @property {(clicks: { t: number, accent: boolean }[]) => void} clicks
 * @property {() => void} quiet
 * @property {boolean} microphone      the piano is heard, not read from the cable
 * @property {boolean} cable
 * @property {(word: string, go: () => void) => void} more   told the word that begins the next round while one is over and not passed (`roundPane`)
 */

/**
 * A drill's page, and what it does with what is played.
 * @typedef {Object} Made
 * @property {HTMLElement} page
 * @property {(pitch: number, t: number) => void} [key]       a key struck, ms on the page's clock
 * @property {(pitch: number, t: number) => void} [release]   a key let go
 * @property {(t: number, down: boolean) => void} [space]     the space bar
 * @property {() => void} end                                 the page is left
 */

/** How long a right answer stands before the next, ms. */
const NEXT_AFTER_MS = 1500;
/** The counts before a bar that is held. */
const COUNT_IN = 4;
/** Beats a minute, where a drill does not say. */
const HOLD_TEMPO = 72;

/**
 * How long? One bar at a time: four counts, then the bar.
 * @param {DrillAt} one @param {With} with_ @returns {Made}
 */
export function holdDrill({ drill, label, passed }, with_) {
  const bars = drill.bars ?? ['q', 'h', 'w'];
  const beatMs = 60_000 / (drill.tempo ?? HOLD_TEMPO);
  let asked = holdRound(bars);
  let round = newRound(false, holdsIn(bars));
  /** @type {{ t0: number, frame: number } | null} the bar being counted: when its first count is, on the page's clock */
  let run = null;
  /** @type {{ from: number, to: number }[]} */
  let held = [];
  /** @type {number | null} when what is down now went down, in counts */
  let down = null;
  let count = -1;
  /** @type {{ right: boolean, said: string } | null} */
  let answer = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  const page = make('div', 'drill hold');
  const middle = make('div', 'drill-middle');
  const shown = make('div', 'drill-shown');
  const said = make('p', 'drill-said');
  said.setAttribute('aria-live', 'polite');
  const begin = touchWord('rhythm-begin', 'Begin', 'begin');
  const pad = act('tap-pad', '');
  pad.innerHTML = `<span class="label">Press and hold</span><i>${with_.cable ? 'Hold down here, any key on the piano, or the space bar' : 'Hold down here, or the space bar'}</i>`;
  middle.append(shown, said, begin, pad);
  const { pane, again, paint: paintRound } = roundPane(with_.more);
  page.append(drillText(drill, label), middle, pane);

  const bar = () => String(asked[Math.min(round.marks.length - (answer ? 1 : 0), asked.length - 1)]);
  /** @param {number} t */
  const counts = (t) => (run ? (t - run.t0) / beatMs : 0);

  function paint() {
    shown.innerHTML = lengthsSvg(bar(), { title: 'How long is it held?', count: count < 0 ? -1 : count % 4, ...(answer ? { held, right: answer.right } : down !== null && run ? { held: [...held, { from: down, to: Math.max(down, counts(performance.now())) }] } : { held }) });
    said.textContent = answer ? answer.said : run ? (count < COUNT_IN ? 'Count along.' : 'Now.') : '';
    said.classList.toggle('wrong', Boolean(answer && !answer.right));
    begin.hidden = run !== null || answer !== null || roundDone(round);
    paintRound(round, 'hold', answer !== null, roundDone(round) ? `${capital(countWord(round.of))} more` : answer && !answer.right ? 'Next ›' : '');
  }

  function start() {
    clearTimeout(timer);
    answer = null;
    held = [];
    down = null;
    const first = performance.now() + 350;
    run = { t0: first + COUNT_IN * beatMs, frame: 0 };
    // Nine clicks: the last one is where the bar is over.
    with_.clicks(Array.from({ length: COUNT_IN + 5 }, (_, index) => ({ t: first + index * beatMs, accent: index % 4 === 0 })));
    run.frame = requestAnimationFrame(tick);
    paint();
  }

  function tick() {
    if (!run) return;
    const now = counts(performance.now());
    count = Math.max(0, Math.floor(now + COUNT_IN + 0.02));
    if (now >= 4.6) {
      if (down !== null) held = [...held, { from: down, to: now }];
      down = null;
      halt();
      answer = judgeHolds(bar(), held);
      round = mark(round, answer.right);
      if (roundDone(round)) {
        if (roundEnd(round).passed) passed();
      } else if (answer.right) timer = setTimeout(start, NEXT_AFTER_MS);
      paint();
      return;
    }
    if (now >= 4) count = -1;
    paint();
    run.frame = requestAnimationFrame(tick);
  }

  function halt() {
    if (run) cancelAnimationFrame(run.frame);
    run = null;
    count = -1;
    with_.quiet();
  }

  /** @param {number} t */
  function pressed(t) {
    if (!run || down !== null || counts(t) < -0.5) return;
    down = counts(t);
    paint();
  }
  /** @param {number} t */
  function letGo(t) {
    if (!run || down === null) return;
    held = [...held, { from: down, to: counts(t) }];
    down = null;
    paint();
  }

  begin.addEventListener('click', start);
  again.addEventListener('click', () => {
    if (roundDone(round)) {
      round = newRound(false, holdsIn(bars));
      asked = holdRound(bars);
    }
    start();
  });
  pad.addEventListener('pointerdown', (event) => {
    pad.classList.add('down');
    pad.setPointerCapture?.(event.pointerId);
    pressed(event.timeStamp || performance.now());
  });
  for (const type of ['pointerup', 'pointercancel']) {
    pad.addEventListener(type, (event) => {
      pad.classList.remove('down');
      letGo(event.timeStamp || performance.now());
    });
  }
  /** @type {number | null} the key held, on the cable */
  let key = null;
  paint();
  return {
    page,
    ...(with_.microphone
      ? {}
      : {
          key: (/** @type {number} */ pitch, /** @type {number} */ t) => {
            if (key === null) pressed(t);
            key ??= pitch;
          },
          release: (/** @type {number} */ pitch, /** @type {number} */ t) => {
            if (key !== pitch) return;
            key = null;
            letGo(t);
          },
        }),
    space: (t, isDown) => (isDown ? pressed(t) : letGo(t)),
    end() {
      clearTimeout(timer);
      halt();
    },
  };
}

/**
 * Cards at sight: four in a round, each four bars that were not there before.
 * @param {DrillAt} one @param {With} with_ @returns {Made}
 */
export function cardsDrill({ drill, step, label, passed }, with_) {
  const known = landmarksAt(step);
  const plan = /** @type {import('../course/cards.js').CardPlan} */ (drill.card);
  const staves = plan.hands === 'R' ? 'treble' : plan.hands === 'L' ? 'bass' : 'grand';
  const upright = document.documentElement.dataset.layout === 'tablet-portrait';
  let round = newRound(false, CARDS);
  let music = '';
  /** @type {import('../course/drill.js').Moment[]} */
  let moments = [];
  let run = newLine();
  /** The keys of the moment before: they may sound still. */
  let before = /** @type {number[]} */ ([]);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  const page = make('div', 'drill cards');
  const middle = make('div', 'drill-middle');
  const shown = make('div', 'drill-shown');
  const said = make('p', 'drill-said');
  said.setAttribute('aria-live', 'polite');
  const keys = make('div', 'drill-keys');
  middle.append(shown, said, keys);
  const { pane, again, paint: paintRound } = roundPane(with_.more);
  page.append(drillText(drill, label), pane, middle);
  const [from, to] = stretchOf([48, 71, ...[plan.right, plan.left].flatMap((place) => (place ?? '').split(/\s+/).filter(Boolean).map((note) => parseNote(note).pitch))]);

  const keysNow = () => moments[run.at]?.notes.map((note) => note.pitch) ?? [];

  function ask() {
    clearTimeout(timer);
    const card = newCard(plan);
    music = staves === 'grand' ? `${card.right} // ${card.left}` : staves === 'treble' ? card.right : card.left;
    moments = momentsOf(columnsOf(music, staves));
    run = newLine();
    before = [];
    with_.listen(keysNow());
    paint();
  }

  /** @param {number} pitch @param {boolean} played   struck on the instrument, which sounds by itself */
  function struck(pitch, played) {
    if (moments.length === 0 || lineDone(run, moments)) return;
    const at = run.at;
    const now = keysNow();
    run = strike(run, moments, pitch);
    if (!played) with_.sound([[pitch]], { gap: 900 });
    if (lineDone(run, moments)) {
      round = mark(round, run.slips <= CARD_SLIPS);
      with_.listen([]);
      if (!roundDone(round)) {
        if (run.slips <= CARD_SLIPS) timer = setTimeout(ask, NEXT_AFTER_MS);
      } else if (roundEnd(round).passed) passed();
    } else if (run.at !== at) {
      before = now;
      with_.listen(keysNow(), before);
    }
    paint();
  }

  function paint() {
    const moment = moments[run.at];
    const waiting = moment ? moment.notes.filter((note) => !run.struck.includes(note.pitch)).map((note) => staffStep({ step: note.letter, alter: note.alter, octave: note.octave })) : [];
    shown.innerHTML = cardSvg(music, { staves, fifths: drill.fifths, time: drill.time ?? [4, 4], struck: run.at, lines: upright ? 2 : 1, waiting });
    keys.innerHTML = keyboardSvg({ from, to, touch: true, lit: run.wrong === null ? {} : { [run.wrong]: 'wrong' }, title: 'The keys' });
    const slips = run.slips === 0 ? 'Read without a wrong key.' : run.slips === 1 ? 'Read, with one wrong key.' : 'With more than one wrong key, the card does not count. Try the next one.';
    said.textContent = moment ? (run.wrong !== null ? slipText(moment, run.wrong, known) : '') : slips;
    said.classList.toggle('wrong', moment !== undefined && run.wrong !== null);
    paintRound(round, 'cards', moment === undefined, roundDone(round) ? 'Four more' : moment === undefined && run.slips > CARD_SLIPS ? 'Next card ›' : '');
  }

  again.addEventListener('click', () => {
    if (roundDone(round)) round = newRound(false, CARDS);
    ask();
  });
  keys.addEventListener('pointerdown', (event) => {
    const touched = /** @type {Element} */ (event.target).closest('[data-pitch]');
    if (touched) struck(Number(touched.getAttribute('data-pitch')), false);
  });
  ask();
  return {
    page,
    key: (pitch) => struck(pitch, true),
    end() {
      clearTimeout(timer);
      with_.listen([]);
    },
  };
}

/** The key under each finger, the hand in its place on C: the right thumb on middle C, the left little finger on the C below. */
const PLACE = { R: ['C4', 'D4', 'E4', 'F4', 'G4'], L: ['G3', 'F3', 'E3', 'D3', 'C3'] };

/**
 * Rows of finger numbers, played one after another. No notes yet: a number is a finger, and
 * the finger has its key. Of a tune (`tune`) the rows are its lines: all of them are in sight, one
 * goes on into the next, and it is passed by playing it to its end, whatever keys were wrong.
 * @param {DrillAt} one @param {With} with_ @returns {Made}
 */
export function fingersDrill({ drill, label, passed }, with_) {
  const rows = (drill.lines ?? []).map((row) => {
    const [hand, ...numbers] = row.trim().split(/\s+/);
    const place = PLACE[/** @type {'R' | 'L'} */ (hand)];
    const notes = numbers.map((number) => parseNote(String(place[Number(number) - 1])));
    return { hand: hand === 'L' ? 'Left hand' : 'Right hand', numbers, moments: notes.map((note, column) => ({ column, notes: [note] })) };
  });
  const { tune = false } = drill;
  const of = tune ? rows.length : LINES;
  let rounds = 0;
  let round = newRound(false, of);
  let row = /** @type {typeof rows[number]} */ (rows[0]);
  let run = newLine();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  const page = make('div', `drill numbers${tune ? ' tune' : ''}`);
  const middle = make('div', 'drill-middle');
  const shown = make('div', 'drill-shown finger-row');
  const said = make('p', 'drill-said wrong');
  said.setAttribute('aria-live', 'polite');
  const keys = make('div', 'drill-keys');
  middle.append(shown, said, keys);
  const { pane, again, paint: paintRound } = roundPane(with_.more);
  page.append(drillText(drill, label), middle, pane);

  /** @param {number[]} [sounding]   the key before it, still down where a tune goes on */
  function ask(sounding) {
    clearTimeout(timer);
    row = /** @type {typeof row} */ (rows[tune ? round.marks.length : /** @type {number} */ (linesOf(rows.length, rounds)[round.marks.length])]);
    run = newLine();
    with_.listen([/** @type {number} */ (row.moments[0]?.notes[0]?.pitch)], sounding);
    paint();
  }

  /** @param {number} pitch @param {boolean} played */
  function struck(pitch, played) {
    if (lineDone(run, row.moments)) return;
    const at = run.at;
    run = strike(run, row.moments, pitch);
    if (!played) with_.sound([[pitch]], { gap: 700 });
    if (lineDone(run, row.moments)) {
      round = mark(round, tune || run.slips === 0);
      if (tune && !roundDone(round)) {
        ask([pitch]);
        return;
      }
      with_.listen([]);
      if (!roundDone(round)) timer = setTimeout(ask, NEXT_AFTER_MS);
      else if (roundEnd(round).passed) passed();
    } else if (run.at !== at) with_.listen(row.moments[run.at]?.notes.map((note) => note.pitch) ?? [], [pitch]);
    paint();
  }

  /** @param {typeof row} one @param {number} at   how many of its numbers are played */
  const numbersOf = (one, at) => one.numbers.map((number, index) => make('span', `finger-number${index < at ? ' played' : index === at ? ' now' : ''}`, number));

  function paint() {
    const now = rows.indexOf(row);
    shown.replaceChildren(
      make('span', 'label', row.hand),
      ...(tune
        ? rows.map((one, index) => {
            const line = make('div', 'finger-line');
            line.append(...numbersOf(one, index < now ? one.numbers.length : index === now ? run.at : -1));
            return line;
          })
        : numbersOf(row, run.at)),
    );
    keys.innerHTML = keyboardSvg({ from: 48, to: 71, touch: true, named: { 48: 'C', 60: 'C' }, lit: run.wrong === null ? {} : { [run.wrong]: 'wrong' }, middle: true, title: 'The keys: touch the one under the finger' });
    said.textContent = run.wrong === null ? '' : `Finger ${['', 'one', 'two', 'three', 'four', 'five'][Number(row.numbers[run.at])]}: the thumb is one, and the little finger five.`;
    paintRound(round, tune ? 'tune' : 'fingers', lineDone(run, row.moments), roundDone(round) ? (tune ? 'Play it again' : 'Five more') : '');
  }

  again.addEventListener('click', () => {
    rounds += 1;
    round = newRound(false, of);
    ask();
  });
  keys.addEventListener('pointerdown', (event) => {
    const touched = /** @type {Element} */ (event.target).closest('[data-pitch]');
    if (touched) struck(Number(touched.getAttribute('data-pitch')), false);
  });
  ask();
  return {
    page,
    key: (pitch) => struck(pitch, true),
    end() {
      clearTimeout(timer);
      with_.listen([]);
    },
  };
}
