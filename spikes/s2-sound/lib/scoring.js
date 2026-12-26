/**
 * Puts a take's questions to a detector and counts: recall, false accepts, delay, as the
 * README defines them.
 *
 * A detector comes in as a **hearing**: one source of one take, already listened to, that can
 * be asked "from here to there, waiting for these keys: when did you first say yes?". The
 * app's own detector and Basic Pitch both fit that shape, so they get the same questions.
 *
 * Pure.
 */

import { WINDOWS } from './questions.js';

/** @typedef {import('./questions.js').Step} Step */
/** @typedef {import('./questions.js').Question} Question */

/**
 * @typedef {Object} Hearing
 * @property {(expected: readonly number[], previous: readonly number[], fromMs: number, toMs: number, step?: Step | null) => number | null} firstAccept
 *   the time of the first yes in `fromMs < t ≤ toMs`, on the take's clock, or null. `step`: the step the
 *   question is asked at, for a detector that is told which keys the music has sounding there
 * @property {Hearing} [ever]
 *   for a detector that answers late: the same hearing with the lateness left out. The wrong
 *   questions are put to this one, so that a wrong key it reports is counted wherever the
 *   note begins, and not lost because the report came after the question had closed
 */

/**
 * The app's own detector as a hearing. A frame of the front end counts from the moment the
 * page holds the last sample of its window: that is when an app could first have known.
 *
 * @param {{ frameAt: (sample: number) => number, firstAccept: (expected: readonly number[], previous: readonly number[], from: number, to: number) => number | null }} listener   from `createListener`
 * @param {ArrayLike<number>} ends   per frame, the sample its window ends at
 * @param {{ at: (frame: number) => number, frameAt: (ms: number) => number }} clock   of the take
 * @returns {Hearing}
 */
export function hearingOfListener(listener, ends, clock) {
  /** @param {number} ms @returns {number} the first frame that ends after this moment */
  const after = (ms) => listener.frameAt(Math.floor(clock.frameAt(ms)) + 1);
  return {
    firstAccept(expected, previous, fromMs, toMs) {
      const frame = listener.firstAccept(expected, previous, after(fromMs), after(toMs));
      return frame === null ? null : clock.at(/** @type {number} */ (ends[frame]));
    },
  };
}

/**
 * A transcriber as a hearing: it has written down notes, each with the moment it begins. It
 * says yes once every expected key has a note beginning inside the window, all of them within
 * `chordMs` of each other; the yes is at the last of them.
 *
 * The moment is where the note begins in the sound, not when a program running live could
 * have known of it, which is later by whatever the transcriber needs to hear of a note. The
 * delays of such a hearing are therefore a lower bound.
 *
 * @param {readonly { pitch: number, t: number }[]} notes   `t` in ms on the take's clock
 * @param {number} [chordMs]
 * @returns {Hearing}
 */
export function hearingOfNotes(notes, chordMs = 100) {
  /** @type {Map<number, number[]>} */
  const starts = new Map();
  for (const note of notes) starts.set(note.pitch, [...(starts.get(note.pitch) ?? []), note.t]);
  for (const list of starts.values()) list.sort((a, b) => a - b);
  return {
    firstAccept(expected, _previous, fromMs, toMs) {
      const keys = [...new Set(expected)];
      if (!keys.length) return null;
      const lists = keys.map((key) => (starts.get(key) ?? []).filter((t) => t > fromMs && t <= toMs));
      if (lists.some((list) => !list.length)) return null;
      // Every beginning is tried as the last of the chord, earliest first.
      const candidates = lists.flat().sort((a, b) => a - b);
      for (const last of candidates) {
        if (lists.every((list) => list.some((t) => t <= last && t >= last - chordMs))) return last;
      }
      return null;
    },
  };
}

/**
 * A transcriber as a hearing when its notes are not known the moment they begin: run live,
 * it reports a note some time after the note began (`lib/live.js`).
 *
 * A step is accepted when the reports are in (`known`), and that must be inside the window.
 * Which notes answer a question goes by where they begin (`pos`): after a yes, the next step
 * may be answered by a note that began after the notes of that yes, even if it began before
 * the yes was known. That is how an app has to wait with a late detector, or fast notes
 * would be lost while it waits for the report of the one before.
 *
 * @param {readonly import('./live.js').HeardEvent[]} events
 * @param {{ byPosition?: boolean, chordMs?: number }} [options]   `byPosition`: the window's end is also judged by where a note begins
 * @returns {Hearing}
 */
