/**
 * Where the player stands in the course (src/course/progress.js), kept in `localStorage` as one
 * JSON value. A backup carries it (backup.js), and a backup read back adds what it has of each
 * step to what is kept (`joined`): nothing passed since is undone by it. What another tab of
 * the app has kept meanwhile is joined in the same way.
 *
 * Pure: the storage is handed in. A storage that is missing, full or unreadable keeps the
 * course for the visit.
 */

import { joined, validCourse } from '../course/progress.js';
import { keptValue } from './kept-value.js';

/** @typedef {import('../course/progress.js').CourseState} CourseState */

const KEY = 'piano.course.v1';

/**
 * @typedef {Object} CourseStore
 * @property {() => CourseState} state            as it stands
 * @property {(next: CourseState) => void} keep   the course as it now stands
 * @property {(given: unknown) => boolean} take   from a backup: what it has of the course, added to what is kept; false where the browser did not keep it
 */

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps the course for the visit only
 * @returns {CourseStore}
 */
export function createCourseStore(storage) {
  const kept = keptValue(storage, KEY, validCourse);
  return {
    state: kept.get,
    keep: (next) => void kept.change((now) => joined(validCourse(next), now)),
    take: (given) => kept.change((now) => joined(now, validCourse(given))),
  };
}
