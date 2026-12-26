/**
 * When is the sound the room's own? The learned notes count every frame in units of the room
 * (`note-ear.js`), so they measure the room whenever nothing is played (`note-listening.js`).
 * This says, a tenth of a second at a time and from the level alone, which stretches of sound
 * are the room.
 *
 * - A **stretch** is tenths in a row that lie within `calmDb` of each other.
 * - The **room's level** is the level of the stretches that were taken for it: a quieter one
 *   lowers it at once, one a little louder raises it slowly (`follow`). Time alone never raises
 *   it: during a long passage with no pause the quietest sound is still music.
 * - A stretch **at the room's level** (its mean at most `calmDb` over it, or the first stretch
 *   of all) is the room once it is `calmMs` long.
 * - A **louder** stretch is the room only once it is `riseMs` long: the room itself has become
 *   louder (a fan, a window opened), and it is measured anew.
 * - Either way the stretch must be **steady**: its last third not more than `fallDb` under its
 *   first. A chord that dies away slowly lies within `calmDb` for a second and more, and is no
 *   room however quiet it is.
 * - A stretch more than `calmDb` under the level the room was measured at is a quieter room:
 *   it is measured **anew**, and what was gathered before is dropped, not faded out.
 *
 * Pure module: no DOM, no AudioContext.
 */

export const ROOM = Object.freeze({
  calmDb: 3, // the tenths of a stretch lie within this many dB of each other; and a stretch within this of the room's level is at it
  calmMs: 1000, // a stretch at the room's level is the room once it is this long
  riseMs: 3000, // a louder stretch is the room once it is this long
  fallDb: 1, // and its last third lies at most this far under its first
  follow: 0.05, // the room's level goes this share of the way up to a louder stretch at its level, each tenth of a second
  silentDb: -120, // a tenth this quiet is silence, however much quieter (a cable's digital silence)
});

/**
 * @typedef {Object} Tenth   what one more tenth of a second makes of the stretch it belongs to
 * @property {boolean} began    a stretch begins with this tenth (the one before was not part of it)
 * @property {boolean} room     the stretch is the room: what was heard since it began counts into the room's spectrum
 * @property {boolean} anew     and the room is measured anew from it: nothing gathered before counts any more
 * @property {boolean} ended    a stretch that was the room ended before this tenth
 */

/**
 * @param {Partial<{ [Name in keyof typeof ROOM]: number }>} [overrides]
 * @returns {{ tenth: (db: number) => Tenth, level: () => number }}
 *   `tenth`: the level of the next tenth of a second, dB under full scale; `level`: the room's level, NaN until a stretch is taken for the room
 */
export function createRoom(overrides = {}) {
  const options = { ...ROOM, ...overrides };
  const calmNeeded = Math.max(1, Math.round(options.calmMs / 100));
  const riseNeeded = Math.max(calmNeeded, Math.round(options.riseMs / 100));
  /** The room's level, dB. */
  let roomDb = Number.NaN;
  /** The level the room's spectrum was last gathered at; NaN: never. */
  let gatheredDb = Number.NaN;
  /** @type {number[]} the tenths of the stretch */
  let stretch = [];
  let low = 0;
  let high = 0;
  /** The stretch has been taken for the room. */
  let taken = false;

  /** @param {readonly number[]} values @param {number} from @param {number} to */
  const mean = (values, from, to) => {
    let sum = 0;
    for (let i = from; i < to; i += 1) sum += /** @type {number} */ (values[i]);
    return sum / Math.max(1, to - from);
  };

  return {
    level: () => roomDb,
    tenth(heard) {
      const db = Math.max(heard, options.silentDb);

      let ended = false;
      let began = false;
      if (stretch.length > 0 && Math.max(high, db) - Math.min(low, db) > options.calmDb) {
        ended = taken;
        stretch = [];
        taken = false;
      }
      if (stretch.length === 0) {
        began = true;
        low = db;
        high = db;
      }
      stretch.push(db);
      low = Math.min(low, db);
      high = Math.max(high, db);

      const level = mean(stretch, 0, stretch.length);
      const atRoom = Number.isNaN(roomDb) || level <= roomDb + options.calmDb;
      const third = Math.max(1, Math.floor(stretch.length / 3));
      const steady = mean(stretch, 0, third) - mean(stretch, stretch.length - third, stretch.length) <= options.fallDb;
      let anew = false;
      if (!taken && steady && stretch.length >= (atRoom ? calmNeeded : riseNeeded)) {
        taken = true;
        // Another room than the one gathered: louder (a long steady stretch), or quieter.
        anew = Number.isNaN(gatheredDb) || Math.abs(level - gatheredDb) > options.calmDb;
        if (!atRoom || Number.isNaN(roomDb)) roomDb = level;
      } else if (taken && !steady) {
        // It was falling after all, only slowly: no more of it counts.
        ended = true;
        taken = false;
        stretch = [db];
        low = db;
        high = db;
        began = true;
      }
      if (taken) {
        gatheredDb = level;
        roomDb = level < roomDb ? level : roomDb + options.follow * (level - roomDb);
      }
      return { began, room: taken, anew, ended };
    },
  };
}
