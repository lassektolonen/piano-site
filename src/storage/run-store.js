/**
 * Where the runs of practising are kept on the device (src/progress/runs.js): the store
 * `runs` of the app's database (`database.js`), behind the `RunStore` that the app asks for.
 *
 * A browser without the database gets a store that lasts for the visit; `lasting` says which
 * it is. A record that this version does not read (damaged, or written by a later one) is
 * left where it is and not handed out.
 *
 * Untested on device: run in headless Chrome only (tools/smoke.js).
 */

import { memoryRunStore, validRun } from '../progress/runs.js';
import { answered, done, openDatabase, persist, RUNS_BY_PIECE, STORES } from './database.js';

/** @typedef {import('../progress/runs.js').RunRecord} RunRecord */
/** @typedef {import('../progress/runs.js').RunStore} RunStore */

const RUNS = STORES.runs;

/**
 * @param {Promise<IDBDatabase | null>} [database]   the app's database; left out, it is opened
 * @returns {Promise<RunStore>} never rejects
 */
export async function openRunStore(database = openDatabase()) {
  const found = await database;
  // A database that another version of the app made without this store (it cannot be, going by
  // `upgrade`; a browser's fault would look like this) is not written to.
  if (!found || !found.objectStoreNames.contains(RUNS)) return memoryRunStore();
  const db = found;

  /** @param {(store: IDBObjectStore) => void} change */
  async function write(change) {
    const transaction = db.transaction(RUNS, 'readwrite');
    const finished = done(transaction);
    change(transaction.objectStore(RUNS));
    await finished;
  }

  return {
    lasting: true,
    // `async`, so that a database that was closed under the page rejects like every other failure.
    all: async () => (await answered(/** @type {IDBRequest<unknown[]>} */ (db.transaction(RUNS).objectStore(RUNS).getAll()))).filter(validRun),
    async put(run) {
      await write((store) => void store.put(run));
      persist();
    },
    putAll: (runs) => write((store) => runs.forEach((run) => void store.put(run))),
    removeOf: (piece) =>
      write((store) => {
        const cursor = store.index(RUNS_BY_PIECE).openKeyCursor(IDBKeyRange.only(piece));
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          store.delete(cursor.result.primaryKey);
          cursor.result.continue();
        };
      }),
    clear: () => write((store) => void store.clear()),
  };
}
