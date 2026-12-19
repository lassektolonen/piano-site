/**
 * Scoring a whole run of the S2 programme heard by one microphone that is not connected to
 * the piano: find the slates, line up every take, and put spike S2's questions to the app's
 * detector (strict and lenient) on each. Everything the recording page does after the sound
 * is in, and everything `score.js` of this spike does, is here.
 *
 * Pure. The caller decides where the work runs (a worker on the tablet, the main thread in
 * Node) and passes a clock for timing it.
 */

import { LENIENT, createListener, weigh } from '../../s2-sound/lib/detector.js';
import { analyse } from '../../s2-sound/lib/features.js';
import { nothingQuestions, questionsFor, stepsOf } from '../../s2-sound/lib/questions.js';
import { PROGRAM_VERSION, buildProgram } from '../../s2-sound/lib/program.js';
import { ask, hearingOfListener, tables, tally } from '../../s2-sound/lib/scoring.js';
import { measureOnsets, onsetsOf } from '../../s2-sound/lib/verify.js';
import { SOUND_DELAY_MS, clockOf, matchSlates } from './align.js';
import { bandTimes, createBandMeter, findHits, findTriples, timeNotes } from './slates.js';

/** The take a person plays: what was played is not known here. The silence take has no slates. */
export const NOT_SCORED = Object.freeze({ free: 'played by hand: the tablet does not know the notes', quiet: 'has no slates to line it up by' });

/**
 * @typedef {import('./slates.js').BandMeter} BandMeter
 * @typedef {Pick<import('./store.js').Store, 'sampleRate' | 'frames' | 'read'>} Audio
 */

/**
 * Runs the band meter over a recording that is already there.
 * @param {Audio} audio
 * @returns {BandMeter}
 */
export function meterOf(audio) {
  const meter = createBandMeter(audio.sampleRate);
  const step = 1 << 15;
  for (let at = 0; at < audio.frames(); at += step) meter.push(audio.read(at, at + step));
  return meter;
}

/**
 * The slates of a recording and the takes they frame. With the sound at hand the slates'
 * notes are timed on it, and that is what a take is placed by; with the band alone the notes
 * are where the band put them, which is enough to say which takes were heard in a room that
 * is quiet between the notes.
 *
 * @param {BandMeter} meter
 * @param {readonly import('../../s2-sound/lib/program.js').Take[]} program
 * @param {Object} [options]
 * @param {Audio} [options.audio]
 * @param {readonly import('./slates.js').Triple[]} [options.triples]   the band's slates, if they have been looked for already
 * @param {(triple: import('./slates.js').Triple) => (number | null)[]} [options.times]   the notes' times, if the caller keeps them (a page that looks again every two seconds)
 */
function lineUp(meter, program, options = {}) {
  const { audio, triples = findTriples(findHits(meter.values(), meter.msPerValue)) } = options;
  const times = options.times ?? (audio ? (/** @type {import('./slates.js').Triple} */ triple) => timeNotes(audio.read, audio.sampleRate, triple) : bandTimes);
  return { triples, ...matchSlates(triples, program, { times }) };
}

/**
 * What can be said while the recording is still going on: how many slate-like sounds the band
 * has seen, and which takes they frame.
 *
 * @param {BandMeter} meter
 * @param {readonly import('../../s2-sound/lib/program.js').Take[]} program
 * @param {Parameters<typeof lineUp>[2]} [options]
 * @returns {{ slates: number, takes: string[] }}
 */
export function heard(meter, program, options) {
  const found = lineUp(meter, program, options);
  return { slates: found.triples.length, takes: found.matches.map((match) => match.take.id) };
}

/**
 * Which programme was played, the whole one or the short one that only tries the page out:
 * the one of which more takes are found. The whole one when in doubt: the short one is for
 * trying the page out, and a real run that lost some takes must not be read as it.
 *
 * A pair of slates counts as a take only when it agrees with the programme (`align.js`). A
 * noisy room has hundreds of slate-like sounds, and among those the short programme's few
 * seconds would always find a fit: a real run of the whole programme would be scored as the
 * short one, at moments where nothing of it was played.
 *
 * @param {BandMeter} meter
 * @param {Audio} [audio]   the sound, to time the slates on; without it the band's own times are used
 * @returns {{ short: boolean, program: import('../../s2-sound/lib/program.js').Take[], found: number }}
 */
