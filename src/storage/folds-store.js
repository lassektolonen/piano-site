/**
 * What stands open on the Library's page and on the course's (docs/UI.md §8, *The Library, as
 * built*, and §9), kept in `localStorage` as one JSON value, so that each opens folded and
 * unfolded as it was left, on another day too. A backup does not carry it: it is how a page
 * looks on this device, and nothing the player made.
 *
 * Pure: the storage is handed in. A storage that is missing, full or unreadable keeps it for
 * the visit.
 */

import { STAGES } from '../course/course.js';
import { COUNTRIES, LEVELS } from './bundled.js';
import { keptValue } from './kept-value.js';

/** @typedef {'lately' | 'yours' | 'app' | import('./bundled.js').CountryId} Shelf   a name of the Library's list */

/**
 * Of each: what is open, `null` where the player folded it, and nothing where it was not on the
 * screen yet.
 * @typedef {Object} Folds
 * @property {Shelf | null} [shelf]    the name of the Library's list
 * @property {string | null} [level]   the level under *The collection*, by its number
 * @property {number | null} [stage]   the stage of the course
 */

const KEY = 'piano.folds.v1';

/** @type {readonly unknown[]} */
const SHELVES = ['lately', 'yours', 'app', ...COUNTRIES.map((country) => country.id), null];
/** @type {readonly unknown[]} */
const PARTS = [...LEVELS.filter((one) => one.level > 0).map((one) => String(one.level)), null];
/** @type {readonly unknown[]} */
const STAGE_NUMBERS = [...STAGES.filter((one) => one.open).map((one) => one.stage), null];

/** Of what was read, what names a thing the app has. @param {unknown} given @returns {Folds} */
export function validFolds(given) {
  const { shelf: named, level, stage } = /** @type {Record<string, unknown>} */ (typeof given === 'object' && given !== null ? given : {});
  // The days stand on the page of the pieces played recently; what was kept may still name a page of their own.
  const shelf = named === 'days' ? 'lately' : named;
  return /** @type {Folds} */ ({
    ...(SHELVES.includes(shelf) ? { shelf } : {}),
    ...(PARTS.includes(level) ? { level } : {}),
    ...(STAGE_NUMBERS.includes(stage) ? { stage } : {}),
  });
}

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps it for the visit only
 * @returns {import('./kept-value.js').KeptValue<Folds>}
 */
export const createFoldsStore = (storage) => keptValue(storage, KEY, validFolds);
