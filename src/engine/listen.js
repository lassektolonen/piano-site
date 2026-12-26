/**
 * Listening: the app plays the piece, so that the player hears what is to be played.
 *
 * It plays what is practised: both hands, or with one hand chosen that hand alone. Where the
 * other hand is played by the app while practising (the accompaniment), it is played here
 * too, softer, as it will sound then. It plays as written, like the accompaniment: every note
 * at its place, held for most of its length, at one strength.
 *
 * It begins at a step (where the music waits) and goes to the end of the score it is given,
 * which with a passage looped is the end of the passage. Places are in quarter notes from
 * the piece's first step; the time of the music (`momentsBy` in src/score/tempo.js), with its
 * tempos and where they bend, turns them into moments.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { ACCOMPANY_VELOCITY } from './accompany.js';
import { nextExpectedStep } from '../score/model.js';
import { perfectPerformance } from '../score/performance.js';

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */
/** @typedef {import('./accompany.js').PlayedNote} PlayedNote */

/** How hard the app strikes what is practised: a plain mezzo forte. */
export const LISTEN_VELOCITY = 76;

/**
 * @typedef {Object} ListenPlan
 * @property {PlayedNote[]} notes       in time order; a key is let go before it is pressed again
 * @property {{ step: number, quarter: number }[]} steps   the steps the practised hands have, each with its place: where the mark stands while it sounds
 * @property {number} startQuarter      the place of the first of them
 * @property {number} endQuarter        where the last note ends as written
 */

/**
 * @param {Score} score
 * @param {Object} what
 * @param {Hands} what.hands        the hands that are practised: they are played
 * @param {boolean} [what.other]    with one hand practised: the other hand is played too, softer
 * @param {number} [what.from]      the step to begin at, or the first after it that the practised hands have
 * @param {number} [what.legato]    share of its written length each note is held
 * @returns {ListenPlan | null} null where there is nothing to play from there
 */
export function listenPlan(score, { hands, other = false, from = 0, legato = 0.9 }) {
  const first = nextExpectedStep(score, Math.max(0, from), hands);
  if (first === -1) return null;
  // At 60 to the minute a quarter note is a second: the times are quarter notes in thousandths. The places are asked for
  // and not the time of the music, so the piece's own tempos stay out of it.
  const rest = { meta: score.meta, parts: score.parts, steps: score.steps.slice(first) };
  const part = (/** @type {Hands} */ of, /** @type {number} */ velocity) =>
    perfectPerformance(rest, { hands: of, bpm: 60, velocity, legato }).flatMap((event) =>
      event.type === 'sustain' ? [] : [event.type === 'on' ? { quarter: event.t / 1000, type: event.type, pitch: event.pitch, velocity } : { quarter: event.t / 1000, type: event.type, pitch: event.pitch }],
    );
  /** @type {PlayedNote[]} */
  const notes = part(hands, LISTEN_VELOCITY);
  if (other && hands !== 'both') notes.push(...part(hands === 'R' ? 'L' : 'R', ACCOMPANY_VELOCITY));
  // Releases before attacks at the same instant, so a repeated key is up before it goes down again.
  notes.sort((a, b) => a.quarter - b.quarter || Number(a.type === 'on') - Number(b.type === 'on'));

  /** @type {{ step: number, quarter: number }[]} */
  const steps = [];
  for (let step = first; step !== -1; step = nextExpectedStep(score, step + 1, hands)) steps.push({ step, quarter: /** @type {import('../score/model.js').Step} */ (score.steps[step]).tQuarter });
  const startQuarter = /** @type {{ quarter: number }} */ (steps[0]).quarter;
  const sounding = new Set(hands === 'both' || other ? ['L', 'R'] : [hands]);
  let endQuarter = startQuarter;
  for (const step of rest.steps) for (const note of step.notes) if (sounding.has(note.hand)) endQuarter = Math.max(endQuarter, step.tQuarter + note.durQuarter);
  return { notes, steps, startQuarter, endQuarter };
}
