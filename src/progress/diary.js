/**
 * The days of practice, as the Library draws them (docs/UI.md §3): which pieces were played
 * recently, a piece's thirty days as a row of dots, and the last weeks, day by day.
 * Counted from the history by day (`days` in runs.js); a day is a number of days since
 * 1970-01-01 on the player's calendar (`localDay` there).
 *
 * No DOM, no clock: today is told.
 */

/** @typedef {import('./runs.js').Day} Day */

/** The days a row of dots spans, today the last; a piece played within them is recently played. */
export const SPAN = 30;
/** The weeks that stand over the pieces played recently. */
export const WEEKS = 4;
/** From how many minutes a piece's dot of a day is the middle one, and the large one. */
export const PIECE_MINUTES = Object.freeze([10, 16]);
/** The same for a day's dot, which is all its pieces. */
export const DAY_MINUTES = Object.freeze([10, 20]);

/**
 * How large the dot of a day is: 0 nothing played, then 1 to 3 by the minutes.
 * @param {number} ms
 * @param {readonly number[]} minutes   from where the middle one and the large one begin
 * @returns {0 | 1 | 2 | 3}
 */
export function dotSize(ms, [middle = 0, large = 0]) {
  if (ms <= 0) return 0;
  const minutes = ms / 60_000;
  return minutes >= large ? 3 : minutes >= middle ? 2 : 1;
}

/**
 * A piece's row of dots: one for each of the last days, today the last.
 * @param {readonly Day[]} days
 * @param {string} piece   its id
 * @param {number} today
 * @param {number} [span]
 */
export function dotsOf(days, piece, today, span = SPAN) {
  /** @type {(0 | 1 | 2 | 3)[]} */
  const dots = Array.from({ length: span }, () => 0);
  for (const day of days) {
    const place = span - 1 - (today - day.day);
    if (place < 0 || place >= span) continue;
    const line = day.pieces.find((one) => one.piece === piece);
    if (line) dots[place] = dotSize(line.ms, PIECE_MINUTES);
  }
  return dots;
}

/**
 * The pieces played recently, the last played first: those played within the span that were
 * not put away since. A piece put away comes back once it is played again.
 * @template {{ id: string }} P
 * @param {readonly P[]} pieces
 * @param {ReadonlyMap<string, { last: number }>} played   when each was played last, ms since 1970
 * @param {Readonly<Record<string, number>>} putAway        when each was put away, ms since 1970
 * @param {number} today
 * @param {(at: number) => number} dayOf
 * @param {number} [span]
 * @returns {P[]}
 */
export function recently(pieces, played, putAway, today, dayOf, span = SPAN) {
  const seen = new Set();
  const last = (/** @type {P} */ piece) => played.get(piece.id)?.last ?? 0;
  return pieces
    .filter((piece) => {
      if (!played.has(piece.id) || seen.has(piece.id)) return false;
      seen.add(piece.id);
      return dayOf(last(piece)) > today - span && (putAway[piece.id] ?? -Infinity) < last(piece);
    })
    .sort((a, b) => last(b) - last(a));
}

/** The Monday of a day's week. (1970-01-01 was a Thursday.) @param {number} day */
export const mondayOf = (day) => day - ((((day + 3) % 7) + 7) % 7);

/**
 * @typedef {Object} WeekDay
 * @property {number} day
 * @property {number} ms         played on it
 * @property {0 | 1 | 2 | 3} size
 * @property {boolean} ahead     after today
 */

/**
 * @typedef {Object} Week
 * @property {number} ago        0 this week, 1 the last
 * @property {WeekDay[]} days    Monday to Sunday
 */

/**
 * This week and those before it, the newest first.
 * @param {readonly Day[]} days
 * @param {number} today
 * @returns {Week[]}
 */
export function weeksOf(days, today) {
  const ms = new Map(days.map((day) => [day.day, day.ms]));
  return Array.from({ length: WEEKS }, (_, ago) => {
    const monday = mondayOf(today) - 7 * ago;
    return {
      ago,
      days: Array.from({ length: 7 }, (_unused, d) => {
        const played = ms.get(monday + d) ?? 0;
        return { day: monday + d, ms: played, size: dotSize(played, DAY_MINUTES), ahead: monday + d > today };
      }),
    };
  });
}

/**
 * The pieces of a day, in the order of the list they are picked from, and after them those the
 * list does not have: a piece put away, or one the library has no more.
 * @template {{ id: string }} P
 * @param {readonly P[]} listed           the pieces played recently
 * @param {readonly { id: string }[]} played   the pieces of the day
 * @returns {{ listed: P[], others: string[] }}   the others by their ids
 */
export function ofDay(listed, played) {
  const ids = new Set(played.map((piece) => piece.id));
  const here = listed.filter((piece) => ids.has(piece.id));
  for (const piece of here) ids.delete(piece.id);
  return { listed: here, others: [...ids] };
}