export function hearingOfEvents(events, options = {}) {
  const { byPosition = false, chordMs = 100 } = options;
  /** @type {Map<number, import('./live.js').HeardEvent[]>} */
  const byPitch = new Map();
  for (const event of events) byPitch.set(event.pitch, [...(byPitch.get(event.pitch) ?? []), event]);
  for (const list of byPitch.values()) list.sort((a, b) => a.pos - b.pos);
  /** @type {Map<string, number>} a yes that was given (its time and keys) → where the last of its notes begins */
  const given = new Map();
  /** @param {readonly number[]} keys */
  const nameOf = (keys) => [...new Set(keys)].sort((a, b) => a - b).join(' ');
  /** @type {Hearing} */
  const hearing = {
    firstAccept(expected, previous, fromMs, toMs) {
      const keys = [...new Set(expected)];
      if (!keys.length) return null;
      const fromPos = given.get(`${fromMs} ${nameOf(previous)}`) ?? fromMs;
      const lists = keys.map((key) => (byPitch.get(key) ?? []).filter((event) => event.pos > fromPos && (byPosition ? event.pos : event.known) <= toMs));
      if (lists.some((list) => !list.length)) return null;
      // Every note is tried as the last of the chord; the earliest yes wins.
      /** @type {{ at: number, pos: number } | null} */
      let best = null;
      for (const last of lists.flat()) {
        let at = last.known;
        let whole = true;
        for (const list of lists) {
          let earliest = Infinity;
          for (const event of list) {
            if (event.pos <= last.pos && event.pos >= last.pos - chordMs && event.known < earliest) earliest = event.known;
          }
          if (earliest === Infinity) {
            whole = false;
            break;
          }
          if (earliest > at) at = earliest;
        }
        if (whole && (!best || at < best.at || (at === best.at && last.pos < best.pos))) best = { at, pos: last.pos };
      }
      if (!best) return null;
      given.set(`${best.at} ${nameOf(keys)}`, best.pos);
      return best.at;
    },
  };
  if (!byPosition) hearing.ever = hearingOfEvents(events, { byPosition: true, chordMs });
  return hearing;
}

/**
 * @typedef {Object} Outcome
 * @property {Question} question
 * @property {Step | null} step
 * @property {boolean} yes            the detector accepted (for `played`: at or after the MIDI time)
 * @property {number | null} delayMs  for `played`: from the MIDI time to the yes
 * @property {number} early           for `played`: how often it said yes before the keys were struck
 */

/**
 * @param {readonly Step[]} steps
 * @param {readonly Question[]} questions   of this take
 * @param {Hearing} hearing
 * @returns {Outcome[]}
 */
export function ask(steps, questions, hearing) {
  /** @type {Outcome[]} */
  const outcomes = [];
  /** @type {number | null} when the step before was accepted */
  let accepted = null;
  for (const question of questions) {
    const step = question.step >= 0 ? /** @type {Step} */ (steps[question.step]) : null;
    if (question.kind !== 'played' || !step) {
      const at = (hearing.ever ?? hearing).firstAccept(question.expected, question.previous, question.from, question.to, step);
      outcomes.push({ question, step, yes: at !== null, delayMs: null, early: 0 });
      continue;
    }
    // Wait mode: this step is waited for from the moment the one before was accepted. If
    // that one was missed, start again just before this one.
    let from = accepted ?? (question.step === 0 ? question.from : step.t - WINDOWS.lead);
    let previous = question.previous;
    let early = 0;
    /** @type {number | null} */
    let at = null;
    for (let tries = 0; tries < 4; tries += 1) {
      at = hearing.firstAccept(question.expected, previous, from, question.to, step);
      if (at === null || at >= step.t) break;
      early += 1; // a yes before the keys went down
      from = at;
      previous = question.expected;
      at = null;
    }
    accepted = at;
    outcomes.push({ question, step, yes: at !== null, delayMs: at === null ? null : at - step.t, early });
  }
  return outcomes;
}

