/**
 * The line-up of a finished run with the music (docs/TECHNICAL.md §4, *Play*).
 *
 * In Play nothing follows the playing. What was struck is kept, and when the player asks
 * for a review all of it is laid against the steps of the music at once: with the whole run
 * in hand a strike is placed by what came before it and by what came after, so one strike
 * that fits nowhere costs one mark and holds nothing up.
 *
 * **Strikes.** The events of the run are taken as strikes: keys struck within `chordMs` of the
 * first are one strike. Each key has a weight, and the weights of a strike add up to one: by
 * the cable every key counts alike; through the microphone a key's weight is its share of what
 * the strike's sound is explained by (the event's `confidence`).
 *
 * **The line-up.** Every strike is either given to a step or left over. Given to a step, it
 * is worth the weight of its keys that the step asks for. From the step of the strike before,
 * the music may go on to the next step (free), stay (the step struck again), pass over steps,
 * or go back, each at a price (passing over many steps costs no more than going elsewhere
 * does); a strike left over is worth `extra`, so that a strike which has
 * less than that of a step's keys is rather no step's. By the cable a strike given to a step is
 * worth `instead` at least, a little less than one left over: a wrong key goes on to the next
 * step as the right one does, so a key that happens to be the next step's is a wrong key in its
 * place and not a step left out. The line-up is the one of the highest
 * worth over the whole run, found in one pass over strikes and steps (the prices of passing
 * over and of going back grow evenly with the distance, so the best step to come from is kept
 * as the pass goes and not looked for anew).
 *
 * **What it comes to.** Each step that was reached is judged by the last time it was played:
 * played (`step`), or not played whole (`skip`, with the keys not struck). A step passed over
 * in a short jump was left out (`skip`); a longer jump is the player going elsewhere, and what
 * lies between is not judged. A strike that is no step's is a wrong key, struck before the
 * step that would have come next (`wrong`); so is a key struck with a step that the step does
 * not ask for. Wrong keys are kept from every time through.
 *
 * Through an input that only hears (the microphone), the keys of a strike are a judgement.
 * A step whose strike has at least `right` of its weight on the step's keys was played. Below
 * that, a strike that names another key clearly (`clear`, and not `faint`) is a wrong key in
 * the step's place; one that names none counts as the step played, and the decision says that
 * its keys were not made out (`unclear`). Of a run in which too many were not (`heardWell`)
 * nothing is said at all. A strike left over is a wrong key only when it names a key clearly.
 * The keys of a chord are not judged one by one.
 *
 * The decisions are those of the wait engine (src/engine/wait.js), so that a run in Play is
 * recorded, replayed and counted like any other.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** @typedef {import('../input/source.js').InputEvent} InputEvent */

export const LINEUP = Object.freeze({
  chordMs: 40, // keys struck within this of the first are one strike
  extra: 0.4, // what a strike left over is worth
  instead: 0.39, // by the cable, what a strike given to a step is worth at least: a wrong key in the step's place
  again: 0.25, // the price of a step struck again
  skip: 0.5, // of passing over one step
  skipEach: 0.25, // and of every further step passed over,
  leap: 1.5, // or, where that is less, of going elsewhere ahead
  leapEach: 0.02, // and of every step leapt over
  back: 0.6, // of going back
  backEach: 0.02, // and of every step gone back
  startEach: 0.02, // of beginning a step away from where the run was put,
  startMost: 0.5, // at most this
  right: 0.4, // heard only: a strike with this much of its weight on the step's keys is the step played
  clear: 0.4, // heard only: a key with this much of a strike's weight is named
  leftOut: 8, // steps passed over in one jump of at most this many were left out; a longer jump went elsewhere
});

/**
 * @typedef {Object} LineStep   a step of the music that asks for keys
 * @property {number} index                 its place among the steps of the score
 * @property {readonly number[]} pitches    the keys it asks for
 * @property {readonly number[]} [pass]     keys of the hand that is not practised, struck with it or before the next step: they are let pass
 */

/**
 * @typedef {{ type: 'step', t: number, step: number, next: number, waitedMs: null, wrong: number, unclear?: true }
 *   | { type: 'skip', t: number, step: number, missed: number[], wrong: number }
 *   | { type: 'wrong', t: number, step: number, pitch: number, certain: boolean }
 *   | { type: 'finished', t: number, steps: number, wrong: number }} LineDecision
 *   As the wait engine's (src/engine/wait.js). A step played that is `unclear`: its strike was
 *   heard and its keys were not made out.
 */

