/**
 * The guide's pages in their order, and when they are due (docs/UI.md §8, *The guide*): the pages
 * that follow the cover on a first visit. They are shown once after every start of the app, until
 * their *Do not show again* is ticked. A page about something met later comes up by itself then,
 * once; *Tutorial* in Settings opens them all, that one among them.
 *
 * The tick is one for all of them, and is kept as the names of the parts it was set for: a part
 * that has come to the guide since is shown to whoever ticked the others before. The Welcome
 * carries the line on the terms of use, so it is due without regard to the tick until those of
 * `TERMS_DATE` are accepted.
 *
 * Pure. The pages themselves are src/ui/guide.js.
 */

/**
 * The day of the terms of use (docs/TERMS.md). Going on from the Welcome accepts the terms of
 * this day; whoever accepted those of another day, or none, meets the Welcome again.
 */
export const TERMS_DATE = '2026-12-26';

/** @typedef {'welcome' | 'begin' | 'loop' | 'piano'} GuidePage */
/** @typedef {'start' | 'use'} GuidePart */
/** @typedef {GuidePart[]} Ticks */

/**
 * The pages, first to last, and the part each belongs to: `start` is what the app is and how it
 * hears the piano, `use` what is on the page that follows and what to begin with. One without a part is
 * not due at the start: it comes up when what it tells of is met for the first time (the loop).
 * Every page of the guide stands here, so that *Tutorial* has them all.
 * @type {{ page: GuidePage, part: GuidePart | null }[]}
 */
const PAGES = [
  { page: 'welcome', part: 'start' },
  { page: 'begin', part: 'use' },
  { page: 'loop', part: null },
  { page: 'piano', part: 'start' },
];

/** @type {readonly GuidePart[]} */
const PARTS = ['start', 'use'];

/** All the pages, in their order: those of *Tutorial*. @returns {GuidePage[]} */
export const allPages = () => PAGES.map(({ page }) => page);

/**
 * What is kept of the tick, of whatever is given: the parts it was set for.
 * @param {unknown} given
 * @returns {Ticks}
 */
export const validTicks = (given) => (Array.isArray(given) ? PARTS.filter((part) => given.includes(part)) : []);

/**
 * Which pages are due: until they were shown since the app was started, those of the parts that
 * *Do not show again* is not ticked for.
 * @param {Object} kept   the tick, as it is kept (src/storage/guide-store.js)
 * @param {() => Ticks} kept.get
 * @param {(how: (kept: Ticks) => Ticks) => unknown} kept.change
 * @param {{ get: () => string, change: (how: () => string) => unknown }} terms   the day of the terms that were accepted, or an empty string (the same file)
 */
export function createDue(kept, terms) {
  let shown = false;
  /** The parts that were ticked before this start: a tick set now and taken off again leaves them as they were. */
  const before = kept.get();
  const accepted = () => terms.get() === TERMS_DATE;
  return {
    /** @returns {GuidePage[]} */
    due() {
      const ticked = kept.get();
      return shown ? [] : PAGES.filter(({ page, part }) => (page === 'welcome' && !accepted()) || (part !== null && !ticked.includes(part))).map(({ page }) => page);
    },
    /** Whether the terms as they are today were accepted on this device. */
    accepted,
    /** The player has gone on from the Welcome. */
    accept: () => void terms.change(() => TERMS_DATE),
    /** They were shown, or are not to be until the next start. */
    seen: () => void (shown = true),
    /** Whether none of them is to be shown again. */
    ticked: () => kept.get().length === PARTS.length,
    /** @param {boolean} on */
    tick: (on) => void kept.change(() => (on ? [...PARTS] : [...before])),
  };
}
