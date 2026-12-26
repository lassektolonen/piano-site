/**
 * Where the player's pieces are kept on the device: IndexedDB, behind the `PieceStore` that
 * `library.js` asks for. Two stores of the app's database (`database.js`): what the contents
 * page says of a piece, and the file's bytes, which are only read when the piece is opened.
 *
 * A browser that has no IndexedDB or refuses it (some private windows) gets a store that lasts
 * for the visit; `lasting` says which it is. Nothing here throws at the start: the page must
 * open whatever the storage does.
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
 * @param {import('./database.js').Database} [database]   the app's database (`database.js`); left out, it is opened
 * @returns {Promise<PieceStore>} never rejects
 */
export async function openPieceStore(database = openDatabase()) {
  if (!(await database.there())) return memoryPieceStore();

  return {
    lasting: true,
    entries: () => database.run([ENTRIES], 'readonly', (transaction) => answered(/** @type {IDBRequest<PieceEntry[]>} */ (transaction.objectStore(ENTRIES).getAll()))),
    async bytes(id) {
      const kept = await database.run([FILES], 'readonly', (transaction) => answered(transaction.objectStore(FILES).get(id)));
      return kept instanceof Uint8Array ? kept : kept instanceof ArrayBuffer ? new Uint8Array(kept) : null;
    },
    async put(entry, bytes) {
      await database.run(bytes ? [ENTRIES, FILES] : [ENTRIES], 'readwrite', async (transaction) => {
        const finished = done(transaction);
        transaction.objectStore(ENTRIES).put(entry);
        if (bytes) transaction.objectStore(FILES).put(bytes, entry.id);
        await finished;
      });
      if (bytes) persist();
    },
    remove: (id) =>
      database.run([ENTRIES, FILES], 'readwrite', async (transaction) => {
        const finished = done(transaction);
        transaction.objectStore(ENTRIES).delete(id);
        transaction.objectStore(FILES).delete(id);
        await finished;
      }),
  };
}
