/**
 * The player's own pieces: files opened from the device, kept so that they are there at the
 * next visit, the one opened last first.
 *
 * A piece is the file as it came (a `.musicxml` text or a compressed `.mxl`), with a few lines
 * about it for the contents page. It is read again from those bytes every time it is opened,
 * so a later version of the reader reads an old piece better without the file being fetched
 * from anywhere. A piece is known by its file's name: a file of the same name, opened again,
 * takes the place of the one kept (the piece exported again after a correction), and whatever
 * is noted of a piece later (progress) stays with it.
 *
 * Where the bytes are kept is behind `PieceStore`: IndexedDB in the app
 * (`src/storage/piece-store.js`), a Map in the tests.
 *
 * Pure module: no DOM, no IndexedDB.
 */

import { readMusicXml } from '../score/musicxml.js';
import { musicXmlText } from '../score/mxl.js';

/** @typedef {import('../score/musicxml.js').Reading} Reading */
/** @typedef {import('../score/musicxml.js').PrintedBar} PrintedBar */

/**
 * @typedef {Object} PieceEntry   what the contents page says of a piece
 * @property {string} id          `file:` and the file's name
 * @property {string} name        the file's name, as the device gave it
 * @property {string} title       from the file; the file's name without its ending where the file has none
 * @property {string} composer    may be empty
 * @property {number} bars        numbered bars; a pickup bar is not counted
 * @property {number} size        of the file, in bytes
 * @property {number} addedAt     ms since 1970
 * @property {number} openedAt    ms since 1970
 */

/**
 * @typedef {Object} PieceStore   where pieces are kept; every call may fail, and says so by rejecting
 * @property {boolean} lasting    false: kept for this visit only (the browser offers no storage)
 * @property {() => Promise<PieceEntry[]>} entries
 * @property {(id: string) => Promise<Uint8Array | null>} bytes
 * @property {(entry: PieceEntry, bytes?: Uint8Array) => Promise<void>} put   without bytes: the entry alone is renewed
 * @property {(id: string) => Promise<void>} remove
 */

/**
 * @typedef {Object} OpenedPiece
 * @property {PieceEntry} entry
 * @property {Reading} reading
 * @property {string} [notKept]   the piece was read and could not be kept: why, in the store's words
 */

/** No score is this large; a file that is, was picked by mistake (a recording, a film). */
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

/**
 * Asked before a file is read into memory at all.
 * @param {number} bytes
 * @returns {string | null} why a file of this size is not opened, as the rest of a sentence
 */
export const tooLarge = (bytes) => (bytes > MAX_FILE_BYTES ? `the file is ${Math.round(bytes / 1e6)} MB, more than any score` : null);

/** @param {string} name the file's name */
export const pieceId = (name) => `file:${name}`;

/** The file's name without its ending, for a piece whose file names no title. @param {string} name */
export const titleFromName = (name) => name.replace(/\.(musicxml|mxl|xml)$/i, '').replace(/[_]+/g, ' ').trim() || name;

/**
 * How many bars a piece has, as a person counts them: a pickup bar is none, and a bar that a
 * repeat sign divides is one.
 * @param {PrintedBar[]} bars
 */
export function barCount(bars) {
  return new Set(bars.filter((bar) => bar.number > 0).map((bar) => bar.number)).size || bars.length;
}

/**
 * A title or a name as the finding of a piece compares it: small letters, no accents
 * ("Für Elise" is found by "fur elise", "Gymnopédie" by "gymnopedie"), signs taken for spaces.
 * @param {string} text
 */
export const folded = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Whether a piece is one that was looked for: every word typed begins a word of its title or
 * of its composer's name ("chopin pre" finds Chopin's preludes, "ode" both Odes, "el" Für Elise
 * and not "Bella"). Nothing typed finds every piece.
 * @param {{ title: string, composer: string }} piece
 * @param {string} typed
 */
export function found(piece, typed) {
  const wanted = folded(typed).split(' ').filter(Boolean);
  if (wanted.length === 0) return true;
  const words = folded(`${piece.title} ${piece.composer}`).split(' ');
  return wanted.every((want) => words.some((word) => word.startsWith(want)));
}

/** How many pieces the contents page names as played lately. */
export const LATELY = 3;

/**
 * The pieces played last, the latest first: the daily way back to what is being practised.
 * Only pieces that are still there; a piece never played is none of them.
 * @template {{ id: string }} T
 * @param {readonly T[]} pieces                      every piece there is: the player's and the app's
 * @param {ReadonlyMap<string, { last: number }>} stats   by the piece's id (src/progress/runs.js)
 * @param {number} [most]
 * @returns {T[]}
 */
export function lately(pieces, stats, most = LATELY) {
  const seen = new Set();
  return pieces
    .filter((piece) => stats.has(piece.id) && !seen.has(piece.id) && seen.add(piece.id))
    .sort((a, b) => (stats.get(b.id)?.last ?? 0) - (stats.get(a.id)?.last ?? 0))
    .slice(0, most);
}

/**
 * What a file is, when it is plainly not MusicXML: the kinds that lie next to a score in a
 * folder of music. Null for everything else, which the reader then judges.
 * @param {Uint8Array} bytes
 * @returns {string | null} the reason it cannot be opened, as the rest of a sentence
 */
