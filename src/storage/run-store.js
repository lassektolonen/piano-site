/**
 * Where the runs of practising are kept on the device (src/progress/runs.js): the store
 * `runs` of the app's database (`database.js`), behind the `RunStore` that the app asks for.
 *
 * A browser without the database gets a store that lasts for the visit; `lasting` says which
 * it is. A run that cannot be written stays with the store, is among the records it hands out,
 * and is written as soon as the storage takes it. A record that this version does not read
 * (damaged, or written by a later one) is left where it is and not handed out.
 *
 * Untested on device: run in headless Chrome only (tools/smoke.js).
 */

import { memoryRunStore, readRun } from '../progress/runs.js';
import { answered, done, openDatabase, persist, RUNS_BY_PIECE, STORES } from './database.js';

/** @typedef {import('../progress/runs.js').RunRecord} RunRecord */
/** @typedef {import('../progress/runs.js').RunStore} RunStore */

const RUNS = STORES.runs;

/**
 * @param {import('./database.js').Database} [database]   the app's database; left out, it is opened
 * @returns {Promise<RunStore>} never rejects
 */
export async function openRunStore(database = openDatabase()) {
  if (!(await database.there())) return memoryRunStore();

  /** Runs that could not be written, by their id: tried again with the next run, and whenever the records are asked for. */
  /** @type {Map<string, RunRecord>} */
  const waiting = new Map();

  /** @param {(store: IDBObjectStore) => void} change */
  const write = (change) =>
    database.run([RUNS], 'readwrite', async (transaction) => {
      const finished = done(transaction);
      change(transaction.objectStore(RUNS));
      await finished;
    });

  async function writeWaiting() {
    const runs = [...waiting.values()];
    if (runs.length === 0) return;
    await write((store) => runs.forEach((run) => void store.put(run)));
    for (const run of runs) if (waiting.get(run.id) === run) waiting.delete(run.id);
  }

  return {
    lasting: true,
    async all() {
      await writeWaiting().catch(() => {});
      const kept = await database.run([RUNS], 'readonly', (transaction) => answered(/** @type {IDBRequest<unknown[]>} */ (transaction.objectStore(RUNS).getAll())));
      return [...kept.map(readRun).filter((run) => run !== null).filter((run) => !waiting.has(run.id)), ...waiting.values()];
    },
    async put(run) {
      waiting.set(run.id, run);
      await writeWaiting();
      persist();
    },
    async remove(id) {
      await write((store) => void store.delete(id));
      waiting.delete(id);
    },
    putAll: (runs) => write((store) => runs.forEach((run) => void store.put(run))),
    async removeOf(piece) {
      await write((store) => {
        const cursor = store.index(RUNS_BY_PIECE).openKeyCursor(piece);
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          store.delete(cursor.result.primaryKey);
          cursor.result.continue();
        };
      });
      for (const [id, run] of waiting) if (run.piece === piece) waiting.delete(id);
    },
    async clear() {
      await write((store) => void store.clear());
      waiting.clear();
    },
    unkept: () => waiting.size,
  };
}