/** A run heard with more than this share of its steps not made out was not heard well enough to say anything of it. */
export const UNHEARD = 0.2;

/**
 * Whether a run was heard well enough to be judged (`UNHEARD`). By the cable it always is.
 * @param {readonly { type: string, unclear?: boolean }[]} decisions
 */
export function heardWell(decisions) {
  const steps = decisions.filter((decision) => decision.type === 'step' || decision.type === 'skip');
  return steps.filter((step) => step.unclear).length <= UNHEARD * steps.length;
}

/**
 * @typedef {Object} Visit   one time a step was played
 * @property {number} step   its place among the steps of the score
 * @property {number} t      when its first key was struck
 * @property {'first' | 'next' | 'skip' | 'back'} kind   how the music came to it: the run's first step, the step after the one before, past steps, or back
 */

/**
 * @typedef {Object} LineUp
 * @property {(LineDecision & { event: number })[]} decisions   in the order of the run; `event`: the index of the event each answers
 * @property {Visit[]} visits        the steps as they were played, in the order of the run
 * @property {number} strikes        strikes in the run
 * @property {number} back           times the playing went back
 */

/**
 * @typedef {Object} Strike
 * @property {number} t
 * @property {number} first    the index of its first event
 * @property {number} last     and of its last
 * @property {Map<number, number>} keys   key → weight; the weights add up to one
 * @property {boolean} faint   every key of it was heard faintly
 */

/**
 * The strikes of a run.
 * @param {readonly (InputEvent | { type: string, t: number })[]} events
 * @param {number} [chordMs]
 * @returns {Strike[]}
 */
export function strikesOf(events, chordMs = LINEUP.chordMs) {
  /** @type {Strike[]} */
  const strikes = [];
  /** @type {Strike | null} */
  let open = null;
  events.forEach((event, index) => {
    if (event.type !== 'on') return;
    const on = /** @type {import('../input/source.js').NoteEvent} */ (event);
    if (!open || on.t - open.t > chordMs) {
      open = { t: on.t, first: index, last: index, keys: new Map(), faint: true };
      strikes.push(open);
    }
    open.last = index;
    open.keys.set(on.pitch, (open.keys.get(on.pitch) ?? 0) + Math.max(0, on.confidence ?? 1));
    open.faint = open.faint && on.faint === true;
  });
  for (const strike of strikes) {
    let sum = 0;
    for (const weight of strike.keys.values()) sum += weight;
    if (sum > 0) for (const [key, weight] of strike.keys) strike.keys.set(key, weight / sum);
  }
  return strikes;
}

/**
 * The steps of a score that ask for keys, as the line-up takes them: of the hands practised,
 * the notes that are struck (a note tied from the one before is not). What the hand that is
 * not practised has with a step, or between it and the next, is let pass there.
 * @param {import('../score/model.js').Score} score
 * @param {import('../score/model.js').Hands} [hands]
 * @param {number} [since]   the first step taken: a passage begins here
 * @returns {LineStep[]}
 */
export function lineSteps(score, hands = 'both', since = 0) {
  /** @type {{ index: number, pitches: number[], pass: number[] }[]} */
  const out = [];
  for (let index = Math.max(0, since); index < score.steps.length; index += 1) {
    const notes = /** @type {import('../score/model.js').Step} */ (score.steps[index]).notes.filter((note) => !note.tiedFrom);
    const mine = notes.filter((note) => hands === 'both' || note.hand === hands);
    const other = notes.filter((note) => !mine.includes(note)).map((note) => note.pitch);
    if (mine.length > 0) out.push({ index, pitches: [...new Set(mine.map((note) => note.pitch))].sort((a, b) => a - b), pass: other });
    else out.at(-1)?.pass.push(...other);
  }
  return out;
}

/**
 * A run lined up with a score.
 * @param {readonly (InputEvent | { type: string, t: number })[]} events
 * @param {import('../score/model.js').Score} score   as far as the run goes: a passage's score ends where the passage does
 * @param {Object} run
 * @param {import('../score/model.js').Hands} [run.hands]
 * @param {number} [run.since]     the first step of the passage; the piece's first without it
 * @param {number} [run.from]      the step the run was put at
 * @param {boolean} [run.certain]
 * @returns {LineUp}
 */
