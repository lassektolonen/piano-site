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
 * A browser that has no IndexedDB or refuses it (some private windows) has no database, and the
 * stores then keep things for the visit. A database that takes its time is not waited for by the
 * page, and is used from the moment it is there. One that is closed under the page (by the
 * browser, or for a newer version of the app in another tab) is opened again when it is next
 * wanted. What cannot be read or written is said by a promise that rejects.
 *
 * Untested on device: run in headless Chrome only (tools/smoke.js).
 */

export const NAME = 'piano-app';
export const VERSION = 2;
/** The stores, by what they hold. */
export const STORES = Object.freeze({ pieces: 'pieces', files: 'files', runs: 'runs' });
/** The index of the runs by their piece. */
export const RUNS_BY_PIECE = 'piece';

/** A database that has not opened by then is not waited for: what is asked of it fails until it is there. */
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
 * @typedef {Object} Database
 * @property {() => Promise<boolean>} there   whether there is one to keep things in; one that has not answered yet counts as there. Never rejects
 * @property {<T>(stores: string[], mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>) => Promise<T>} run
 *   one transaction. `work` is called a second time, from its beginning, where the connection was found closed: it must bear that
 */

/** What a transaction asked of a connection that is gone fails with; the second is Safari's when its database process was ended. */
const GONE = ['InvalidStateError', 'UnknownError'];

/** @param {unknown} error */
const nameOf = (error) => (error instanceof Error ? error.name : '');

/**
 * @param {IDBFactory | undefined} [factory]   the browser's `indexedDB`; left out, it is looked for
 * @returns {Database}
 */
export function openDatabase(factory) {
  /** The connection, or its opening; null where there is none and none is on its way. */
  /** @type {{ opened: Promise<IDBDatabase>, late: Promise<never>, db: IDBDatabase | null } | null} */
  let connection = null;

  function open() {
    const found = factory ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB);
    if (!found) throw new Error('this browser has no storage for it');
    const request = found.open(NAME, VERSION);
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const mine = {
      db: /** @type {IDBDatabase | null} */ (null),
      opened: /** @type {Promise<IDBDatabase>} */ (new Promise((resolve, reject) => {
        request.onupgradeneeded = () => upgrade(request.result);
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          // Another tab with a newer app wants to change the stores: let it.
          db.onversionchange = () => db.close();
          mine.db = db;
          resolve(db);
        };
        request.onerror = () => {
          clearTimeout(timer);
          if (connection === mine) connection = null;
          reject(nameOf(request.error) === 'VersionError' ? new Error('a newer version of the app has been opened here: close this one and open the app again') : (request.error ?? new Error('the browser’s storage could not be opened')));
        };
      })),
      late: /** @type {Promise<never>} */ (new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('the browser’s storage did not answer')), PATIENCE_MS);
      })),
    };
    // Either may fail while nobody waits for it.
    mine.opened.catch(() => {});
    mine.late.catch(() => {});
    return mine;
  }

  /** @returns {Promise<IDBDatabase>} */
  async function connect() {
    connection ??= open();
    return Promise.race([connection.opened, connection.late]);
  }
  // Opened at once: the page asks for what is kept in a moment.
  const first = connect().then(
    () => true,
    () => connection !== null,
  );

  return {
    there: () => first,
    async run(stores, mode, work) {
      const db = await connect();
      try {
        return await work(db.transaction(stores, mode));
      } catch (error) {
        if (!GONE.includes(nameOf(error))) throw error;
      }
      if (connection?.db === db) connection = null;
      return work((await connect()).transaction(stores, mode));
    },
  };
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
