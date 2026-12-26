/**
 * A backup: everything the app keeps on a device, as one JSON file that the player saves and
 * can read back, on this device or another, with no cloud.
 *
 * What it holds: the settings, the player's own pieces (each with its file, as base64), the
 * records of what was practised, the fingers the player set, and where the player stands in the
 * course. Not the pieces that come with the app, which come with the app.
 *
 * Reading one back adds to what is there and never empties anything: a piece of the same file
 * name is replaced by the backup's (as when its file is opened again), a record of the same
 * run is the same record, what was passed in the course in either is passed, and the settings
 * become the backup's, one by one, as far as they are valid here. So a backup read twice changes nothing the second time, and a backup of
 * another device can be read into one that has been practised on.
 *
 * Everything that comes from the file is looked at before it is taken: a piece whose file
 * the reader does not read, a record that is not one, a setting that does not hold a value
 * the app knows, are left out and counted. The format has a version; a file of a later
 * version than this app knows is refused in a sentence. The format is not frozen before
 * v0.1.0: until then a later app reads version 1 and may write another.
 *
 * Pure module: no DOM, no IndexedDB, no `btoa`.
 */

import { validCourse } from '../course/progress.js';
import { readRun } from '../progress/runs.js';
import { validFingers } from './fingers-store.js';
import { barCount, pieceId, readPieceFile, titleFromName } from './library.js';
import { isHelp, validSettings } from './settings.js';

/** @typedef {import('./library.js').PieceEntry} PieceEntry */
/** @typedef {import('./settings.js').Settings} Settings */
/** @typedef {import('../progress/runs.js').RunRecord} RunRecord */

export const BACKUP_FORMAT = 'piano-practice-backup';
export const BACKUP_VERSION = 1;

/**
 * @typedef {Object} BackupPiece   one of the player's pieces, as the file holds it
 * @property {string} name         the file's name
 * @property {number} addedAt      ms since 1970
 * @property {number} openedAt
 * @property {string} file         the file's bytes, base64
 */

/**
 * @typedef {Object} Backup   the file, as JSON
 * @property {typeof BACKUP_FORMAT} format
 * @property {number} version
 * @property {string} app            the app's version that wrote it
 * @property {string} savedAt        when, ISO 8601
 * @property {Settings} settings
 * @property {BackupPiece[]} pieces
 * @property {RunRecord[]} runs
 * @property {import('./fingers-store.js').KeptFingers} [fingers]   the fingers the player set, by piece
 * @property {import('../course/progress.js').CourseState} [course]   where the player stands in the course
 */

/**
 * @typedef {Object} Restored   what a backup holds that this app can take
 * @property {string} app
 * @property {string} savedAt
 * @property {Partial<Settings>} settings                          the valid ones
 * @property {{ entry: PieceEntry, bytes: Uint8Array }[]} pieces   each read by the reader
 * @property {RunRecord[]} runs
 * @property {import('./fingers-store.js').KeptFingers} fingers   the valid ones; none in a file written before they were kept
 * @property {import('../course/progress.js').CourseState} course   the steps of the course as the file has them, the valid ones; none in a file written before the course
 * @property {{ settings: number, pieces: number, runs: number }} left   what was in the file and is not taken
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** @param {Uint8Array} bytes @returns {string} base64, padded */
export function toBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = /** @type {number} */ (bytes[i]);
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const triple = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += /** @type {string} */ (ALPHABET[(triple >> 18) & 63]) + ALPHABET[(triple >> 12) & 63] + (b === undefined ? '=' : ALPHABET[(triple >> 6) & 63]) + (c === undefined ? '=' : ALPHABET[triple & 63]);
  }
  return out;
}

/**
 * @param {string} text base64; padding may be missing, white space is passed over
 * @returns {Uint8Array | null} null when it is not base64
 */
export function fromBase64(text) {
  const clean = text.replace(/\s+/g, '').replace(/=+$/, '');
  if (clean.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(clean)) return null;
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let at = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const quad = [0, 1, 2, 3].map((k) => (i + k < clean.length ? ALPHABET.indexOf(/** @type {string} */ (clean[i + k])) : 0));
    const triple = ((quad[0] ?? 0) << 18) | ((quad[1] ?? 0) << 12) | ((quad[2] ?? 0) << 6) | (quad[3] ?? 0);
    if (at < bytes.length) bytes[at++] = (triple >> 16) & 255;
    if (at < bytes.length) bytes[at++] = (triple >> 8) & 255;
    if (at < bytes.length) bytes[at++] = triple & 255;
  }
  return bytes;
}

/**
 * What a backup carries of the course: the steps' records and the step last worked on. The piece
 * open in its view is not carried.
 *
 * @param {unknown} given
 * @returns {import('../course/progress.js').CourseState}
 */
function carried(given) {
  const { steps, at } = validCourse(given);
  return at === undefined ? { steps, playing: null } : { steps, playing: null, at };
}