function notMusicXml(bytes) {
  const starts = (/** @type {string} */ text) => [...text].every((char, i) => bytes[i] === char.charCodeAt(0));
  const how = 'the app reads MusicXML (.musicxml or .mxl), which MuseScore writes with File › Export';
  if (bytes.length === 0) return 'the file is empty';
  if (starts('MThd')) return `it is a MIDI file; ${how}`;
  if (starts('%PDF')) return `it is a PDF; ${how}`;
  if (starts('PK')) return null; // an archive: the reader says what it holds
  // Text in XML begins with "<", after a mark of its encoding at most.
  let at = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff) ? 2 : 0;
  while (at < bytes.length && [0x00, 0x09, 0x0a, 0x0d, 0x20].includes(/** @type {number} */ (bytes[at]))) at += 1;
  if (bytes[at] !== 0x3c) return `it is not a score; ${how}`;
  return null;
}

/**
 * Reads a file's bytes as a piece.
 * @param {string} name
 * @param {Uint8Array} bytes
 * @returns {Reading}
 * @throws {Error} whose message is the rest of a sentence that begins "… cannot be opened:"
 */
export function readPieceFile(name, bytes) {
  const large = tooLarge(bytes.length);
  if (large !== null) throw new Error(large);
  const other = notMusicXml(bytes);
  if (other !== null) throw new Error(other);
  try {
    return readMusicXml(musicXmlText(bytes));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // MuseScore's own file is an archive too, with its score in another format.
    if (/\.msc[zx]$/i.test(name)) throw new Error('it is MuseScore’s own file; in MuseScore, choose File › Export › MusicXML and open that file', { cause: error });
    throw new Error(message, { cause: error });
  }
}

/**
 * @param {PieceStore} store
 * @param {Object} [options]
 * @param {() => number} [options.now]   ms since 1970
 */
export function createLibrary(store, { now = Date.now } = {}) {
  return {
    /** Whether what is added is still there at the next visit. */
    lasting: store.lasting,

    /**
     * A file from the device: read, and kept if it can be read. A file of the same name that
     * was kept before is replaced.
     * @param {string} name
     * @param {Uint8Array} bytes
     * @returns {Promise<OpenedPiece>}
     * @throws {Error} when the file is not a score the app reads; nothing is kept then
     */
    async add(name, bytes) {
      const reading = readPieceFile(name, bytes);
      const id = pieceId(name);
      const before = (await store.entries().catch(() => [])).find((entry) => entry.id === id);
      const at = now();
      /** @type {PieceEntry} */
      const entry = {
        id,
        name,
        title: reading.score.meta.title || titleFromName(name),
        composer: reading.score.meta.composer,
        bars: barCount(reading.bars),
        size: bytes.length,
        addedAt: before?.addedAt ?? at,
        openedAt: at,
      };
      // A piece that cannot be kept (storage full or refused) is still opened; it is not on
      // the list, and the caller is told why.
      try {
        await store.put(entry, bytes);
        return { entry, reading };
      } catch (error) {
        return { entry, reading, notKept: error instanceof Error ? error.message : String(error) };
      }
    },

    /**
     * A piece that is kept, read again from its bytes; it becomes the one opened last.
     * @param {string} id
     * @returns {Promise<OpenedPiece | null>} null when it is not kept (any more)
     * @throws {Error} when its bytes are no longer read as a score
     */
    async open(id) {
      const [entries, bytes] = await Promise.all([store.entries(), store.bytes(id)]);
      const entry = entries.find((one) => one.id === id);
      if (!entry || !bytes) return null;
      const reading = readPieceFile(entry.name, bytes);
      const opened = { ...entry, title: reading.score.meta.title || titleFromName(entry.name), composer: reading.score.meta.composer, bars: barCount(reading.bars), openedAt: now() };
      await store.put(opened).catch(() => {});
      return { entry: opened, reading };
    },

    /** The pieces kept, the one opened last first. An unreadable store is an empty one. */
    async recent() {
      const entries = await store.entries().catch(() => []);
      return entries.sort((a, b) => b.openedAt - a.openedAt || a.title.localeCompare(b.title));
    },

    /** @param {string} id */
    remove: (id) => store.remove(id),
  };
}

/** @typedef {ReturnType<typeof createLibrary>} Library */

/**
 * A store that forgets when the page is closed: what the app uses where the browser offers
 * nothing that lasts, and what the tests use.
 * @returns {PieceStore}
 */
export function memoryPieceStore() {
  /** @type {Map<string, { entry: PieceEntry, bytes: Uint8Array }>} */
  const kept = new Map();
  return {
    lasting: false,
    entries: async () => [...kept.values()].map(({ entry }) => ({ ...entry })),
    bytes: async (id) => kept.get(id)?.bytes ?? null,
    async put(entry, bytes) {
      const data = bytes ?? kept.get(entry.id)?.bytes;
      if (!data) throw new Error(`no file is kept for "${entry.name}"`);
      kept.set(entry.id, { entry: { ...entry }, bytes: data });
    },
    remove: async (id) => void kept.delete(id),
  };
}