export function guessProgram(meter, audio) {
  const whole = buildProgram();
  const short = buildProgram({ short: true });
  const triples = findTriples(findHits(meter.values(), meter.msPerValue));
  /** @type {Map<import('./slates.js').Triple, (number | null)[]>} */
  const kept = new Map();
  const times = (/** @type {import('./slates.js').Triple} */ triple) => {
    let notes = kept.get(triple);
    if (!notes) {
      notes = audio ? timeNotes(audio.read, audio.sampleRate, triple) : bandTimes(triple);
      kept.set(triple, notes);
    }
    return notes;
  };
  const wholeFound = lineUp(meter, whole, { triples, times }).matches.length;
  const shortFound = lineUp(meter, short, { triples, times }).matches.length;
  return shortFound > wholeFound ? { short: true, program: short, found: shortFound } : { short: false, program: whole, found: wholeFound };
}

/** @param {readonly import('../../s2-sound/lib/program.js').Take[]} program */
const isShort = (program) => program.reduce((sum, take) => sum + take.ms, 0) < 0.5 * buildProgram().reduce((sum, take) => sum + take.ms, 0);

/**
 * @typedef {Object} Placed   where one framed take is in the recording
 * @property {import('../../s2-sound/lib/program.js').Take} take
 * @property {'placed' | 'not found'} status
 * @property {import('./align.js').Line | null} line
 * @property {number} missMs      the slates' distance against the programme's
 * @property {string} [note]
 */

/**
 * Where the takes are. A take is placed when two slates frame it that agree with each other
 * and with the clock of the other takes (`matchSlates`); there is no half-placed take: one
 * whose slates do not agree is not found, and is not scored at moments that may not be its.
 *
 * @param {Audio} audio
 * @param {readonly import('../../s2-sound/lib/program.js').Take[]} program
 * @param {BandMeter} [meter]   the one that listened while recording; made here if not given
 * @returns {{ placed: Placed[], loose: number, slates: number, driftPpm: number | null }}
 */
export function place(audio, program, meter = meterOf(audio)) {
  const { triples, matches, loose, driftPpm } = lineUp(meter, program, { audio });
  /** @type {Map<string, import('./align.js').Match>} */
  const byTake = new Map(matches.map((match) => [match.take.id, match]));
  /** @type {Placed[]} */
  const placed = [];
  for (const take of program) {
    if (take.kind === 'quiet') continue;
    const match = byTake.get(take.id);
    if (match) placed.push({ take, status: 'placed', line: match.line, missMs: match.missMs });
    else placed.push({ take, status: 'not found', line: null, missMs: 0, note: 'no two slates that agree were heard around it' });
  }
  // Three takes have the same length, so only their order tells them apart: if some are
  // missing, the names of the others may be wrong.
  const same = ['singles-mf', 'singles-p', 'singles-f'];
  const there = placed.filter((entry) => same.includes(entry.take.id) && entry.status !== 'not found');
  if (there.length > 0 && there.length < same.length) {
    for (const entry of there) entry.note = `${entry.note ? `${entry.note}; ` : ''}the three "every key" takes are told apart by their order only, and not all three were found: check the name`;
  }
  return { placed, loose: loose.length, slates: triples.length, driftPpm };
}

/** @typedef {import('../../s2-sound/lib/scoring.js').Scored} Scored */

/**
 * @typedef {Object} TakeResult
 * @property {string} id
 * @property {string} title
 * @property {'scored' | 'not scored'} status
 * @property {string} [note]                      why not, or what to look at
 * @property {number} [seconds]                   of sound analysed
 * @property {number} [computeMs]                 the detector's ear and judgement together, on this device
 * @property {number} [rmsMs]                     how well the slates agree
 * @property {number} [driftPpm]
 * @property {{ expected: number, heard: number, delayMs: number | null } | null} [onsets]   isolated notes whose rise was found in the sound, and their median delay from MIDI
 * @property {Record<'strict' | 'lenient', Scored[]>} [answers]
 */

/**
 * Scores every take that was placed.
 *
 * @param {Audio} audio
 * @param {Placed[]} placed
 * @param {Object} [options]
 * @param {Record<string, number>} [options.settings]   detector and front-end settings to try instead of the defaults
 * @param {readonly string[]} [options.takes]           only these take ids
 * @param {() => number} [options.now]                  a clock in ms, for timing the detector
 * @param {(line: string) => void} [options.say]
 * @returns {TakeResult[]}
 */
