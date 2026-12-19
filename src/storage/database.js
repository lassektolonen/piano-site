/**
 * The app's database in the browser (IndexedDB): opened once, and shared by what keeps the
 * player's pieces (`piece-store.js`) and what keeps the runs of practising (`run-store.js`).
 *
 * On GitHub Pages every site of an account shares one origin, and its databases with it
 * (docs/TECHNICAL.md §5): the name says whose this one is.
 *
 * Version 1 holds the pieces: what the contents page says of each (`pieces`) and the
 * files' bytes (`files`). Version 2 adds the runs (`runs`, with an index by piece).
 * An upgrade only adds: what an earlier version kept stays as it is.
 *
 * A browser that has no IndexedDB, refuses it (some private windows) or does not answer gets
 * no database, and the stores then keep things for the visit. Nothing here throws or rejects:
 * the page must open whatever the storage does.
 *
 * Untested on device: run in headless Chrome only (tools/smoke.js).
 */

export const NAME = 'piano-app';
export const VERSION = 2;
/** The stores, by what they hold. */
export const STORES = Object.freeze({ pieces: 'pieces', files: 'files', runs: 'runs' });
/** The index of the runs by their piece. */
export const RUNS_BY_PIECE = 'piece';

/** A database that has not opened by then is not waited for: the page goes on without it. */
const PATIENCE_MS = 3000;

/**
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
export const answered = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('the browser’s storage failed'));
  });

/** @param {IDBTransaction} transaction @returns {Promise<void>} */
export const done = (transaction) =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('the browser’s storage failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('the browser’s storage refused: it may be full'));
  });

/**
 * Brings a database of any earlier version to this one: every store that is missing is made,
 * and none is touched that is there. Called by the browser inside its upgrade.
 * @param {Pick<IDBDatabase, 'objectStoreNames' | 'createObjectStore'>} db
 */
export function upgrade(db) {
  if (!db.objectStoreNames.contains(STORES.pieces)) db.createObjectStore(STORES.pieces, { keyPath: 'id' });
  if (!db.objectStoreNames.contains(STORES.files)) db.createObjectStore(STORES.files);
  if (!db.objectStoreNames.contains(STORES.runs)) db.createObjectStore(STORES.runs, { keyPath: 'id' }).createIndex(RUNS_BY_PIECE, 'piece');
}

/**
 * @param {IDBFactory} factory
 * @returns {Promise<IDBDatabase>}
 */
function open(factory) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the browser’s storage did not answer')), PATIENCE_MS);
    const request = factory.open(NAME, VERSION);
    request.onupgradeneeded = () => upgrade(request.result);
    request.onsuccess = () => {
      clearTimeout(timer);
      // Another tab with a newer app wants to change the stores: let it, and work on from memory of nothing.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error ?? new Error('the browser’s storage could not be opened'));
    };
  });
}

/**
 * @param {IDBFactory | undefined} [factory]   the browser's `indexedDB`; left out, it is looked for
 * @returns {Promise<IDBDatabase | null>} never rejects; null where there is no database to be had
 */
export async function openDatabase(factory) {
  try {
    const found = factory ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB);
    return found ? await open(found) : null;
  } catch {
    return null;
  }
}

// Asked once, when the first thing is kept (a piece, a run): a browser may otherwise clear a
// site's storage when the device runs short, or after weeks without a visit. An app on the
// iPad's Home Screen is granted it (WebKit's storage policy of Safari 17); a tab may not be.
let askedToPersist = false;
/** Asks the browser, once, not to clear what the app keeps. */
export function persist() {
  if (askedToPersist) return;
  askedToPersist = true;
  void navigator.storage?.persist?.().catch(() => false);
}
