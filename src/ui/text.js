/**
 * The words the shell shows. Kept apart from the DOM so they can be tested.
 *
 * Pure module: no DOM.
 */

import { countWord } from '../course/drill.js';
import { SPAN } from '../progress/diary.js';
import { shareOf } from '../progress/runs.js';

/** @typedef {import('../input/source.js').InputStatus} InputStatus */
/** @typedef {import('../platform/offline.js').OfflineStatus} OfflineStatus */

/**
 * What the page *Technical* says of the input, e.g. "Digital Piano · MIDI".
 * @param {InputStatus} status
 * @param {string} label   the kind of input, e.g. "MIDI"
 */
export function inputStatusText(status, label) {
  switch (status.state) {
    case 'ready':
      return `${status.device ?? 'Instrument'} · ${label}`;
    case 'no-device':
      return status.device ? `${status.device} · not connected` : `No instrument · ${label}`;
    case 'starting':
      return `Looking for the instrument · ${label}`;
    case 'denied':
      return `${label} access was refused`;
    case 'unsupported':
      return `No ${label} in this browser`;
    case 'error':
      return `${label} failed${status.detail ? `: ${status.detail}` : ''}`;
    default:
      return `${label} is off`;
  }
}

/**
 * What that page says of the input when the app listens through the microphone.
 * @param {InputStatus} status
 * @param {{ named?: boolean }} [options]   `named`: with the microphone's own name (*Technical*)
 */
export function soundStatusText(status, { named = false } = {}) {
  const who = named && status.device ? status.device : 'Microphone';
  switch (status.state) {
    case 'ready':
      return `${who} · listening`;
    case 'starting':
      return 'Microphone · waiting for your leave';
    case 'no-device':
      return status.device ? `Microphone · stopped${status.detail ? ` (${status.detail})` : ''} · tap the page to listen` : 'No microphone found';
    case 'denied':
      return 'Microphone access was refused';
    case 'unsupported':
      return 'No microphone in this browser';
    case 'error':
      return `Microphone failed${status.detail ? `: ${status.detail}` : ''}`;
    default:
      return 'Microphone · tap the page to listen';
  }
}

/** Whether the sound that comes in is louder than the input can take. @param {{ peak: number } | null} level */
export const clips = (level) => (level?.peak ?? 0) >= 0.99;

/**
 * What the foot of the score says when the input was refused or has failed: the one thing the
 * page says of its input, since nothing would be heard and nothing else would show it. A
 * touch on it leads to the page *Technical*, where the piano's rows are.
 * @param {'midi' | 'sound'} kind
 * @param {'denied' | 'error'} state
 */
export function inputTroubleText(kind, state) {
  const what = kind === 'sound' ? 'The microphone' : 'The cable (MIDI)';
  return `${what} ${state === 'denied' ? 'was refused' : 'failed'}: see Technical`;
}

/** The foot's line after a run where the input cannot say anything about wrong keys. */
export const PLAYED_THROUGH = 'Played through';

/**
 * The line of *Technical* about the keys that reached the app since it was opened. It is there to
 * tell "the instrument is silent here" from "the app made nothing of what it heard": the
 * page itself marks nothing for a key it cannot place.
 * @param {number} count          keys struck
 * @param {string | null} last    the name of the last one, e.g. "F♯4"
 */
export function heardText(count, last) {
  if (count === 0 || last === null) return 'No key heard since the app was opened';
  return `${count === 1 ? '1 key' : `${count} keys`} since the app was opened · the last was ${last}`;
}

/** What the course's first lesson says until a key is played. */
export const NOTHING_HEARD = 'Nothing heard yet';

/**
 * What it says of a key played now: of which kind it was, which whoever played it can check
 * without knowing a note's name. Through the microphone the app is not sure of every key: where
 * it is not, it says that a sound came.
 * @param {string} by   the input in use: `midi`, `sound` or another
 * @param {{ pitch: number | null, sound: boolean }} heard   the key last struck, where it is known; through the microphone whether a sound came
 */
export function heardNowText(by, { pitch, sound }) {
  if (pitch === null) return by === 'sound' && sound ? 'Heard, through the microphone' : NOTHING_HEARD;
  const key = pitch === 60 ? 'middle C' : [1, 3, 6, 8, 10].includes(((pitch % 12) + 12) % 12) ? 'a black key' : 'a white key';
  return `Heard: ${key}${by === 'midi' ? ', by the cable' : by === 'sound' ? ', through the microphone' : ''}`;
}

/**
 * The bars on the page, in words (kept on the page for the checks, not shown). A pickup bar is bar 0 and is not counted:
 * a page that begins with it is said to begin with bar 1.
 * @param {number} first   as printed
 * @param {number} last
 * @param {number} total   numbered bars in the piece
 */
export function barRangeText(first, last, total) {
  const from = Math.max(first, 1);
  return from === 1 && last >= total ? barsText(total) : `bars ${from}–${last} of ${total}`;
}

/** @param {number} bars */
export const barsText = (bars) => (bars === 1 ? '1 bar' : `${bars} bars`);

/**
 * When something was done, as a contents page would say it: today, yesterday, the weekday
 * within a week, "last week" within two, then the date.
 * @param {number} then   ms since 1970
 * @param {number} now
 */
