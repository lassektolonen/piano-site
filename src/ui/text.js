/**
 * The words the shell shows. Kept apart from the DOM so they can be tested.
 *
 * Pure module: no DOM.
 */

/** @typedef {import('../input/source.js').InputStatus} InputStatus */
/** @typedef {import('../platform/awake.js').AwakeStatus} AwakeStatus */
/** @typedef {import('../platform/offline.js').OfflineStatus} OfflineStatus */

/**
 * What Settings say of the input, e.g. "Digital Piano · MIDI".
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
 * What Settings say of the input when the app listens through the microphone.
 * @param {InputStatus} status
 * @param {{ named?: boolean }} [options]   `named`: with the microphone's own name (Settings)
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

/**
 * The Settings line about the sound that comes in: how loud it is now and how loud the room
 * is, in dB under the loudest the input can take.
 * @param {{ db: number, peak: number, room: number } | null} level   null: nothing is listening
 * @param {number | null} [rate]   Hz, the rate the sound comes at; said so that it can be read off a device
 */
export function levelText(level, rate = null) {
  if (!level) return 'Not listening';
  const db = (/** @type {number} */ value) => `${value <= -99.5 ? '−∞' : `${value < -0.5 ? '−' : ''}${Math.abs(Math.round(value))}`} dB`;
  const at = rate ? ` · sound at ${Number((rate / 1000).toFixed(1))} kHz` : '';
  return `${db(level.db)} · the room ${db(level.room)}${at}${level.peak >= 0.99 ? ' · too loud: the input clips' : ''}`;
}

/**
 * What the foot of the score says when the input was refused or has failed: the one thing the
 * page says of its input, since nothing would be heard and nothing else would show it. A
 * touch on it leads to Settings.
 * @param {'midi' | 'sound'} kind
 * @param {'denied' | 'error'} state
 */
export function inputTroubleText(kind, state) {
  const what = kind === 'sound' ? 'The microphone' : 'The cable (MIDI)';
  return `${what} ${state === 'denied' ? 'was refused' : 'failed'}: see Technical`;
}

/**
 * How far the level mark is drawn out, 0–1: nothing at 70 dB under full scale, all
 * of it at 10 under.
 * @param {number} db
 */
export const levelShare = (db) => Math.min(1, Math.max(0, (db + 70) / 60));

/** The foot's line after a run where the input cannot say anything about wrong keys. */
export const PLAYED_THROUGH = 'Played through';

/**
 * The Settings line about the keys that reached the app since it was opened. It is there to
 * tell "the instrument is silent here" from "the app made nothing of what it heard": the
 * page itself marks nothing for a key it cannot place.
 * @param {number} count          keys struck
 * @param {string | null} last    the name of the last one, e.g. "F♯4"
 */
