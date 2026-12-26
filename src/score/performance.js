/**
 * Turns a score into the event list of a note-perfect, metronomic performance. It feeds the
 * scripted input: for running the app without an instrument, and as the baseline replay in
 * engine tests.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { musicTime } from './tempo.js';

/** @typedef {import('./model.js').Score} Score */
/** @typedef {import('./model.js').Hands} Hands */
/** @typedef {import('../input/source.js').InputEvent} InputEvent */

/**
 * @param {Score} score
 * @param {Object} [options]
 * @param {number} [options.bpm]       the main tempo; defaults to the score's. Its other sections keep their proportion to it
 * @param {Hands} [options.hands]
 * @param {number} [options.legato]    share of its written length each note is held, 0–1
 * @param {number} [options.velocity]
 * @returns {InputEvent[]} in time order, `t` in ms from the first note's bar start
 */
export function perfectPerformance(score, options = {}) {
  const { bpm = score.meta.tempoBpm, hands = 'both', legato = 0.9, velocity = 64 } = options;
  const time = musicTime(score);
  const momentOf = (/** @type {number} */ quarter) => (time.placeOf(quarter) * 60_000) / bpm;

  /** @type {{ pitch: number, start: number, end: number }[]} */
  const spans = [];
  /** The most recent span of each pitch, for ties and for two hands meeting on one key. */
  const latest = new Map();
  for (const step of score.steps) {
    for (const note of step.notes) {
      if (hands !== 'both' && note.hand !== hands) continue;
      const end = step.tQuarter + note.durQuarter;
      const before = latest.get(note.pitch);
      if (before && (note.tiedFrom || before.start === step.tQuarter)) {
        before.end = Math.max(before.end, end);
        continue;
      }
      const span = { pitch: note.pitch, start: step.tQuarter, end };
      spans.push(span);
      latest.set(note.pitch, span);
    }
  }

  /** @type {InputEvent[]} */
  const events = [];
  for (const span of spans) {
    events.push({ type: 'on', pitch: span.pitch, velocity, t: momentOf(span.start) });
    events.push({ type: 'off', pitch: span.pitch, t: momentOf(span.start + (span.end - span.start) * legato) });
  }
  // Releases before attacks at the same instant, so a repeated key is up before it goes down again.
  return events.sort((a, b) => a.t - b.t || Number(a.type === 'on') - Number(b.type === 'on'));
}