export function whenText(then, now) {
  const day = (/** @type {number} */ ms) => {
    const date = new Date(ms);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  };
  const days = day(now) - day(then);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return new Date(then).toLocaleDateString('en-GB', { weekday: 'long' });
  if (days < 14) return 'last week';
  const sameYear = new Date(then).getFullYear() === new Date(now).getFullYear();
  return new Date(then).toLocaleDateString('en-GB', sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

/** What the contents page says when nothing typed into *Find* names a piece. @param {string} typed */
export const noneFoundText = (typed) => `No piece is called “${typed.trim()}”, and none is by a composer of that name.`;

/**
 * A remark of the reader as a sentence. The reader writes them as the rest of a sentence
 * ("3 grace notes are printed and not asked for").
 * @param {string} remark
 */
export function remarkSentence(remark) {
  const text = remark.trim().replace(/\.$/, '');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * Shown on the contents page when a file from the device is not a piece.
 * @param {string} name     the file's name
 * @param {string} reason   what the reader of the file said
 */
export function fileFailedText(name, reason) {
  return `“${name}” cannot be opened: ${reason.trim().replace(/\.$/, '')}.`;
}

/**
 * Shown when a piece was read and the browser would not keep it.
 * @param {string} title
 */
export function notKeptText(title) {
  return `${title} is open, and could not be kept on this device: the browser's storage refused it. Add it again next time.`;
}

/** Under "Add a piece", in a browser that keeps nothing between visits. */
export const NOTHING_KEPT = 'This browser keeps nothing: a piece added here is gone when the app is closed.';

/**
 * Shown in place of the music when the piece itself cannot be opened.
 * @param {string} reason   what the reader of the file said
 */
export function pieceFailedText(reason) {
  return `The piece cannot be opened: ${reason.replace(/\.$/, '')}.`;
}

/**
 * What stands on the page when the music cannot be drawn. The usual cause is a browser too
 * old for the notation library (it needs module workers and WebAssembly: Safari 15 or newer).
 * @param {string} reason   as the browser or the library gave it
 */
export function notationFailedText(reason) {
  return `The music cannot be drawn in this browser. It needs Safari 15, Chrome 80 or Firefox 114, or newer. (${reason.trim().replace(/\.$/, '')})`;
}

/**
 * The Settings line about the size of the notation, in percent of a printed score's.
 * @param {number} percent
 */
export const sizeText = (percent) => `${percent} %`;

/** Tempo control: 20–200 % of the piece's own tempo, in steps of 5. The settings take the same range (`TEMPO_RANGE` in src/storage/settings.js). */
export const TEMPO_PERCENT = Object.freeze({ min: 20, max: 200, step: 5 });

/**
 * @param {number} percent
 * @param {number} delta   +1 for faster, -1 for slower
 */
export function stepTempo(percent, delta) {
  const next = Math.round(percent / TEMPO_PERCENT.step) * TEMPO_PERCENT.step + delta * TEMPO_PERCENT.step;
  return Math.min(TEMPO_PERCENT.max, Math.max(TEMPO_PERCENT.min, next));
}

/**
 * @param {number} scoreBpm
 * @param {number} percent
 */
export function tempoBpm(scoreBpm, percent) {
  return Math.round((scoreBpm * percent) / 100);
}

/** @param {number} wrong */
const wrongText = (wrong) => (wrong === 0 ? 'no wrong notes' : wrong === 1 ? '1 wrong note' : `${wrong} wrong notes`);

/**
 * The foot's line after a run in Practice: that the piece was played through, the tempo it
 * was played at where that was measured, and the wrong keys. An input that knows none (`wrong`
 * null: the microphone) says nothing of them.
 * @param {number | null} wrong
 * @param {number | null} [bpm]   the tempo of the playing, quarter notes to the minute
 */
export function runEndText(wrong, bpm = null) {
  const parts = [PLAYED_THROUGH];
  if (bpm !== null) parts.push(`tempo ${Math.round(bpm)}`);
  if (wrong !== null) parts.push(wrongText(wrong));
  return parts.join(' · ');
}

/** A share of a piece's notes, as it is said: "nineteen notes out of twenty". @param {number} share */
export function notesInText(share) {
  /** @type {Record<string, string>} */
  const said = { 0.95: 'nineteen notes out of twenty', 0.9: 'nine notes out of ten', 0.75: 'three notes out of four' };
  return said[String(share)] ?? `${Math.round(share * 100)} notes out of a hundred`;
}

/**
 * The word at the foot for the rung that comes after one just passed: what will be different.
 * @param {number} [bpm]   the tempo the next is asked at
 * @param {{ piece: string, mode: string, aids: string, keyboard: string, hands?: string }} from   the rung passed
 * @param {{ piece: string, mode: string, aids: string, keyboard: string, hands?: string, right?: number }} to     the next; nothing need be right in it (`right` 0) where the tunes are for playing only
 */
export function nextRungWord(from, to, bpm = 0) {
  if (to.piece !== from.piece) return to.right === 0 ? 'The next tune' : 'A new tune';
  if (to.mode === 'play' && from.mode !== 'play') return `Play it at ${bpm}`;
  if (to.hands !== from.hands) return to.hands === 'L' ? 'Now the left hand' : to.hands === 'R' ? 'Now the right hand' : 'Now both hands';
  if (from.aids === 'tutor' && to.aids !== 'tutor') return 'Again, without the names';
  if (from.keyboard === 'shown' && to.keyboard === 'hidden') return 'Again, from the page alone';
  return 'Once more';
}

/**
 * The foot's line after a run of a step's piece that did not pass its rung: what it fell short
 * of, and that it is played once more. Nothing where the run was not the rung's (one hand, a
 * passage, another piece): that is practice, and says what any run says.
 * @param {import('../course/progress.js').Short} short
 * @param {{ wrong: number | null, clean: number | null, steps: number, of?: number, bpm?: number | null, tempoPercent: number, pulse?: { on: number, of: number }, touch?: import('../course/touch.js').TouchPlayed | null }} run
 * @param {{ mode: string, right: number, tempoPercent: number, pulse?: number }} rung
 * @param {number} asked   the tempo the rung asks for, quarter notes to the minute
 */
export function courseRunText(short, run, rung, asked) {
  const share = notesInText(rung.right);
  const capital = (/** @type {string} */ text) => text.charAt(0).toUpperCase() + text.slice(1);
  const Share = capital(share);
  if (rung.mode === 'play') {
    const all = Math.max(run.of ?? 0, run.steps);
    const missed = all - (run.clean ?? 0);
    if (short === 'end') return 'Not played to the end. Once more.';
    if (short === 'unheard') return `${NOT_HEARD}. Once more.`;
    if (short === 'wrong') return `${countSaid(missed)} ${missed === 1 ? 'note' : 'notes'} wrong or left out. ${Share.replace(' notes', '')} must be right. Once more.`;
    const right = missed === 0 ? 'The notes were right.' : 'Nearly all the notes were right.';
    if (short === 'tempo') return `${right} You played at ${measuredText(run.bpm ?? (asked * run.tempoPercent) / rung.tempoPercent)}. The lesson asks for ${asked}. Once more.`;
    if (short === 'pulse') return `${right} ${run.pulse?.on ?? 0} of ${run.pulse?.of ?? 0} were in time. ${capital(notesInText(rung.pulse ?? 1).replace(' notes', ''))} are needed. Once more.`;
  }
  if (short === 'wrong') {
    const wrong = run.wrong ?? 0;
    const said = `${countSaid(wrong)} wrong ${wrong === 1 ? 'note' : 'notes'}.`;
    return rung.right < 1 ? `${said} ${Share} must be right first time. Once more.` : `${said} Once more.`;
  }
  if (short === 'touch' && run.touch) return `${run.wrong ? 'Nearly all the notes were right.' : 'The notes were right.'} ${touchText(run.touch)} Once more.`;
  if (short === 'aids') return 'Played through, but with more help on the page than this run allows. Once more, as the lesson sets it.';
  return '';
}

/**
 * What was missing in the way the keys were played, in a step that is about it.
 * @param {import('../course/touch.js').TouchPlayed} touch
 */
function touchText({ kind, right, of, none }) {
  if (kind === 'loud') return 'The loud bars were hardly louder than the soft ones.';
  if (none) return 'No pedal was heard.';
  const what = { together: 'chords were struck together', held: 'long notes were held to the end', pedal: 'bars had a change of pedal' }[kind];
  return `${right} of ${of} ${what}. Half are needed.`;
}

/** The bars of a passage, as they are said: `bars 16 to 23`. The upbeat before the first bar is not counted. @param {{ first: number, last: number }} passage */
const passageBars = ({ first, last }) => `bars ${Math.max(first, 1)} to ${last}`;

/**
 * The foot's line at the end of a passage of a step's long piece: that it counts, or how many of its
 * notes were wrong and how many may be. The word beside it names the bars to play next.
 * @param {{ first: number, last: number }} passage
 * @param {{ right: boolean, steps: number, clean: number, share: number, last: boolean }} played   `share`: of its steps, how many must be right; `last`: every other counted already
 */
export function passageText(passage, { right, steps, clean, share, last }) {
  if (right) return `B${passageBars(passage).slice(1)} are done.${last ? ' That was the last part.' : ''}`;
  const wrong = steps - clean;
  const spare = Math.floor(steps - share * steps);
  return `${countSaid(wrong)} ${wrong === 1 ? 'note' : 'notes'} wrong. ${spare === 0 ? 'None' : countSaid(spare)} ${spare === 1 ? 'is' : 'are'} allowed.`;
}

/** The word at the foot for the passage to play now. @param {{ first: number, last: number }} passage @param {'first' | 'next' | 'again'} how   none counts yet; one after another; it was just played, and does not count */
export const passageWord = (passage, how) => `${{ first: 'First part', next: 'Next part', again: 'Once more' }[how]}: ${passageBars(passage)}`;

/**
 * The foot's line after a run of a step's piece at a tempo that passed: the tempo played and
 * the one asked, and that it had a pulse.
 * @param {{ bpm?: number | null }} run
 * @param {number} asked
 */
export const atTempoText = (run, asked) => (run.bpm ? `Tempo ${measuredText(run.bpm)}, asked ${asked} · an even pulse` : 'An even pulse');

/** The foot's line after a tune was read on to its end, at whatever tempo. @param {{ bpm?: number | null }} run */
export const readOnText = (run) => (run.bpm ? `Read to the end, at ${measuredText(run.bpm)}` : 'Read to the end');

/** A count that begins a sentence: "One", "Twelve"; digits past twenty. @param {number} count */
const countSaid = (count) => {
  const word = countWord(count);
  return word.charAt(0).toUpperCase() + word.slice(1);
};

/** A tempo measured, as it is said: whole quarter notes to the minute. @param {number} bpm */
export const measuredText = (bpm) => String(Math.round(bpm));

/** How often something happened, in words: "once", "twice", "3 times". @param {number} n */
const timesText = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * The foot's line after the review of a run in Play (the type has no quarter note, so the
 * tempo is in words): its tempo, the wrong keys, the notes left out, and how often the playing
 * went back; of a run by the cable with its click, how many notes were early and late. What
 * there was none of is not said, except the wrong keys and the timing. (Where the tempo
 * changed is said on the page.) Of a run that was not heard well enough, that alone.
 * @param {import('../engine/session.js').Review} review
 */
export function reviewText(review) {
  if (!review.heard) return NOT_HEARD;
  const parts = [];
  if (review.pace.bpm !== null) parts.push(`tempo ${measuredText(review.pace.bpm)}`);
  parts.push(wrongText(review.wrong));
  if (review.left > 0) parts.push(`${review.left} left out`);
  if (review.back > 0) parts.push(`went back ${timesText(review.back)}`);
  if (review.timing === null) parts.push('away from the click');
  else if (review.timing) {
    const { early, late } = review.timing;
    if (early > 0) parts.push(`${early} early`);
    if (late > 0) parts.push(`${late} late`);
    if (early + late === 0) parts.push('in time');
  }
  return parts.join(' · ');
}

/** On the page where the tempo of a run in Play changed. @param {number} bpm */
export const tempoText = (bpm) => `tempo ${measuredText(bpm)}`;

/** The foot's line while a review asked of the sound is on its way: a long run takes some seconds to tell. */
export const REVIEWING = 'Looking through what was played …';

/** Of a run too much of which was not made out (`heardWell` in src/engine/lineup.js): nothing is marked. */
export const NOT_HEARD = 'Not heard well enough to say how it went';

/** The foot's line where a review was asked for and no key of the music was found in what was played. */
export const NOTHING_TO_REVIEW = 'Nothing played to review';

/**
 * The foot's line while a bar is counted in: the beats so far.
 * @param {number} beats   clicks of the count-in that have sounded
 */
export const countInText = (beats) => Array.from({ length: beats }, (_, i) => String(i + 1)).join(' · ');

/** What the app's own piano sound calls itself where an instrument's name stands (src/output/piano.js). */
export const PIANO_NAME = 'This device';

/**
 * Beside the choice of what the app plays on: what it is. (Whose recordings the app's own
 * piano sounds with is said with the licences, on the page *About*: `CREDITS`.)
 * @param {string | null} device   what it plays on; null: nothing found
 * @param {boolean} own            it is the app's own piano sound
 */
export function playsNoteText(device, own) {
  if (device === null) return 'no instrument found on the cable';
  return own ? 'the app’s own piano sound' : `on ${device}`;
}

/**
 * Under the tempo on its slip: what share of the piece's own tempo it is.
 * @param {number} percent    of the piece's tempo
 * @param {number} scoreBpm   the piece's tempo, beats to the minute
 *
 * Whole numbers, both: a file may give its tempo as it was computed (94.99998 to the minute,
 * from a MuseScore export), and the page says 95.
 */
export const tempoNoteText = (percent, scoreBpm) => (Math.round(percent) === 100 ? 'the piece’s own tempo' : `${Math.round(percent)} % of the piece’s ${Math.round(scoreBpm)}`);

/**
 * Whose work the app is made of, and under which licences: the paragraphs of the page *About*,
 * each under a name. They are written as the manual is (src/ui/manual-text.js, `inline`):
 * stars set a title in italic, and a licence's name is a link to its text. A link to
 * `text:<name>` opens a text that comes with the app, on a page of the app
 * (src/ui/reading.js, `TEXTS`); any other leads to the web.
 */
export const CREDITS = Object.freeze([
  { name: 'The app', text: '© 2026 Lasse Tolonen, under the [PolyForm Strict License 1.0.0](text:app): free to use for any noncommercial purpose, not to be changed or passed on.' },
  { name: 'Notation', text: 'Engraved by Verovio (RISM Digital Center and the Verovio contributors), [GNU Lesser General Public License 3.0](text:lgpl), in the music face Bravura (Steinberg), SIL Open Font License 1.1. Verovio holds the work of others, named in [its notices](text:notices).' },
  { name: 'Type', text: 'Old Standard TT by Alexey Kryukov, [SIL Open Font License 1.1](text:ofl).' },
  { name: 'Piano sound', text: 'The Salamander Grand Piano V3 by Alexander Holm, [Creative Commons Attribution 3.0](text:cc-by-3).' },
  { name: 'The voices', text: 'Karl and Tamara, who read the course aloud, are synthetic voices, made with ElevenLabs. Where a recording cannot be had, the device’s own voice reads.' },
  { name: 'Music made for the app', text: 'The settings of old tunes and of known pieces, the course’s exercises, and *First Snow*, *Small Wheels*, *The Light Left On*, *Empty Street Blues*, *Late Ferry*, *Corner of Two Streets*, *Late for the Tram* and *Saturday Engine* are dedicated to the public domain (CC0 1.0).' },
  { name: 'The classics', text: 'Typeset for the Mutopia Project and placed in the public domain by their typesetters, each named with their pieces in [the list of the pieces](text:pieces); converted to MusicXML for this app.' },
  { name: 'Chopin’s Nocturne', text: '*Nocturne in E-flat major*, Op. 9 No. 2: from the score of its first edition by the Fryderyk Chopin Institute (nifc.pl), made by Tomasz Sierawski, Wojciech Jakubiak-Danek and Zofia Niedbalska, licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). It was converted for this app, with misprints put right; [the list of the pieces](text:pieces) says what was changed.' },
]);

// ── The sound spectrum ──────────────────────────────────────────────────────────────────────

/** The keys whose sound was learned, there. @param {number} keys */
export const learnedText = (keys) => (keys > 0 ? `${keys} ${keys === 1 ? 'key' : 'keys'}` : 'no key yet');

/**
 * What became of the key that was touched on the strip and is asked for as Practice asks.
 * @param {number | null} touched   MIDI note number; null: none is
 * @param {import('./spectrum-plan.js').Answer} answer
 */
export function spectrumAnswerText(touched, { state, after, like }) {
  if (touched === null) return 'Touch one on the strip: it is asked for as in Practice.';
  if (state === 'taken') return after === null ? 'Taken, as in Practice.' : `Taken ${after.toFixed(2)} s after the strike, as in Practice.`;
  if (state === 'not') return like === null || like === touched ? 'Struck, and not taken.' : `Not taken: it sounded like ${keyName(like)}.`;
  return 'Asked for, as in Practice.';
}

// ── The calibration ────────────────────────────────────────────────────────────────────────

const KEY_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const COUNTED = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

/** A key by its name and octave: "C4", "F♯2". @param {number} pitch   MIDI note number */
export const keyName = (pitch) => `${KEY_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;

/** Where a C is found on a piano of 88 keys: "the third C from the left", "middle C". @param {number} pitch   a C from C1 up */
export const cPlaceText = (pitch) => (pitch === 60 ? 'middle C' : `the ${COUNTED[Math.floor(pitch / 12) - 1]} C from the left`);

/** @param {number} cents */
const offWords = (cents) => (Math.abs(cents) < 3 ? 'at concert pitch' : `${Math.round(Math.abs(cents))} cents ${cents < 0 ? 'low' : 'high'}`);

/**
 * The piano's own tuning as a word to choose: where its A sounds.
 * @param {number} hz   the A above middle C by the curve
 */
export const tuningValueText = (hz) => `A ${Math.round(hz)} Hz`;

/**
 * Under *Calibration* on the page *Technical*: what is kept of it, and since when.
 * @param {{ cents: number, own: number, at: number } | null} kept
 *   how far the A lies from 440 Hz, how many keys have places of their own, when the curve was measured
 * @param {number} now
 */
export function tuningNoteText(kept, now) {
  if (kept === null) return 'not calibrated';
  return `${offWords(kept.cents)} · measured ${whenText(kept.at, now)}${kept.own ? ` · ${kept.own} ${kept.own === 1 ? 'key with a place of its own' : 'keys with places of their own'}` : ''}`;
}

/** @param {readonly string[]} names @returns {string} "D3", "D3 and F♯4", "D3, F♯4 and A4" */
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** @param {string} text */
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** So many keys are named one by one; more are counted. */
const NAMED_KEYS = 4;
/** @param {readonly number[]} keys */
const keysText = (keys) => (keys.length <= NAMED_KEYS ? listed(keys.map(keyName)) : `${countWord(keys.length)} keys`);

/** How long the rest of the keys will take. @param {number | null} seconds */
export function timeLeftText(seconds) {
  if (seconds === null || seconds < 10) return '';
  if (seconds < 45) return 'Less than a minute to go.';
  return seconds < 90 ? 'About a minute to go.' : `About ${countWord(Math.round(seconds / 60))} minutes to go.`;
}

/** What is said of keys with places of their own. @param {readonly number[]} own @param {(pitch: number) => number} offOf   how far one sounds from the curve, cents */
function ownText(own, offOf) {
  const high = own.filter((pitch) => offOf(pitch) > 0);
  const low = own.filter((pitch) => offOf(pitch) < 0);
  const sound = (/** @type {readonly number[]} */ keys) => (keys.length === 1 ? 'sounds' : 'sound');
  const beside = (/** @type {readonly number[]} */ keys) => `the keys beside ${keys.length === 1 ? 'it' : 'them'}`;
  if (high.length && low.length) return capital(`${keysText(high)} ${sound(high)} higher than ${beside(high)}, ${keysText(low)} lower.`);
  const keys = high.length ? high : low;
  return capital(`${keysText(keys)} ${sound(keys)} ${high.length ? 'higher' : 'lower'} than ${beside(keys)}.`);
}

/** Where the piano sounds as a whole. @param {number} cents   its A against 440 Hz */
const pianoText = (cents) => (Math.abs(cents) < 3 ? 'your piano sounds at concert pitch' : `your piano sounds ${Math.abs(cents) < 40 ? 'a little ' : ''}${cents < 0 ? 'low' : 'high'}`);

/**
 * All that the page *Calibration* says beside its picture.
 * @param {import('../input/calibration.js').CalibrationState} state
 * @param {{ hz: number | null, at: number | null, now: number }} kept   where the A sounds by the curve, and when that was measured
 * @returns {{ label: string, key: string, head: string, say: string, foot: string }}
 *   `label` and `key`: the key to play, or the one that was touched; `head`: in their place, where no key is asked for; `foot`: under the keys
 */
export function calibrationText(state, { hz, at, now }) {
  const { part, asked, touched, dots, line, own, result, again } = state;
  const offOf = (/** @type {number} */ pitch) => (dots.get(pitch)?.cents ?? 0) - (line?.cents[pitch - 21] ?? 0);
  const played = `${state.played} of ${state.of} keys.`;
  if (state.forgetting) return { label: '', key: '', head: `Forget the ${countWord(state.single)} ${state.single === 1 ? 'key' : 'keys'} played one by one?`, say: 'Their own places go too. What the seven Cs gave stays.', foot: '' };
  if (touched !== null) {
    const out = own.includes(touched) ? `It sounds ${offOf(touched) > 0 ? 'higher' : 'lower'} than the keys beside it, and has a place of its own. ` : part === 'keys' ? 'In line with the keys beside it. ' : '';
    const ways = state.forgettable ? 'If that was a noise and not you, play it again or have it forgotten.' : 'If that was a noise and not you, play it again.';
    return { label: 'You touched', key: keyName(touched), head: '', say: out + ways, foot: played };
  }
  if (asked !== null) {
    const say =
      again === 'far' ? `It sounds ${state.off > 0 ? 'higher' : 'lower'} than the keys beside it. Play it once more, to be sure.`
      : again === 'beside' ? 'That sounded like the key beside it. Play this one, alone.'
      : again === 'unclear' ? 'That was not clear. Play it alone, firmly, without the pedal.'
      : part === 'keys' ? (state.placed === null ? 'Let it ring until its dot appears. The page waits for this key and passes over any other sound.' : `${keyName(state.placed)} has a place of its own: the app now listens for it there.`)
      : state.played === 0 ? 'The seven Cs first, from the lowest up. Let each ring until its dot appears; the page waits, and passes over any other sound.'
      : `${capital(cPlaceText(asked))}. Let it ring until its dot appears.`;
    return { label: again === 'far' || again === 'unclear' ? 'Once more' : 'Play', key: keyName(asked), head: '', say, foot: `${played} ${part === 'keys' ? timeLeftText(state.secondsLeft) : ''}`.trim() };
  }
  if (part === 'keys') {
    const left = state.of - state.played;
    const rest = left ? `${capital(countWord(left))} ${left === 1 ? 'key was not played: touch it to play it' : 'keys were not played: touch one to play it'}. ` : '';
    const head = own.length ? `Done: ${countWord(own.length)} ${own.length === 1 ? 'key has a place of its own' : 'keys have places of their own'}` : 'Done: no key is out of line';
    const say = own.length ? `${ownText(own, offOf)} The app listens for ${own.length === 1 ? 'it where it sounds' : 'each where it sounds'}, from now on.` : 'The app listens for these keys where it did before.';
    return { label: '', key: '', head, say: rest + say, foot: 'The file holds the sound of the room, talk too.' };
  }
  const read = result && !result.through ? `Only ${countWord(result.used)} of the seven Cs could be read. Stand the device closer to the piano, and begin again.` : '';
  if (hz === null || at === null) return { label: '', key: '', head: 'Nothing has changed', say: read, foot: '' };
  const cents = 1200 * Math.log2(hz / 440);
  const places = own.length === 0 ? '' : `${capital(keysText(own))} ${own.length === 1 ? 'has a place of its own' : 'have places of their own'}${result ? ': if the piano was tuned since, forget them' : ''}. `;
  const odd = result?.odd.length ? `${listed(result.odd.map(keyName))} did not agree with ${result.odd.length === 1 ? 'its neighbours and was' : 'their neighbours and were'} left out. ` : '';
  return {
    label: '',
    key: '',
    head: read ? 'Nothing has changed' : result ? `Done: ${pianoText(cents)}` : capital(pianoText(cents)),
    say: read || `The app listens there${result ? ' from now on' : ''}. ${odd}${places}${state.single ? '' : 'For most pianos that is enough. If some keys are still hard to hear, go on key by key.'}`.trim(),
    foot: `Its A sounds at ${Math.round(hz)} Hz, measured ${whenText(at, now)}.`,
  };
}

/** At the foot of the page, when keys sound and are not taken because the piano is not where the app listens. */
export const OFF_PITCH_TEXT = 'The piano does not sound where the app listens: calibrate the app';

/**
 * In the course's first lesson, when the keys heard say that the piano is not where the app listens.
 * @param {number} cents   how far it lies from there (negative: lower)
 */
export const offPitchText = (cents) => `Your piano sounds a little ${cents < 0 ? 'lower' : 'higher'} than the app expects. Many pianos do.`;

/**
 * The name of the file a run is saved to: the piece and the moment, in the local time.
 * @param {string} pieceId   as the library knows it
 * @param {Date} when
 */
export function sessionFileName(pieceId, when) {
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const slug = pieceId.replace(/^[a-z]+:/, '').replace(/\.[a-z]+$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'piece';
  return `session-${slug}-${when.getFullYear()}${two(when.getMonth() + 1)}${two(when.getDate())}-${two(when.getHours())}${two(when.getMinutes())}${two(when.getSeconds())}.json`;
}

/**
 * Over a Learn page's links to recordings: that the music is played elsewhere, where, and when
 * the device is not on the internet, that the links wait for it.
 * @param {readonly { url: string }[]} recordings
 * @param {boolean} online
 */
export function recordingsLabel(recordings, online) {
  const sites = new Set(recordings.map(({ url }) => (/^https:\/\/([^/]+\.)?youtube\.com\//.test(url) ? 'YouTube' : '')));
  const where = sites.size === 1 && !sites.has('') ? ` on ${[...sites][0]}` : '';
  return `Hear it played${where}${online ? '' : ', once this device is online'}`;
}

/** The app's name and version, on the page *About*. @param {string} version */
export const versionText = (version) => `soivafermata ${version}`;

/**
 * Under the version: whether the app opens without a network.
 * @param {OfflineStatus} status
 */
export function offlineText(status) {
  switch (status.state) {
    case 'ready':
      return 'kept on this device, opens without a network';
    case 'starting':
      return 'being saved to this device';
    case 'failed':
      return 'could not be saved to this device, needs the network';
    case 'unsupported':
      return 'needs the network at this address';
    default:
      return '';
  }
}

/** @param {number} n @returns {string} "1st", "2nd", "3rd", "4th", "11th", "22nd" */
function ordinal(n) {
  const tens = n % 100;
  const end = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${end}`;
}

/**
 * The words at the beginning of a loop's bracket: which time through is being played. None
 * the first time: a bracket without words is a passage not yet repeated.
 * @param {number} pass   from 1
 */
export const passText = (pass) => (pass <= 1 ? '' : `${ordinal(pass)} time`);

/** The word at the foot that ends the loop. */
export const LOOP_OFF = 'Loop off';

/**
 * The foot's line while a passage is looped: how often it was played through, and how many
 * of the last times were clean, one after the other.
 * @param {{ played: number, clean: number }} passes
 */
export function loopNoteText({ played, clean }) {
  if (played === 0) return '';
  const through = played === 1 ? 'Once through' : played === 2 ? 'Twice through' : `${played} times through`;
  if (clean === 0) return `${through} · ${played === 1 ? 'not clean' : 'the last not clean'}`;
  if (clean >= played) return `${through} · ${played === 1 ? 'clean' : played === 2 ? 'both clean' : 'all clean'}`;
  return `${through} · the last ${clean === 1 ? 'one' : clean} clean`;
}

/**
 * A bar's number in a loop's steppers: as printed. A pickup bar is printed as none, and is 0.
 * @param {readonly { number: number }[]} bars
 * @param {number} index   counted from 0 along the file
 */
export const loopBarText = (bars, index) => String(bars[index]?.number ?? index + 1);

// ── A piece's record (docs/UI.md §8, *A piece's record, as built*) ─────────────
// What the page says of the records of src/progress/runs.js. Numbers as they were measured:
// a share of steps, a tempo, minutes. Nothing is rated.

/**
 * How long, as a practice book would note it: "under a minute", "24 min", "1 h", "1 h 05 min".
 * @param {number} ms
 */
export function durationText(ms) {
  if (ms < 60_000) return 'under a minute';
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')} min`;
}

/**
 * A share of steps in percent. "100 %" is said only of all of them: 269 of 270 is 99 %.
 * @param {number} share   0 to 1
 */
export const shareText = (share) => `${share >= 1 ? 100 : Math.min(99, Math.round(share * 100))} %`;

/**
 * How much a piece was practised: "2 h 53 min on 14 days".
 * @param {{ ms: number, days: number }} stats
 */
export const timePractisedText = (stats) => `${durationText(stats.ms)} on ${stats.days === 1 ? '1 day' : `${stats.days} days`}`;

/** @typedef {{ share: number, steps: number, at: number, bpm: number | null }} MarkWords */
/** @typedef {{ runs: number, untold: number, latest: MarkWords | null, best: MarkWords | null, recent: readonly unknown[] }} ModeWords */

/**
 * The best run, after the last one: nothing when there is only one to speak of, that the last
 * was the best, or the best.
 * @param {ModeWords} stats
 */
function bestText(stats) {
  if (!stats.latest || !stats.best || stats.recent.length < 2) return '';
  if (stats.best.at === stats.latest.at) return ', the best so far';
  return `, at best ${shareText(stats.best.share)}`;
}

/** What is said of a mode in which no run can be judged: none of eight steps, or looped passages only. */
const TOO_SHORT = 'only short runs and looped passages so far';

/**
 * A piece in Practice, in a piece's record: how much of the last judged run was right at the
 * first try, and the best. Through an input that cannot tell a wrong key nothing is counted,
 * and that is said.
 * @param {ModeWords | null} stats
 */
export function practiceRemarkText(stats) {
  if (!stats) return 'not practised yet';
  if (!stats.latest) return stats.untold === stats.runs ? 'played through the microphone only: nothing is counted' : TOO_SHORT;
  return `${shareText(stats.latest.share)} right at the first try${bestText(stats)}`;
}

/**
 * A piece in Play, in a piece's record: how much of the last judged run was right, at which
 * tempo where that was measured, and the best.
 * @param {ModeWords | null} stats
 */
export function playRemarkText(stats) {
  if (!stats) return 'not played through yet';
  if (!stats.latest) return stats.untold === stats.runs ? 'not heard well enough yet to say how it went' : TOO_SHORT;
  const { latest } = stats;
  return `${shareText(latest.share)} right${latest.bpm ? ` at tempo ${measuredText(latest.bpm)}` : ''}${bestText(stats)}`;
}

/** After the note of a player's own copy of a piece of the app, in a list that holds both. */
export const YOUR_COPY = 'your copy';

/**
 * One run, so that whoever played it knows it again: "today, 17:05 · Practice, bars 1 to 14 · 88 % right".
 * The share is said of any run it can be told of, however short.
 * @param {import('../progress/runs.js').RunRecord} run
 * @param {number} now   ms since 1970
 */
export function oneRunText(run, now) {
  const when = whenText(run.at, now);
  const time = when === 'today' || when === 'yesterday' ? `, ${new Date(run.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : '';
  const numbers = run.bars.map(([bar]) => bar);
  const [first, last] = [Math.min(...numbers), Math.max(...numbers)];
  const bars = numbers.length === 0 ? '' : first === last ? `, bar ${first}` : `, bars ${first} to ${last}`;
  const share = shareOf(run);
  return `${when}${time} · ${{ practice: 'Practice', play: 'Play', time: 'In time' }[run.mode]}${bars}${share === null ? '' : ` · ${shareText(share)} right`}`;
}

/** In place of the bars to look at, where there are none. */
export const NO_TROUBLE = 'no bar stands out';

/** What a small drawing of the last runs is called, for a reader who does not see it. @param {readonly { share: number }[]} marks */
export function chartLabelText(marks) {
  const shares = marks.map((mark) => mark.share);
  return `The last ${marks.length} runs: between ${shareText(Math.min(...shares))} and ${shareText(Math.max(...shares))}`;
}

/** @param {boolean} lasting whether the browser keeps what is noted */
export const progressKeptText = (lasting) => (lasting ? '' : 'This browser keeps nothing between visits: what is noted here lasts until the app is closed.');

/** A day by its number (days since 1970 on the calendar), as a date. @param {number} day */
const dateOf = (day) => new Date(day * 86_400_000);

/**
 * A date as a diary writes it: "21 December", with the year where it is another than today's.
 * @param {number} day @param {number} today
 */
function dateText(day, today) {
  const sameYear = dateOf(day).getUTCFullYear() === dateOf(today).getUTCFullYear();
  return dateOf(day).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

/**
 * A day of the history: "Today", "Yesterday", then the weekday and the date.
 * @param {number} day     days since 1970 on the calendar
 * @param {number} today
 */
export function dayNameText(day, today) {
  if (day === today) return 'Today';
  if (day === today - 1) return 'Yesterday';
  return `${dateOf(day).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long' })} ${dateText(day, today)}`;
}

/** The weeks over the pieces played recently, by how long ago they were. */
export const WEEK_NAMES = Object.freeze(['This week', 'Last week', 'Two weeks ago', 'Three weeks ago']);

/** The seven days over the weeks, Monday first. */
export const WEEKDAYS = Object.freeze(['M', 'T', 'W', 'T', 'F', 'S', 'S']);

/**
 * A day's dot, for a reader who does not see it: "Monday 21 December: 24 min".
 * @param {number} day @param {number} today @param {number} ms
 */
export const dayDotText = (day, today, ms) => `${dayNameText(day, today)}: ${ms > 0 ? durationText(ms) : 'nothing played'}`;

/** Under a day on which nothing was played. */
export const NOTHING_PLAYED = 'Nothing played.';

/** Where the pieces played recently stand, when none was. */
export const NONE_RECENTLY = `Nothing played in the last ${SPAN} days.`;

/** What stands over the rows of dots, at their two ends. */
export const DOTS_TITLE = Object.freeze([`${SPAN} days ago`, 'Today']);

/**
 * A piece's row of dots, for a reader who does not see it.
 * @param {readonly number[]} dots   a size for each day, 0 where nothing was played
 */
export function dotsLabelText(dots) {
  const days = dots.filter((dot) => dot > 0).length;
  return days === 0 ? `not played in the last ${SPAN} days` : `played on ${days} of the last ${SPAN} days`;
}

// ── Data: what is kept, the backup, the records cleared (Settings › Data) ────

/** "no runs", "1 run", "212 runs". @param {number} n @param {string} one @param {string} many */
const counted = (n, one, many) => (n === 0 ? `no ${many}` : n === 1 ? `1 ${one}` : `${n} ${many}`);

/**
 * What the app keeps on this device, and so what a backup holds besides the settings.
 * @param {{ pieces: number, runs: number, lasting: boolean, unkept?: number, failure?: string | null }} kept
 *   `lasting`: whether the browser keeps it between visits; `unkept`: how many of the runs it has not taken yet; `failure`: why it cannot be read
 */
export function keptText({ pieces, runs, lasting, unkept = 0, failure = null }) {
  if (failure !== null) return unreadText(failure);
  const open = lasting ? '' : ' · this browser keeps nothing between visits';
  return `${counted(pieces, 'piece', 'pieces')} of your own · ${counted(runs, 'run', 'runs')} noted${unkept > 0 ? ` · ${unkept === runs ? 'not' : `${unkept} not`} written yet: the browser’s storage refuses` : ''}${open}`;
}

/** What is kept cannot be read, which is not the same as nothing kept. @param {string} why   the rest of the sentence (database.js) */
export const unreadText = (why) => `What is kept on this device cannot be read just now: ${why}.`;

/**
 * The name of a file of what the microphone heard: the day and the minute it was saved.
 * @param {Date} at
 */
export function heardFileName(at) {
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `soivafermata-heard-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}.wav`;
}

/** What was heard while the piano was calibrated. @param {Date} at */
export const calibrationFileName = (at) => heardFileName(at).replace('-heard-', '-calibration-');

/** @param {string} name */
export const calibrationSavedText = (name) => `Written as “${name}”. Nothing has left this device.`;

/** @param {string} name @param {number} seconds of sound in it */
export const heardSavedText = (name, seconds) => `Written as “${name}”: the last ${seconds >= 90 ? `${Math.round(seconds / 60)} minutes` : `${Math.round(seconds)} seconds`} it heard. Nothing has left this device.`;

/** @param {string} name @param {string} title   of the piece the run was played to */
export const runSavedText = (name, title) => `Written as “${name}”: the last run, of ${title}. Nothing has left this device.`;

/**
 * What a backup that was written holds.
 * @param {string} name   the file's name
 * @param {{ pieces: number, runs: number }} held
 */
export const backupSavedText = (name, { pieces, runs }) => `Written as “${name}”: the settings, ${counted(pieces, 'piece', 'pieces')}, ${counted(runs, 'run', 'runs')}.`;

/**
 * What was taken from a backup, and what of it was left out.
 * @param {{ pieces: number, runs: number, left: { settings: number, pieces: number, runs: number } }} read
 */
export function restoredText({ pieces, runs, left }) {
  const taken = `Restored: the settings, ${counted(pieces, 'piece', 'pieces')}, ${counted(runs, 'run', 'runs')}.`;
  const out = [left.settings > 0 ? counted(left.settings, 'setting', 'settings') : '', left.pieces > 0 ? counted(left.pieces, 'piece', 'pieces') : '', left.runs > 0 ? counted(left.runs, 'run', 'runs') : ''].filter((part) => part !== '');
  if (out.length === 0) return taken;
  return `${taken} Left out, as this app cannot read ${left.settings + left.pieces + left.runs === 1 ? 'it' : 'them'}: ${out.join(', ')}.`;
}

/**
 * @param {string} name   the file's name
 * @param {string} why    the rest of the sentence (backup.js)
 */
export const backupFailedText = (name, why) => `“${name}” cannot be restored: ${why}.`;

/** The question before the records are cleared. @param {number} runs */
export const clearAskText = (runs) => (runs === 1 ? 'Clear the one run noted?' : `Clear all ${runs} runs noted?`);

/** @param {number} runs how many were cleared */
export const clearedText = (runs) => (runs === 1 ? 'The one run noted is cleared.' : `The ${runs} runs noted are cleared.`);
