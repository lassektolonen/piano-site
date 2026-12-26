/**
 * The course's two teachers: who reads which Learn page aloud, and the clips they read it with
 * (docs/decisions/D10-two-teachers.md; how a clip is made: docs/course/VOICE.md).
 *
 * *Read aloud* reads a page with its teacher's recorded voice when every line of the page has a
 * clip, and with the device's own voice otherwise: `clipsOf` gives the clips, or null. A line is
 * a paragraph as `pageWords` gives it (src/course/speech.js). Its clip is found by the teacher
 * and by the line's text (`nameOf`), so a line that is reworded has no clip until it is spoken
 * again, and its page is read by the device's voice until then. Nothing is kept in step by hand.
 *
 * Pure module: no DOM, no sound; src/ui/clips.js fetches, src/ui/lesson.js plays.
 */

import { CLIPS, FORMAT } from './clips.js';
import { pageWords } from './speech.js';

/** @typedef {import('./course.js').Step} Step */
/** @typedef {'karl' | 'tamara'} Teacher */

/** The language of the course's text, and the folder of its clips under `voice/`. */
export const LANG = 'en-GB';

const KARL = 'karl';
const TAMARA = 'tamara';

/** The teachers, by the name the learner would know them by. @type {Readonly<Record<Teacher, string>>} */
export const TEACHERS = Object.freeze({ [KARL]: 'Karl', [TAMARA]: 'Tamara' });

/**
 * Who reads which lesson, written down once, a stage to a line: a lesson has the same teacher
 * every time it is opened. The two take turns by lesson. Where two are named, both are on the
 * page: the first explains, the second takes *At the keys*. That is kept for occasions: the
 * course's first page, the opening of a stage, and the last lesson.
 * @type {Readonly<Record<string, Teacher | readonly [Teacher, Teacher]>>}
 */
export const TAUGHT = {
  'app': [KARL, TAMARA], 'begin': KARL, '0.1': [TAMARA, KARL], '0.2': TAMARA, '0.3': KARL, '0.4': TAMARA, '0.15': KARL, '0.7': TAMARA, '0.5': KARL, '0.9': TAMARA, '0.11': KARL, '0.12': TAMARA, '0.13': KARL, '0.10': TAMARA, '0.14': KARL, '0.6': TAMARA,
  '1.1': [KARL, TAMARA], '1.2': KARL, '1.4': TAMARA, '1.3': KARL, '1.5': TAMARA,
  '2.9': [TAMARA, KARL], '2.1': KARL, '2.3': TAMARA, '2.2': KARL, '2.4': TAMARA, '2.8': KARL, '2.18': TAMARA, '2.10': KARL, '2.17': TAMARA, '2.5': KARL, '2.16': TAMARA, '2.11': KARL, '2.12': TAMARA, '2.19': KARL, '2.6': TAMARA, '2.13': KARL, '2.14': TAMARA, '2.7': KARL, '2.15': TAMARA,
  '3.12': [KARL, TAMARA], '3.1': KARL, '3.2': TAMARA, '3.11': KARL, '3.3': TAMARA, '3.13': KARL, '3.4': TAMARA, '3.15': KARL, '3.5': TAMARA, '3.6': KARL, '3.7': TAMARA, '3.8': KARL, '3.9': TAMARA, '3.10': KARL, '3.14': TAMARA,
  '4.11': [TAMARA, KARL], '4.6': KARL, '4.7': TAMARA, '4.1': KARL, '4.8': TAMARA, '4.9': KARL, '4.12': TAMARA, '4.2': KARL, '4.3': TAMARA, '4.10': KARL, '4.4': TAMARA, '4.5': KARL,
  '5.6': [KARL, TAMARA], '5.1': TAMARA, '5.2': KARL, '5.7': TAMARA, '5.8': KARL, '5.4': TAMARA, '5.3': KARL, '5.5': TAMARA, '5.9': KARL,
  '6.7': [TAMARA, KARL], '6.1': TAMARA, '6.8': KARL, '6.2': TAMARA, '6.3': KARL, '6.4': TAMARA, '6.5': KARL, '6.6': TAMARA,
  '7.1': [KARL, TAMARA], '7.6': KARL, '7.2': TAMARA, '7.3': KARL, '7.4': TAMARA,
  '8.6': [TAMARA, KARL], '8.4': KARL, '8.1': TAMARA, '8.2': KARL, '8.3': TAMARA, '8.5': KARL,
  '9.1': [KARL, TAMARA], '9.2': TAMARA, '9.3': KARL, '9.4': TAMARA, '9.5': KARL, '9.6': TAMARA,
  '10.1': [TAMARA, KARL], '10.4': KARL, '10.2': TAMARA, '10.3': KARL, '10.5': TAMARA, '10.6': [KARL, TAMARA],
  '11.2': [TAMARA, KARL], '11.3': KARL, '11.4': TAMARA, '11.5': KARL, '11.7': TAMARA, '11.9': KARL, '11.10': TAMARA, '11.11': KARL, '11.12': TAMARA, '11.13': KARL, '11.15': TAMARA, '11.16': [KARL, TAMARA],
};