export function heardText(count, last) {
  if (count === 0 || last === null) return 'No key heard since the app was opened';
  return `${count === 1 ? '1 key' : `${count} keys`} since the app was opened · the last was ${last}`;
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

/**
 * What stands at the end of a piece's line on the contents page: "72 bars · today".
 * @param {number} bars
 * @param {string} [when]
 */
export const pieceNoteText = (bars, when) => (when ? `${barsText(bars)} · ${when}` : barsText(bars));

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

/**
 * The line under "Add a piece": what is read, and whether it stays.
 * @param {boolean} lasting   the browser keeps what is added
 */
export function addNoteText(lasting) {
  const what = 'MusicXML (.musicxml or .mxl), as MuseScore exports it';
  return lasting ? `${what}. Kept on this device.` : `${what}. This browser keeps nothing: a piece added here is gone when the app is closed.`;
}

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
 * The Settings line about the notation: what draws it and what its work took on this device.
 * It is there to be read off a tablet, where there is no console.
 * @param {Object} work
 * @param {string | null} work.version      of the library; null while it is loading
 * @param {number | null} work.ready        ms
 * @param {number | null} work.opened       ms, reading the piece and laying it out the first time
 * @param {number[]} work.pages             ms per page drawn
 * @param {number} work.turnToPaint         ms from the last turn to the frame that showed it; 0 before any turn
 * @param {number} work.turnsWaited         turns that did not find their page drawn
 */
export function notationText({ version, ready, opened, pages, turnToPaint, turnsWaited }) {
  if (version === null || ready === null) return 'Loading the notation';
  const seconds = (/** @type {number} */ ms) => `${(ms / 1000).toFixed(1)} s`;
  const parts = [`Verovio ${version.replace(/-.*$/, '')}`, `ready in ${seconds(ready)}`];
  if (opened !== null) parts.push(`piece opened in ${Math.round(opened)} ms`);
  if (pages.length > 0) parts.push(`a page drawn in ${Math.round(Math.max(...pages))} ms`);
  if (turnToPaint > 0) parts.push(`last turn ${Math.round(turnToPaint)} ms${turnsWaited > 0 ? `, ${turnsWaited} waited for` : ''}`);
  return parts.join(' · ');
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
 * The foot's line after a run: that the piece was played through, and the wrong keys.
 * An input that only guesses at wrong keys (sound) says so.
 * @param {number} wrong
 * @param {boolean} [certain]
 */
export function runEndText(wrong, certain = true) {
  return `Played through · ${certain || wrong === 0 ? '' : 'about '}${wrongText(wrong)}`;
}

/** @param {number} ms @returns {string} "14 ms late", "9 ms early", "on the beat" */
const offBeat = (ms) => (Math.abs(ms) < 0.5 ? 'on the beat' : `${Math.round(Math.abs(ms))} ms ${ms < 0 ? 'early' : 'late'}`);

/**
 * The foot's line after a run in time: how many of its steps were in time, how far from the
 * beat the playing was on average, and the wrong keys where the input knows them.
 * @param {{ steps: number, on: number, meanMs: number | null, wrong: number }} timed
 * @param {'exact' | 'heuristic' | 'none'} [wrongNotes]
 */
export function timeEndText(timed, wrongNotes = 'exact') {
  const average = timed.meanMs === null ? '' : ` · on average ${offBeat(timed.meanMs)}`;
  const wrong = wrongNotes === 'none' ? '' : ` · ${wrongNotes === 'exact' || timed.wrong === 0 ? '' : 'about '}${wrongText(timed.wrong)}`;
  return `Played through · ${timed.on} of ${timed.steps} in time${average}${wrong}`;
}

/** A tempo measured, as it is said: whole quarter notes to the minute. @param {number} bpm */
export const measuredText = (bpm) => String(Math.round(bpm));

/** How often something happened, in words: "once", "twice", "3 times". @param {number} n */
const timesText = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * The foot's line after the review of a run in free mode (the type has no quarter note, so the
 * tempo is in words): its tempo, the wrong keys, the notes left out, the notes not heard
 * clearly, and how often the playing went back. What there was none of is not said, except
 * the wrong keys. Through an input that only hears, the wrong keys are "about" so many. (The
 * slowest bar is said on the page, and the line has three lines of a narrow foot at most.)
 * @param {import('../engine/session.js').Review} review
 * @param {boolean} [certain]   the input knows its keys
 */
export function reviewText(review, certain = true) {
  const parts = [];
  if (review.pace.bpm !== null) parts.push(`tempo ${measuredText(review.pace.bpm)}`);
  parts.push(`${certain || review.wrong === 0 ? '' : 'about '}${wrongText(review.wrong)}`);
  if (review.left > 0) parts.push(`${review.left} left out`);
  if (review.unclear > 0) parts.push(`${review.unclear} not heard clearly`);
  if (review.back > 0) parts.push(`went back ${timesText(review.back)}`);
  return parts.join(' · ');
}

/** Under the bracket over the slowest bar of a run in free mode: its tempo. @param {number} bpm */
export const slowText = (bpm) => `tempo ${measuredText(bpm)}`;

/** The foot's line while a review asked of the sound is on its way: a long run takes some seconds to tell. */
export const REVIEWING = 'Looking through what was played …';

/** The foot's line where a review was asked for and no key of the music was found in what was played. */
export const NOTHING_TO_REVIEW = 'Nothing played to review';

/**
 * On the tempo's slip after a review in free mode: the tempo of the run, to be practised in time.
 * @param {number} bpm
 */
export const useTempoText = (bpm) => `Play in time at ${measuredText(bpm)}`;

/**
 * The foot's line while a bar is counted in: the beats so far.
 * @param {number} beats   clicks of the count-in that have sounded
 */
export const countInText = (beats) => Array.from({ length: beats }, (_, i) => String(i + 1)).join(' · ');

/**
 * The timing of a run, from what was decided step by step (a recording's decisions).
 * @param {readonly { type: string, verdict?: string, ms?: number | null }[]} decisions
 * @returns {{ on: number, early: number, late: number, missed: number, meanMs: number | null, spreadMs: number | null }}
 */
export function timingOf(decisions) {
  const steps = decisions.filter((decision) => decision.type === 'step');
  const count = (/** @type {string} */ verdict) => steps.filter((step) => step.verdict === verdict).length;
  const struck = steps.flatMap((step) => (typeof step.ms === 'number' ? [step.ms] : []));
  const meanMs = struck.length === 0 ? null : struck.reduce((sum, ms) => sum + ms, 0) / struck.length;
  const spreadMs = meanMs === null ? null : Math.sqrt(struck.reduce((sum, ms) => sum + (ms - meanMs) ** 2, 0) / struck.length);
  return { on: count('on'), early: count('early'), late: count('late'), missed: count('missed'), meanMs, spreadMs };
}

/**
 * The Settings line about the run that can be saved: the piece, how far it went, the wrong keys.
 * An input that does not look for wrong keys (the microphone, for now) says nothing of them.
 * A run in time adds how its steps fell: in time, early, late, missed, and how far from the beat.
 * @param {{ title: string, steps: number, wrong: number | null, through: boolean, timing?: ReturnType<typeof timingOf> } | null} run   null: nothing was played; wrong null: not looked for
 */
export function lastRunText(run) {
  if (!run) return 'Nothing played yet';
  const wrong = run.wrong === null ? '' : ` · ${wrongText(run.wrong)}`;
  const t = run.timing;
  const timing = !t
    ? ''
    : ` · ${t.on} in time, ${t.early} early, ${t.late} late, ${t.missed} missed${t.meanMs === null || t.spreadMs === null ? '' : ` · on average ${offBeat(t.meanMs)}, spread ${Math.round(t.spreadMs)} ms`}`;
  return `${run.title}${t ? ' in time' : ''} · ${run.steps === 1 ? '1 step' : `${run.steps} steps`}${run.through ? ', played through' : ''}${timing}${wrong}`;
}

/** What the app's own piano sound calls itself where an instrument's name stands (src/output/piano.js). */
export const PIANO_NAME = 'This device';

/**
 * Beside the choice of what the app plays on: what it is. (Whose recordings the app's own
 * piano sounds with is said with the licences, on the technical page: `CREDITS`.)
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
 * Whose work the app is made of, and under which licences: the lines of the technical page.
 * The texts of the licences lie beside the files (`LICENSE`, `lib/`), and are published with the app.
 */
export const CREDITS = Object.freeze([
  'soivafermata is © 2026 Tolonen & Virtanen Oy, under the PolyForm Strict License 1.0.0: free to use for any noncommercial purpose, not to be changed or passed on.',
  'The notation is engraved by Verovio (RISM Digital Center and the Verovio contributors), GNU Lesser General Public License 3.0, in the music face Bravura (Steinberg), SIL Open Font License 1.1.',
  'The type is Old Standard TT by Alexey Kryukov, SIL Open Font License 1.1.',
  'The app’s own piano sound is the Salamander Grand Piano V3 by Alexander Holm, Creative Commons Attribution 3.0.',
  'The pieces of the first two levels are settings made for this app of tunes in the public domain, and are dedicated to the public domain (CC0 1.0).',
  'The classics were typeset for the Mutopia Project and placed in the public domain by Tobias Erbsland, Allen Garvin, Magnus Lewis-Smith, David McNamara, Evin Robertson, Brian D. Rude, Stelios Samelis, Bas Wassink, and Rune Zedeler and Chris Sawer; they were converted to MusicXML for this app.',
  'The texts of the licences come with the app, in LICENSE and in the folders of lib; the pieces are listed with their sources in scores/SOURCES.md.',
]);

/**
 * The device's delay as a number: "34 ms", "0 ms", "−12 ms".
 * @param {number} ms
 */
export const delayValueText = (ms) => `${ms < 0 ? '−' : ''}${Math.abs(ms)} ms`;

/** @param {'midi' | 'sound'} kind */
const inputWord = (kind) => (kind === 'sound' ? 'the microphone' : 'the cable');

/**
 * Beside the device's delay in Settings: whether it is set, and for which input.
 * @param {number} ms
 * @param {'midi' | 'sound'} kind   the input in use
 */
export const delayNoteText = (ms, kind) => `${ms === 0 ? 'not set' : 'taken off every key, in time'} · ${inputWord(kind)}`;

/**
 * While the delay is measured by playing: what to do, and how far the run is.
 * @param {{ counted: number, beat: number, beats: number }} run   clicks of the count-in so far; beats to play on so far, and in all
 * @param {'midi' | 'sound'} kind
 */
export function calibratingText(run, kind) {
  const ask = kind === 'sound' ? 'Play middle C on every click' : 'Play one key on every click';
  return `${ask} · ${run.beat === 0 ? countInText(run.counted) || 'ready' : `${run.beat} of ${run.beats}`}`;
}

/** @param {number} ms */
const afterClicks = (ms) => (ms === 0 ? 'on the clicks' : `${Math.abs(ms)} ms ${ms < 0 ? 'before' : 'after'} the clicks`);

/**
 * What a measuring run found, and what was done with it.
 * @param {{ verdict: 'ok' | 'few' | 'unsteady', delayMs: number | null, spreadMs: number | null, used: number, of: number }} measure
 */
export function calibratedText(measure) {
  if (measure.verdict === 'few' || measure.delayMs === null || measure.spreadMs === null) return `Only ${measure.used} of ${measure.of} clicks had a key: nothing changed`;
  const steady = Math.round(measure.spreadMs);
  if (measure.verdict === 'unsteady') return `Too uneven to go by (${afterClicks(measure.delayMs)}, give or take ${steady} ms): nothing changed`;
  return `Your keys came ${afterClicks(measure.delayMs)}, give or take ${steady} ms: that is taken off from now on`;
}

// ── The piano's tuning ─────────────────────────────────────────────────────────────────────

const KEY_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const COUNTED = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

/** A key by its name and octave: "C4", "F♯2". @param {number} pitch   MIDI note number */
export const keyName = (pitch) => `${KEY_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;

/**
 * A C by its name and where it is found on a piano of 88 keys: "C3, the third C from the left";
 * "C4, middle C". Another key by its name alone.
 * @param {number} pitch
 */
export function keyPlaceText(pitch) {
  const octave = Math.floor(pitch / 12) - 1;
  if (pitch === 60) return `${keyName(pitch)}, middle C`;
  return pitch % 12 === 0 && COUNTED[octave] ? `${keyName(pitch)}, the ${COUNTED[octave]} C from the left` : keyName(pitch);
}

/** @param {number} cents */
const offWords = (cents) => (Math.abs(cents) < 3 ? 'at concert pitch' : `${Math.round(Math.abs(cents))} cents ${cents < 0 ? 'low' : 'high'}`);

/**
 * The piano's tuning as a value: where its A sounds, or that the app listens at concert pitch.
 * @param {number | null} hz   the A above middle C by the curve; null: no tuning is kept
 */
export const tuningValueText = (hz) => (hz === null ? 'Concert pitch' : `A ${Math.round(hz)} Hz`);

/**
 * How many of the piano's keys the app has learned the sound of.
 * @param {number} keys
 */
export const soundLearnedText = (keys) => (keys > 0 ? `sound learned from ${keys} ${keys === 1 ? 'key' : 'keys'}` : 'sound not learned');

/**
 * Beside the piano in Settings: what is kept of its tuning, since when, whether the piano has been heard to have moved since,
 * and, where it is given, how many keys the app has learned the sound of.
 * @param {{ cents: number, keys: number, at: number, moved?: number, most?: number } | null} kept
 *   how far the A lies from 440 Hz, how many keys the curve goes through, when they were measured;
 *   `moved`: how far the piano now sounds from that, cents (negative: lower); beyond `most` the app no longer follows it
 * @param {number} now
 * @param {number} [learned]   keys whose sound is learned
 */
export function tuningNoteText(kept, now, learned) {
  const sound = learned === undefined ? '' : ` · ${soundLearnedText(learned)}`;
  if (kept === null) return learned ? `tuning not measured${sound}` : 'not measured';
  const moved = Math.round(kept.moved ?? 0);
  const since = moved === 0 ? '' : ` · now ${Math.abs(moved)} ${Math.abs(moved) === 1 ? 'cent' : 'cents'} ${moved < 0 ? 'lower' : 'higher'} than measured${kept.most !== undefined && Math.abs(moved) > kept.most ? ': measure again' : ''}`;
  return `${offWords(kept.cents)} · ${kept.keys} keys · measured ${whenText(kept.at, now)}${since}${sound}`;
}


/**
 * While the tuning is measured by playing: the key to play, and how far the run is.
 * @param {{ pitch: number, index: number, of: number, again: boolean }} run   `again`: something was heard that could not be read as this key
 */
export function tuningAskText({ pitch, index, of, again }) {
  const key = keyPlaceText(pitch);
  return `${again ? `That was not clear. ${key}, once more: alone, firmly, without the pedal` : `Play ${key}, once, and let it ring`} · ${index + 1} of ${of}`;
}

/**
 * What a tuning run found, and what was done with it.
 * @param {{ used: number, of: number, odd: readonly number[], cents: number | null, hz: number | null }} run
 *   keys the curve goes through, keys asked for, keys left out for not agreeing with their neighbours; where the A sounds; `cents` null: too few keys, nothing was kept
 */
export function tuningDoneText({ used, of, odd, cents, hz }) {
  const left = odd.length ? ` · ${odd.map(keyName).join(' and ')} did not agree with ${odd.length === 1 ? 'its' : 'their'} neighbours and ${odd.length === 1 ? 'was' : 'were'} left out` : '';
  if (cents === null || hz === null) return `Only ${used} of ${of} keys could be read: nothing changed${left}`;
  return `${used} keys read: the A sounds at ${Math.round(hz)} Hz, ${offWords(cents)}. The app listens there from now on${left}`;
}

/** In place of the key to play, while a tuning run finds no microphone listening. */
export const TUNING_NO_MICROPHONE = 'The microphone is not listening';

/** At the foot of the page, when keys sound and are not taken because the piano is not where the app listens. */
export const OFF_PITCH_TEXT = 'The piano does not sound where the app listens: measure its tuning';

/**
 * The Settings line about the time from a key to its mark on the page: what the roadmap
 * asks to be under two frames of the display. It is there to be read off a device.
 * @param {readonly number[]} delays   ms, one per step that moved the music on
 */
export function delayText(delays) {
  if (delays.length === 0) return 'Not measured yet: play a few notes';
  const sorted = [...delays].sort((a, b) => a - b);
  const median = /** @type {number} */ (sorted[Math.floor(sorted.length / 2)]);
  const longest = /** @type {number} */ (sorted.at(-1));
  return `${Math.round(median)} ms, at most ${Math.round(longest)} ms · the last ${sorted.length === 1 ? 'step' : `${sorted.length} steps`}`;
}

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
 * The Settings line about the screen: whether the app keeps it on.
 * @param {AwakeStatus} status
 */
export function screenText(status) {
  switch (status.state) {
    case 'unsupported':
      return 'Follows the device: this browser cannot keep it on';
    case 'refused':
      // The silent video may only be started by a touch.
      return status.method === 'video' ? 'Touch the page once to keep it on' : 'Follows the device: it refused to keep it on';
    default:
      return status.method === 'video' ? 'Stays on while you play, by a silent video' : 'Stays on while you play';
  }
}

/**
 * The colophon, on the technical page: the app's name and version, and whether it opens without a network.
 * @param {string} version
 * @param {OfflineStatus} status
 */
export function colophonText(version, status) {
  const app = `soivafermata ${version}`;
  switch (status.state) {
    case 'ready':
      return `${app} · kept on this device, opens without a network`;
    case 'starting':
      return `${app} · being saved to this device`;
    case 'failed':
      return `${app} · could not be saved to this device, needs the network`;
    case 'unsupported':
      return `${app} · needs the network at this address`;
    default:
      return app;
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

/**
 * The foot's line while a passage is looped: how often it was played through, and how many
 * of the last times were clean, one after the other.
 * @param {{ played: number, clean: number }} passes
 * @param {number | null} [raisedTo]   the tempo the ramp went up to with the last pass
 */
export function loopNoteText({ played, clean }, raisedTo = null) {
  if (played === 0) return '';
  const through = played === 1 ? 'Once through' : played === 2 ? 'Twice through' : `${played} times through`;
  // The tempo ramp went up a step with the last pass: the new tempo, in beats to the minute.
  const faster = raisedTo === null ? '' : ` · now at ${raisedTo}`;
  if (clean === 0) return `${through} · ${played === 1 ? 'not clean' : 'the last not clean'}`;
  if (clean >= played) return `${through} · ${played === 1 ? 'clean' : played === 2 ? 'both clean' : 'all clean'}${faster}`;
  return `${through} · the last ${clean === 1 ? 'one' : clean} clean${faster}`;
}

/**
 * A bar's number in a loop's steppers: as printed. A pickup bar is printed as none, and is 0.
 * @param {readonly { number: number }[]} bars
 * @param {number} index   counted from 0 along the file
 */
export const loopBarText = (bars, index) => String(bars[index]?.number ?? index + 1);

// ── Progress (docs/UI.md §8, *Progress, as built*) ───────────────────────────
// What the page says of the records of src/progress/runs.js. Numbers as they were measured:
// a share of steps, minutes, milliseconds. Nothing is rated.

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
 * What the contents page says of a piece that was played: when last, and how its last judged
 * run went, in the mode it was played in last: "yesterday · 97 % right", "today · 88 % in
 * time", or the day alone where no run was judged (too short, or through the microphone).
 * @param {import('../progress/runs.js').PieceStats} stats
 * @param {number} now
 */
export function playedText(stats, now) {
  const wait = stats.wait?.latest ?? null;
  const time = stats.time?.latest ?? null;
  const free = stats.free?.latest ?? null;
  const when = whenText(stats.last, now);
  const last = [wait, time, free].reduce((a, b) => (b && (!a || b.at >= a.at) ? b : a), null);
  if (last && last === time) return `${when} · ${shareText(time.share)} in time`;
  if (last) return `${when} · ${last.exact ? '' : 'about '}${shareText(last.share)} right`;
  return when;
}

/**
 * How much a piece was practised: "1 h 12 min · on 5 days · last played yesterday".
 * @param {{ ms: number, days: number, last: number }} stats
 * @param {number} now   ms since 1970
 */
export const practisedText = (stats, now) => `${durationText(stats.ms)} · on ${stats.days === 1 ? '1 day' : `${stats.days} days`} · last played ${whenText(stats.last, now)}`;

/** @typedef {{ share: number, steps: number, exact: boolean, at: number, meanMs: number | null, spreadMs: number | null, bpm?: number | null }} MarkWords */
/** @typedef {{ runs: number, untold: number, latest: MarkWords | null, best: MarkWords | null, recent: readonly unknown[] }} ModeWords */

/**
 * The best run, after the last one: nothing when there is only one to speak of, that the last
 * was the best, or the best with its length.
 * @param {ModeWords} stats
 */
function bestText(stats) {
  if (!stats.latest || !stats.best || stats.recent.length < 2) return '';
  if (stats.best.at === stats.latest.at) return ' · the best so far';
  return ` · at best ${stats.best.exact ? '' : 'about '}${shareText(stats.best.share)} of ${stats.best.steps}`;
}

/** What is said of a mode in which no run can be judged: none of eight steps, or looped passages only. */
const TOO_SHORT = 'only short runs and looped passages so far: nothing to judge';

/**
 * A piece in wait mode: when it was last played so, how much of that run was right at the
 * first try, and of the best. Through an input that cannot tell a wrong key nothing is
 * counted, and that is said.
 * @param {ModeWords | null} stats
 * @param {number} now   ms since 1970
 */
export function waitProgressText(stats, now) {
  if (!stats) return 'not played in wait mode yet';
  if (!stats.latest) return stats.untold === stats.runs ? 'played through the microphone only, which does not tell a wrong key: nothing is counted' : TOO_SHORT;
  const { latest } = stats;
  return `${whenText(latest.at, now)}, ${latest.exact ? '' : 'about '}${shareText(latest.share)} of ${latest.steps} steps right at the first try${bestText(stats)}`;
}

/**
 * A piece in time: when it was last played so, how much of that run was in time and how far
 * from the beat it was, and the best.
 * @param {ModeWords | null} stats
 * @param {number} now   ms since 1970
 */
export function timeProgressText(stats, now) {
  if (!stats) return 'not played in time yet';
  if (!stats.latest) return TOO_SHORT;
  const { latest } = stats;
  const off = latest.meanMs === null ? '' : ` · on average ${offBeat(latest.meanMs)}${latest.spreadMs === null ? '' : `, spread ${Math.round(latest.spreadMs)} ms`}`;
  return `${whenText(latest.at, now)}, ${shareText(latest.share)} of ${latest.steps} steps in time${off}${bestText(stats)}`;
}

/**
 * A piece in free mode: when it was last played so, how much of that run was played whole with
 * no wrong key, its tempo, and the best.
 * @param {ModeWords | null} stats
 * @param {number} now   ms since 1970
 */
export function freeProgressText(stats, now) {
  if (!stats) return 'not played in free mode yet';
  if (!stats.latest) return stats.untold === stats.runs ? 'played through the microphone only, which does not tell a wrong key: nothing is counted' : TOO_SHORT;
  const { latest } = stats;
  const tempo = latest.bpm ? ` · tempo ${latest.bpm}` : '';
  return `${whenText(latest.at, now)}, ${latest.exact ? '' : 'about '}${shareText(latest.share)} of ${latest.steps} steps right${tempo}${bestText(stats)}`;
}

/**
 * Under the bars to look at: what brought them there. (The numbers are `TROUBLE`'s in
 * src/progress/runs.js; a unit test holds the two together.)
 * @param {number} bars   how many are named
 */
export const troubleNoteText = (bars) => (bars === 0 ? 'no bar stands out' : 'a slip at a quarter or more of their steps, over the last ten runs');

/** What a small drawing of the last runs is called, for a reader who does not see it. @param {readonly { share: number }[]} marks */
export function chartLabelText(marks) {
  const shares = marks.map((mark) => mark.share);
  return `The last ${marks.length} runs: between ${shareText(Math.min(...shares))} and ${shareText(Math.max(...shares))}`;
}

export const PROGRESS_EMPTY = 'Nothing has been played to the score yet. What is played is noted here: for how long, how much of it right at the first try, and in time how close to the beat.';
export const PROGRESS_PIECE_EMPTY = 'This piece has not been played yet.';

/** @param {boolean} lasting whether the browser keeps what is noted */
export const progressKeptText = (lasting) => (lasting ? '' : 'This browser keeps nothing between visits: what is noted here lasts until the app is closed.');

/**
 * A day of the history: "Today", "Yesterday", then the weekday and the date.
 * @param {number} then   ms since 1970
 * @param {number} now
 */
export function dayText(then, now) {
  const when = whenText(then, now);
  if (when === 'today') return 'Today';
  if (when === 'yesterday') return 'Yesterday';
  const date = new Date(then);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return `${date.toLocaleDateString('en-GB', { weekday: 'long' })} ${date.toLocaleDateString('en-GB', sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/**
 * What stands at the end of a piece's line in a day: "12 min · 3 runs · 96 % right · 85 % in time · 91 % right free".
 * @param {{ ms: number, runs: number, wait: number | null, time: number | null, free?: number | null }} line
 */
export function dayPieceText(line) {
  const right = line.wait === null ? '' : ` · ${shareText(line.wait)} right`;
  const inTime = line.time === null ? '' : ` · ${shareText(line.time)} in time`;
  const free = line.free === null || line.free === undefined ? '' : ` · ${shareText(line.free)} right free`;
  return `${durationText(line.ms)} · ${line.runs === 1 ? '1 run' : `${line.runs} runs`}${right}${inTime}${free}`;
}

// ── Data: what is kept, the backup, the records cleared (Settings › Data) ────

/** "no runs", "1 run", "212 runs". @param {number} n @param {string} one @param {string} many */
const counted = (n, one, many) => (n === 0 ? `no ${many}` : n === 1 ? `1 ${one}` : `${n} ${many}`);

/**
 * What the app keeps on this device, and so what a backup holds besides the settings.
 * @param {{ pieces: number, runs: number, lasting: boolean }} kept   `lasting`: whether the browser keeps it between visits
 */
export const keptText = ({ pieces, runs, lasting }) => `${counted(pieces, 'piece', 'pieces')} of your own · ${counted(runs, 'run', 'runs')} noted${lasting ? '' : ' · this browser keeps nothing between visits'}`;

/**
 * The name of a file of what the microphone heard: the day and the minute it was saved.
 * @param {Date} at
 */
export function heardFileName(at) {
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `soivafermata-heard-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}.wav`;
}

/** @param {string} name @param {number} seconds of sound in it */
export const heardSavedText = (name, seconds) => `Written as “${name}”: the last ${seconds >= 90 ? `${Math.round(seconds / 60)} minutes` : `${Math.round(seconds)} seconds`} it heard. Nothing has left this device.`;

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
  const taken = `Read back: the settings, ${counted(pieces, 'piece', 'pieces')}, ${counted(runs, 'run', 'runs')}.`;
  const out = [left.settings > 0 ? counted(left.settings, 'setting', 'settings') : '', left.pieces > 0 ? counted(left.pieces, 'piece', 'pieces') : '', left.runs > 0 ? counted(left.runs, 'run', 'runs') : ''].filter((part) => part !== '');
  if (out.length === 0) return taken;
  return `${taken} Left out, as this app cannot read ${left.settings + left.pieces + left.runs === 1 ? 'it' : 'them'}: ${out.join(', ')}.`;
}

/**
 * @param {string} name   the file's name
 * @param {string} why    the rest of the sentence (backup.js)
 */
export const backupFailedText = (name, why) => `“${name}” cannot be read back: ${why}.`;

/** The question before the records are cleared. @param {number} runs */
export const clearAskText = (runs) => (runs === 1 ? 'Clear the one run noted?' : `Clear all ${runs} runs noted?`);

/** @param {number} runs how many were cleared */
export const clearedText = (runs) => (runs === 1 ? 'The one run noted is cleared.' : `The ${runs} runs noted are cleared.`);
