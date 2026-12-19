/**
 * The app: opens a piece, starts the input and wires the shell (index.html) together.
 *
 * The page shows one piece at a time: a file of the app's own (`/scores`) or one the player
 * added from the device (the contents page). Its bytes are read into the score model
 * (src/score/) and drawn by the notation renderer, both from the same text, so a note of the
 * model is a note on the page.
 *
 * In wait mode a session (src/engine/session.js) follows the playing: it is told the input's
 * events and says where the music waits and what was played, and the page shows it (the wash,
 * the receded notes, a wrong key beside the right one, the keys to press on the keyboard strip,
 * the page turned when the playing reaches its end); how much of it is chosen as *Aids*. In
 * time the music moves by the clock, with a metronome. A passage can be looped in either mode.
 *
 * The score's page is the whole screen (docs/UI.md §3): the tempo, the title and the
 * word *Settings* over the music, the keyboard strip and one row at the foot under it. What is
 * chosen for practising is chosen in Settings; the title opens Contents.
 */

import { accompaniment, following } from './engine/accompany.js';
import { CALIBRATION, calibrationClicks, clampDelay, DELAY_MS, measureDelay } from './engine/calibrate.js';
import { listenPlan } from './engine/listen.js';
import { cleanPass, rampAfter } from './engine/loop.js';
import { createSession } from './engine/session.js';
import { createAudioSource } from './input/audio.js';
import { soundFile } from './input/sound-file.js';
import { shapeOf } from './input/note-ear.js';
import { learnedKeys } from './input/notes.js';
import { createMidiSource } from './input/midi.js';
import { createScriptedSource } from './input/scripted.js';
import { createInputSwitch, inputFor } from './input/switch.js';
import { fitTuning, MOVED, movedBy, movedTuning, moveTo, OFF_PITCH, offPitch, pitchOfA, RUN_KEYS, RUN_LEAST, tuningOf } from './input/tuning.js';
import { createClicker } from './output/click.js';
import { createMidiOut } from './output/midi-out.js';
import { createPiano } from './output/piano.js';
import { SAMPLE_FILES } from './output/piano-samples.js';
import { browserAwakeDevice, createKeepAwake } from './platform/awake.js';
import { createOffline } from './platform/offline.js';
import { SIZE_PERCENT, sizeRolled, sizeStep, STAFF_SPACE_PX } from './render/box.js';
import { days, pieceStats, runRecord } from './progress/runs.js';
import { createNotation } from './render/notation.js';
import { fingersToTell, handRows, suggestFingering } from './score/fingering.js';
import { nextExpectedStep, previousExpectedStep } from './score/model.js';
import { withFingerings } from './score/musicxml.js';
import { perfectPerformance } from './score/performance.js';
import { pitchName } from './score/pitch.js';
import { backupFileName, makeBackup, readBackup } from './storage/backup.js';
import { BUNDLED, bundledPiece, FIRST_PIECE, LEVELS } from './storage/bundled.js';
import { barCount, createLibrary, readPieceFile, tooLarge } from './storage/library.js';
import { openDatabase } from './storage/database.js';
import { openPieceStore } from './storage/piece-store.js';
import { openRunStore } from './storage/run-store.js';
import { createFingerStore, fingersFor } from './storage/fingers-store.js';
import { createNotesStore, notesText } from './storage/notes-store.js';
import { browserStorage, createSettings } from './storage/settings.js';
import { createContents } from './ui/contents.js';
import { createCover } from './ui/cover.js';
import { keyPicture } from './ui/key-picture.js';
import { createKeyboard } from './ui/keyboard.js';
import { compassOf, wrongKeys } from './ui/keys.js';
import { layoutKind } from './ui/layout.js';
import { createProgress } from './ui/progress.js';
import { backupFailedText, backupSavedText, barRangeText, calibratedText, calibratingText, clearAskText, clearedText, colophonText, countInText, CREDITS, delayNoteText, delayText, delayValueText, fileFailedText, heardFileName, heardSavedText, heardText, inputStatusText, inputTroubleText, keptText, lastRunText, levelShare, levelText, loopBarText, loopNoteText, notationFailedText, NOTHING_TO_REVIEW, notationText, notKeptText, OFF_PITCH_TEXT, passText, pieceFailedText, PLAYED_THROUGH, playsNoteText, restoredText, REVIEWING, reviewText, runEndText, screenText, sessionFileName, sizeText, slowText, soundStatusText, stepTempo, TEMPO_PERCENT, tempoBpm, tempoNoteText, timeEndText, timingOf, soundLearnedText, TUNING_NO_MICROPHONE, tuningAskText, tuningDoneText, tuningNoteText, tuningValueText, useTempoText } from './ui/text.js';
import { createTouch, HOLD_MS } from './ui/touch.js';
import { createWheel, REST_MS } from './ui/wheel.js';
import { VERSION } from './version.js';

/** @typedef {import('./engine/recorder.js').Recording} Recording */
/** @typedef {import('./engine/session.js').Change} Change */
/** @typedef {import('./input/source.js').InputEvent} InputEvent */
/** @typedef {import('./input/source.js').InputStatus} InputStatus */
/** @typedef {import('./render/notation.js').PageInfo} PageInfo */
/** @typedef {import('./score/musicxml.js').Reading} Reading */
/** @typedef {import('./storage/settings.js').Settings} Settings */

/** @typedef {{ id: string, reading: Reading, title: string }} Piece   `title`: what the contents page calls it, for a file that names none */

