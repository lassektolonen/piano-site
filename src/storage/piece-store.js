/**
 * Where the player's pieces are kept on the device: IndexedDB, behind the `PieceStore` that
 * `library.js` asks for. Two stores of the app's database (`database.js`): what the contents
 * page says of a piece, and the file's bytes, which are only read when the piece is opened.
 *
 * A browser that has no IndexedDB, refuses it (some private windows) or does not answer gets
 * a store that lasts for the visit; `lasting` says which it is. Nothing here throws at the
 * start: the page must open whatever the storage does.
 *
 * Untested on device: run in headless Chrome only (tools/smoke.js).
 */

import { answered, done, openDatabase, persist, STORES } from './database.js';
import { memoryPieceStore } from './library.js';

/** @typedef {import('./library.js').PieceEntry} PieceEntry */
/** @typedef {import('./library.js').PieceStore} PieceStore */

const ENTRIES = STORES.pieces;
const FILES = STORES.files;

/**
 * @param {Promise<IDBDatabase | null>} [database]   the app's database (`database.js`); left out, it is opened
 * @returns {Promise<PieceStore>} never rejects
 */
export async function openPieceStore(database = openDatabase()) {
  const db = await database;
  if (!db) return memoryPieceStore();

  return {
    lasting: true,
    // `async`, so that a database that was closed under the page rejects like every other failure.
    entries: async () => answered(/** @type {IDBRequest<PieceEntry[]>} */ (db.transaction(ENTRIES).objectStore(ENTRIES).getAll())),
    async bytes(id) {
      const kept = await answered(db.transaction(FILES).objectStore(FILES).get(id));
      return kept instanceof Uint8Array ? kept : kept instanceof ArrayBuffer ? new Uint8Array(kept) : null;
    },
    async put(entry, bytes) {
      const transaction = db.transaction(bytes ? [ENTRIES, FILES] : [ENTRIES], 'readwrite');
      const finished = done(transaction);
      transaction.objectStore(ENTRIES).put(entry);
      if (bytes) transaction.objectStore(FILES).put(bytes, entry.id);
      await finished;
      if (bytes) persist();
    },
    async remove(id) {
      const transaction = db.transaction([ENTRIES, FILES], 'readwrite');
      const finished = done(transaction);
      transaction.objectStore(ENTRIES).delete(id);
      transaction.objectStore(FILES).delete(id);
      await finished;
    },
  };
}
