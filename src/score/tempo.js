/**
 * The tempos of a piece and the time its music takes (docs/TECHNICAL.md §4, *Tempos*).
 *
 * A score has one main tempo (`meta.tempoBpm`) and, where the music changes its tempo, the list
 * of its sections (`tempos`). Whoever needs to know when a note comes asks for its place in quarter
 * notes of the main tempo (`placeOf`): a quarter note of a slow section is longer than one, a quarter
 * note of a quick one shorter. Laid out so, the whole piece goes at one tempo, and a share of the
 * piece's own tempo is the same share of every section's.
 *
 * Within a section the page may let the tempo go (`bends`): a *rit.*, an *accel.*, a fermata
 * (src/score/bends.js). There a quarter note grows longer or shorter on its way, and the place
 * counts that too. The tempo changes as that of something that is braked evenly: by the same
 * amount in the same time, so that its square goes evenly along the music.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** @typedef {import('./model.js').Score} Score */

/**
 * @typedef {Object} TempoSection
 * @property {number} tQuarter   where it begins, in quarter notes from the piece's first step, in performance order
 * @property {number} bpm        quarter notes to the minute
 */

/**
 * A stretch where the tempo leaves that of its section and comes back to it at once after the end.
 * @typedef {Object} TempoBend
 * @property {number} from     in quarter notes, in performance order
 * @property {number} to
 * @property {number} begins   the tempo at its beginning and
 * @property {number} ends     at its end, as shares of the section's
 */

/**
 * @typedef {Object} MusicTime
 * @property {(quarter: number) => number} placeOf     the place, in quarter notes of the main tempo
 * @property {(place: number) => number} quarterOf     and back
 * @property {(quarter: number) => number} shareAt     how long a quarter note of the section is there, in quarter notes of the main tempo; no bend changes it
 * @property {(quarter: number) => number} bpmAt       the tempo of the section there, as the page gives it
 * @property {(from: number, to: number) => boolean} bendsIn   whether the page lets the tempo go somewhere between two places
 */

const NEAR = 1e-6;

/**
 * The music is laid out in stretches, each with one written tempo and at most one bend: where it begins, how long a
 * quarter note of its section is (`share`), and the square of the tempo at its beginning, as a share of the section's,
 * with how much that changes by the quarter note.
 * @typedef {{ quarter: number, place: number, share: number, square: number, slope: number }} Stretch
 */

/**
 * @param {Pick<Score, 'meta' | 'tempos' | 'bends'>} score
 * @returns {MusicTime}
 */
export function musicTime(score) {
  const main = score.meta.tempoBpm;
  const sections = score.tempos ?? [];
  const bends = score.bends ?? [];
  const shareAt = (/** @type {number} */ quarter) => main / (sections.findLast((section) => section.tQuarter <= quarter + NEAR) ?? sections[0] ?? { bpm: main }).bpm;
  const cuts = [...new Set([0, ...sections.map((section) => section.tQuarter), ...bends.flatMap((bend) => [bend.from, bend.to])])].sort((a, b) => a - b).filter((cut, i, all) => i === 0 || cut - /** @type {number} */ (all[i - 1]) > NEAR);
  /** @type {Stretch[]} */
  const laid = [];
  for (const quarter of cuts) {
    const bend = bends.find((one) => one.from <= quarter + NEAR && quarter < one.to - NEAR);
    const slope = bend ? (bend.ends ** 2 - bend.begins ** 2) / (bend.to - bend.from) : 0;
    const before = laid.at(-1);
    laid.push({ quarter, place: before ? placeIn(before, quarter) : 0, share: shareAt(quarter), square: bend ? bend.begins ** 2 + slope * (quarter - bend.from) : 1, slope });
  }
  /** @param {'quarter' | 'place'} by @param {number} at   the stretch it lies in; what comes before the first is in the first */
  const stretchAt = (by, at) => /** @type {Stretch} */ (laid.findLast((stretch) => stretch[by] <= at + NEAR) ?? laid[0]);
  return {
    placeOf: (quarter) => placeIn(stretchAt('quarter', quarter), quarter),
    quarterOf(place) {
      const { quarter, place: from, share, square, slope } = stretchAt('place', place);
      const time = (place - from) / share;
      return quarter + Math.sqrt(square) * time + (slope * time ** 2) / 4;
    },
    shareAt,
    bpmAt: (quarter) => main / shareAt(quarter),
    bendsIn: (from, to) => bends.some((bend) => bend.from < to - NEAR && bend.to > from + NEAR),
  };
}

/** The place of a quarter note in the stretch it lies in: the way there over the mean of the tempos at its two ends. @param {Stretch} stretch @param {number} at */
function placeIn({ quarter, place, share, square, slope }, at) {
  const way = at - quarter;
  return place + (share * 2 * way) / (Math.sqrt(square) + Math.sqrt(square + slope * way));
}

/**
 * The tempo that most of the music has, by its quarter notes: of two that have as many, the first.
 * @param {readonly TempoSection[]} sections   in order
 * @param {number} end   where the music ends
 * @returns {number}
 */
export function mainTempo(sections, end) {
  /** @type {Map<number, number>} */
  const quarters = new Map();
  sections.forEach(({ tQuarter, bpm }, i) => quarters.set(bpm, (quarters.get(bpm) ?? 0) + Math.max(0, (sections[i + 1]?.tQuarter ?? end) - tQuarter)));
  return [...quarters].reduce((most, one) => (one[1] > most[1] + NEAR ? one : most), [Number.NaN, 0])[0];
}

/**
 * A clock for the music: the moment `t0` at which the music stands at `startQuarter`, and how long a quarter note of the
 * main tempo takes.
 * @typedef {{ t0: number, startQuarter: number, msPerQuarter: number }} MusicClock
 */

/**
 * The moments of the music by a clock. What lies before its beginning (a bar counted in) goes at the tempo the music begins at.
 * @param {MusicTime} time
 * @param {MusicClock} clock
 */
export function momentsBy(time, clock) {
  const begins = time.placeOf(clock.startQuarter);
  const share = time.shareAt(clock.startQuarter);
  return {
    /** @param {number} quarter @returns {number} ms, on the clock of `t0` */
    momentOf: (quarter) => clock.t0 + (quarter < clock.startQuarter ? (quarter - clock.startQuarter) * share : time.placeOf(quarter) - begins) * clock.msPerQuarter,
    /** @param {number} t @returns {number} the place in the music, in quarter notes */
    quarterAt: (t) => (t < clock.t0 ? clock.startQuarter + (t - clock.t0) / clock.msPerQuarter / share : time.quarterOf(begins + (t - clock.t0) / clock.msPerQuarter)),
  };
}