/**
 * Two detectors side by side, a yes from either being a yes: the first of the two for a step,
 * any of the two for a wrong question. Each was asked on its own, with its own chain of
 * steps, so this is what a mix of the two could reach at most, not a mix that was built.
 *
 * @template {Outcome} T
 * @param {readonly T[]} a @param {readonly Outcome[]} b   the same questions in the same order
 * @returns {T[]}
 */
export function eitherOf(a, b) {
  if (a.length !== b.length) throw new Error('either: not the same questions');
  return a.map((one, i) => {
    const other = /** @type {Outcome} */ (b[i]);
    const delays = [one, other].filter((outcome) => outcome.yes && outcome.delayMs !== null).map((outcome) => /** @type {number} */ (outcome.delayMs));
    return { ...one, yes: one.yes || other.yes, delayMs: delays.length ? Math.min(...delays) : null, early: Math.max(one.early, other.early) };
  });
}

/** @param {readonly number[]} values @param {number} q @returns {number | null} */
export function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return /** @type {number} */ (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]);
}

/**
 * @typedef {Object} RecallRow
 * @property {string} name
 * @property {number} n
 * @property {number} within100
 * @property {number} within200
 * @property {number} within400
 * @property {number | null} medianMs   of the accepted
 * @property {number | null} p90Ms
 * @property {number | null} ownMs      median with the take's own MIDI-to-sound delay taken off: the detector's share
 */
/** @typedef {{ name: string, n: number, yes: number }} FalseRow */
/** @typedef {{ recall: RecallRow[], falseAccepts: FalseRow[] }} Tally */

/** @typedef {Outcome & { take: string, soundMs: number | null }} Scored   an outcome, with its take and that take's MIDI-to-sound delay */

const REGISTERS = /** @type {[string, number, number][]} */ ([
  ['bass, A0 to B1', 21, 35], ['low, C2 to B2', 36, 47], ['middle, C3 to B4', 48, 71], ['high, C5 to B6', 72, 95], ['top, C7 to C8', 96, 108],
]);
const DYNAMICS = /** @type {[string, number, number][]} */ ([['soft', 1, 49], ['medium', 50, 89], ['loud', 90, 127]]);

/**
 * @param {readonly Scored[]} outcomes   of one detector on one source, any number of takes
 * @returns {Tally}
 */
export function tally(outcomes) {
  const played = outcomes.filter((outcome) => outcome.question.kind === 'played' && outcome.step);
  /** @param {string} name @param {(outcome: Scored, step: Step) => boolean} test @returns {RecallRow} */
  const recall = (name, test) => {
    const rows = played.filter((outcome) => test(outcome, /** @type {Step} */ (outcome.step)));
    const delays = rows.filter((outcome) => outcome.yes).map((outcome) => /** @type {number} */ (outcome.delayMs));
    const own = rows.filter((outcome) => outcome.yes && outcome.soundMs !== null).map((outcome) => /** @type {number} */ (outcome.delayMs) - /** @type {number} */ (outcome.soundMs));
    const within = (/** @type {number} */ ms) => delays.filter((delay) => delay <= ms).length;
    return { name, n: rows.length, within100: within(100), within200: within(200), within400: within(400), medianMs: quantile(delays, 0.5), p90Ms: quantile(delays, 0.9), ownMs: quantile(own, 0.5) };
  };
  const plain = (/** @type {Step} */ step) => !step.pedal && !step.repeat;
  /** @type {RecallRow[]} */
  const recallRows = [
    recall('all steps', () => true),
    recall('single notes', (_, step) => step.size === 'single' && plain(step)),
    ...REGISTERS.map(([name, low, high]) => recall(`  ${name}`, (_, step) => step.size === 'single' && plain(step) && /** @type {number} */ (step.pitches[0]) >= low && /** @type {number} */ (step.pitches[0]) <= high)),
    ...DYNAMICS.map(([name, low, high]) => recall(`  ${name}`, (_, step) => step.size === 'single' && plain(step) && step.velocity >= low && step.velocity <= high)),
    recall('  from silence', (_, step) => step.size === 'single' && plain(step) && step.isolated),
    recall('  over other notes', (_, step) => step.size === 'single' && plain(step) && step.sounding.length > 0),
    recall('intervals', (_, step) => step.size === 'interval' && plain(step)),
    recall('chords', (_, step) => step.size === 'chord' && plain(step)),
    recall('with the pedal', (_, step) => step.pedal && !step.repeat),
    recall('the same key again', (_, step) => step.repeat && !step.pedal),
    recall('the same key again, pedal down', (_, step) => step.repeat && step.pedal),
  ];

  /** @param {string} name @param {(outcome: Scored) => boolean} test @returns {FalseRow} */
  const wrong = (name, test) => {
    const rows = outcomes.filter(test);
    return { name, n: rows.length, yes: rows.filter((outcome) => outcome.yes).length };
  };
  const kind = (/** @type {string} */ name) => (/** @type {Scored} */ outcome) => outcome.question.kind === name;
  /** @type {FalseRow[]} */
  const falseRows = [
    wrong('nothing is played: silence', (outcome) => outcome.question.kind === 'nothing' && outcome.take !== 'noise'),
    wrong('nothing is played: room noise', (outcome) => outcome.question.kind === 'nothing' && outcome.take === 'noise'),
    { name: 'before the keys were struck', n: played.length, yes: played.filter((outcome) => outcome.early > 0).length },
    wrong('a neighbouring key (1 or 2 semitones)', kind('neighbour')),
    wrong('the octave above or below', kind('octave')),
    wrong('the fifth or twelfth', kind('fifth')),
    wrong('one note of the chord missing', kind('missing')),
    wrong('  missing: the octave above a played key', (outcome) => outcome.question.kind === 'doubled' && outcome.question.detail === 'above'),
    wrong('  missing: the octave below a played key', (outcome) => outcome.question.kind === 'doubled' && outcome.question.detail === 'below'),
    wrong('the key just played, ringing, another struck', kind('ringing')),
    wrong('the key just played, ringing, nothing struck', kind('held')),
  ];
  return { recall: recallRows, falseAccepts: falseRows };
}