export function scoreTakes(audio, placed, options = {}) {
  const { settings = {}, takes: only, now = () => Date.now(), say = () => {} } = options;
  /** @type {TakeResult[]} */
  const results = [];
  for (const { take, status, line, note } of placed) {
    const base = { id: take.id, title: take.title };
    if (only && !only.includes(take.id)) continue;
    if (take.id in NOT_SCORED) {
      results.push({ ...base, status: 'not scored', note: NOT_SCORED[/** @type {keyof typeof NOT_SCORED} */ (take.id)] });
      continue;
    }
    if (!line || status === 'not found') {
      results.push({ ...base, status: 'not scored', note: note ?? 'not found' });
      continue;
    }
    // The take's stretch of the recording; what lies before the recording's start or after its end is silence.
    const global = clockOf(line, audio.sampleRate);
    const first = Math.round(global.frameAt(0));
    const frames = Math.round(global.frameAt(take.ms)) - first;
    const mono = new Float32Array(frames);
    const part = audio.read(Math.max(0, first), first + frames);
    mono.set(part, Math.max(0, -first));
    const cutMs = Math.max(0, (-first / audio.sampleRate) * 1000) + Math.max(0, ((first + frames - audio.frames()) / audio.sampleRate) * 1000);
    if (cutMs > 900) {
      results.push({ ...base, status: 'not scored', note: `the recording leaves out ${(cutMs / 1000).toFixed(1)} s of the take` });
      continue;
    }
    const clock = clockOf(line, audio.sampleRate, { firstFrame: first });

    const messages = take.messages.map((message) => [message.t, ...message.bytes]);
    const from = take.bodyStart;
    const to = take.bodyStart + take.bodyMs;
    const steps = stepsOf(messages, { from, to });
    const questions = steps.length ? questionsFor(steps) : nothingQuestions(from, to);
    const started = now();
    const analysis = analyse(mono, audio.sampleRate, settings);
    const strict = hearingOfListener(createListener(weigh(analysis, settings)), analysis.ends, clock);
    const lenient = hearingOfListener(createListener(weigh(analysis, { ...settings, ...LENIENT })), analysis.ends, clock);
    const computeMs = now() - started;

    const onsets = steps.length ? measureOnsets(mono, audio.sampleRate, clock, onsetsOf(messages)) : null;
    const soundMs = onsets ? onsets.delayMs : null;
    const answers = {
      strict: ask(steps, questions, strict).map((outcome) => ({ ...outcome, take: take.id, soundMs })),
      lenient: ask(steps, questions, lenient).map((outcome) => ({ ...outcome, take: take.id, soundMs })),
    };
    results.push({
      ...base,
      status: 'scored',
      note,
      seconds: frames / audio.sampleRate,
      computeMs,
      rmsMs: line.rmsMs,
      driftPpm: (line.slope - 1) * 1e6,
      onsets: onsets ? { expected: onsets.expected, heard: onsets.heard, delayMs: onsets.delayMs } : null,
      answers,
    });
    say(`${take.id}: ${answers.lenient.filter((answer) => answer.question.kind === 'played' && answer.yes).length}/${steps.length} steps, lenient`);
  }
  return results;
}

/**
 * @param {readonly TakeResult[]} results
 * @returns {{ strict: import('../../s2-sound/lib/scoring.js').Tally, lenient: import('../../s2-sound/lib/scoring.js').Tally } | null}
 */
export function tallies(results) {
  const scored = results.filter((result) => result.answers);
  if (!scored.length) return null;
  return {
    strict: tally(scored.flatMap((result) => result.answers?.strict ?? [])),
    lenient: tally(scored.flatMap((result) => result.answers?.lenient ?? [])),
  };
}

/** @param {unknown} value @param {number} width */
const pad = (value, width) => String(value).padEnd(width);
/** @param {unknown} value @param {number} width */
const padLeft = (value, width) => String(value).padStart(width);

/**
 * The run as text, to be copied from the page and pasted back: the takes first, then the
 * tables of spike S2 (strict and lenient side by side).
 *
 * @param {Object} run
 * @param {readonly Placed[]} run.placed
 * @param {readonly TakeResult[]} run.results
 * @param {number} run.loose        slate-like sounds that framed nothing known
 * @param {number} run.sampleRate
 * @param {number} run.seconds      length of the recording
 * @param {boolean} [run.short]     the short programme
 * @param {number | null} [run.driftPpm]   the recording's clock against the piano's, over the whole run
 * @returns {string}
 */