/**
 * The backup of what a device keeps.
 * @param {Object} kept
 * @param {string} kept.app                 the app's version
 * @param {number} kept.at                  now, ms since 1970
 * @param {Settings} kept.settings
 * @param {readonly { entry: PieceEntry, bytes: Uint8Array }[]} kept.pieces
 * @param {readonly RunRecord[]} kept.runs
 * @param {import('./fingers-store.js').KeptFingers} [kept.fingers]
 * @param {import('../course/progress.js').CourseState} [kept.course]
 * @returns {Backup}
 */
export function makeBackup({ app, at, settings, pieces, runs, fingers = {}, course }) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app,
    savedAt: new Date(at).toISOString(),
    settings: { ...settings },
    pieces: pieces.map(({ entry, bytes }) => ({ name: entry.name, addedAt: entry.addedAt, openedAt: entry.openedAt, file: toBase64(bytes) })),
    runs: [...runs].sort((a, b) => a.at - b.at),
    fingers: validFingers(fingers),
    course: carried(course),
  };
}

/** The file's name: "soivafermata-2026-12-13.json", by the day where the device is. @param {number} at ms since 1970 */
export function backupFileName(at) {
  const date = new Date(at);
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `soivafermata-${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}.json`;
}

/** @param {unknown} v */
const aTime = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * Reads a backup's text: what of it this app can take, and how much it leaves.
 * @param {string} text
 * @param {number} now   ms since 1970, for a piece whose times are missing
 * @returns {Restored}
 * @throws {Error} when the text is not a backup; the message is the rest of a sentence that begins "… cannot be restored:"
 */
export function readBackup(text, now) {
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('it is not a backup of this app (the file is not JSON)');
  }
  if (typeof parsed !== 'object' || parsed === null || /** @type {Record<string, unknown>} */ (parsed).format !== BACKUP_FORMAT) {
    // A run saved from the page *Technical* is JSON of this app too, and lies beside a backup in a folder.
    if (typeof parsed === 'object' && parsed !== null && /** @type {Record<string, unknown>} */ (parsed).format === 'piano-session') throw new Error('it is the recording of one run, not a backup');
    throw new Error('it is not a backup of this app');
  }
  const file = /** @type {Record<string, unknown>} */ (parsed);
  if (typeof file.version !== 'number' || !Number.isInteger(file.version) || file.version < 1) throw new Error('it does not say which version of a backup it is');
  if (file.version > BACKUP_VERSION) throw new Error(`it was written by a later version of the app (backup version ${file.version}; this app reads version ${BACKUP_VERSION})`);

  const givenSettings = typeof file.settings === 'object' && file.settings !== null ? /** @type {Record<string, unknown>} */ (file.settings) : {};
  const settings = validSettings(givenSettings);
  const givenPieces = Array.isArray(file.pieces) ? file.pieces : [];
  /** @type {Map<string, { entry: PieceEntry, bytes: Uint8Array }>} */
  const pieces = new Map();
  for (const given of givenPieces) {
    if (typeof given !== 'object' || given === null) continue;
    const { name, file: packed, addedAt, openedAt } = /** @type {Record<string, unknown>} */ (given);
    if (typeof name !== 'string' || name === '' || typeof packed !== 'string') continue;
    const bytes = fromBase64(packed);
    if (!bytes) continue;
    try {
      // The piece's lines are written anew from its file, as when it is added: the file is what counts.
      const reading = readPieceFile(name, bytes);
      const added = aTime(addedAt) ? /** @type {number} */ (addedAt) : now;
      pieces.set(pieceId(name), {
        entry: { id: pieceId(name), name, title: reading.score.meta.title || titleFromName(name), composer: reading.score.meta.composer, bars: barCount(reading.bars), size: bytes.length, addedAt: added, openedAt: aTime(openedAt) ? /** @type {number} */ (openedAt) : added },
        bytes,
      });
    } catch {
      // Not a score this reader reads: left out, and counted.
    }
  }
  const givenRuns = Array.isArray(file.runs) ? file.runs : [];
  /** @type {Map<string, RunRecord>} */
  const runs = new Map();
  for (const given of givenRuns) {
    const run = readRun(given);
    if (run) runs.set(run.id, run);
  }

  return {
    app: typeof file.app === 'string' ? file.app : '',
    savedAt: typeof file.savedAt === 'string' ? file.savedAt : '',
    settings,
    pieces: [...pieces.values()],
    runs: [...runs.values()],
    fingers: validFingers(file.fingers),
    course: carried(file.course),
    left: {
      // What helps the player is no setting of theirs: where a file holds it, nothing of theirs is left out.
      settings: Object.keys(givenSettings).filter((key) => !isHelp(key)).length - Object.keys(settings).length,
      pieces: givenPieces.length - pieces.size,
      runs: givenRuns.length - runs.size,
    },
  };
}