/** @param {string} id */
function el(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with the id "${id}"`);
  return element;
}

/** @param {string} id */
const button = (id) => /** @type {HTMLButtonElement} */ (el(id));

const root = document.documentElement;
const systems = el('systems');

const settings = createSettings(browserStorage());
/** The fingers the player set, by piece (docs/UI.md §4, *Fingering*). */
const fingerStore = createFingerStore(browserStorage());

// The cover stands over the screen from the first frame, the music set under it, until it is touched or a key is pressed.
const cover = createCover(el('cover'));

// ── The piece ────────────────────────────────────────────────────────────────
// The renderer is started first: its library loads while the piece is fetched and read.

/** @type {Piece | null} the piece on the page */
let piece = null;
/**
 * The fingers of the piece on the page (src/score/fingering.js): a finger for every note struck (the file's, those the
 * player set, and for the others one that was worked out), by notehead, for the keyboard strip; the fingers the player
 * set; of those worked out the ones the page tells; where each hand's five fingers lie at every step; and whether any
 * finger is the file's or the player's (`firm`).
 * @type {{ fingering: Map<string, import('./score/fingering.js').Fingered>, set: Map<string, number>, told: Map<string, number>, rows: ReturnType<typeof handRows>, firm: boolean } | null}
 */
let worked = null;
/** Whether the page was handed the piece with the worked-out fingers written in. */
let pageSuggests = false;
/** The slip of fingers that is laid over a key of the strip: the notehead it is for, and the step the music waited at; null while there is none. */
/** @type {{ note: import('./score/model.js').ScoreNote, step: number } | null} */
let fingerSlip = null;
/** Whether the touch that is being handled took the slip of fingers up from the strip itself. */
let slipLeftStrip = false;

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/** @param {string} text */
function showNote(text) {
  pageShown = null;
  systems.dataset.state = 'failed';
  systems.replaceChildren(Object.assign(document.createElement('p'), { className: 'notation-note', textContent: text }));
  button('page-previous').disabled = true;
  button('page-next').disabled = true;
}

/** The staff space the page on screen is drawn at, in px; 0 before there is one. */
let staffSpaceShown = 0;
/** @type {PageInfo | null} the page on screen */
let pageShown = null;
/** A page was turned by hand and is not on screen yet: the playing begins at its top once it is (below, *Practice*). */
let turnedByHand = false;
/**
 * While the app plays or a run in time is on, a page turned by hand is only looked at: the
 * playing and its marks stay where they are. The page goes
 * with the playing again once the playing reaches the page looked at, and when it stops.
 */
let lookingAway = false;
/**
 * After a run was played through, a page turned by hand is only looked at: the marks stay. The
 * page the run ended on, kept while another is looked at; null otherwise. A key struck (or in
 * time *Begin*) on another page begins the next run at that page's top.
 * @type {number | null}
 */
let endedOn = null;
/**
 * The pages shown since the run began, each with the moment it came and the bar it begins at: in free mode the page that
 * was open when the first key was struck says about where the run began.
 * @type {{ t: number, bar: number | null }[]}
 */
let pagesLooked = [];
/** Set once the practice is wired up, further down. */
/** @type {(info: PageInfo) => void} */
let pageArrived = () => {};

const notation = createNotation(systems, {
  shown(info) {
    pageShown = info;
    pagesLooked.push({ t: performance.now(), bar: info.firstBarIndex });
    pageArrived(info);
    staffSpaceShown = info.staffSpacePx;
    systems.dataset.state = 'shown';
      systems.dataset.staffSpace = info.staffSpacePx.toFixed(2);
    el('page-number').textContent = String(info.page + 1);
    // The bars shown are not said on the page; they are kept here for the checks and for a look from the console.
    systems.dataset.bars = barRangeText(info.firstBar, info.lastBar, piece ? barCount(piece.reading.bars) : info.totalBars);
    button('page-previous').disabled = info.page === 0;
    button('page-next').disabled = info.page >= info.pages - 1;
  },
  failed(message) {
    showNote(notationFailedText(message));
  },
});

// The player's own pieces are kept in the browser's storage, which is opened beside everything
// else: the page does not wait for it unless the piece to show is one of them.
const database = openDatabase();
const pieceStoreReady = openPieceStore(database);
const libraryReady = pieceStoreReady.then((store) => createLibrary(store));
// What is noted of the practising (src/progress/runs.js) is kept in the same database.
const runsReady = openRunStore(database);

/**
 * A piece read from where it is kept: the app's own files, or the player's pieces.
 * @param {string} id
 * @returns {Promise<Piece | null>} null when it is not kept (any more)
 * @throws {Error} when it cannot be fetched or read; the message is the rest of a sentence
 */
async function readPiece(id) {
  const bundled = bundledPiece(id);
  if (bundled) {
    const response = await fetch(bundled.url);
    if (!response.ok) throw new Error(`the file could not be fetched (${response.status})`);
    return { id, reading: readPieceFile(bundled.url, new Uint8Array(await response.arrayBuffer())), title: bundled.title };
  }
  const opened = await (await libraryReady).open(id);
  return opened && { id, reading: opened.reading, title: opened.entry.title };
}

/**
 * The piece the app opens with: the one that was on the page last, or else the first of the
 * app's own. A piece that is gone or no longer read is passed over without a word; if the
 * app's own piece fails, the page says why.
 * @returns {Promise<Piece | string>} the piece, or why there is none
 */
async function firstPiece() {
  const last = settings.get('pieceId');
  if (last !== null && last !== FIRST_PIECE.id) {
    const found = await readPiece(last).catch(() => null);
    if (found) return found;
  }
  try {
    return (await readPiece(FIRST_PIECE.id)) ?? 'the file is missing';
  } catch (error) {
    return messageOf(error);
  }
}

const first = await firstPiece();
// The scripted input (below) plays the piece the app opened with.
const firstScore = typeof first === 'string' ? null : first.reading.score;

// ── Input ────────────────────────────────────────────────────────────────────
// `?input=script` runs the app without an instrument: the piece is played by a script,
// starting two seconds after the page opens.

//
// Otherwise the app listens through the cable (MIDI) or through the microphone, one at a time
// (src/input/switch.js): the cable where the browser can read it, the microphone where it
// cannot (Safari, so the iPad) or where the player chose it in Settings.

const scripted = new URLSearchParams(location.search).get('input') === 'script';
const hasMidi = typeof navigator.requestMIDIAccess === 'function';
const midi = scripted ? null : createMidiSource({ preferredId: settings.get('midiDeviceId') });
const sound = scripted ? null : createAudioSource();
sound?.select(settings.get('soundDeviceId'));
sound?.hear(settings.get('hearing'));
const inputs = midi && sound ? createInputSwitch([midi, sound], inputFor(settings.get('input'), { midi: hasMidi })) : null;
const input =
  inputs ??
  createScriptedSource(
    (firstScore ? perfectPerformance(firstScore) : []).map((event) => ({ ...event, t: event.t + 2000 })),
    { device: 'Played by the app', now: () => performance.now() },
  );
/** What the input says of itself, in the foot's words. */
const inputText = (named = false) => (input.id === 'sound' ? soundStatusText(input.status(), { named }) : inputStatusText(input.status(), input.label));

// ── Practice: wait mode ──────────────────────────────────────────────────────
// A session follows the playing while the mode is Wait and a piece is open. It begins at the
// top of the piece; a page turned by hand puts it at the top of that page, *From the beginning* at
// the beginning; a change of hands keeps its bar. Each of these begins a new run.
//
// In free mode nothing follows the playing and the page shows nothing of it: the pages are
// turned by hand and only looked at. *Review* at the foot (or Space) ends the run and has it
// lined up with the music; the page then has what the run came to, until *Clear* (or Space)
// takes it away and a new run begins (below, *Practice: free*).

/** @type {ReturnType<typeof createSession> | null} */
let session = null;
/** @type {Recording | null} the last run that was left behind with something played */
let keptRun = null;
/** @type {number[]} ms from a key to the frame that showed its mark, for the steps that moved the music on */
const delays = [];
const DELAYS_KEPT = 200;
/** @type {ReadonlySet<string>} */
const NOTHING_PLAYED = new Set();
/** @type {readonly import('./engine/session.js').TimingMark[]} */
const NO_TIMINGS = Object.freeze([]);
/** @type {readonly import('./engine/session.js').WrongMark[]} */
const NO_WRONGS = Object.freeze([]);
/** The timing marks last shown where not all are, what they were taken from, and by which rule. */
/** @type {{ from: readonly import('./engine/session.js').TimingMark[], rule: string, shown: readonly import('./engine/session.js').TimingMark[] }} */
let fewerTimings = { from: NO_TIMINGS, rule: '', shown: NO_TIMINGS };
/**
 * The timing marks the page shows: all of them; on the quiet page those that were not in
 * time; while mistakes are not shown, none of the rings of notes missed. (The same array for
 * the same marks: the page draws anew only what changed.)
 * @param {readonly import('./engine/session.js').TimingMark[]} timings
 * @param {string} aids
 * @param {boolean} mistakes   whether mistakes are shown now
 */
function timingShown(timings, aids, mistakes) {
  if (aids !== 'quiet' && mistakes) return timings;
  const rule = `${aids === 'quiet'} ${mistakes}`;
  if (fewerTimings.from !== timings || fewerTimings.rule !== rule) {
    fewerTimings = { from: timings, rule, shown: timings.filter((mark) => (aids !== 'quiet' || mark.verdict !== 'on') && (mistakes || mark.verdict !== 'missed')) };
  }
  return fewerTimings.shown;
}

/**
 * Whether the page shows the mistakes of the run now (*Settings › The page › Mistakes*): as
 * they come, once the run has ended (played through, or in time stopped), or never.
 * @param {import('./engine/session.js').View | null} view
 */
function mistakesShown(view) {
  const when = settings.get('mistakes');
  if (when === 'live') return true;
  if (when === 'hidden' || !view) return false;
  return view.finished || (settings.get('mode') === 'time' && view.started && !view.running);
}

const keyboard = createKeyboard(el('keyboard'));

/** The passage that is looped: bars counted from 0 along the file, both in it; null when none is. It is gone with its piece. */
/** @type {import('./engine/loop.js').BarRange | null} */
let loop = null;
/** How often the passage was played through since its playing was last begun, and how many of the last times were clean, one after the other. */
let passes = { played: 0, clean: 0 };
/** The tempo ramp: the clean passes counted towards its next step, and the tempo it went up to with the last pass, if it did. */
/** @type {{ clean: number, raisedTo: number | null }} */
let ramped = { clean: 0, raisedTo: null };
/** The bracket over the passage as the page was last told it: the same value while nothing of it changed. */
/** @type {{ first: number, last: number, mark: { bars: string[], label: string } } | null} */
let loopMark = null;

/** The bracket over the bars that are looped, for the page: a note of every bar, and the time through. */
function markOfLoop() {
  if (!loop || !piece) return null;
  const label = passText(passes.played + 1);
  if (loopMark?.first !== loop.first || loopMark.last !== loop.last || loopMark.mark.label !== label) {
    const bars = piece.reading.bars.slice(loop.first, loop.last + 1).flatMap((bar) => bar.notes[0]?.ref ?? []);
    loopMark = { first: loop.first, last: loop.last, mark: { bars, label } };
  }
  return loopMark.mark;
}

/** The bracket over the slowest bar as the page was last told it: the same value for the same review. */
/** @type {{ of: object, mark: { bars: readonly string[], label: string } } | null} */
let slowMark = null;

/**
 * The bracket over the slowest bar of a run reviewed in free mode, for the page.
 * @param {import('./engine/session.js').Review | null} review
 */
function markOfSlow(review) {
  if (!review?.slow) return null;
  if (slowMark?.of !== review) slowMark = { of: review, mark: { bars: review.slow.bars, label: slowText(review.slow.bpm) } };
  return slowMark.mark;
}

/** What the session's piece is, beside its recording: the printed bar of every step, and its own tempo. */
/** @type {{ measures: number[], bpm: number } | null} */
let runPiece = null;
/** When the run that was noted last began, by the page's clock and by the calendar's: the same run noted again is the same record. */
/** @type {{ t: number, at: number } | null} */
let runClock = null;
/** The notes that are on their way into the browser's storage: the progress page waits for them. */
let noted = Promise.resolve();

/**
 * A run is noted for the progress page (src/progress/runs.js): a small record of it is kept
 * in the browser's storage. Noted again (played on after the app was put away and come back
 * to), the record takes the place of itself. A run of under two steps is not kept.
 * @param {Recording | null} run
 */
function noteRun(run) {
  const began = run?.events[0];
  if (!run || !began || !runPiece) return;
  if (runClock?.t !== began.t) runClock = { t: began.t, at: Math.round(Date.now() - (performance.now() - began.t)) };
  // In time the recording says how fast it went; in free mode it was measured (the session still has the run that is noted); in wait mode the tempo is what the app's own playing keeps to.
  const bpm = run.mode === 'free' ? (session?.pace()?.bpm ?? null) : null;
  const tempoPercent = run.time ? Math.round(6_000_000 / run.time.msPerQuarter / runPiece.bpm) : bpm !== null ? Math.round((100 * bpm) / runPiece.bpm) : settings.get('tempoPercent');
  const record = runRecord(run, { at: runClock.at, tempoPercent, measures: runPiece.measures, bpm });
  if (!record) return;
  noted = noted.then(async () => (await runsReady).put(record)).catch(() => {});
}

/**
 * What the run was will be gone with the session: kept, for Settings to save, and noted for
 * the progress page. A run in which no key was struck (the keys of the pass before let go, at
 * the top of a loop) is not worth it.
 */
function keepRun() {
  const run = session?.recording() ?? null;
  if (!run || run.decisions.length === 0) return;
  keptRun = run;
  noteRun(run);
}

/**
 * The page as the session has it, as far as the aids chosen go (docs/UI.md §4): where the
 * music waits (a caret for *Quiet*, the wash otherwise), the notes played receded (not for
 * *Quiet*), the notes to play named (*Tutor*), the wrong keys beside the right ones, and the
 * keyboard strip (`paintStrip`); what the input is to listen for, and after the last step the
 * foot's line.
 * @param {Change} [change]   what an event changed; without it everything is looked at
 */
function paintRun(change) {
  const view = session?.view() ?? null;
  // The slip of fingers lies over a key of the step the music waits at: the music has moved on, or plays, and it is taken up.
  if (fingerSlip && (!view || view.step !== fingerSlip.step || view.running || listening)) showFingerSlip(null);
  const aids = settings.get('aids');
  const free = settings.get('mode') === 'free';
  // What a review found is what was asked for: it is shown whatever *Mistakes* says of the runs that are followed.
  const mistakes = free || mistakesShown(view);
  notation.mark(
    {
      // In free mode the page has no place, except while the app plays.
      now: free && !listening ? [] : (view?.now ?? []),
      played: aids === 'quiet' ? NOTHING_PLAYED : (view?.played ?? NOTHING_PLAYED),
      kept: view?.kept,
      system: settings.get('hands') === 'both',
      position: aids === 'quiet' ? 'caret' : 'wash',
      names: aids === 'tutor' ? view?.names : undefined,
      wrong: mistakes ? view?.wrongs : NO_WRONGS,
      timing: timingShown(view?.timings ?? NO_TIMINGS, aids, mistakes),
      loop: markOfLoop(),
      slow: markOfSlow(view?.review ?? null),
    },
    change && !change.cleared ? (aids === 'quiet' ? [] : change.added) : undefined,
  );
  paintStrip(view);
  input.expect(listening ? [] : (view?.pitches ?? []), listening ? [] : (view?.sounding ?? []));
  const through = view?.finished ?? false;
  const inTime = settings.get('mode') === 'time';
  // The foot's line is there only while a run has something to say: the bar counted in, how
  // often a looped passage was played through, and after the last step what the run was.
  let note = '';
  if (view && through) note = view.timed ? timeEndText(view.timed, input.caps.wrongNotes) : view.review ? reviewText(view.review, input.caps.wrongNotes === 'exact') : input.caps.wrongNotes === 'none' ? PLAYED_THROUGH : runEndText(view.wrong, input.caps.wrongNotes === 'exact');
  else if (inTime && view?.running) note = countInText(counted);
  else if (free) note = reviewing ? REVIEWING : reviewNote;
  // (In free mode a passage that is looped is the music of the run; its times through are not counted.)
  if (note === '' && loop && !through && !free) note = loopNoteText(passes, ramped.raisedTo);
  const foot = /** @type {HTMLElement} */ (el('run-note').closest('.foot'));
  if (through) foot.dataset.run = 'through';
  else if (inTime && view && view.step !== -1 && !listening) foot.dataset.run = view.running ? 'on' : 'ready';
  else if (note !== '') foot.dataset.run = 'loop';
  else delete foot.dataset.run;
  el('run-note').hidden = note === '';
  el('run-note').textContent = note;
  paintTrouble();
  if (free) paintTempo();
  // The transport: *Begin* in time, *Review* in free mode (*Clear* once the run is reviewed), *Listen* wherever the app has something to play on; *Begin* and *Listen* are each *Stop* while they are on, and the others are put away.
  const running = view?.running ?? false;
  button('begin').hidden = !inTime || !view || listening !== null;
  wordOf('begin').textContent = running ? 'Stop' : 'Begin';
  button('begin').toggleAttribute('data-on', running);
  button('listen').hidden = !view || running || !(piano.supported || midiOut.supported);
  wordOf('listen').textContent = listening ? 'Stop' : 'Listen';
  button('listen').toggleAttribute('data-on', listening !== null);
  button('review').hidden = !free || !view || listening !== null;
  button('review').disabled = reviewing;
  wordOf('review').textContent = through ? 'Clear' : 'Review';
  button('review').toggleAttribute('data-on', through);
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoSession: session, pianoLoop: { range: loop, ...passes } });
}

/**
 * The keyboard strip as the session has it: the keys to strike, the keys that are down, the
 * fingers of both over the keys with the hands they belong to, and the keys struck that the
 * music did not ask for (docs/UI.md §4, *Keys*).
 * @param {import('./engine/session.js').View | null} [view]
 */
function paintStrip(view = session?.view() ?? null) {
  const aids = settings.get('aids');
  // The strip has a finger for every key: the file's, and where it has none the one worked out. Settings leave out those
  // worked out, or all of them.
  const fingers = settings.get('fingering');
  const numbered = (/** @type {readonly import('./ui/keys.js').StripKey[]} */ keys) => (fingers === 'suggested' ? keys : keys.map((key) => (fingers === 'printed' && !key.suggested ? key : { ...key, finger: null })));
  // Where a clock says when the notes come (the app plays, a run in time, or in wait mode the player's own last stroke at the
  // tempo set), every key that is down has the moments its note begins and ends, and its finger leaves by them. A key to strike
  // has them where the clock does the striking (the app plays, a run in time): it is down from the moment of its note. Where the
  // player does, it has none: its finger stays until the key is struck.
  const clock = listening ? listening.clock : session?.running() ? timeClock : strokeClock && view && strokeClock.step === view.step && settings.get('mode') !== 'time' ? strokeClock : null;
  const strikes = clock !== null && clock !== strokeClock;
  /** @type {import('./ui/keys.js').StripKey[]} */
  let marked = [...(view?.held ?? []).map((key) => ({ ...key, held: true })), ...(view?.keys ?? [])];
  if (clock && session && view) {
    const moment = (/** @type {number} */ quarter) => clock.t0 + (quarter - clock.startQuarter) * clock.msPerQuarter;
    // Keys struck before the playing began were not struck: the app's playing begins where it was asked to, a run where the session was put.
    const spans = session.spans(view.step, clock.startQuarter + (performance.now() - clock.t0) / clock.msPerQuarter, listening ? listening.began : session.from());
    marked = spans.map((span) => {
      // A key still down when it is to be struck again: its new finger waits until the old one has left.
      const down = span.held ? undefined : spans.find((other) => other.held && other.pitch === span.pitch);
      const key = { pitch: span.pitch, finger: span.finger, ...(span.suggested ? { suggested: true } : {}), held: span.held, after: down ? moment(down.until) : undefined };
      return span.held || strikes ? { ...key, on: moment(span.from), off: moment(span.until) } : key;
    });
  }
  // The row of fingers is there with the fingers: all of them with their hands, or the printed ones where the piece has any.
  const row = worked !== null && (fingers === 'suggested' || (fingers === 'printed' && worked.firm));
  const hands = settings.get('hands');
  /** @type {(readonly number[])[]} */
  const rows = [];
  // In free mode the music has no place, except while the app plays: no hand lies anywhere.
  if (worked && view && view.step >= 0 && fingers === 'suggested' && (listening || settings.get('mode') !== 'free')) {
    for (const hand of /** @type {const} */ (['L', 'R'])) {
      const lies = hands === 'both' || hands === hand ? worked.rows[hand][view.step] : null;
      if (lies) rows.push(lies);
    }
  }
  keyboard.show(numbered(marked), {
    names: aids === 'tutor',
    strikes,
    fingers: row,
    rows,
    next: view?.keys ?? [],
    wrong: settings.get('mistakes') === 'live' ? astray : [],
  });
}

/**
 * A session for the piece on the page, or none (no piece, or a mode that is not built).
 * @param {number | null} [bar]   where its run begins, counted from 0 along the file; the top of the piece without it
 */
function newSession(bar = null) {
  keepRun();
  quietRun();
  session =
    piece
      ? createSession({
          app: VERSION,
          piece: { id: piece.id, title: piece.reading.score.meta.title || piece.title },
          score: piece.reading.score,
          ...(worked ? { fingers: worked.fingering } : {}),
          bars: piece.reading.bars,
          hands: settings.get('hands'),
          caps: capsNow(),
          input: inputText(true),
          mode: settings.get('mode'),
          ...(loop ? { range: loop } : {}),
        })
      : null;
  runPiece = piece ? { measures: piece.reading.score.steps.map((step) => step.measure), bpm: piece.reading.score.meta.tempoBpm } : null;
  if (session && bar !== null) session.startAt(bar);
  paintRun();
}

/** A new run from the beginning of the piece, on its first page. */
function fromTheTop() {
  if (!session) return;
  keepRun();
  quietRun();
  session.fromTheTop();
  turnedByHand = false;
  notation.showBar(loop?.first ?? 0);
  paintRun();
}

/** Whether something moves by itself: the app plays the piece, or a run in time is on. */
const playingOn = () => listening !== null || (session?.running() ?? false);

/**
 * The playing turns the page: the bar the music is at is shown. Not while the reader looks at
 * another page; the playing arriving at that page ends the looking away.
 * @param {number} bar
 */
function followTo(bar) {
  if (lookingAway) {
    if (notation.pageOf(bar) !== notation.page()) return;
    lookingAway = false;
  }
  notation.showBar(bar);
}

/**
 * The playing stopped (`quietRun` has ended the looking away): the page it stopped on is shown
 * again, if another was looked at.
 * @param {boolean} away   whether another page was looked at when it stopped
 * @param {number | null} bar
 */
function lookBack(away, bar) {
  if (away && bar !== null) notation.showBar(bar);
}

pageArrived = (info) => {
  if (!turnedByHand) return;
  turnedByHand = false;
  if (!session || info.firstBarIndex === null) return;
  keepRun();
  quietRun();
  session.startAt(info.firstBarIndex);
  paintRun();
};

/**
 * What an event, or in time the clock, changed is put on the page.
 * @param {Change} change
 * @returns {boolean} whether the music moved
 */
function show(change) {
  if (!session) return false;
  // A passage that is looped is played again when it was played through.
  if (change.finished && loop && session.view().steps > 0 && settings.get('mode') !== 'free') {
    passEnded();
    return true;
  }
  if (change.finished) {
    quietRun();
    endedOn = notation.page();
    // Played through: noted now, and not only when the music is put somewhere else (the app may be closed first).
    noteRun(session.recording());
  }
  if (!change.moved) {
    // A wrong key moves nothing, and is drawn beside the note that is waited for; in time a
    // note struck recedes and a step settled gets its mark while the music stays where it is.
    if (change.wronged || change.timed || change.added.length > 0 || change.finished) paintRun(change);
    return false;
  }
  const view = session.view();
  // In wait mode the player's stroke begins a clock at the tempo set: the keyboard strip shows by it how the next note is to be played.
  const done = change.decisions.findLast((decision) => decision.type === 'step');
  if (done && piece && settings.get('mode') !== 'time') strokeClock = { t0: performance.now(), startQuarter: session.quarterOf(done.step), msPerQuarter: playerMsPerQuarter(), step: view.step };
  // The playing turns the page: the bar the music is at is shown.
  if (view.bar !== null) followTo(view.bar);
  paintRun(change);
  return true;
}

/** How long a quarter note takes where the player leads (wait mode): at the tempo set. */
function playerMsPerQuarter() {
  return 60_000 / tempoBpm(piece?.reading.score.meta.tempoBpm ?? 100, settings.get('tempoPercent'));
}

/**
 * A pass of the looped passage ended: it is counted, and the passage begins again. In wait
 * mode the music waits at its first notes at once; in time the next pass is counted in from
 * the barline the passage ended at, the metronome going on.
 */
function passEnded() {
  if (!session || !loop) return;
  const clean = cleanPass(session.view());
  passes = { played: passes.played + 1, clean: clean ? passes.clean + 1 : 0 };
  if (settings.get('mode') === 'time' && passEnds !== null) {
    // The tempo ramp: after enough clean passes the next one is faster, from its count-in on.
    const ramp = settings.get('ramp');
    const next = rampAfter({ percent: settings.get('tempoPercent'), clean: ramped.clean }, clean, { step: ramp === 'off' ? 0 : Number(ramp), after: Number(settings.get('rampAfter')) });
    if (next.raised && piece) {
      settings.set('tempoPercent', next.percent);
      paintTempo();
    }
    ramped = { clean: next.clean, raisedTo: next.raised && piece ? tempoBpm(piece.reading.score.meta.tempoBpm, next.percent) : null };
    return beginRun(passEnds);
  }
  keepRun();
  session.fromTheTop();
  followTo(loop.first);
  paintRun();
}

/**
 * In wait mode, with one hand practised and the other played by the app: when a step is
 * played, the app plays what the other hand has from there up to the next step waited for
 * (src/engine/accompany.js, `following`): the notes that stand with the step at once, those
 * between at the tempo. A step played sooner than that drops what was still to come.
 *
 * Untested on device: the app has not played a key of the piano.
 * @param {Change} change
 */
function followWith(change) {
  if (!session || !piece || settings.get('mode') === 'time' || settings.get('accompany') !== 'on' || settings.get('hands') === 'both') return;
  const out = voice();
  if (out.device() === null) return;
  const msPerQuarter = playerMsPerQuarter();
  for (const decision of change.decisions) {
    if (decision.type !== 'step' || !('next' in decision)) continue;
    const from = performance.now();
    out.follow(following(session.score, { hands: settings.get('hands'), step: decision.step, next: decision.next }).map((note) => ({ ...note, t: from + note.quarter * msPerQuarter })));
  }
}

/**
 * The keys struck that the music did not ask for, for the keyboard strip: each is there while
 * it is down and for a moment after it is let go (`wrongKeys` in src/ui/keys.js). Kept here
 * and not in the session: a key is let go whatever the music does meanwhile.
 * @type {readonly import('./ui/keys.js').WrongKey[]}
 */
let astray = [];

/**
 * A key struck or let go, for the strip's wrong keys; the strip is drawn again where they changed.
 * @param {Parameters<typeof wrongKeys>[1]} event
 */
function strayed(event) {
  const before = astray;
  astray = wrongKeys(before, event, performance.now());
  if (astray !== before) paintStrip();
}

/** @param {InputEvent} event */
function follow(event) {
  // A key let go is let go, whatever is on the screen and whoever plays.
  if (event.type === 'off') strayed({ type: 'off', pitch: event.pitch });
  // A key struck while another view is up is not played to the score; what is let go is still let go.
  if (!session || (event.type === 'on' && el('practice').hidden)) return;
  // While the app plays the piece nothing is asked of the player: what comes in (through the microphone, the app's own sound) is let pass.
  if (listening) return;
  if (event.type === 'on' && settings.get('mode') === 'wait') beginOnPageLooked();
  const change = session.feed(event);
  if (change.began && settings.get('mode') === 'free') freeBegan = event.t;
  const moved = show(change);
  // After the page has what the event changed (the strip with it, where the music moved): the strip's wrong keys, drawn again only where they changed.
  if (event.type === 'on') strayed({ type: 'on', pitch: event.pitch, wrong: change.decisions.some((decision) => decision.type === 'wrong' && decision.pitch === event.pitch), held: input.caps.noteOff });
  followWith(change);
  if (!moved) return;
  // What the mark took, from the key (the event's own time) to the frame that shows it.
  requestAnimationFrame(() =>
    setTimeout(() => {
      delays.push(performance.now() - event.t);
      if (delays.length > DELAYS_KEPT) delays.shift();
    }, 0),
  );
}

input.onEvent(follow);
button('from-the-top').addEventListener('click', fromTheTop);

// ── Practice: in time ────────────────────────────────────────────────────────
// In time the music does not wait. A run is begun by hand (*Begin* at the foot, Space, or a
// tap on the page): one bar is counted in, the metronome clicks the beats, the place moves by
// the clock, and every step gets its timing mark when it is settled (src/engine/time.js).
// *Stop*, Space, a page turned by hand, another tempo, mode or hand ends the run where it is.
//
// Untested on device: no instrument has been played to it and no click has been heard.

const clicker = createClicker();
/** The instrument, played by the app: the other hand, in time and in wait mode (src/engine/accompany.js), and the piece when it is listened to. */
const midiOut = createMidiOut();
/**
 * The app's own piano sound (src/output/piano.js), for where there is no instrument on the
 * cable: it is played like one, through a scheduler of its own.
 */
const piano = createPiano({ files: SAMPLE_FILES });
const pianoOut = createMidiOut({ requestAccess: piano.supported ? piano.access : null });
void pianoOut.start();

/**
 * What the app plays on (*Settings › Instrument › Plays through*): the instrument on the
 * cable where there is one, else its own piano; or the one that was chosen. Without anything
 * to play on it is the cable's output, which then plays nothing.
 */
function voice() {
  const plays = settings.get('plays');
  if (plays !== 'device' && midiOut.device() !== null) return midiOut;
  if (plays !== 'midi' && pianoOut.device() !== null) return pianoOut;
  return midiOut;
}

/** What *Plays through* underlines: what was chosen, or what the app took. */
function playsInUse() {
  const plays = settings.get('plays');
  if (plays !== 'auto') return plays;
  return voice() === pianoOut ? 'device' : 'midi';
}

/** The instrument on the cable is looked for (the browser may ask for leave), unless the app's own sound was chosen. */
async function readyVoice() {
  if (midiOut.supported && settings.get('plays') !== 'device') await midiOut.start(input.id === 'midi' ? (input.status().device ?? null) : null);
  await pianoOut.start();
  return voice();
}

/** Every key the piece has: the recordings the app's own piano needs for it. */
const pitchesOf = (/** @type {import('./score/model.js').Score} */ score) => new Set(score.steps.flatMap((step) => step.notes.map((note) => note.pitch)));

/** The recordings for the piece on the page are fetched, where the app's own piano is what will sound. */
function prepareSound() {
  if (!piece || !piano.supported || settings.get('plays') === 'midi') return;
  if (settings.get('plays') === 'auto' && midiOut.supported && voice() !== pianoOut) return;
  void piano.prepare(pitchesOf(piece.reading.score));
}

/** The word on a button of the transport, beside its sign. @param {string} id */
const wordOf = (id) => /** @type {HTMLElement} */ (button(id).querySelector('span'));

/**
 * The app plays the piece (*Listen*): what it plays on, the steps the mark goes through with
 * their moments, and where the music stood when it began.
 */
/** @type {{ out: ReturnType<typeof createMidiOut>, steps: { step: number, t: number }[], next: number, end: number, began: number, clock: MusicClock, frame: number } | null} */
let listening = null;
/** Counts the runs begun: a review that was asked of the sound and is answered when another run is on is dropped. */
let runsBegun = 0;
/** Free mode by the cable: when the run's first key was struck; null before. */
/** @type {number | null} */
let freeBegan = null;
/** Free mode: a review asked of the sound that is not there yet. */
let reviewing = false;
/** Free mode: what the foot says where a review found nothing; gone with the next run. */
let reviewNote = '';
/** Counts the times *Listen* was asked for: one that was asked for and overtaken while its sound was fetched does not begin. */
let listenAsked = 0;
/** The clicks of the count-in of the run that is on, by their moments. */
/** @type {number[]} */
let countIn = [];
/** How many of them have come. */
let counted = 0;
/** @type {number | null} the frame the run's clock is told in */
let runFrame = null;
/** How long before its first click a run is begun: the audio system needs a moment's notice, ms. */
const RUN_LEAD_MS = 200;
/** In time, with a passage looped: the moment the pass that is on ends at its barline, where the next is counted in. */
/** @type {number | null} */
let passEnds = null;

/**
 * A clock for the music: the moment `t0` at which the music stands at `startQuarter`, and how long a quarter note takes.
 * @typedef {{ t0: number, startQuarter: number, msPerQuarter: number }} MusicClock
 */

/** In time: the clock of the run that is on. */
/** @type {MusicClock | null} */
let timeClock = null;

/**
 * In wait mode: the clock the player's last stroke began, at the tempo set, and the step the music has waited at since.
 * The keyboard strip shows by it how the next note is to be played; the music itself waits on.
 */
/** @type {(MusicClock & { step: number }) | null} */
let strokeClock = null;

/** The run's sound and its clock are stopped; the session is left as it is. A passage's passes are counted anew from here. */
function quietRun() {
  clicker.stop();
  midiOut.stop();
  pianoOut.stop();
  listenAsked += 1;
  if (listening) cancelAnimationFrame(listening.frame);
  listening = null;
  if (runFrame !== null) cancelAnimationFrame(runFrame);
  runFrame = null;
  countIn = [];
  counted = 0;
  passEnds = null;
  timeClock = null;
  strokeClock = null;
  // The strip's wrong keys belong to the run that was on: a new one begins without them, also where a key was never told as let go.
  astray = [];
  passes = { played: 0, clean: 0 };
  ramped = { clean: 0, raisedTo: null };
  lookingAway = false;
  endedOn = null;
  // Free mode: what was played so far is no part of the run that begins now.
  runsBegun += 1;
  freeBegan = null;
  reviewNote = '';
  pagesLooked = pageShown ? [{ t: performance.now(), bar: pageShown.firstBarIndex }] : [];
  sound?.run();
}

/**
 * A run played through, and another page looked at since: the next run begins at the top of
 * the page shown. On the page the run ended on nothing is begun here.
 * @returns {boolean} whether a run was put at the page shown
 */
function beginOnPageLooked() {
  const top = pageShown?.firstBarIndex ?? null;
  if (!session || !session.view().finished || endedOn === null || top === null || notation.page() === endedOn) return false;
  keepRun();
  quietRun();
  session.startAt(top);
  paintRun();
  return true;
}

/** Every frame while a run is on: the session is told the time, and the count-in is counted. */
function runTick() {
  runFrame = null;
  if (!session?.running()) return;
  const now = performance.now();
  const before = counted;
  while (counted < countIn.length && /** @type {number} */ (countIn[counted]) <= now) counted += 1;
  // When the last beat of the count-in has had its time, the line is taken away.
  const over = countIn.length > 0 && counted === countIn.length && now >= /** @type {number} */ (countIn.at(-1)) + countInBeatMs;
  if (over) {
    countIn = [];
    counted = 0;
  }
  const change = session.tick(now);
  const moved = show(change);
  if (!moved && (counted !== before || over) && !change.wronged && !change.timed && change.added.length === 0) paintRun(change);
  // (A pass of a loop that ended in this frame has asked for the next frame already.)
  if (session.running() && runFrame === null) runFrame = requestAnimationFrame(runTick);
}
/** How long the last beat of the count-in stands in the foot, ms. */
let countInBeatMs = 0;

/**
 * A run in time begins where the session stands: from the top after a run that was played through.
 * @param {number | null} [again]   the next pass of a looped passage: the moment its bar is
 *   counted in from, which is where the pass before ended. The metronome and the frames go on.
 */
function beginRun(again = null) {
  if (!session || !piece || settings.get('mode') !== 'time' || el('practice').hidden) return;
  if (again !== null) {
    keepRun();
    session.fromTheTop();
    if (loop) followTo(loop.first);
  } else if (session.view().finished && !beginOnPageLooked()) fromTheTop();
  if (session.view().step === -1) return again === null ? undefined : quietRun();
  if (again === null) quietRun();
  const msPerQuarter = 60_000 / tempoBpm(piece.reading.score.meta.tempoBpm, settings.get('tempoPercent'));
  const t0 = again ?? performance.now() + RUN_LEAD_MS;
  const plan = session.begin({ t0, msPerQuarter });
  if (!plan) return;
  const moment = (/** @type {number} */ quarter) => t0 + (quarter - plan.startQuarter) * msPerQuarter;
  timeClock = { t0, startQuarter: plan.startQuarter, msPerQuarter };
  countIn = plan.clicks.filter((click) => click.countIn).map((click) => moment(click.quarter));
  countInBeatMs = countIn.length > 1 ? /** @type {number} */ (countIn[1]) - /** @type {number} */ (countIn[0]) : msPerQuarter;
  counted = 0;
  passEnds = loop ? moment(plan.endQuarter) : null;
  if (settings.get('metronome') === 'on') {
    const clicks = plan.clicks.map((click) => ({ t: moment(click.quarter), accent: click.accent }));
    // A looped passage: the barline it ends at is the first click of the next pass's count-in,
    // whatever tempo that pass will have. It is given with this pass, so that it is never late.
    if (passEnds !== null) clicks.push({ t: passEnds, accent: true });
    if (again === null) clicker.start(clicks);
    else clicker.add(clicks.slice(1));
  }
  // The other hand, played on the instrument. Its keys come where the player's own come: the
  // device's delay on the cable is how long after the app's moments those fall.
  // The app's own piano goes out by the loudspeaker the click goes out by, and needs no such shift.
  const out = voice();
  if (settings.get('accompany') === 'on' && settings.get('hands') !== 'both' && out.device() !== null) {
    if (out === pianoOut) piano.wake();
    const after = out === pianoOut || input.id === 'sound' ? 0 : settings.get('delayMidi');
    const notes = accompaniment(session.score, { hands: settings.get('hands'), from: session.from() }).map((note) => ({ ...note, t: moment(note.quarter) + after }));
    if (again === null) out.play(notes);
    else out.add(notes);
  }
  if (again === null) turnedByHand = false;
  paintRun();
  runFrame ??= requestAnimationFrame(runTick);
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoRun: { t0, msPerQuarter, startQuarter: plan.startQuarter, clicks: () => clicker.sounded(), played: () => out.sent(), endQuarter: plan.endQuarter, passEnds } });
}

/** The run is ended where it is: the music stands at its bar again, to be begun from there. */
function stopRun() {
  if (!session?.running()) return;
  const bar = session.view().bar;
  const away = lookingAway;
  keepRun();
  quietRun();
  if (bar === null) session.fromTheTop();
  else session.startAt(bar);
  lookBack(away, session.view().bar);
  paintRun();
}

const toggleRun = () => (session?.running() ? stopRun() : beginRun());
button('begin').addEventListener('click', toggleRun);

// ── Practice: free ───────────────────────────────────────────────────────────
// Nothing is begun and nothing follows: the keys of the run are kept as they come (by the
// cable in the session, through the microphone as the strikes of the sound, in the listening
// worker). *Review* lines all of it up with the music (src/engine/lineup.js) and puts what it
// came to on the pages; *Clear* takes that away, and the next run begins.
//
// Untested on device.

/** The keys the sound is asked about at a review: the piece's compass and an octave to either side. @returns {[number, number]} */
function compassAsked() {
  let low = Infinity;
  let high = -Infinity;
  for (const step of piece?.reading.score.steps ?? []) {
    for (const note of step.notes) {
      low = Math.min(low, note.pitch);
      high = Math.max(high, note.pitch);
    }
  }
  return low > high ? [21, 108] : [low - 12, high + 12];
}

/** Free mode: the run is reviewed, and what it came to is on the pages. */
async function reviewRun() {
  if (!session || !piece || settings.get('mode') !== 'free' || reviewing || listening || session.view().finished) return;
  /** @type {import('./input/source.js').NoteEvent[] | undefined} */
  let heard;
  if (input.id === 'sound' && sound) {
    // The strikes of the run are asked of the listening; another run begun meanwhile is not this one.
    const run = runsBegun;
    reviewing = true;
    paintRun();
    heard = await sound.review(...compassAsked());
    reviewing = false;
    if (run !== runsBegun || !session || settings.get('mode') !== 'free') return paintRun();
  }
  // The page that was open when the first key was struck says about where the run began.
  const firstAt = heard ? heard[0]?.t : freeBegan;
  const page = firstAt === undefined || firstAt === null ? undefined : (pagesLooked.findLast((looked) => looked.t <= firstAt) ?? pagesLooked[0]);
  if (page && page.bar !== null) session.beganAt(page.bar);
  const change = session.review(heard);
  if (!change.finished) {
    reviewNote = NOTHING_TO_REVIEW;
    return paintRun();
  }
  noteRun(session.recording());
  paintRun(change);
}

/** Free mode: the review is taken off the pages, and a new run begins; the page shown stays. */
function clearReview() {
  if (!session || settings.get('mode') !== 'free') return;
  keepRun();
  quietRun();
  session.fromTheTop();
  paintRun();
}

const toggleReview = () => (session?.view().finished ? clearReview() : void reviewRun());
button('review').addEventListener('click', toggleReview);

// ── Listening: the app plays the piece ───────────────────────────────────────
// *Listen* plays from where the music waits to the end of the piece, or of the passage that
// is looped, at the tempo, and the mark goes along. It plays what is practised: both hands, or
// the one hand chosen; the other hand too where the app plays it while practising. *Stop*
// (or a tap on the page) leaves the music where the playing was, so *Listen* goes on from
// there; played to the end, the music stands where it stood before.
//
// It is played on the instrument on the cable, or by the app's own piano sound
// (src/output/piano.js) where there is none: on the iPad that is the only way.
//
// Untested on device: nothing of it has been heard.

/** How long before its first note the listening is begun, ms. */
const LISTEN_LEAD_MS = 150;

/** Every frame while the app plays: the mark is put at the step that sounds, and the page turned to it. */
function listenTick() {
  if (!listening || !session) return;
  const now = performance.now();
  let at = -1;
  while (listening.next < listening.steps.length && /** @type {{ t: number }} */ (listening.steps[listening.next]).t <= now) {
    at = /** @type {{ step: number }} */ (listening.steps[listening.next]).step;
    listening.next += 1;
  }
  if (at !== -1 && at !== session.view().step) {
    session.startAtStep(at);
    const bar = session.view().bar;
    if (bar !== null) followTo(bar);
    paintRun();
  }
  if (now >= listening.end) return endListen(true);
  listening.frame = requestAnimationFrame(listenTick);
}

/**
 * The app stops playing.
 * @param {boolean} through   it played to the end: the music stands where it stood before; otherwise where the playing was
 */
function endListen(through) {
  if (!listening) return;
  const { began } = listening;
  const away = lookingAway;
  quietRun();
  if (through && session) {
    session.startAtStep(began);
    const bar = session.view().bar;
    if (bar !== null) notation.showBar(bar);
  } else {
    // Stopped on the way: the page the playing was on, if another was looked at.
    lookBack(away, session?.view().bar ?? null);
  }
  paintRun();
}

/** The app plays from where the music waits; from the top after a piece that was played through. */
async function beginListen() {
  if (!session || !piece || el('practice').hidden) return;
  if (session.running()) stopRun();
  if (settings.get('mode') === 'free') {
    // The page has no place in free mode: the app plays from the top of the page shown, and the run that was on is over.
    keepRun();
    session.startAt(pageShown?.firstBarIndex ?? 0);
  }
  if (session.view().step === -1) fromTheTop();
  keepRun();
  quietRun();
  // From the touch that asked for it: sound may begin.
  piano.wake();
  const asked = listenAsked;
  const out = await readyVoice();
  const from = session?.view().step ?? -1;
  if (asked !== listenAsked || !session || !piece || from === -1 || out.device() === null) return;
  const plan = listenPlan(session.score, { hands: settings.get('hands'), other: settings.get('accompany') === 'on', from });
  if (!plan) return;
  if (out === pianoOut) await piano.prepare(plan.notes.map((note) => note.pitch));
  if (asked !== listenAsked || !session) return;
  const msPerQuarter = 60_000 / tempoBpm(piece.reading.score.meta.tempoBpm, settings.get('tempoPercent'));
  const t0 = performance.now() + LISTEN_LEAD_MS;
  const moment = (/** @type {number} */ quarter) => t0 + (quarter - plan.startQuarter) * msPerQuarter;
  out.play(plan.notes.map((note) => ({ ...note, t: moment(note.quarter) })));
  turnedByHand = false;
  listening = { out, steps: plan.steps.map((step) => ({ step: step.step, t: moment(step.quarter) })), next: 0, end: moment(plan.endQuarter), began: from, clock: { t0, startQuarter: plan.startQuarter, msPerQuarter }, frame: requestAnimationFrame(listenTick) };
  paintRun();
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoListen: { t0, msPerQuarter, startQuarter: plan.startQuarter, endQuarter: plan.endQuarter, notes: plan.notes.length, on: out.device(), sounded: () => piano.sounded() } });
}

const toggleListen = () => (listening ? endListen(false) : void beginListen());
button('listen').addEventListener('click', toggleListen);
document.addEventListener('keydown', (event) => {
  if (event.key !== ' ' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (el('practice').hidden) return;
  // The space bar starts and stops, wherever the page has the focus: a control touched last
  // does not take it (Enter still presses a button). A field to write in keeps it.
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  event.preventDefault();
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
  // While the app plays the piece, in any mode, it stops the playing. In time it is the
  // run's key. In free mode it asks for the review, and takes it away again. In wait mode,
  // where no run is begun by hand, it has the app play again from where the music waits.
  if (listening) endListen(false);
  else if (settings.get('mode') === 'time') toggleRun();
  else if (settings.get('mode') === 'free') toggleReview();
  else void beginListen();
});
// A run that nobody watches is ended.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopRun();
  endListen(false);
  endCalibration(false);
  endTuning(false);
  // The app put away in the middle of a run in wait mode: what was played so far is noted, since a tablet may not bring the page back.
  noteRun(session?.recording() ?? null);
});

// ── Practice: the device's delay ─────────────────────────────────────────────
// What lies between a beat and the app knowing of a key (the click's way to the ear, the
// key's way into the page, the player's own habit) is one number for each input, kept in the
// settings and taken off the time of every key in time (the input's `latencyMs`). It is set
// by hand, or by playing one key to the metronome's clicks (src/engine/calibrate.js).
//
// Untested on device: no click has been heard, so no delay has been measured by a person.

/** The setting that holds the delay of the input in use. */
function delayKey() {
  return input.id === 'sound' ? 'delaySound' : 'delayMidi';
}
/** @returns {'midi' | 'sound'} */
function delayKind() {
  return input.id === 'sound' ? 'sound' : 'midi';
}

/** What the input in use can do, with the device's delay as its latency. */
function capsNow() {
  const caps = { ...input.caps, latencyMs: input.caps.latencyMs + settings.get(delayKey()) };
  // In free mode the sound of a run is asked which keys its strikes were: a wrong key is told, as a judgement.
  return settings.get('mode') === 'free' && input.id === 'sound' ? { ...caps, wrongNotes: /** @type {const} */ ('heuristic') } : caps;
}

/**
 * The measuring run that is on: the moments of its clicks and the keys that came.
 * @type {{ countIn: number[], beats: number[], keys: number[], frame: number | null } | null}
 */
let calibration = null;
/** @type {import('./engine/calibrate.js').DelayMeasure | null} what the last measuring run found, until the delay is touched again */
let measured = null;

function paintLatency() {
  const ms = settings.get(delayKey());
  el('latency-value').textContent = delayValueText(ms);
  button('latency-less').disabled = calibration !== null || ms <= DELAY_MS.min;
  button('latency-more').disabled = calibration !== null || ms >= DELAY_MS.max;
  button('latency-play').hidden = !clicker.supported;
  button('latency-play').textContent = calibration ? 'Stop' : 'Set by playing';
  if (calibration) {
    const now = performance.now();
    const passed = (/** @type {number[]} */ moments) => moments.filter((t) => t <= now).length;
    el('latency-note').textContent = calibratingText({ counted: passed(calibration.countIn), beat: passed(calibration.beats), beats: calibration.beats.length }, delayKind());
  } else {
    el('latency-note').textContent = measured ? calibratedText(measured) : delayNoteText(ms, delayKind());
  }
}

/** The delay is set; in time the run begins anew in its bar, since its keys are now timed otherwise. @param {number} ms */
function setDelay(ms) {
  const next = clampDelay(ms);
  if (next !== settings.get(delayKey())) {
    settings.set(delayKey(), next);
    if (settings.get('mode') === 'time') newSession(session?.view().bar ?? null);
  }
  paintLatency();
}

/** Every frame of a measuring run: the line says how far it is; after the last beat it is measured. */
function calibrationTick() {
  if (!calibration) return;
  calibration.frame = null;
  if (el('technical').hidden) return endCalibration(false);
  const every = 60_000 / CALIBRATION.bpm;
  if (performance.now() >= /** @type {number} */ (calibration.beats.at(-1)) + every / 2) return endCalibration(true);
  paintLatency();
  calibration.frame = requestAnimationFrame(calibrationTick);
}

/** A measuring run begins: a bar counted in, then the beats to play on. From a touch, which the sound needs. */
function beginCalibration() {
  if (calibration || !clicker.supported) return;
  stopRun();
  quietRun();
  measured = null;
  const clicks = calibrationClicks(performance.now() + RUN_LEAD_MS + 400);
  clicker.start(clicks.map(({ t, accent }) => ({ t, accent })));
  const moments = (/** @type {boolean} */ counting) => clicks.filter((click) => click.countIn === counting).map((click) => click.t);
  calibration = { countIn: moments(true), beats: moments(false), keys: [], frame: null };
  // An input that listens is told the one key to listen for.
  if (input.id === 'sound') input.expect([CALIBRATION.pitch]);
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoCalibration: { beats: calibration.beats } });
  calibrationTick();
}

/**
 * The measuring run ends: broken off, or with its beats played, and then a measure that holds is set.
 * @param {boolean} through   the beats have had their time
 */
function endCalibration(through) {
  if (!calibration) return;
  const { beats, keys, frame } = calibration;
  if (frame !== null) cancelAnimationFrame(frame);
  calibration = null;
  clicker.stop();
  if (through) {
    measured = measureDelay(beats, keys);
    if (measured.verdict === 'ok' && measured.delayMs !== null) setDelay(measured.delayMs);
  }
  // The input is asked for the music's keys again.
  paintRun();
  paintLatency();
}

input.onEvent((event) => {
  if (!calibration || event.type !== 'on') return;
  // The key's own time, as the input gave it: the delay that may be set already is not in it.
  calibration.keys.push(event.t);
  if (input.id === 'sound') input.expect([CALIBRATION.pitch]);
});
button('latency-play').addEventListener('click', () => (calibration ? endCalibration(false) : beginCalibration()));
// By hand, a step at a time: from a measured number to the next round one.
for (const [id, up] of /** @type {const} */ ([['latency-less', false], ['latency-more', true]])) {
  button(id).addEventListener('click', () => {
    measured = null;
    const steps = settings.get(delayKey()) / DELAY_MS.step;
    setDelay((up ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * DELAY_MS.step);
  });
}
paintLatency();

// ── Practice: the piano's tuning ─────────────────────────────────────────────
// Through the microphone the app looks for a key's partials where the piano has them. Where
// that is, it hears from seven keys, one C in every octave, each played once (Settings ›
// Technical › Calibration; src/input/tuning.js). The keys as they were measured are kept in
// the settings; the curve over all the keys is drawn from them and given to the listening.
// A key that the music waits for, that sounds and is not taken, is measured too: when such
// keys agree that the piano is not where the app listens, the foot of the page says so.
// And a key that is taken is measured in the moments after: when such keys agree that the
// piano has moved from its measured curve, the row says so and the listening follows, by
// MOVED.mostCents at most, at a moment when nothing sounds.
//
// The same seven keys teach the listening the piano's own notes (src/input/note-listening.js):
// a run begins the notes anew, and each key heard is learned from its strike; while pieces are
// played, a key no run learned is learned from the keys taken. What was learned is kept on the
// device (storage/notes-store.js), not in the settings: it belongs to this piano and this device.
//
// Untested on device; no acoustic piano has been heard.

/** What the device has learned of the piano's notes, given to the listening; saved a moment after it changes. */
const notesStore = createNotesStore(browserStorage(), shapeOf().bins);
const NOTES_SAVED_AFTER_MS = 2000;
/** @type {ReturnType<typeof setTimeout> | null} */
let notesSaving = null;
/** @type {import('./input/notes.js').Learned | null} learned and not yet saved */
let notesNew = null;
/** Keys whose notes are learned. */
const keysLearned = () => {
  const learned = notesNew ?? notesStore.get();
  return learned ? learnedKeys(learned) : 0;
};
/** @param {import('./input/notes.js').Learned | null} learned */
const saveNotes = (learned) => {
  if (notesSaving !== null) clearTimeout(notesSaving);
  notesSaving = null;
  notesNew = null;
  notesStore.set(learned);
};
sound?.useNotes(notesStore.get());
sound?.onNotes((learned) => {
  notesNew = learned;
  notesSaving ??= setTimeout(() => saveNotes(notesNew), NOTES_SAVED_AFTER_MS);
  if (!el('technical').hidden && !tuningRun) paintTuning();
});

/** The curve the app listens by: that of the tuning kept, unless concert pitch was chosen over it; null: concert pitch. */
let tuned = settings.get('tuning')?.off ? null : tuningOf(settings.get('tuning'));
/** What the listening is moved by from that curve, cents: where the piano was heard to lie since its keys were measured. */
let moved = tuned ? (settings.get('tuning')?.moved ?? 0) : 0;
/** @type {number[]} how far each key taken sounded from the curve, cents, the newest last */
let takenOffs = [];
/** @type {number | null} where they say the piano lies from the curve; null: too few keys taken since the app was opened */
let movedHeard = null;
/** What the app listens by: the curve, moved as a whole; null: concert pitch. */
const listenedBy = () => (tuned ? movedTuning(tuned.tuning, moved) : null);
sound?.tune(listenedBy());

/** A level this far over the room's is something played, dB; for this many tenths of a second with no key read, it was not clear. */
const TUNING_LOUD = Object.freeze({ db: 15, tenths: 12 });
/** Keys that sounded and were not taken are forgotten once this many keys in a row were taken. */
const OFF_PITCH_FORGOTTEN_AFTER = 24;

/**
 * The run that is on: which of its keys is asked for, the keys read so far, whether the key asked for was heard unclearly, for how many
 * tenths of a second something has sounded (−1: not counted yet, the key before may still ring), and the notes learned before the
 * run, given back if it changes nothing.
 * @type {{ index: number, keys: import('./input/tuning.js').KeptTuning['keys'], again: boolean, loud: number, notesBefore: import('./input/notes.js').Learned | null } | null}
 */
let tuningRun = null;
/** What the last run found, until the row is touched again or the page is left. */
let tuningSaid = '';
/** @type {{ pitch: number, cents: number }[]} keys that were waited for, sounded and were not taken, the newest last */
let offKeys = [];
/** Keys taken since the last of them. */
let takenSince = 0;
/** Whether they say that the piano is not where the app listens. */
let offPitchNow = false;

function paintTuning() {
  el('settings-tuning-row').hidden = !sound || input.id !== 'sound';
  const kept = settings.get('tuning');
  const ownTuning = tuningOf(kept);
  el('tuning-value').textContent = tuningValueText(tuned ? pitchOfA(tuned.tuning) : null);
  // A piano measured: concert pitch or its own tuning, chosen by a touch. The measurement is kept either way.
  const choose = ownTuning !== null && tuningRun === null;
  el('tuning-value').hidden = choose;
  el('tuning-pitch').hidden = !choose;
  if (ownTuning) button('tuning-measured').textContent = tuningValueText(pitchOfA(ownTuning.tuning));
  for (const choice of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#tuning-pitch button'))) choice.setAttribute('aria-pressed', String((choice.dataset.value === 'piano') === (tuned !== null)));
  button('tuning-play').textContent = tuningRun ? 'Stop' : 'Set by playing';
  button('tuning-skip').hidden = !tuningRun;
  const picture = el('tuning-picture');
  picture.hidden = !tuningRun;
  if (tuningRun) {
    const pitch = /** @type {number} */ (RUN_KEYS[tuningRun.index]);
    if (picture.dataset.pitch !== String(pitch)) {
      picture.dataset.pitch = String(pitch);
      picture.replaceChildren(keyPicture(pitch));
    }
    el('tuning-note').textContent = input.status().state === 'ready' ? tuningAskText({ pitch, index: tuningRun.index, of: RUN_KEYS.length, again: tuningRun.again }) : TUNING_NO_MICROPHONE;
  } else {
    // What the keys taken say now, once they say that the piano is a step or more from the curve; else what is listened by.
    const since = movedHeard !== null && Math.abs(movedHeard) >= MOVED.stepCents ? movedHeard : moved;
    // What was measured is said whichever is listened by; how far the piano has moved since, only while it is listened by.
    el('tuning-note').textContent = tuningSaid ? `${tuningSaid} · ${soundLearnedText(keysLearned())}` : tuningNoteText(kept && ownTuning ? { cents: 1200 * Math.log2(pitchOfA(ownTuning.tuning) / 440), keys: ownTuning.used.length, at: kept.at, moved: tuned ? since : 0, most: MOVED.mostCents } : null, Date.now(), keysLearned());
  }
}

/** A curve is new, or gone: what was heard of the piano's moving from the one before says nothing of it. */
function forgetMoved() {
  moved = 0;
  takenOffs = [];
  movedHeard = null;
}

/** The keys that sounded and were not taken are forgotten: the app listens elsewhere now, or they are old. */
function forgetOffKeys() {
  offKeys = [];
  takenSince = 0;
  if (!offPitchNow) return;
  offPitchNow = false;
  paintTrouble();
}

/** A run begins: the first key is asked for. From a touch, which a microphone that is not yet listening needs. */
function beginTuning() {
  if (tuningRun || !sound || input.id !== 'sound') return;
  endCalibration(false);
  stopRun();
  quietRun();
  tuningSaid = '';
  // The notes are learned anew from the run's keys: the piano, or where the device stands, may have changed.
  tuningRun = { index: 0, keys: [], again: false, loud: -1, notesBefore: notesNew ?? notesStore.get() };
  sound.useNotes(null);
  sound.measure(/** @type {number} */ (RUN_KEYS[0]));
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoTuning: { asked: RUN_KEYS[0] } });
  paintTuning();
}

/** The next key of the run is asked for; after the last, the run ends. */
function nextTuningKey() {
  if (!tuningRun || !sound) return;
  tuningRun.index += 1;
  tuningRun.again = false;
  tuningRun.loud = -1;
  if (tuningRun.index >= RUN_KEYS.length) return endTuning(true);
  sound.measure(/** @type {number} */ (RUN_KEYS[tuningRun.index]));
  Object.assign(window, { pianoTuning: { asked: RUN_KEYS[tuningRun.index] } });
  paintTuning();
}

/**
 * The run ends: broken off, or with its keys asked for, and then a curve that enough keys agree on is kept and listened by.
 * @param {boolean} through   every key was asked for
 */
function endTuning(through) {
  if (!tuningRun) return;
  const run = tuningRun;
  tuningRun = null;
  const { keys } = run;
  sound?.measure(null);
  const fitted = through && keys.length > 0 ? fitTuning(keys) : null;
  const used = fitted?.used.length ?? 0;
  // Broken off, or too few keys read to change anything: the notes learned before the run are given back.
  if (!fitted || used < RUN_LEAST) {
    saveNotes(run.notesBefore);
    sound?.useNotes(run.notesBefore);
  }
  if (through) {
    if (fitted && used >= RUN_LEAST) {
      // What is kept is what the curve goes through: drawn again from it, the curve is the same.
      settings.set('tuning', { at: Date.now(), keys: keys.filter((key) => fitted.used.includes(key.pitch)) });
      tuned = tuningOf(settings.get('tuning'));
      forgetMoved();
      sound?.tune(listenedBy());
      forgetOffKeys();
      const hz = pitchOfA(fitted.tuning);
      tuningSaid = tuningDoneText({ used, of: RUN_KEYS.length, odd: fitted.odd, cents: 1200 * Math.log2(hz / 440), hz });
    } else {
      tuningSaid = tuningDoneText({ used, of: RUN_KEYS.length, odd: fitted?.odd ?? [], cents: null, hz: null });
    }
  }
  Object.assign(window, { pianoTuning: { asked: null } });
  paintTuning();
}

sound?.onKey((key) => {
  if (tuningRun) {
    if (!key.run || key.pitch !== RUN_KEYS[tuningRun.index]) return;
    tuningRun.keys.push({ pitch: key.pitch, cents: key.cents, stiffness: key.stiffness, partials: key.partials });
    nextTuningKey();
    return;
  }
  if (key.run) return;
  if (key.taken) {
    // A key that was taken, measured in the moments after: how far it sounds from the measured curve.
    if (!tuned) return;
    takenOffs = [...takenOffs.slice(1 - MOVED.last), key.cents - /** @type {number} */ (tuned.tuning.cents[key.pitch - 21])];
    const heard = movedBy(takenOffs);
    if (heard === movedHeard) return;
    movedHeard = heard;
    if (!el('technical').hidden) paintTuning();
    return;
  }
  // A key the music waits for sounded and was not taken: where it sounds is noted.
  offKeys = [...offKeys.slice(1 - 2 * OFF_PITCH.last), { pitch: key.pitch, cents: key.cents }];
  takenSince = 0;
  const off = offPitch(offKeys, listenedBy()) !== null;
  if (off === offPitchNow) return;
  offPitchNow = off;
  paintTrouble();
});
// Keys taken one after the other: whatever was not taken before them no longer says anything.
input.onEvent((event) => {
  if (event.type !== 'on' || input.id !== 'sound' || offKeys.length === 0) return;
  takenSince += 1;
  if (takenSince >= OFF_PITCH_FORGOTTEN_AFTER) forgetOffKeys();
});
// Something sounds for more than a second and the key asked for is not read: it was another key, or not clear.
// The piano has moved from its curve: the listening follows at a moment when nothing sounds, since it begins anew.
sound?.onLevel((level) => {
  if (!tuned || tuningRun || level.db >= level.room + TUNING_LOUD.db) return;
  const to = moveTo(moved, movedHeard);
  if (to === moved) return;
  moved = to;
  const kept = settings.get('tuning');
  if (kept) settings.set('tuning', moved === 0 ? { at: kept.at, keys: kept.keys } : { at: kept.at, keys: kept.keys, moved });
  sound?.tune(listenedBy());
  forgetOffKeys();
  if (!el('technical').hidden) paintTuning();
});
sound?.onLevel((level) => {
  if (!tuningRun || tuningRun.again) return;
  // The key before may still ring when the next is asked for: what counts begins after a quiet moment.
  if (level.db < level.room + TUNING_LOUD.db) tuningRun.loud = 0;
  else if (tuningRun.loud >= 0) tuningRun.loud += 1;
  if (tuningRun.loud < TUNING_LOUD.tenths) return;
  tuningRun.again = true;
  paintTuning();
});
button('tuning-play').addEventListener('click', () => (tuningRun ? endTuning(false) : beginTuning()));
button('tuning-skip').addEventListener('click', nextTuningKey);
// Concert pitch, or the piano's own tuning as measured: the keys measured are kept either way.
for (const choice of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#tuning-pitch button'))) {
  choice.addEventListener('click', () => {
    const kept = settings.get('tuning');
    if (tuningRun || !kept) return;
    /** @type {import('./input/tuning.js').KeptTuning} */
    const listened = { at: kept.at, keys: kept.keys, ...(kept.moved !== undefined ? { moved: kept.moved } : {}) };
    settings.set('tuning', choice.dataset.value === 'concert' ? { ...listened, off: true } : listened);
    tuned = choice.dataset.value === 'concert' ? null : tuningOf(listened);
    forgetMoved();
    moved = tuned ? (listened.moved ?? 0) : 0;
    sound?.tune(listenedBy());
    tuningSaid = '';
    forgetOffKeys();
    paintTuning();
  });
}
input.onStatus(() => {
  if (tuningRun) paintTuning();
});
paintTuning();

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Home' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || el('practice').hidden) return;
  event.preventDefault();
  fromTheTop();
});

// ── The page ─────────────────────────────────────────────────────────────────

const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

/** @returns {boolean} whether the music is laid out anew for it */
function draw() {
  const kind = layoutKind({ width: window.innerWidth, height: window.innerHeight, finePointer: finePointer.matches });
  root.dataset.layout = kind;
  if (systems.clientWidth === 0) return false; // the practice view is not on screen
  return notation.fit({ percent: settings.get('notationSize') });
}

/**
 * A page was turned by hand: while something plays, after a run played through, and in free
 * mode it is only looked at; otherwise the playing begins at its top.
 */
function turnedTo() {
  if (playingOn()) lookingAway = true;
  else if (settings.get('mode') === 'free') return;
  else if (session?.view().finished && !loop) endedOn ??= notation.page();
  else turnedByHand = true;
}

/** @param {number} by   a page turned by hand */
function turnPage(by) {
  const to = Math.min(Math.max(0, notation.page() + by), Math.max(0, (pageShown?.pages ?? 1) - 1));
  if (to !== notation.page()) turnedTo();
  notation.turnTo(to);
}

button('page-previous').addEventListener('click', () => turnPage(-1));
button('page-next').addEventListener('click', () => turnPage(1));

// Enter turns to the next page and Backspace back, as do Page Down and Page Up, which a
// page-turning pedal sends. (The arrows move the pencil, below.) Enter on a control reached by
// the Tab key presses that control; a control touched or clicked last does not take it.
// (`:focus-visible` cannot tell the two apart here: a key pressed makes the control that has
// the focus match it.)
const TURN_KEYS = new Map([['Enter', 1], ['PageDown', 1], ['Backspace', -1], ['PageUp', -1]]);
/** Whether the focus was last moved by the Tab key, and not by a touch or a click since. */
let tabbed = false;
document.addEventListener('keydown', (event) => event.key === 'Tab' && (tabbed = true), { capture: true });
document.addEventListener('pointerdown', () => (tabbed = false), { capture: true });
document.addEventListener('keydown', (event) => {
  const by = TURN_KEYS.get(event.key);
  if (by === undefined || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || el('practice').hidden) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  const focused = document.activeElement;
  const onControl = focused instanceof HTMLElement && focused !== document.body;
  if (event.key === 'Enter' && onControl && tabbed) return;
  event.preventDefault();
  if (onControl) focused.blur();
  turnPage(by);
});

// ── The size of the notation ─────────────────────────────────────────────────
// Chosen in Settings, by two fingers on the page, or by the keys and the wheel (up is larger);
// kept like every choice.

function paintSize() {
  const percent = settings.get('notationSize');
  el('size-value').textContent = sizeText(percent);
  button('size-smaller').disabled = percent <= SIZE_PERCENT.min;
  button('size-larger').disabled = percent >= SIZE_PERCENT.max;
}

/** @param {number} percent @returns {boolean} whether the music is laid out anew for it */
function setSize(percent) {
  const next = sizeStep(percent);
  if (next === settings.get('notationSize')) return false;
  settings.set('notationSize', next);
  paintSize();
  return draw();
}

button('size-smaller').addEventListener('click', () => setSize(settings.get('notationSize') - SIZE_PERCENT.step));
button('size-larger').addEventListener('click', () => setSize(settings.get('notationSize') + SIZE_PERCENT.step));
paintSize();

// The keys size the notation: Ctrl (or ⌘) with the arrow up or down, and the two keys every
// reader sizes with. (The arrows alone move the pencil, below.) Ctrl with + and − is left to
// the browser, which sizes the whole page by them.
const SIZE_KEYS = new Map([['+', 1], ['=', 1], ['-', -1]]);
const SIZE_ARROWS = new Map([['ArrowUp', 1], ['ArrowDown', -1]]);
document.addEventListener('keydown', (event) => {
  if (event.altKey || el('practice').hidden) return;
  const held = event.ctrlKey || event.metaKey;
  const by = held ? SIZE_ARROWS.get(event.key) : SIZE_KEYS.get(event.key);
  if (by === undefined) return;
  if (event.shiftKey && event.key !== '+') return; // Shift is part of "+" on many keyboards, and of nothing else here
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  event.preventDefault();
  if (systems.dataset.state === 'shown') setSize(settings.get('notationSize') + by * SIZE_PERCENT.step);
});

// ── The pencil in the hand ───────────────────────────────────────────────────
// The mark of where the music waits can be put anywhere on the page shown: taken along by a
// finger (or the mouse), it goes to the note nearest the finger, in the line the finger is
// in. In wait mode the music waits there. A run in time that was on is ended when the pencil
// is taken up and begun again, with its bar counted in, where it is put down; the app's own
// playing (*Listen*) goes on from there likewise. To reach another page, turn to it first.

/** Whether the fingers (or the mouse) did something since they came down that was not a tap. */
let gestured = false;
/** What was on when the pencil was taken up, to go on with when it is put down; null while it is not in the hand. */
/** @type {{ ran: boolean, heard: boolean } | null} */
let carried = null;
/** The notes the practised hands are asked for, each with the steps it is played at (a repeat plays a note twice), for the session they were read from. */
/** @type {{ of: object | null, notes: Map<string, number[]> }} */
let askedNotes = { of: null, notes: new Map() };

/** @returns {Map<string, number[]>} */
function notesAsked() {
  if (!session) return new Map();
  if (askedNotes.of !== session) {
    const hands = settings.get('hands');
    /** @type {Map<string, number[]>} */
    const notes = new Map();
    session.score.steps.forEach((step, index) => {
      for (const note of step.notes) {
        if (note.tiedFrom || (hands !== 'both' && note.hand !== hands)) continue;
        notes.set(note.renderRef, [...(notes.get(note.renderRef) ?? []), index]);
      }
    });
    askedNotes = { of: session, notes };
  }
  return askedNotes.notes;
}

/** The pencil is taken up: what is on stops, to go on where it is put down (`dropPencil`). */
function takePencil() {
  if (!session || carried) return;
  carried = { ran: session.running(), heard: listening !== null };
  if (carried.ran) stopRun();
  else if (carried.heard) endListen(false);
  else {
    keepRun();
    quietRun();
  }
}

/** The pencil goes to the note nearest a point of the screen. @param {number} x @param {number} y */
function carryTo(x, y) {
  // In free mode there is no pencil on the page to carry.
  if (!session || !piece || (settings.get('mode') === 'free' && !listening)) return;
  takePencil();
  const asked = notesAsked();
  const ref = notation.noteAt(x, y, asked);
  const steps = ref === null ? undefined : asked.get(ref);
  if (!steps || steps.length === 0) return;
  // Of a note that is played twice (a repeat), the time nearest to where the music is.
  const now = session.view().step;
  const step = steps.reduce((best, other) => (Math.abs(other - now) < Math.abs(best - now) ? other : best));
  if (step === now) return;
  session.startAtStep(step);
  paintRun();
}

/** The pencil is put down: what was on when it was taken up goes on from there. */
function dropPencil() {
  const was = carried;
  carried = null;
  if (!was) return;
  turnedByHand = false;
  if (was.ran) beginRun();
  else if (was.heard) void beginListen();
  else paintRun();
}

// ── The pencil by the keys ───────────────────────────────────────────────────
// The arrows move the pencil as a finger carries it: ← and → to the note before and after,
// ↑ and ↓ to the line above and below, to the note there nearest it sideways; from the top line
// of a page ↑ goes to the last note of the page before, from the bottom line ↓ to the first of
// the next. The page follows the pencil. What was on stops while the keys move it and goes on
// from where it stands once they have rested for `PENCIL_REST_MS`.

/** How long the arrows rest before the pencil is put down, ms. */
const PENCIL_REST_MS = 600;
/** @type {ReturnType<typeof setTimeout> | null} */
let pencilResting = null;

/** @param {number} step   where the pencil goes; nothing where it is there, or outside the piece */
function pencilToStep(step) {
  if (!session || step < 0) return;
  if (step === session.view().step) return;
  takePencil();
  session.startAtStep(step);
  turnedByHand = false;
  lookingAway = false;
  const bar = session.view().bar;
  if (bar !== null && bar !== undefined) notation.showBar(bar);
  paintRun();
}

/** @param {'left' | 'right' | 'up' | 'down'} way @returns {number} the step the pencil goes to; -1 for none */
function stepToward(way) {
  if (!session) return -1;
  const { score } = session;
  const hands = settings.get('hands');
  const now = session.view().step;
  if (way === 'right') return nextExpectedStep(score, now + 1, hands);
  if (way === 'left') return previousExpectedStep(score, now - 1, hands);
  const asked = notesAsked();
  const id = session.view().now.find((ref) => asked.has(ref));
  const by = way === 'up' ? -1 : 1;
  const found = id === undefined ? null : notation.lineFrom(id, by, asked);
  // The pencil is not on the page shown: it comes to the page's first note, or its last.
  if (!found) return stepOnPage(by === 1 ? 'first' : 'last');
  const nearest = (/** @type {string} */ ref) => {
    const steps = asked.get(ref) ?? [];
    return steps.reduce((best, other) => (Math.abs(other - now) < Math.abs(best - now) ? other : best), steps[0] ?? -1);
  };
  if (found.to !== null) return nearest(found.to);
  // No such line on this page: the note before the first of this line, or after its last.
  const steps = found.line.map(nearest).filter((step) => step !== -1);
  if (steps.length === 0) return -1;
  return by === -1 ? previousExpectedStep(score, Math.min(...steps) - 1, hands) : nextExpectedStep(score, Math.max(...steps) + 1, hands);
}

/** @param {'left' | 'right' | 'up' | 'down'} way */
function movePencil(way) {
  if (!session || !piece || systems.dataset.state !== 'shown' || (settings.get('mode') === 'free' && !listening)) return;
  pencilToStep(stepToward(way));
  if (!carried) return;
  if (pencilResting !== null) clearTimeout(pencilResting);
  pencilResting = setTimeout(() => {
    pencilResting = null;
    dropPencil();
  }, PENCIL_REST_MS);
}

/** @param {'first' | 'last'} which @returns {number} the first note asked for on the page shown, or the last; -1 where it holds none */
function stepOnPage(which) {
  if (!session) return -1;
  const asked = notesAsked();
  const box = systems.getBoundingClientRect();
  const ref = which === 'first' ? notation.noteAt(box.left, box.top, asked) : notation.noteAt(box.right, box.bottom, asked);
  const steps = ref === null ? undefined : asked.get(ref);
  if (!steps || steps.length === 0) return -1;
  return which === 'first' ? Math.min(...steps) : Math.max(...steps);
}

/** @type {Map<string, 'left' | 'right' | 'up' | 'down'>} */
const PENCIL_KEYS = new Map([['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'up'], ['ArrowDown', 'down']]);
document.addEventListener('keydown', (event) => {
  const way = PENCIL_KEYS.get(event.key);
  if (way === undefined || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || el('practice').hidden) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  event.preventDefault();
  movePencil(way);
});

// ── The loop's bracket in the hand ───────────────────────────────────────────
// An end of the bracket over a looped passage can be taken like the pencil: a finger (or the
// mouse) that comes down on its hook and moves carries that end, which goes to the barline
// nearest the finger, in the line the finger is in. The bracket follows as it is carried; the
// passage is taken when the finger lets go, and the music waits at its first notes. An end
// does not pass the other: the passage keeps one bar at least. A run that was on ends when
// the bracket is taken up. (Untested on device.)

/** The end of the bracket that is in the hand, with the passage as it was when it was taken up. */
/** @type {{ end: 'first' | 'last', from: import('./engine/loop.js').BarRange } | null} */
let bracketHeld = null;
/** A note of every bar that has one, with the bar it stands in (counted from 0 along the file), for the piece they were read from. */
/** @type {{ of: Piece | null, bars: Map<string, number> }} */
let barNotes = { of: null, bars: new Map() };

/** @returns {Map<string, number>} */
function notesOfBars() {
  if (barNotes.of !== piece) {
    /** @type {Map<string, number>} */
    const bars = new Map();
    piece?.reading.bars.forEach((bar, index) => {
      const ref = bar.notes[0]?.ref;
      if (ref !== undefined) bars.set(ref, index);
    });
    barNotes = { of: piece, bars };
  }
  return barNotes.bars;
}

/** The end of the bracket that is in the hand goes to the bar nearest a point of the screen. @param {number} x @param {number} y */
function carryBracket(x, y) {
  if (!bracketHeld || !loop || !session) return;
  if (session.running()) stopRun();
  else if (listening) endListen(false);
  const bars = notesOfBars();
  const ref = notation.barAt(x, y, bars);
  const bar = ref === null ? undefined : bars.get(ref);
  if (bar === undefined) return;
  const next = bracketHeld.end === 'first' ? { first: Math.min(bar, loop.last), last: loop.last } : { first: loop.first, last: Math.max(bar, loop.first) };
  if (next.first === loop.first && next.last === loop.last) return;
  // The bracket and the numbers in Settings follow; the run keeps to the passage once it is put down.
  loop = next;
  paintLoop();
  paintRun();
}

/** The bracket's end is put down: the passage is as the bracket shows it, and begins anew. */
function dropBracket() {
  const was = bracketHeld;
  bracketHeld = null;
  if (!was || !loop) return;
  if (was.from.first !== loop.first || was.from.last !== loop.last) setLoop(loop);
}

// ── Fingers on the page: a page taken along and turned, the notation sized ───
// What the fingers mean is read by src/ui/touch.js. They are read on the whole view, margins
// included: of two fingers that size the notation one easily lands beside the paper. A mouse is
// not a finger: it has the arrows, the keys and the wheel (below).

{
  const paper = el('practice');
  const touch = createTouch({ width: () => systems.clientWidth });
  /** The size on screen, in percent: what two fingers, or a roll of the wheel, start from. */
  const percentShown = () => (staffSpaceShown > 0 ? (staffSpaceShown / STAFF_SPACE_PX) * 100 : settings.get('notationSize'));
  /** @param {number} factor   the notation is shown so many times its size for the time being: no smaller and no larger than it can become */
  const tryScale = (factor) => {
    const now = percentShown();
    notation.scale(Math.min(SIZE_PERCENT.max / now, Math.max(SIZE_PERCENT.min / now, factor)));
  };
  /** @param {number} percent   the size to take. If it is the size there was, the page goes back to it; otherwise it stays as it was left until the music is laid out for the new size. */
  const takeSize = (percent) => {
    if (!setSize(percent)) notation.scale(1);
  };

  /** @param {import('./ui/touch.js').Act | null} act */
  const perform = (act) => {
    if (!act) return;
    // Whatever the fingers did, it was not a tap.
    gestured = true;
    if (act.type === 'drop') return bracketHeld ? dropBracket() : dropPencil();
    if (systems.dataset.state !== 'shown') return;
    if (act.type === 'carry') {
      if (bracketHeld) carryBracket(act.x, act.y);
      else carryTo(act.x, act.y);
    } else if (act.type === 'slide') {
      notation.slide(act.dx);
    } else if (act.type === 'turn') {
      if (notation.release(act.by)) turnedTo();
    } else if (act.type === 'scale') {
      tryScale(act.factor);
    } else if (act.type === 'size') {
      takeSize(percentShown() * act.factor);
    }
  };

  // The wheel and the trackpad (src/ui/wheel.js): sideways turns the page, up and down sizes
  // the notation, as the keys do. The page does not scroll, so the wheel is free for it; with
  // Ctrl held (which is how a browser reports two fingers on a trackpad) the browser would
  // size the whole app instead, controls and all.
  const wheel = createWheel();
  let wheelRest = 0;
  paper.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (systems.dataset.state !== 'shown') return;
      const act = wheel.roll({ dx: event.deltaX, dy: event.deltaY, mode: event.deltaMode, pinch: event.ctrlKey || event.metaKey });
      if (act?.type === 'turn') turnPage(act.by);
      else if (act?.type === 'scale') tryScale(act.factor);
      clearTimeout(wheelRest);
      wheelRest = window.setTimeout(() => {
        const rested = wheel.rest();
        if (rested?.type === 'size' && systems.dataset.state === 'shown') takeSize(sizeRolled(percentShown(), rested.factor));
      }, REST_MS);
    },
    { passive: false },
  );
  /** @param {PointerEvent} event */
  const finger = (event) => event.pointerType !== 'mouse';
  /** @param {PointerEvent} event */
  const point = (event) => ({ id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp });
  // The pencil (the mark of where the music waits) is taken along by a finger that comes down
  // on it, or that has rested on the music for a moment; a mouse can take it by pressing on it.
  // An end of a loop's bracket is taken in the same way, and before the pencil where both are near.
  /** Whether the mouse has the pencil, or the bracket. */
  let mouseCarries = false;
  let resting = 0;
  /** @param {PointerEvent} event */
  const onMusic = (event) => event.target instanceof Element && systems.contains(event.target);
  paper.addEventListener('pointerdown', (event) => {
    const shown = systems.dataset.state === 'shown' && onMusic(event);
    // Only the first finger (or the mouse) takes something up; with a bracket in the hand a second finger changes nothing of what is held.
    const takes = finger(event) ? event.isPrimary : event.button === 0;
    const end = shown && takes && loop ? notation.loopEndAt(event.clientX, event.clientY) : null;
    if (takes) bracketHeld = end && loop ? { end, from: { ...loop } } : null;
    const onPencil = end !== null || (shown && notation.onNow(event.clientX, event.clientY));
    if (!finger(event)) {
      gestured = false;
      if (!onPencil || event.button !== 0) return;
      mouseCarries = true;
    }
    const act = touch.down(point(event), onPencil);
    if (event.isPrimary) gestured = false;
    perform(act);
    clearTimeout(resting);
    if (!act && onMusic(event)) resting = window.setTimeout(() => perform(touch.hold()), HOLD_MS);
  });
  paper.addEventListener('pointermove', (event) => (finger(event) || mouseCarries) && perform(touch.move(point(event))));
  paper.addEventListener('pointerup', (event) => {
    clearTimeout(resting);
    if (finger(event) || mouseCarries) perform(touch.up(point(event)));
    if (!finger(event)) mouseCarries = false;
  });
  paper.addEventListener('pointercancel', (event) => {
    clearTimeout(resting);
    if (finger(event) || mouseCarries) perform(touch.cancel());
    if (!finger(event)) mouseCarries = false;
  });
}

// ── Controls ─────────────────────────────────────────────────────────────────

/** @typedef {'mode' | 'hands' | 'paper' | 'aids' | 'keyboard' | 'input' | 'hearing' | 'metronome' | 'accompany' | 'plays' | 'ramp' | 'rampAfter' | 'fingering' | 'mistakes'} ChoiceKey */

/**
 * The word of a group that is underlined: the one chosen, or the one the app took where nothing was chosen.
 * @param {ChoiceKey} key @param {string} value
 */
function pressChoice(key, value) {
  for (const choice of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll(`.choices[data-setting="${key}"] button`))) choice.setAttribute('aria-pressed', String(choice.dataset.value === value));
}

/**
 * A group of words of which one is chosen. The chosen word is underlined. Where the app chooses
 * until the player does (what it listens through, what it plays on), the group has no word for
 * that: the one the app took is underlined, and a touch on a word holds it from then on.
 * @param {ChoiceKey} key
 * @param {() => void} apply   called once now and after every change
 * @param {() => string} [inUse]   the value in use, where the setting can leave it to the app
 */
function bindChoices(key, apply, inUse = () => settings.get(key)) {
  const buttons = [.../** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll(`.choices[data-setting="${key}"] button`))];
  const paint = () => {
    pressChoice(key, inUse());
    apply();
  };
  for (const choice of buttons) {
    choice.addEventListener('click', () => {
      settings.set(key, /** @type {any} */ (choice.dataset.value));
      paint();
    });
  }
  paint();
}

// ── The tempo ────────────────────────────────────────────────────────────────
// The tempo stands where a tempo mark stands, at the top left of the page: the metronome mark,
// at the share of the piece's own tempo that was chosen. It is the tempo of a run in time, of
// the app's own playing (*Listen*) and of the hand the app plays. A touch on it lays a slip
// under it with a step slower and a step faster; Settings have the same two steps. Nothing on
// the page says that the mark can be touched.

/** The tempo as the page says it: on the mark, on the slip under it, and in Settings. */
function paintTempo() {
  const percent = settings.get('tempoPercent');
  const own = piece?.reading.score.meta.tempoBpm ?? 100;
  const bpm = tempoBpm(own, percent);
  const mark = `= ${bpm}`;
  if (el('tempo-mark-value').textContent !== mark) el('tempo-mark-value').textContent = mark;
  button('tempo-mark').setAttribute('aria-label', `Tempo: ${bpm} to the minute. Change it`);
  for (const where of ['', 'settings-']) {
    el(`${where}tempo-value`).textContent = `= ${bpm}`;
    button(`${where}tempo-slower`).disabled = percent <= TEMPO_PERCENT.min;
    button(`${where}tempo-faster`).disabled = percent >= TEMPO_PERCENT.max;
  }
  // The share of the piece's own tempo is said on the slip alone (Settings are without small print).
  el('tempo-note').textContent = tempoNoteText(percent, own);
  // After a review in free mode the tempo of the run can be taken for a run in time.
  const taken = takenTempo();
  button('tempo-use').hidden = taken === null;
  if (taken !== null) button('tempo-use').textContent = useTempoText(taken);
}

/** Free mode: the tempo of the run that was reviewed, whole, within the tempos that can be set; null before a review, and where too little was played. */
function takenTempo() {
  const played = settings.get('mode') === 'free' ? (session?.view().review?.pace.bpm ?? null) : null;
  if (played === null || !piece) return null;
  const own = piece.reading.score.meta.tempoBpm;
  return Math.min(Math.max(Math.round(played), Math.ceil((own * TEMPO_PERCENT.min) / 100)), Math.floor((own * TEMPO_PERCENT.max) / 100));
}

// The tempo measured is taken for a run in time: the tempo set becomes it, and the mode is In time.
button('tempo-use').addEventListener('click', () => {
  const taken = takenTempo();
  if (taken === null || !piece) return;
  settings.set('tempoPercent', (100 * taken) / piece.reading.score.meta.tempoBpm);
  settings.set('mode', 'time');
  pressChoice('mode', 'time');
  newSession(barNow());
  showSlip(false);
  paintTempo();
});

/** @param {number} direction */
function changeTempo(direction) {
  // A run goes at the tempo it was begun at: another tempo ends it.
  stopRun();
  settings.set('tempoPercent', stepTempo(settings.get('tempoPercent'), direction));
  paintTempo();
}

for (const where of ['', 'settings-']) {
  button(`${where}tempo-slower`).addEventListener('click', () => changeTempo(-1));
  button(`${where}tempo-faster`).addEventListener('click', () => changeTempo(1));
}

/** Whether the touch that is being handled put the slip away: it does nothing else on the page. */
let slipDismissed = false;
/** The slip under the tempo is laid down or taken up. @param {boolean} open */
function showSlip(open) {
  el('tempo-slip').hidden = !open;
  button('tempo-mark').setAttribute('aria-expanded', String(open));
}
button('tempo-mark').addEventListener('click', () => showSlip(el('tempo-slip').hasAttribute('hidden')));
// A touch anywhere else takes the slip up again, and is not a tap on the page.
document.addEventListener(
  'pointerdown',
  (event) => {
    slipDismissed = false;
    if (!(event.target instanceof Element)) return;
    if (!el('tempo-slip').hidden && !event.target.closest('#tempo-slip, #tempo-mark')) {
      slipDismissed = true;
      showSlip(false);
    }
    slipLeftStrip = false;
    if (fingerSlip && !event.target.closest('#finger-slip')) {
      // On the strip the touch may be for another key: it is read there.
      if (event.target.closest('#keyboard')) slipLeftStrip = true;
      else slipDismissed = true;
      showFingerSlip(null);
    }
  },
  { capture: true },
);

// The finger of a key (docs/UI.md §4, *Fingering*). While the music waits and nothing plays, a touch on a coloured key of
// the strip lays a slip over it: the five fingers, and the way back to the file's finger or the one worked out. The finger
// chosen is the note's from then on (storage/fingers-store.js).

/**
 * The slip of fingers is laid over a key, or taken up.
 * @param {{ note: import('./score/model.js').ScoreNote, step: number, x: number, top: number } | null} at   the key's notehead, and where the key is in the window
 */
function showFingerSlip(at) {
  const slip = el('finger-slip');
  fingerSlip = at && worked ? { note: at.note, step: at.step } : null;
  slip.hidden = fingerSlip === null;
  if (!at || !fingerSlip || !worked) return;
  const { note } = at;
  const now = worked.fingering.get(note.renderRef);
  for (const choice of slip.querySelectorAll('button[data-finger]')) choice.setAttribute('aria-pressed', String(Number(/** @type {HTMLElement} */ (choice).dataset.finger) === now?.finger));
  // The way back is there for a finger that was set.
  button('finger-reset').hidden = !worked.set.has(note.renderRef);
  button('finger-reset').textContent = note.finger === undefined ? 'As suggested' : 'As printed';
  // Over the key, within the page.
  const page = /** @type {HTMLElement} */ (slip.offsetParent ?? slip.parentElement).getBoundingClientRect();
  const half = slip.offsetWidth / 2;
  slip.style.left = `${Math.max(4, Math.min(page.width - 2 * half - 4, at.x - page.left - half)).toFixed(1)}px`;
  slip.style.bottom = `${(page.bottom - at.top + 6).toFixed(1)}px`;
}
el('keyboard').addEventListener('click', (event) => {
  // A finger that turned the page or carried the pencil, the touch that started the microphone, and the touch that took a slip up laid no finger on a key.
  // With the fingers hidden a touch on the strip is what it is without them.
  if (wokeMicrophone || slipDismissed || gestured || listening || !session || session.running() || settings.get('fingering') === 'hidden') return;
  const view = session.view();
  const key = keyboard.keyAt(event.clientX, event.clientY);
  const note = key && view.keys.some((one) => one.pitch === key.pitch) ? session.noteOn(key.pitch) : null;
  // A touch on a key to strike is not a tap on the page, and neither is one that took the slip up.
  if (note || slipLeftStrip) event.stopPropagation();
  if (!key || !note) return;
  showFingerSlip({ note, step: view.step, x: key.x, top: key.top });
});
el('finger-slip').addEventListener('click', (event) => {
  const choice = event.target instanceof Element ? event.target.closest('button') : null;
  if (!choice || !fingerSlip) return;
  const { note } = fingerSlip;
  showFingerSlip(null);
  setFinger(note, choice.id === 'finger-reset' ? null : Number(choice.dataset.finger));
});

// A change of mode or hands begins a new run where the music waited. (Called once at the start, when there is no session yet.)
/** The bar the music waits at, or the top of the page shown when the piece was played through. */
const barNow = () => session?.view().bar ?? pageShown?.firstBarIndex ?? null;
bindChoices('mode', () => {
  newSession(barNow());
  paintTempo();
});
bindChoices('hands', () => newSession(barNow()));

// ── Practice: a passage looped ───────────────────────────────────────────────
// *Settings › Practice › Loop › On* (or the L key) takes the bar the music waits at and the
// one after it; the two steppers beside it move its first and its last bar, and so does a
// finger that takes an end of the bracket on the page (below, *The pencil in the hand*). The
// session then keeps to these bars (src/engine/session.js), and when they are played through
// they are played again (`passEnded`, above). The page draws a bracket over them. The passage
// is the piece's: another piece has none.
//
// Untested on device.

function paintLoop() {
  const bars = piece?.reading.bars ?? [];
  button('loop-off').setAttribute('aria-pressed', String(loop === null));
  button('loop-on').setAttribute('aria-pressed', String(loop !== null));
  button('loop-on').disabled = bars.length === 0;
  el('loop-bars').hidden = loop === null;
  if (!loop) return;
  el('loop-first').textContent = loopBarText(bars, loop.first);
  el('loop-last').textContent = loopBarText(bars, loop.last);
  button('loop-first-less').disabled = loop.first <= 0;
  button('loop-first-more').disabled = loop.first >= loop.last;
  button('loop-last-less').disabled = loop.last <= loop.first;
  button('loop-last-more').disabled = loop.last >= bars.length - 1;
}

/**
 * The passage is set, or given up: a new run, at its first bar, or where the music waited.
 * @param {import('./engine/loop.js').BarRange | null} next
 */
function setLoop(next) {
  const bars = piece?.reading.bars.length ?? 0;
  const here = barNow();
  if (next && bars > 0) {
    const from = Math.min(Math.max(0, next.first), bars - 1);
    loop = { first: from, last: Math.min(Math.max(from, next.last), bars - 1) };
  } else {
    loop = null;
  }
  newSession(loop ? loop.first : here);
  if (loop) notation.showBar(loop.first);
  paintLoop();
}

const loopOn = () => {
  const here = barNow() ?? 0;
  setLoop({ first: here, last: here + 1 });
};
button('loop-on').addEventListener('click', () => loop === null && loopOn());
button('loop-off').addEventListener('click', () => loop !== null && setLoop(null));
for (const [id, end, by] of /** @type {const} */ ([['loop-first-less', 'first', -1], ['loop-first-more', 'first', 1], ['loop-last-less', 'last', -1], ['loop-last-more', 'last', 1]])) {
  button(id).addEventListener('click', () => {
    if (!loop) return;
    const next = { ...loop, [end]: loop[end] + by };
    if (next.first <= next.last) setLoop(next);
  });
}
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'l' || event.ctrlKey || event.metaKey || event.altKey || event.repeat || el('practice').hidden) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  if (loop === null) loopOn();
  else setLoop(null);
});
paintLoop();

// How much the page marks is a way of showing the same run: nothing begins anew.
bindChoices('aids', () => paintRun());
// The strip takes its room from the page; the music is laid out for what is left when its box changes (below, *Start*).
bindChoices('keyboard', () => keyboard.shown(settings.get('keyboard') === 'shown'));
bindChoices('hearing', () => sound?.hear(settings.get('hearing')));
// Whether the beats click: asked when a run begins.
bindChoices('metronome', () => {});
// The finger numbers, on the page and on the strip: the file's and those worked out, the file's only, or none. The page has
// the worked-out ones written into it: it is laid out anew when they come or go, and stays where it is.
bindChoices('fingering', () => {
  notation.fingering(settings.get('fingering') !== 'hidden');
  if (piece && pageSuggests !== (settings.get('fingering') === 'suggested')) openPage(true);
  paintRun();
});
// Wrong keys and notes missed: as they come, at the end of a run, or never. A way of showing the same run.
bindChoices('mistakes', () => paintRun());
// Free mode: whether the tempo mark gives the tempo of the playing.
// A page turned without a finger on it: it comes softly, or is there at once.
// The tempo ramp: asked when a pass of a loop ends. The second row is there while the ramp is on.
function paintRamp() {
  const ramp = settings.get('ramp');
  el('settings-ramp-after-row').hidden = ramp === 'off';
}
bindChoices('ramp', paintRamp);
bindChoices('rampAfter', paintRamp);
// Whether the app plays the other hand: asked when a run begins. Chosen, the instrument is looked for.
function paintAccompany() {
  el('settings-accompany-row').hidden = !midiOut.supported && !piano.supported;
}
// What the app plays on: the instrument on the cable or its own piano sound. Where the browser has no MIDI there is nothing to choose.
function paintPlays() {
  const out = voice();
  el('settings-plays-row').hidden = !midiOut.supported && !piano.supported;
  el('settings-plays').hidden = !midiOut.supported || !piano.supported;
  pressChoice('plays', playsInUse());
  el('plays-note').textContent = playsNoteText(out.device(), out === pianoOut);
  paintAccompany();
}
bindChoices('accompany', () => {
  if (settings.get('accompany') === 'on') void readyVoice().then(paintPlays).then(prepareSound);
  else {
    midiOut.stop();
    pianoOut.stop();
  }
  paintAccompany();
});
bindChoices(
  'plays',
  () => {
    quietRun();
    paintPlays();
    void readyVoice().then(paintPlays).then(prepareSound);
  },
  () => playsInUse(),
);
midiOut.onChange(paintPlays);
pianoOut.onChange(paintPlays);
// With the other hand played by the app's own piano in wait mode, a note may be due when no
// touch is near: sound is started with the first touch or key after the choice.
for (const type of ['pointerup', 'keydown']) {
  document.addEventListener(type, () => settings.get('accompany') === 'on' && settings.get('hands') !== 'both' && voice() === pianoOut && piano.wake(), { capture: true });
}
bindChoices('paper', () => {
  root.dataset.paper = settings.get('paper');
  const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
});

// ── Input status and settings ────────────────────────────────────────────────

/** @param {InputStatus} status */
function paintStatus(status) {
  const listens = input.id === 'sound';
  pressChoice('input', input.id);
  paintDevices();
  el('settings-input-status').textContent = inputText(true);
  el('settings-input-status').dataset.state = status.state;
  el('technical-input-status').textContent = inputText(true);
  el('settings-input-retry').hidden = status.state !== 'denied' && status.state !== 'error';
  el('settings-devices-row').hidden = listens;
  el('settings-level-row').hidden = !listens;
  el('settings-hearing-row').hidden = !listens;
  el('settings-heard-row').hidden = !listens;
  paintMicrophones();
  el('input-level').hidden = !listens || status.state !== 'ready';
  if (status.state !== 'ready') paintLevel(null);
  paintTrouble();
}

/**
 * The page itself says nothing of the input while it works (the instrument and the microphone
 * are named in Settings). An input that was refused or has failed is said at the foot, where
 * a run's line would stand: nothing would be heard, and nothing else would say so.
 */
function paintTrouble() {
  const { state } = input.status();
  // Or it works, and the piano is not where it listens: said in the same place, and answered on the same page.
  const off = offPitchNow && input.id === 'sound' && state === 'ready' ? OFF_PITCH_TEXT : '';
  const trouble = state === 'denied' || state === 'error' ? inputTroubleText(input.id === 'sound' ? 'sound' : 'midi', state) : off;
  button('input-trouble').hidden = trouble === '' || !el('run-note').hidden;
  button('input-trouble').textContent = trouble;
}

/** The level of the sound that comes in: in numbers on the technical page, with a mark beside them. */
/** @param {import('./input/listening.js').Level | null} level */
function paintLevel(level) {
  const mark = el('input-level');
  mark.style.setProperty('--level', String(level ? levelShare(level.db) : 0));
  mark.toggleAttribute('data-clips', (level?.peak ?? 0) >= 0.99);
  if (!el('technical').hidden || !level) el('settings-level').textContent = levelText(level, sound?.rate() ?? null);
}
sound?.onLevel(paintLevel);
/** The technical page is about to open: the level as it is, without waiting for the next report. */
const paintLevelNow = () => {
  el('settings-level').textContent = levelText(sound?.level() ?? null, sound?.rate() ?? null);
};

/**
 * A row of devices to choose from. The one chosen is underlined; where none was chosen, or the
 * one chosen is not there, the one the app took. A touch holds a device from then on.
 * @param {HTMLElement} list
 * @param {readonly { id: string | null, name: string }[]} devices   `null`: the system's own
 * @param {string | null} stored   the one chosen before
 * @param {string | null} taken    the one in use
 * @param {(id: string | null) => void} pick
 */
function paintChoiceOf(list, devices, stored, taken, pick) {
  list.replaceChildren();
  const chosen = devices.some((device) => device.id === stored) ? stored : taken;
  devices.forEach((option, i) => {
    if (i > 0) {
      const separator = document.createElement('span');
      separator.setAttribute('aria-hidden', 'true');
      separator.textContent = '·';
      list.append(separator);
    }
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.textContent = option.name;
    choice.setAttribute('aria-pressed', String(option.id === chosen));
    choice.addEventListener('click', () => pick(option.id));
    list.append(choice);
  });
}

function paintDevices() {
  if (!midi) return;
  paintChoiceOf(
    el('settings-devices'),
    midi.devices().filter((device) => device.connected),
    settings.get('midiDeviceId'),
    midi.selectedId(),
    (id) => {
      settings.set('midiDeviceId', id);
      midi.select(id);
      paintDevices();
    },
  );
}

// The microphones the browser names, once it has allowed one: the room's, or the piano's own
// sound where the piano gives it over its cable. With one to choose from there is no row.
function paintMicrophones() {
  const devices = sound?.devices() ?? [];
  el('settings-mics-row').hidden = input.id !== 'sound' || devices.length < 2;
  if (!sound) return;
  // The system's own microphone may come with an id of its own ("default"): it is then known by its name.
  const open = sound.selectedId();
  const named = input.id === 'sound' ? (input.status().device ?? '') : '';
  const taken = devices.some((device) => device.id === open) ? open : (devices.find((device) => named !== '' && (named === device.name || named.includes(device.name)))?.id ?? null);
  // One the browser lists apart from the others (the system's own, by its own name) stands first, where it is the one in use.
  const shown = taken === null && named !== '' && !devices.some((device) => device.id === settings.get('soundDeviceId')) ? [{ id: null, name: named }, ...devices] : devices;
  paintChoiceOf(el('settings-mics'), shown, settings.get('soundDeviceId'), taken, (id) => {
    settings.set('soundDeviceId', id);
    sound.select(id); // from the touch that chose it
    paintMicrophones();
  });
}
sound?.onDevices(paintMicrophones);

// ── The views: the score, the contents, the settings and their technical page ─

/** What each view reads when it is opened; filled in where the things are made, further down. */
/** @type {Record<'settings' | 'technical', (() => void)[]>} */
// The instrument's rows stand on the technical page; Settings still ask what the app plays on, for *The other hand*.
const onOpen = { settings: [() => void readyVoice().then(paintPlays)], technical: [paintDevices, () => void readyVoice().then(paintPlays), paintLatency, paintTuning, paintLevelNow] };


/** The piece whose records the progress page shows: the one on the page (null), or one chosen from a day. */
/** @type {string | null} */
let progressOf = null;

/** Settings › Data: what it said last, and whether it has asked before clearing the records. */
const data = { message: '', asked: false };

/** @param {'practice' | 'contents' | 'progress' | 'settings' | 'technical'} view */
function showView(view) {
  const leavesScore = view !== 'practice' && !el('practice').hidden;
  if (leavesScore) {
    // Nothing runs behind another page: a run in time and the app's own playing end where they are.
    stopRun();
    endListen(false);
    showSlip(false);
    showFingerSlip(null);
  }
  // The progress page opens at the piece on the page; a piece chosen from its days is shown until it is left.
  if (view === 'progress' && el('progress').hidden) progressOf = null;
  // A tuning run is on the technical page and nowhere else, and what the last one found is said until the page is left.
  if (view !== 'technical') {
    endTuning(false);
    tuningSaid = '';
  }
  el('practice').hidden = view !== 'practice';
  el('contents').hidden = view !== 'contents';
  el('progress').hidden = view !== 'progress';
  el('settings').hidden = view !== 'settings';
  el('technical').hidden = view !== 'technical';
  // A page of the menu opens at its top, with its titles in sight, wherever it was left.
  if (view !== 'practice') el(view).querySelector('.front-body')?.scrollTo(0, 0);
  // What the Data section said, and asked, is over once Settings are left.
  if (view !== 'settings') Object.assign(data, { message: '', asked: false });
  if (view === 'settings' || view === 'technical') {
    for (const paint of onOpen[view]) paint();
  } else if (view === 'contents') {
    void paintContents();
  } else if (view === 'progress') {
    void paintProgress();
  } else {
    contents.rest();
    draw();
    // What was chosen in Settings was marked on a page out of sight, where nothing can be measured.
    notation.layMarks();
  }
}

button('open-settings').addEventListener('click', () => showView('settings'));
// The trouble is the instrument's, and its rows are on the technical page.
button('input-trouble').addEventListener('click', () => showView('technical'));
button('close-settings').addEventListener('click', () => showView('practice'));
button('open-technical').addEventListener('click', () => showView('technical'));
button('close-technical').addEventListener('click', () => showView('settings'));
button('settings-input-retry').addEventListener('click', () => void input.start());
// Escape leads back: the slip is taken up, the technical page gives way to Settings, Settings and Contents to the score.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!el('tempo-slip').hidden) showSlip(false);
  else if (fingerSlip) showFingerSlip(null);
  else if (!el('technical').hidden) showView('settings');
  else if (el('practice').hidden) showView('practice');
});

// ── The piece on the page, and the contents ──────────────────────────────────

/** What the contents page says about the last file or piece that could not be opened. */
let contentsMessage = '';
/** Counts what was asked for: of two pieces touched one after the other, the second is shown. */
let asked = 0;

/**
 * Hands the piece to the page: as its file has it, or, where Settings ask for the fingers that
 * were worked out, with those the page tells written in.
 * @param {boolean} [same]   the piece is on the page already: its place and its marks stay
 */
function openPage(same = false) {
  if (!piece || !worked) return;
  pageSuggests = settings.get('fingering') === 'suggested';
  // The fingers written in stand over their notes' staves, the left hand's between the two: under the lowest staff of a
  // full page a number would run past the page's lower edge.
  /** @type {Map<string, { finger: number, below: boolean }>} */
  const written = new Map();
  if (pageSuggests) for (const [ref, finger] of worked.told) written.set(ref, { finger, below: false });
  for (const [ref, finger] of worked.set) written.set(ref, { finger, below: false });
  notation.open(withFingerings(piece.reading.xml, written), { suggested: new Set(pageSuggests ? worked.told.keys() : []), same });
}

/**
 * Works out the fingers of a piece: the file's and those the player set as they are, and a finger for every other note
 * struck.
 * @param {Piece} of
 */
function fingersOf(of) {
  const { score } = of.reading;
  const set = fingersFor(fingerStore.of(of.id), score);
  const fingering = suggestFingering(score, { set });
  return { fingering, set, told: new Map([...fingersToTell(score, fingering)].map(([ref, { finger }]) => [ref, finger])), rows: handRows(score, fingering), firm: [...fingering.values()].some((finger) => finger.from !== 'model') };
}

/**
 * The player sets the finger of a notehead of the piece on the page, or takes it back (docs/UI.md §4, *Fingering*). The
 * fingers around it are worked out anew with it; the page is written anew where it is, and the run goes on.
 * @param {import('./score/model.js').ScoreNote} note
 * @param {number | null} finger   null: as the file has it, or as it is worked out
 */
function setFinger(note, finger) {
  if (!piece) return;
  if (finger === null) fingerStore.unset(piece.id, note.renderRef);
  else fingerStore.set(piece.id, note.renderRef, finger, note.pitch);
  worked = fingersOf(piece);
  session?.finger(worked.fingering);
  openPage(true);
  paintRun();
}

/** @param {Piece} next */
function showPiece(next) {
  piece = next;
  settings.set('pieceId', next.id);
  const { meta } = next.reading.score;
  // The page names the piece and nothing more: the composer and the rest stand in Contents.
  el('piece-title').textContent = meta.title || next.title;
  button('open-contents').setAttribute('aria-label', `${meta.title || next.title}. Contents`);
  document.title = `${meta.title || next.title} · soivafermata`;
  // The page is empty until the first page of this piece is drawn.
  systems.dataset.state = 'loading';
  el('page-number').textContent = '';
  delete systems.dataset.bars;
  button('page-previous').disabled = true;
  button('page-next').disabled = true;
  showFingerSlip(null);
  worked = fingersOf(next);
  openPage();
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoScore: next.reading.score, pianoBars: next.reading.bars.map((bar) => bar.notes[0]?.ref ?? null) });
  keyboard.compass(compassOf(next.reading.score));
  paintTempo();
  // The playing is followed from the top of the piece; a passage looped in the piece before is not this one's.
  turnedByHand = false;
  loop = null;
  loopMark = null;
  newSession();
  paintLoop();
  prepareSound();
}

async function paintContents() {
  const library = await libraryReady;
  // What was practised stands at the end of each piece's line; a run that is still being written is waited for.
  await noted;
  const runs = await (await runsReady).all().catch(() => []);
  contents.show({
    recent: await library.recent(),
    bundled: BUNDLED,
    levels: LEVELS,
    stats: pieceStats(runs),
    currentId: piece?.id ?? null,
    remarks: piece?.reading.remarks ?? [],
    lasting: library.lasting,
    message: contentsMessage,
    now: Date.now(),
  });
  // For the smoke test: the list is read from the browser's storage, a moment after the page is asked for.
  el('contents').dataset.painted = String(Number(el('contents').dataset.painted ?? 0) + 1);
}

/** @param {string} id a line of the contents page was chosen */
async function openPiece(id) {
  const mine = (asked += 1);
  contentsMessage = '';
  try {
    const found = await readPiece(id);
    if (mine !== asked) return;
    if (found) {
      showView('practice');
      showPiece(found);
      return;
    }
    contentsMessage = 'That piece is no longer kept on this device. Add its file again.';
  } catch (error) {
    if (mine !== asked) return;
    contentsMessage = pieceFailedText(messageOf(error));
  }
  await paintContents();
}

/** @param {File} file picked from the device */
async function addFile(file) {
  const mine = (asked += 1);
  contentsMessage = '';
  try {
    const large = tooLarge(file.size);
    if (large !== null) throw new Error(large);
    const added = await (await libraryReady).add(file.name, new Uint8Array(await file.arrayBuffer()));
    if (mine !== asked) return;
    const next = { id: added.entry.id, reading: added.reading, title: added.entry.title };
    if (added.notKept === undefined) {
      showView('practice');
      showPiece(next);
      return;
    }
    // Open, and not on the list: said here, where the list is.
    showPiece(next);
    contentsMessage = notKeptText(added.entry.title);
  } catch (error) {
    if (mine !== asked) return;
    contentsMessage = fileFailedText(file.name, messageOf(error));
  }
  await paintContents();
}

/** @param {string} id a piece of the player's is taken off the list; its file on the device is not touched */
async function removePiece(id) {
  contentsMessage = '';
  try {
    await (await libraryReady).remove(id);
    // The piece on the page is gone with it: the app's first piece takes its place.
    if (piece?.id === id) {
      const mine = (asked += 1);
      const found = await readPiece(FIRST_PIECE.id).catch(() => null);
      if (found && mine === asked) showPiece(found);
    }
  } catch (error) {
    contentsMessage = `The piece could not be removed: ${messageOf(error)}.`;
  }
  await paintContents();
}

const contents = createContents({ open: (id) => void openPiece(id), add: (file) => void addFile(file), remove: (id) => void removePiece(id) });

button('open-contents').addEventListener('click', () => showView('contents'));
button('close-contents').addEventListener('click', () => showView('practice'));

// ── Progress: what was practised, and how it went ────────────────────────────
// Every run played to the score leaves a small record (`noteRun`, above). The page counts
// from them what it says of the piece on the page, and lists the days (src/progress/runs.js).
//
// Untested on device: run in headless Chrome only.

const progress = createProgress({
  // A piece of a day's list: its records are shown in the place of those of the piece on the page.
  piece(id) {
    progressOf = id === piece?.id ? null : id;
    void paintProgress().then(() => el('progress-piece').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  },
  // A bar to look at: the score of the piece shown, with the music waiting at that bar (its first time through, where it is repeated).
  // A piece that is no longer kept is said so where the pieces are listed.
  async bar(number) {
    if (progressOf !== null) {
      await openPiece(progressOf);
      if (contentsMessage !== '') return showView('contents');
    }
    const index = piece?.reading.bars.findIndex((bar) => bar.number === number) ?? -1;
    showView('practice');
    if (!session || index < 0) return;
    keepRun();
    quietRun();
    session.startAt(index);
    turnedByHand = false;
    notation.showBar(session.view().bar ?? index);
    paintRun();
  },
});

async function paintProgress() {
  // What was played a moment ago is on its way into the storage: waited for.
  await noted;
  const runs = await (await runsReady).all().catch(() => []);
  const id = progressOf ?? piece?.id ?? null;
  // A piece chosen from a day is called what its latest run called it.
  const title = progressOf === null ? (piece ? piece.reading.score.meta.title || piece.title : null) : (runs.filter((run) => run.piece === progressOf).sort((a, b) => b.at - a.at)[0]?.title ?? null);
  progress.show({ title, currentId: id, stats: (id !== null && pieceStats(runs).get(id)) || null, days: days(runs), lasting: (await runsReady).lasting, now: Date.now() });
  // For the smoke test: the records are read from the browser's storage, a moment after the page is asked for.
  el('progress').dataset.painted = String(Number(el('progress').dataset.painted ?? 0) + 1);
}

button('close-progress').addEventListener('click', () => showView('practice'));
// The menu: Contents, Progress and Settings each carry the titles of all three; a title leads to its page.
for (const word of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.menu [data-menu]'))) {
  word.addEventListener('click', () => showView(/** @type {'contents' | 'progress' | 'settings'} */ (word.dataset.menu)));
}

// ── Data: what is kept here, written as a file and read back ─────────────────
// Everything the app keeps is on this device: the settings, the player's own pieces, and the
// records of what was practised. *Save as a file* writes all of it as one JSON file
// (src/storage/backup.js), which the player puts where they like; *Read one back* takes such
// a file in. Reading adds to what is there and empties nothing; the settings become the
// file's. The app then starts anew, since the settings reach every corner of it, and says in
// Settings what it read. The records can be cleared, after a question.
//
// Untested on device: run in headless Chrome only. Above all how an iPad hands the file on
// (the share sheet, where the browser offers it for a file; else a download) is not tried.

/** Where the sentence about a backup that was read waits while the app starts anew. */
const DATA_NOTE = 'piano.data-note';

/** What is kept: the player's pieces and the runs noted. */
async function keptNow() {
  // A run that is still being written is waited for.
  await noted;
  const store = await pieceStoreReady;
  const records = await runsReady;
  return { store, records, entries: await store.entries().catch(() => []), runs: await records.all().catch(() => []), lasting: store.lasting && records.lasting };
}

async function paintData() {
  const kept = await keptNow();
  el('data-kept').textContent = keptText({ pieces: kept.entries.length, runs: kept.runs.length, lasting: kept.lasting });
  el('data-message').textContent = data.message;
  const sure = data.asked && kept.runs.length > 0;
  el('records-row').hidden = kept.runs.length === 0;
  button('records-clear').hidden = sure;
  el('records-ask').textContent = clearAskText(kept.runs.length);
  for (const id of ['records-ask', 'records-clear-yes', 'records-clear-no']) el(id).hidden = !sure;
  // For the smoke test: what is kept is read from the browser's storage, a moment after it is asked for.
  el('settings').dataset.data = String(Number(el('settings').dataset.data ?? 0) + 1);
}
onOpen.settings.push(() => void paintData());

/**
 * A file handed to the player to keep. On a tablet that is the share sheet, where the browser
 * offers it for a file ("Save to Files"); elsewhere, and where sharing is refused, a download.
 * @param {string} name @param {string | Uint8Array} content @param {string} [type]
 * @returns {Promise<boolean>} false when the player put the share sheet away
 */
async function handOver(name, content, type = 'application/json') {
  const part = typeof content === 'string' ? content : new Blob([/** @type {Uint8Array<ArrayBuffer>} */ (content)]);
  const file = typeof File === 'function' ? new File([part], name, { type }) : null;
  if (file && window.matchMedia('(pointer: coarse)').matches && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return false;
      // Refused (too late after the touch, or not for this kind of file): the download below.
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([part], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return true;
}

// The last two minutes of what the microphone heard, with what the app asked and heard in them, as one WAV file (sound-file.js).
button('heard-save').addEventListener('click', async () => {
  const note = el('heard-note');
  const heard = sound?.saveHeard() ?? null;
  if (!heard || heard.samples.length === 0) {
    note.textContent = 'Nothing heard yet: the microphone is not listening.';
    return;
  }
  const at = new Date();
  const name = heardFileName(at);
  const info = {
    app: VERSION,
    at: at.toISOString(),
    hearing: settings.get('hearing'),
    sampleRate: heard.sampleRate,
    from: heard.from,
    notes: heard.learned ? notesText(heard.learned) : null,
    events: heard.events,
  };
  try {
    const handed = await handOver(name, soundFile({ sampleRate: heard.sampleRate, samples: heard.samples, info }), 'audio/wav');
    note.textContent = handed ? heardSavedText(name, heard.samples.length / heard.sampleRate) : '';
  } catch (error) {
    note.textContent = `It could not be saved: ${messageOf(error)}.`;
  }
});

button('backup-save').addEventListener('click', async () => {
  data.asked = false;
  try {
    const kept = await keptNow();
    /** @type {{ entry: import('./storage/library.js').PieceEntry, bytes: Uint8Array }[]} */
    const pieces = [];
    for (const entry of kept.entries) {
      const bytes = await kept.store.bytes(entry.id);
      if (bytes) pieces.push({ entry, bytes });
    }
    const at = Date.now();
    const name = backupFileName(at);
    const handed = await handOver(name, `${JSON.stringify(makeBackup({ app: VERSION, at, settings: settings.all(), pieces, runs: kept.runs, fingers: fingerStore.all() }))}\n`);
    data.message = handed ? backupSavedText(name, { pieces: pieces.length, runs: kept.runs.length }) : '';
  } catch (error) {
    data.message = `The backup could not be written: ${messageOf(error)}.`;
  }
  await paintData();
});

/** @param {File} file picked from the device */
async function readBackupFile(file) {
  data.asked = false;
  try {
    const read = readBackup(await file.text(), Date.now());
    const kept = await keptNow();
    if (!kept.lasting) throw new Error('this browser keeps nothing between visits, so there is nowhere to read it into');
    try {
      for (const one of read.pieces) await kept.store.put(one.entry, one.bytes);
      await kept.records.putAll(read.runs);
    } catch (error) {
      throw new Error(`this device could not keep it (${messageOf(error)})`, { cause: error });
    }
    for (const [key, value] of Object.entries(read.settings)) settings.set(/** @type {keyof import('./storage/settings.js').Settings} */ (key), /** @type {never} */ (value));
    fingerStore.take(read.fingers);
    const said = restoredText({ pieces: read.pieces.length, runs: read.runs.length, left: read.left });
    try {
      window.sessionStorage.setItem(DATA_NOTE, said);
    } catch {
      // Not said after the start, then; what was read is there all the same.
    }
    window.location.reload();
  } catch (error) {
    data.message = backupFailedText(file.name, messageOf(error));
    await paintData();
  }
}
const backupFile = /** @type {HTMLInputElement} */ (el('backup-file'));
button('backup-read').addEventListener('click', () => backupFile.click());
backupFile.addEventListener('change', () => {
  const file = backupFile.files?.[0];
  // Emptied, so that the same file can be chosen again.
  backupFile.value = '';
  if (file) void readBackupFile(file);
});

button('records-clear').addEventListener('click', () => {
  Object.assign(data, { message: '', asked: true });
  void paintData();
});
button('records-clear-no').addEventListener('click', () => {
  data.asked = false;
  void paintData();
});
button('records-clear-yes').addEventListener('click', async () => {
  data.asked = false;
  try {
    const kept = await keptNow();
    await kept.records.clear();
    data.message = clearedText(kept.runs.length);
  } catch (error) {
    data.message = `The records could not be cleared: ${messageOf(error)}.`;
  }
  await paintData();
});

input.onStatus(paintStatus);
midi?.onDevices(paintDevices);
paintStatus(input.status());

// ── The microphone ───────────────────────────────────────────────────────────
// The microphone listens whenever the score is on the screen (the tablet shows its sign all the
// while anyway): it is asked for once the cover has gone, so that the browser's question comes
// over the score and not over the cover, and when the app comes back; it is let go when the
// app is put away. A browser that will not start
// sound without a touch (src/input/audio.js, *Starting*) leaves it waiting, and then the first
// touch or key anywhere starts it, and that touch does nothing else. A microphone the system
// took away is asked for again by itself, once. The page says nothing of it;
// Settings say what the microphone is doing.

/** A microphone that was taken away is asked for again by itself no more often than this, ms. */
const MICROPHONE_AGAIN_MS = 10_000;

/** Whether the microphone is not listening and may be asked for: never begun, or taken away. A refusal and a failure are tried again from Settings. */
function microphoneWaits() {
  if (input.id !== 'sound') return false;
  const { state, device } = input.status();
  return state === 'idle' || (state === 'no-device' && device !== undefined);
}
/** The app is on the screen, and the cover gone: the microphone listens. */
function listenWhileShown() {
  if (!document.hidden && !cover.up() && microphoneWaits()) void input.start();
}

/** Whether the touch that is being handled started the microphone: it does nothing else. */
let wokeMicrophone = false;
/** @param {Event} event */
function wakeMicrophone(event) {
  wokeMicrophone = false;
  // The touch that takes the cover away does nothing else; the microphone is asked for once the cover is gone.
  if (cover.up() || !microphoneWaits()) return;
  // The words that choose the microphone in Settings start it themselves.
  if (event.target instanceof Element && event.target.closest('.choices[data-setting="input"]')) return;
  wokeMicrophone = true;
  void input.start();
}
// Capturing, and on the way up of the finger: the touch that iPadOS counts as the player's.
document.addEventListener('pointerup', wakeMicrophone, { capture: true });
document.addEventListener('keydown', wakeMicrophone, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (input.id !== 'sound') return;
  if (document.hidden) input.stop();
  else listenWhileShown();
});
// Taken away by the system (a call, another app's sound): asked for again after a moment, and not over and over.
/** When the microphone was last asked for again by itself, ms. */
let askedAgain = -Infinity;
input.onStatus((status) => {
  if (input.id !== 'sound' || status.state !== 'no-device' || !status.device || performance.now() - askedAgain < MICROPHONE_AGAIN_MS) return;
  askedAgain = performance.now();
  setTimeout(listenWhileShown, 1000);
});

// What the app listens through is chosen in Settings. Another input hears differently (the
// microphone knows no key that is let go and no wrong key), so the run begins anew in its bar.
if (inputs) {
  bindChoices(
    'input',
    () => {
      const changed = inputs.use(inputFor(settings.get('input'), { midi: hasMidi }));
      if (!changed) return;
      void input.start(); // from the touch that chose it
    },
    () => input.id,
  );
  inputs.onChange(() => {
    endCalibration(false);
    endTuning(false);
    forgetOffKeys();
    measured = null;
    const bar = session?.view().bar ?? null;
    newSession(bar);
    paintRun();
    paintStatus(input.status());
    paintDevices();
    paintLatency();
    paintTuning();
  });
}

// A tap anywhere on the page, beside the controls too, begins and stops: in time the run, in
// either mode the app's own playing is stopped by it. In
// wait mode nothing runs, and a tap begins nothing; while the app listens through the
// microphone it takes a note the microphone did not hear for played (the cable hears every
// key), and the run's file says which steps were put in by hand.
/** @type {HTMLElement} */ (document.querySelector('#practice .desk')).addEventListener('click', (event) => {
  // The touch that started the microphone or took the tempo's slip up, a finger that turned the page or carried the pencil, and a touch on a control, in the top row or at the foot are no taps on the page.
  if (wokeMicrophone || slipDismissed || gestured || (event.target instanceof Element && event.target.closest('button, .top, .foot, .tempo-slip, .finger-slip'))) return;
  if (listening) return endListen(false);
  if (settings.get('mode') === 'time') return toggleRun();
  if (input.id !== 'sound' || input.status().state !== 'ready') return;
  const view = session?.view();
  if (!view || view.finished || view.pitches.length === 0) return;
  const t = performance.now();
  for (const pitch of view.pitches) follow({ type: 'on', pitch, t, manual: true });
});

// The technical page says which keys reached the app, whatever the practice made of them: a
// key the music is not waiting for may leave no mark on the page, and this line tells that
// from an instrument the app does not hear. It follows the playing while that page is open.
let heard = 0;
/** @type {number | null} */
let lastHeard = null;
const paintHeard = () => {
  el('settings-heard').textContent = heardText(heard, lastHeard === null ? null : pitchName(lastHeard));
};
input.onEvent((event) => {
  if (event.type !== 'on') return;
  heard += 1;
  lastHeard = event.pitch;
  if (!el('technical').hidden) paintHeard();
});
onOpen.technical.push(paintHeard);
paintHeard();

// ── The device: the screen and the copy for use without a network ────────────
// The screen is kept on from a sign of the player until ten minutes after the last one
// (src/platform/awake.js). Opening the app is the first sign.

const awake = createKeepAwake(browserAwakeDevice());
// Settings say what draws the music and how long its work took here; read when Settings open.
const paintNotation = () => {
  el('settings-notation').textContent = notationText(notation.timings());
};
onOpen.technical.push(paintNotation);
paintNotation();

// Settings say what the marks of practice took here, and offer the last run as a file: the
// events of the input and what the engine made of them, which the tests can replay
// (src/engine/recorder.js). Read when Settings open.
/** The run that can be saved: the one being played, once a key was struck in it, or the last one left behind. */
const runToSave = () => {
  const run = session?.recording() ?? null;
  return run && (run.decisions.length > 0 || !keptRun) ? run : keptRun;
};
const paintPractice = () => {
  el('settings-delay').textContent = delayText(delays);
  const run = runToSave();
  el('settings-run').textContent = lastRunText(
    run && {
      title: run.piece.title,
      steps: run.decisions.filter((decision) => decision.type === 'step').length,
      wrong: run.caps.wrongNotes === 'none' ? null : run.decisions.filter((decision) => decision.type === 'wrong').length,
      through: run.decisions.at(-1)?.type === 'finished',
      ...(run.mode === 'time' ? { timing: timingOf(run.decisions) } : {}),
    },
  );
  button('settings-run-save').hidden = run === null;
};
onOpen.technical.push(paintPractice);
paintPractice();
button('settings-run-save').addEventListener('click', () => {
  const run = runToSave();
  if (!run) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`${JSON.stringify(run, null, 1)}\n`], { type: 'application/json' }));
  link.download = sessionFileName(run.piece.id, new Date());
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
});

const paintScreen = () => {
  el('settings-screen').textContent = screenText(awake.status());
};
awake.onStatus(paintScreen);
paintScreen();
for (const type of ['pointerup', 'click', 'keydown']) {
  document.addEventListener(type, () => awake.activity(true), { passive: true });
}
input.onEvent((event) => {
  if (event.type === 'on') awake.activity();
});
awake.activity();

const offline = createOffline();
const paintColophon = () => {
  el('colophon').textContent = colophonText(VERSION, offline.status());
};
offline.onStatus(paintColophon);
paintColophon();
// Whose work the app is made of, and under which licences: said once, on the technical page.
el('credits').replaceChildren(...CREDITS.map((line) => Object.assign(document.createElement('li'), { textContent: line })));

// ── Start ────────────────────────────────────────────────────────────────────

new ResizeObserver(draw).observe(systems);
window.addEventListener('resize', draw);
// For the smoke test and for a look from the tablet's console: what the renderer's work took, and the model.
Object.assign(window, { pianoNotation: notation, pianoScore: null });
if (typeof first === 'string') showNote(pieceFailedText(first));
else showPiece(first);
draw();
// A backup was read a moment ago and the app started anew with it: Settings say what was read.
try {
  const said = window.sessionStorage.getItem(DATA_NOTE);
  if (said) {
    window.sessionStorage.removeItem(DATA_NOTE);
    showView('settings');
    data.message = said;
    void paintData().then(() => el('settings-data').scrollIntoView({ block: 'nearest' }));
  }
} catch {
  // No session storage: nothing was left to say.
}
// The cable is listened to from the start; the microphone once the cover is gone (above).
if (input.id === 'sound') cover.whenGone(listenWhileShown);
else void input.start();
// The copy is made after the page is up: on a first visit its requests would compete with the page's own.
if (document.readyState === 'complete') void offline.start();
else window.addEventListener('load', () => void offline.start(), { once: true });