export function report({ placed, results, loose, sampleRate, seconds, short = false, driftPpm = null }) {
  const found = placed.filter((entry) => entry.status !== 'not found').length;
  const lines = [
    `S3 listening test · programme v${PROGRAM_VERSION}${short ? ' (the short one)' : ''} · ${sampleRate} Hz · ${seconds.toFixed(0)} s recorded · assumed delay MIDI to sound ${SOUND_DELAY_MS} ms`,
    `${found} of ${placed.length} framed takes found by their slates${loose ? `, ${loose} other slate-like sounds heard` : ''}${driftPpm === null ? '' : ` · the recording's clock runs ${driftPpm >= 0 ? '+' : '−'}${Math.abs(driftPpm).toFixed(0)} ppm against the piano's`}`,
  ];
  if (found === 0) {
    lines.push('! No take could be lined up: nothing below is measured. Was the programme played while this page listened, and was the room quiet enough for the three high notes before and after each take to stand out?');
  } else if (found < placed.length / 2) {
    lines.push('! Fewer than half of the takes could be lined up: the numbers below are of those takes only and do not stand for the run. The others began or ended under other sound, or were not recorded.');
  }
  lines.push(
    '',
    `${pad('take', 15)}${pad('result', 12)}${padLeft('steps', 7)}${padLeft('yes', 6)}${padLeft('notes found', 13)}${padLeft('MIDI→sound', 12)}${padLeft('slates rms', 12)}${padLeft('drift', 10)}${padLeft('compute', 10)}`,
  );
  const missing = new Set(placed.filter((entry) => entry.status === 'not found' && !(entry.take.id in NOT_SCORED)).map((entry) => entry.take.id));
  for (const result of results) {
    if (missing.has(result.id)) continue; // listed below, once
    if (result.status === 'not scored') {
      lines.push(`${pad(result.id, 15)}${pad('–', 12)}  ${result.note ?? ''}`);
      continue;
    }
    const played = (result.answers?.lenient ?? []).filter((answer) => answer.question.kind === 'played');
    const wrong = (result.answers?.lenient ?? []).filter((answer) => answer.question.kind !== 'played');
    const onsets = result.onsets;
    lines.push(
      `${pad(result.id, 15)}${pad('lenient', 12)}${padLeft(played.length || `${wrong.length}q`, 7)}${padLeft(played.length ? played.filter((answer) => answer.yes).length : `${wrong.filter((answer) => answer.yes).length} y`, 6)}` +
        `${padLeft(onsets ? `${onsets.heard}/${onsets.expected}` : '–', 13)}${padLeft(onsets?.delayMs == null ? '–' : `${onsets.delayMs.toFixed(0)} ms`, 12)}` +
        `${padLeft(`${(result.rmsMs ?? 0).toFixed(1)} ms`, 12)}${padLeft(`${(result.driftPpm ?? 0).toFixed(0)} ppm`, 10)}` +
        `${padLeft(`${((100 * (result.computeMs ?? 0)) / 1000 / (result.seconds ?? 1)).toFixed(0)} %`, 10)}${result.note ? `   ! ${result.note}` : ''}`,
    );
  }
  for (const entry of placed) if (missing.has(entry.take.id)) lines.push(`${pad(entry.take.id, 15)}${pad('not found', 12)}  ${entry.note ?? ''}`);
  const total = tallies(results);
  if (total) {
    const computeMs = results.reduce((sum, result) => sum + (result.computeMs ?? 0), 0);
    const audioSeconds = results.reduce((sum, result) => sum + (result.seconds ?? 0), 0);
    lines.push(
      '',
      `compute: ear and judgement, strict and lenient, took ${(computeMs / 1000).toFixed(1)} s for ${audioSeconds.toFixed(0)} s of sound (${((100 * computeMs) / 1000 / audioSeconds).toFixed(0)} % of real time, both settings together)`,
      '',
      tables('── the microphone of the tablet ──', [
        { name: "the app's detector", tally: total.strict },
        { name: "the app's detector, lenient", tally: total.lenient },
      ]),
    );
  }
  return lines.join('\n');
}

/**
 * Everything from a recording to its text.
 *
 * @param {Audio} audio
 * @param {Object} [options]
 * @param {readonly import('../../s2-sound/lib/program.js').Take[]} [options.program]
 * @param {BandMeter} [options.meter]
 * @param {Record<string, number>} [options.settings]
 * @param {readonly string[]} [options.takes]
 * @param {() => number} [options.now]
 * @param {(line: string) => void} [options.say]
 */
export function scoreRecording(audio, options = {}) {
  const { meter = meterOf(audio), settings, takes, now, say } = options;
  const program = options.program ?? guessProgram(meter, audio).program;
  const { placed, loose, slates, driftPpm } = place(audio, program, meter);
  const results = scoreTakes(audio, placed, { settings, takes, now, say });
  const seconds = audio.frames() / audio.sampleRate;
  return { placed, results, loose, slates, driftPpm, text: report({ placed, results, loose, sampleRate: audio.sampleRate, seconds, short: isShort(program), driftPpm }) };
}