/** The silence after a line, in ms, by what the line is. The clips are cut close to the words. */
export const PAUSE = Object.freeze({ say: 700, head: 500, keys: 0 });

/** What a line is: a paragraph, the words *At the keys*, what to do there. @typedef {'say' | 'head' | 'keys'} Kind */

/**
 * What each line of a page is, in the order of `pageWords`.
 * @param {Step} step
 * @returns {Kind[]}
 */
export const kindsOf = (step) => [...step.learn.say.map(() => /** @type {const} */ ('say')), ...(step.learn.keys ? /** @type {const} */ (['head', 'keys']) : [])];

/**
 * Who reads a line of a lesson; null for a lesson nobody has been given.
 * @param {string} step   its id
 * @param {Kind} kind
 * @returns {Teacher | null}
 */
export function teacherOf(step, kind) {
  const who = TAUGHT[step];
  if (who === undefined) return null;
  if (typeof who === 'string') return who;
  return kind === 'head' || kind === 'keys' ? who[1] : who[0];
}

/** A text as it is compared: one form of each letter, one space between words. @param {string} text */
const plain = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * The name of the clip that says a text: its 64-bit FNV-1a hash (over UTF-8, spaces evened out)
 * as sixteen hex digits. Worked out at once, in the player's touch, where a digest of
 * `crypto.subtle` would have to be waited for.
 * @param {string} text
 */
export function nameOf(text) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(plain(text))) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0');
}

/**
 * @typedef {object} Clip
 * @property {string} address   from the app's folder; a clip made anew has another one (the mark after `?`)
 * @property {number} seconds
 * @property {number} pause     the silence after it, in ms
 * @property {Teacher} who
 */

/** The clip's address. @param {Teacher} who @param {string} name @param {string} mark */
export const addressOf = (who, name, mark) => `voice/${LANG}/${who}/${name}.${FORMAT}?${mark}`;

/**
 * The clips a page is read with, one for each text of `pageWords`; null when one is missing.
 * @param {Step} step
 * @param {Readonly<Record<string, Readonly<Record<string, readonly [string, number]>>>>} [clips]
 * @returns {Clip[] | null}
 */
export function clipsOf(step, clips = CLIPS) {
  const kinds = kindsOf(step);
  /** @type {Clip[]} */
  const found = [];
  for (const [at, text] of pageWords(step).entries()) {
    const kind = /** @type {Kind} */ (kinds[at]);
    const who = teacherOf(step.id, kind);
    const name = nameOf(text);
    const clip = who === null ? undefined : clips[who]?.[name];
    if (who === null || clip === undefined) return null;
    found.push({ address: addressOf(who, name, clip[0]), seconds: clip[1], pause: PAUSE[kind], who });
  }
  return found;
}

/** The files of all the clips there are, from the app's folder. @param {Readonly<Record<string, Readonly<Record<string, readonly [string, number]>>>>} [clips] */
export const clipFiles = (clips = CLIPS) => Object.entries(clips).flatMap(([who, own]) => Object.keys(own).map((name) => `voice/${LANG}/${who}/${name}.${FORMAT}`));

/** The addresses of all the clips there are. @returns {string[]} */
export const clipAddresses = () => Object.entries(CLIPS).flatMap(([who, own]) => Object.entries(own).map(([name, [mark]]) => addressOf(/** @type {Teacher} */ (who), name, mark)));