export function lineUpRun(events, score, run = {}) {
  const steps = lineSteps(score, run.hands, run.since);
  return lineUp(events, steps, { certain: run.certain, from: Math.max(0, steps.findIndex((step) => step.index >= (run.from ?? 0))) });
}

/** @type {LineUp} */
const NOTHING = Object.freeze({ decisions: [], visits: [], strikes: 0, back: 0 });

/**
 * @param {readonly (InputEvent | { type: string, t: number })[]} events   the run, as it came
 * @param {readonly LineStep[]} steps    the steps that ask for keys, in the order of the music
 * @param {Object} [options]
 * @param {boolean} [options.certain]    the input knows its keys (the cable); otherwise the keys of a strike are a judgement
 * @param {number} [options.from]        where the run was put: the place in `steps` it most likely begins at
 * @param {Partial<typeof LINEUP>} [options.prices]
 * @returns {LineUp}
 */
export function lineUp(events, steps, options = {}) {
  const price = { ...LINEUP, ...options.prices };
  const certain = options.certain ?? true;
  const strikes = strikesOf(events, price.chordMs);
  const S = steps.length;
  const O = strikes.length;
  if (S === 0 || O === 0) return { ...NOTHING, strikes: O };
  const from = Math.max(0, Math.min(S - 1, options.from ?? 0));
  const least = certain ? price.instead : 0;
  const passOf = steps.map((step) => new Set(step.pass ?? []));

  /** What a strike is worth given to a step: the weight of the step's keys, of all that is not let pass there. @param {Strike} strike @param {number} s */
  const worth = (strike, s) => {
    const pass = /** @type {Set<number>} */ (passOf[s]);
    let all = 0;
    for (const [key, weight] of strike.keys) if (!pass.has(key)) all += weight;
    if (all <= 0) return 0;
    let own = 0;
    for (const key of /** @type {LineStep} */ (steps[s]).pitches) own += strike.keys.get(key) ?? 0;
    return own / all;
  };

  // The best worth of the run so far that ends at each state: 0, no step yet; s, the step s - 1.
  let before = new Float64Array(S + 1).fill(-Infinity);
  before[0] = 0;
  const Came = S + 1 < 32_767 ? Int16Array : Int32Array;
  /** @type {(Int16Array | Int32Array)[]} for every strike and state, the state it came from; -1: the strike was left over */
  const came = [];
  const behind = new Float64Array(S + 2);
  const behindAt = new Int32Array(S + 2);
  for (const strike of strikes) {
    const now = new Float64Array(S + 1).fill(-Infinity);
    const back = new Came(S + 1).fill(-2);
    for (let s = 0; s <= S; s += 1) {
      if (before[s] === -Infinity) continue;
      now[s] = /** @type {number} */ (before[s]) + price.extra;
      back[s] = -1;
    }
    // Going back to s from any later state p: before[p] - backEach * p is best over p > s.
    behind[S + 1] = -Infinity;
    behindAt[S + 1] = -1;
    for (let p = S; p >= 1; p -= 1) {
      const value = /** @type {number} */ (before[p]) - price.backEach * p;
      if (value > /** @type {number} */ (behind[p + 1])) {
        behind[p] = value;
        behindAt[p] = p;
      } else {
        behind[p] = /** @type {number} */ (behind[p + 1]);
        behindAt[p] = /** @type {number} */ (behindAt[p + 1]);
      }
    }
    // Passing over steps to s from an earlier state p: before[p] + skipEach * p is best over 1 <= p <= s - 2.
    // Going elsewhere ahead: the same with leapEach.
    let ahead = -Infinity;
    let aheadAt = -1;
    let far = -Infinity;
    let farAt = -1;
    for (let s = 1; s <= S; s += 1) {
      if (s >= 3) {
        const value = /** @type {number} */ (before[s - 2]) + price.skipEach * (s - 2);
        if (value > ahead) {
          ahead = value;
          aheadAt = s - 2;
        }
        const leap = /** @type {number} */ (before[s - 2]) + price.leapEach * (s - 2);
        if (leap > far) {
          far = leap;
          farAt = s - 2;
        }
      }
      // The step after the one before first: of ways alike it is the one taken.
      let best = s >= 2 ? /** @type {number} */ (before[s - 1]) : -Infinity;
      let at = s - 1;
      const again = /** @type {number} */ (before[s]) - price.again;
      if (again > best) {
        best = again;
        at = s;
      }
      const skipped = ahead - price.skip - price.skipEach * (s - 2);
      if (aheadAt >= 0 && skipped > best) {
        best = skipped;
        at = aheadAt;
      }
      const leapt = far - price.leap - price.leapEach * s;
      if (farAt >= 0 && leapt > best) {
        best = leapt;
        at = farAt;
      }
      const first = /** @type {number} */ (before[0]) - Math.min(price.startMost, price.startEach * Math.abs(s - 1 - from));
      if (first > best) {
        best = first;
        at = 0;
      }
      const gone = /** @type {number} */ (behind[s + 1]) + price.backEach * s - price.back;
      if (/** @type {number} */ (behindAt[s + 1]) >= 0 && gone > best) {
        best = gone;
        at = /** @type {number} */ (behindAt[s + 1]);
      }
      if (best === -Infinity) continue;
      const value = best + Math.max(least, worth(strike, s - 1));
      if (value > /** @type {number} */ (now[s])) {
        now[s] = value;
        back[s] = at;
      }
    }
    came.push(back);
    before = now;
  }

  // The way back from the best end.
  let state = 0;
  for (let s = 1; s <= S; s += 1) if (/** @type {number} */ (before[s]) > /** @type {number} */ (before[state])) state = s;
  /** @type {{ state: number, came: number }[]} per strike: the state after it, and the state it came from (-1: left over) */
  const way = new Array(O);
  for (let o = O - 1; o >= 0; o -= 1) {
    const p = /** @type {number} */ (/** @type {Int16Array | Int32Array} */ (came[o])[state]);
    way[o] = { state, came: p };
    if (p >= 0) state = p;
  }

  /**
   * The times the steps were played, in the order of the run, each with its strikes; the strikes left over, each with the step
   * that would have come next; and the steps left out.
   * @type {{ s: number, kind: Visit['kind'], strikes: Strike[] }[]}
   */
  const visits = [];
  /** @type {{ strike: Strike, s: number | null }[]} */
  const leftOver = [];
  /** @type {Map<number, number>} a step left out → the time of the strike that passed over it */
  const passed = new Map();
  let back = 0;
  way.forEach(({ state: after, came: p }, o) => {
    const strike = /** @type {Strike} */ (strikes[o]);
    if (p === -1) {
      leftOver.push({ strike, s: after === 0 ? null : Math.min(S - 1, after) });
      return;
    }
    const s = after - 1;
    if (p === after) {
      /** @type {{ strikes: Strike[] }} */ (visits.at(-1)).strikes.push(strike);
      return;
    }
    const kind = p === 0 ? 'first' : after === p + 1 ? 'next' : after > p ? 'skip' : 'back';
    if (kind === 'back') back += 1;
    if (kind === 'skip' && after - p - 1 <= price.leftOut) for (let i = p; i < s; i += 1) passed.set(i, strike.t);
    visits.push({ s, kind, strikes: [strike] });
  });
  // A strike left over before the first step played was struck before that step.
  const firstPlayed = visits[0]?.s ?? null;
  for (const left of leftOver) if (left.s === null) left.s = firstPlayed;

  /** @type {(LineDecision & { event: number, order: number })[]} */
  const decisions = [];
  /** @type {Map<number, number>} wrong keys by step */
  const wrongAt = new Map();
  let wrongs = 0;
  /** @param {Strike} strike @param {number} s @param {number} pitch */
  const wrong = (strike, s, pitch) => {
    wrongs += 1;
    wrongAt.set(s, (wrongAt.get(s) ?? 0) + 1);
    decisions.push({ type: 'wrong', t: strike.t, step: /** @type {LineStep} */ (steps[s]).index, pitch, certain, event: strike.first, order: 0 });
  };
  /** Whether a key is let pass about a step: a key of the other hand there, or at the step before or after. @param {number} s @param {number} key */
  const passes = (s, key) => [s - 1, s, s + 1].some((i) => passOf[i]?.has(key));
  /** The key a strike names, of those a step does not ask for: the one of the most weight. @param {Strike} strike @param {number} s @param {readonly number[]} asked */
  const named = (strike, s, asked) => {
    let key = -1;
    let most = 0;
    for (const [pitch, weight] of strike.keys) {
      if (weight > most && !asked.includes(pitch) && !passes(s, pitch)) {
        most = weight;
        key = pitch;
      }
    }
    return !strike.faint && most >= price.clear ? key : -1;
  };

  for (const { strike, s } of leftOver) {
    if (s === null) continue;
    if (certain) {
      for (const pitch of [...strike.keys.keys()].sort((a, b) => a - b)) if (!passes(s, pitch)) wrong(strike, s, pitch);
    } else {
      const key = named(strike, s, []);
      if (key !== -1) wrong(strike, s, key);
    }
  }

  /** @type {Map<number, { visit: (typeof visits)[number], missed: number[], unclear: boolean }>} what each step came to, the last time it was played */
  const last = new Map();
  for (const visit of visits) {
    const step = /** @type {LineStep} */ (steps[visit.s]);
    if (certain) {
      const struck = new Set(visit.strikes.flatMap((strike) => [...strike.keys.keys()]));
      for (const strike of visit.strikes) {
        for (const pitch of [...strike.keys.keys()].sort((a, b) => a - b)) if (!step.pitches.includes(pitch) && !passes(visit.s, pitch)) wrong(strike, visit.s, pitch);
      }
      last.set(visit.s, { visit, missed: step.pitches.filter((pitch) => !struck.has(pitch)), unclear: false });
      continue;
    }
    // Heard only: the step is judged by the strike that has most of its keys.
    const best = visit.strikes.reduce((a, b) => (worth(b, visit.s) > worth(a, visit.s) ? b : a));
    if (worth(best, visit.s) >= price.right) {
      last.set(visit.s, { visit, missed: [], unclear: false });
      continue;
    }
    const key = named(best, visit.s, step.pitches);
    if (key !== -1) wrong(best, visit.s, key);
    last.set(visit.s, { visit, missed: key === -1 ? [] : [...step.pitches], unclear: key === -1 });
  }

  let played = 0;
  for (const [s, { visit, missed, unclear }] of last) {
    const step = /** @type {LineStep} */ (steps[s]);
    const strike = /** @type {Strike} */ (visit.strikes[0]);
    const here = { t: strike.t, step: step.index, event: strike.last, order: 1 };
    if (missed.length > 0) decisions.push({ type: 'skip', ...here, missed, wrong: wrongAt.get(s) ?? 0 });
    else {
      played += 1;
      decisions.push({ type: 'step', ...here, next: steps[s + 1]?.index ?? -1, waitedMs: null, wrong: wrongAt.get(s) ?? 0, ...(unclear ? { unclear: /** @type {const} */ (true) } : {}) });
    }
  }
  for (const [s, t] of passed) {
    if (last.has(s)) continue;
    const step = /** @type {LineStep} */ (steps[s]);
    // Told with the strike that passed over it.
    const strike = /** @type {Strike} */ (strikes.find((one) => one.t === t));
    decisions.push({ type: 'skip', t, step: step.index, missed: [...step.pitches], wrong: wrongAt.get(s) ?? 0, event: strike.first, order: -1 });
  }
  const end = last.get(S - 1);
  if (end) {
    const strike = /** @type {Strike} */ (end.visit.strikes.at(-1));
    decisions.push({ type: 'finished', t: strike.t, steps: played, wrong: wrongs, event: strike.last, order: 2 });
  }
  const stepOf = (/** @type {LineDecision} */ decision) => ('step' in decision ? decision.step : Infinity);
  decisions.sort((a, b) => a.event - b.event || a.order - b.order || stepOf(a) - stepOf(b));

  return {
    decisions: decisions.map(({ order: _order, ...decision }) => /** @type {LineDecision & { event: number }} */ (decision)),
    visits: visits.map((visit) => ({ step: /** @type {LineStep} */ (steps[visit.s]).index, t: /** @type {Strike} */ (visit.strikes[0]).t, kind: visit.kind })),
    strikes: O,
    back,
  };
}