/** @param {number} part @param {number} whole */
const percent = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(part === whole || part === 0 ? 0 : 1)} %` : '–');
/** @param {number | null} ms */
const millis = (ms) => (ms === null ? '–' : `${ms.toFixed(0)} ms`);
/** @param {unknown} value @param {number} width */
const left = (value, width) => String(value).padEnd(width);
/** @param {unknown} value @param {number} width */
const right = (value, width) => String(value).padStart(width);

/**
 * The two tables as text, detectors side by side.
 * @param {string} title
 * @param {readonly { name: string, tally: Tally }[]} detectors
 * @returns {string}
 */
export function tables(title, detectors) {
  const first = detectors[0];
  if (!first) return title;
  const lines = [title, ''];
  lines.push(`${left('RECALL: accepted within … of the MIDI time', 44)}${right('n', 6)}  ${detectors.map((detector) => left(detector.name, 58)).join('  ')}`);
  lines.push(`${left('', 44)}${right('', 6)}  ${detectors.map(() => `${right('100 ms', 8)}${right('200 ms', 8)}${right('400 ms', 8)}${right('median', 9)}${right('90th', 8)}${right('own share', 11)}      `).join('  ')}`);
  first.tally.recall.forEach((row, i) => {
    if (!row.n) return;
    const cells = detectors.map((detector) => {
      const r = /** @type {RecallRow} */ (detector.tally.recall[i]);
      return `${right(percent(r.within100, r.n), 8)}${right(percent(r.within200, r.n), 8)}${right(percent(r.within400, r.n), 8)}${right(millis(r.medianMs), 9)}${right(millis(r.p90Ms), 8)}${right(millis(r.ownMs), 11)}      `;
    });
    lines.push(`${left(row.name, 44)}${right(row.n, 6)}  ${cells.join('  ')}`);
  });
  lines.push('');
  lines.push(`${left('FALSE ACCEPTS: said yes, should have said no', 44)}${right('n', 6)}  ${detectors.map((detector) => left(detector.name, 22)).join('  ')}`);
  first.tally.falseAccepts.forEach((row, i) => {
    if (!row.n) return;
    const cells = detectors.map((detector) => {
      const r = /** @type {FalseRow} */ (detector.tally.falseAccepts[i]);
      return left(`${right(r.yes, 6)}${right(percent(r.yes, r.n), 9)}`, 22);
    });
    lines.push(`${left(row.name, 44)}${right(row.n, 6)}  ${cells.join('  ')}`);
  });
  return lines.join('\n');
}
