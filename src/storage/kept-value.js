/**
 * One value of the player's (the settings, the fingers, the course), kept in `localStorage` as
 * JSON under a key of its own.
 *
 * The app may be open in two tabs, and each holds what it read when it was opened. So nothing
 * is written as a tab remembers it: a change is made to what is kept at that moment, which may
 * hold what the other tab did since.
 *
 * Pure: the storage is handed in. A storage that is missing, full or unreadable keeps the value
 * for the visit, and says so.
 */

/**
 * @template T
 * @typedef {Object} KeptValue
 * @property {() => T} get                              as it stood when it was last read or changed here
 * @property {(how: (kept: T) => T) => boolean} change   makes a change to what is kept now; false where the browser did not keep it
 */

/**
 * @template T
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage   `null` keeps the value for the visit only
 * @param {string} key
 * @param {(given: unknown) => T} valid   what of a value read is one; of `undefined`, what there is before anything is kept
 * @returns {KeptValue<T>}
 */
export function keptValue(storage, key, valid) {
  /** What is kept, or null where nothing is or it cannot be read. @returns {T | null} */
  const read = () => {
    try {
      const text = storage?.getItem(key) ?? null;
      return text === null ? null : valid(JSON.parse(text));
    } catch {
      return null;
    }
  };
  let value = read() ?? valid(undefined);
  /** What was changed here is in the storage. Where it was refused, the storage has less than this tab. */
  let written = true;
  return {
    get: () => value,
    change(how) {
      value = how((written ? read() : null) ?? value);
      try {
        storage?.setItem(key, JSON.stringify(value));
        written = storage !== null;
      } catch {
        // The storage may be full: the value holds for this visit.
        written = false;
      }
      return written;
    },
  };
}
