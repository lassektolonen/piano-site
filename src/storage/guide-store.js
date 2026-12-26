/**
 * Whether the guide's *Do not show again* is ticked (src/ui/guide-plan.js), kept in
 * `localStorage` as one JSON value: a list of the parts of the guide it was set for, or an empty one.
 * A backup does not carry it: on another device the guide is new again. Beside it, each under a
 * key of its own, whether the page on the loop was shown, and the day of the terms of use that
 * were accepted.
 *
 * Pure: the storage is handed in. A storage that is missing, full or unreadable keeps the
 * tick for the visit.
 */

import { validTicks } from '../ui/guide-plan.js';
import { keptValue } from './kept-value.js';

const KEY = 'piano.guide.v1';
const LOOP_KEY = 'piano.guide-loop.v1';
const TERMS_KEY = 'piano.terms.v1';

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps the tick for the visit only
 * @returns {import('./kept-value.js').KeptValue<import('../ui/guide-plan.js').Ticks>}
 */
export function createGuideStore(storage) {
  return keptValue(storage, KEY, validTicks);
}

/**
 * Whether the guide's page on the loop was shown (`true`): it comes once, when bars are looped
 * for the first time.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage
 * @returns {import('./kept-value.js').KeptValue<boolean>}
 */
export function createLoopTold(storage) {
  return keptValue(storage, LOOP_KEY, (given) => given === true);
}

/**
 * The day of the terms of use that were accepted on this device (`TERMS_DATE` in
 * src/ui/guide-plan.js), or an empty string.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage
 * @returns {import('./kept-value.js').KeptValue<string>}
 */
export function createTermsAccepted(storage) {
  return keptValue(storage, TERMS_KEY, (given) => (typeof given === 'string' ? given : ''));
}
