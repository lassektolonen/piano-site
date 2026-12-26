/**
 * How the notes of a run fell against its click (docs/TECHNICAL.md §4, *Play*): which were
 * clearly early or late, told after the run.
 *
 * The click gives every note a moment. How far a strike lies from it has three parts: what
 * the device adds (the way of the click to the ear, of the key to the page), which is the same
 * for the whole run and is not known; how far before or behind the click the player likes to
 * be, which cannot be told from the first; and what this one note was off by. The middle of
 * the run (a median) stands for the first two together and is taken off, and the rest is held
 * against the note. So a delay of the device moves no mark, and a player who is late by the
 * same amount all through is not told so.
 *
 * **Beats lost.** A player who hesitates and goes on a beat behind the click is with it again:
 * a note is held against the beat nearest to where the playing about it lies, as long as the
 * playing lies near one (`NEAR_A_BEAT`); between two beats it is held against the one it was
 * with before. The note that lost the beat is late, and those after it are not. A stop, a
 * going back or a jump begins a new stretch.
 *
 * **Where the page lets the tempo go** (a *rit.*, an *accel.*, a fermata) the click goes along by
 * a measure of the app's own, and a player who takes another is not wrong: nothing is said of
 * those notes, nor of the first after them, and a new stretch begins.
 *
 * **With the click or not.** A run in which fewer than three notes in four (`WITH_IT`) came in
 * time was not played with the click, and nothing is said of any note: at a tempo of the
 * player's own the notes pass by the beats, and early and late would mean nothing.
 *
 * Nothing here reads a clock: the moments are those of the steps.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { IN_ITS_TIME } from './pulse.js';

/** Within this of its moment no note is early or late, however short it is, ms: hands, and the ways in and out, are no more exact. A first guess. */
export const LEAST_MS = 60;
/** The playing about a note is this many notes, itself among them. */
export const ABOUT = 9;
/** It lies near a beat within this share of one. */
export const NEAR_A_BEAT = 0.25;
/** A run was played with its click when at least this share of its notes came in time. */
export const WITH_IT = 0.75;
/** A run of fewer notes has no middle to speak of. */
export const LEAST_NOTES = 8;

/**
 * @typedef {Object} RunClick   the click of a run
 * @property {number} t0             the moment of `startQuarter`, ms on the clock of the events
 * @property {number} startQuarter   its place in the music, in quarter notes
 * @property {number} msPerQuarter   how long a quarter note of the main tempo takes
 * @property {number} until          the moment from which it clicked no more
 */

/**
 * @typedef {Object} Struck   a step as it was played
 * @property {number} t          when, ms
 * @property {number} quarter    where it stands in the music, in quarter notes of the main tempo (`placeOf` in src/score/tempo.js), as the click's `startQuarter` is given here
 * @property {number} beat       how long a beat of the click is there, in the same
 * @property {boolean} goesOn    the playing came to it from the step before in this list, or from a little before it, without a stop
 * @property {boolean} [free]    the page lets the tempo go on the way to it from the step before
 */

/**
 * @typedef {Object} Timing
 * @property {boolean} with              the run was played with its click; where not, nothing is marked
 * @property {('on' | 'early' | 'late' | null)[]} notes   of every step given: null where nothing is said
 * @property {number} early
 * @property {number} late
 * @property {number} of                 steps that something is said of
 */

/** @param {number[]} values @returns {number} */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? /** @type {number} */ (sorted[middle]) : (/** @type {number} */ (sorted[middle - 1]) + /** @type {number} */ (sorted[middle])) / 2;
}

/**
 * @param {readonly Struck[]} played   in the order of the run
 * @param {RunClick} click
 * @returns {Timing | null} null of a run with too few notes to say
 */
export function againstClick(played, click) {
  /** @type {{ index: number, off: number, beat: number, limit: number }[][]} the notes the click sounded for, stretch by stretch */
  const stretches = [];
  played.forEach((one, index) => {
    const beat = one.beat * click.msPerQuarter;
    if (one.t > click.until + beat || one.free) return;
    const before = one.goesOn ? played[index - 1] : undefined;
    const length = before && one.quarter > before.quarter ? Math.min(one.beat, one.quarter - before.quarter) : one.beat;
    if (!before || before.free || stretches.length === 0) stretches.push([]);
    /** @type {{ index: number, off: number, beat: number, limit: number }[]} */ (stretches.at(-1)).push({
      index,
      off: one.t - (click.t0 + (one.quarter - click.startQuarter) * click.msPerQuarter),
      beat,
      limit: Math.max(LEAST_MS, IN_ITS_TIME * length * click.msPerQuarter),
    });
  });
  const nothing = { with: false, notes: played.map(() => null), early: 0, late: 0, of: 0 };
  const told = stretches.reduce((sum, stretch) => sum + stretch.length, 0);
  if (told < LEAST_NOTES) return null;

  /** How far each note of a stretch lies from the beat it was played with, where the run's middle lies at `middle`. @param {typeof stretches[number]} stretch @param {number} middle @returns {number[]} ms, early negative */
  const held = (stretch, middle) => {
    let beats = Math.round((median(stretch.slice(0, ABOUT).map((note) => note.off)) - middle) / /** @type {{ beat: number }} */ (stretch[0]).beat);
    return stretch.map((note, i) => {
      const reach = Math.min(Math.floor(ABOUT / 2), i, stretch.length - 1 - i);
      const about = (median(stretch.slice(i - reach, i + reach + 1).map((other) => other.off)) - middle) / note.beat;
      if (reach > 0 && Math.abs(about - Math.round(about)) <= NEAR_A_BEAT) beats = Math.round(about);
      return note.off - middle - beats * note.beat;
    });
  };
  // The middle is first that of the longest stretch, and then that of all of them, each held against its own beats.
  const longest = stretches.reduce((a, b) => (b.length > a.length ? b : a));
  let middle = median(longest.map((note) => note.off));
  middle += median(stretches.flatMap((stretch) => held(stretch, middle)));

  /** @type {Timing['notes']} */
  const notes = played.map(() => null);
  for (const stretch of stretches) {
    const off = held(stretch, middle);
    stretch.forEach((note, i) => {
      let ms = /** @type {number} */ (off[i]);
      // With the click, and yet far from where the note before it was going: this is the note that lost a beat, or skipped one.
      const moved = i === 0 ? 0 : note.off - /** @type {{ off: number }} */ (stretch[i - 1]).off;
      if (Math.abs(ms) <= note.limit && Math.abs(moved) > note.beat / 2) ms = moved;
      notes[note.index] = Math.abs(ms) <= note.limit ? 'on' : ms < 0 ? 'early' : 'late';
    });
  }
  const count = (/** @type {'on' | 'early' | 'late'} */ word) => notes.filter((note) => note === word).length;
  return count('on') < WITH_IT * told ? nothing : { with: true, notes, early: count('early'), late: count('late'), of: told };
}
