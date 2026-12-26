/**
 * The app: opens a piece, starts the input and wires the shell (index.html) together.
 *
 * The page shows one piece at a time: a file of the app's own (`/scores`) or one the player
 * added from the device (the contents page). Its bytes are read into the score model
 * (src/score/) and drawn by the notation renderer, both from the same text, so a note of the
 * model is a note on the page.
 *
 * In Practice a session (src/engine/session.js) follows the playing: it is told the input's
 * events and says where the music waits and what was played, and the page shows it (the wash,
 * the receded notes, a wrong key beside the right one, the keys to press on the keyboard strip,
 * the page turned when the playing reaches its end); the keyboard strip and the
 * fingers worked out for the notes go with it. In Play the page is plain while the player
 * plays, and says afterwards how it went. A lesson may have more or less of this on the page.
 * A passage can be looped in Practice.
 *
 * The score's page is the whole screen (docs/UI.md §3): the tempo, the title and the
 * word *Menu* over the music, the keyboard strip and one row at the foot under it. What is
 * chosen for practising is chosen in Settings; the title opens the Library.
 */

import { following } from './engine/accompany.js';
import { createAgain } from './engine/again.js';
import { listenPlan } from './engine/listen.js';
import { cleanPass, endMoved, sentOn } from './engine/loop.js';
import { createSession } from './engine/session.js';
import { createAudioSource } from './input/audio.js';
import { soundFile } from './input/sound-file.js';
import { shapeOf } from './input/note-ear.js';
import { learnedKeys } from './input/notes.js';
import { createMidiSource } from './input/midi.js';
import { createScriptedSource } from './input/scripted.js';
import { createInputSwitch, inputFor } from './input/switch.js';
import { OFF_PITCH, offPitch, pitchOfA, tuningOf } from './input/tuning.js';
import { createClicker } from './output/click.js';
import { createMidiOut } from './output/midi-out.js';
import { createPiano } from './output/piano.js';
import { SAMPLE_FILES } from './output/piano-samples.js';
import { browserAwakeDevice, createKeepAwake } from './platform/awake.js';
import { createOffline } from './platform/offline.js';
import { SIZE_PERCENT, sizeRolled, sizeStep, STAFF_SPACE_PX } from './render/box.js';
import { days, lastRuns, pieceStats, runRecord } from './progress/runs.js';
import { createNotation } from './render/notation.js';
import { fingersToTell, handRows, suggestFingering } from './score/fingering.js';
import { expectedPitches, nextExpectedStep, previousExpectedStep } from './score/model.js';
import { withFingerings } from './score/musicxml.js';
import { perfectPerformance } from './score/performance.js';
import { pitchName } from './score/pitch.js';
import { momentsBy, musicTime } from './score/tempo.js';
import { backupFileName, makeBackup, readBackup } from './storage/backup.js';
import { BUNDLED, bundledPiece, COUNTRIES, FIRST_PIECE, LEVELS } from './storage/bundled.js';
import { barCount, createLibrary, readPieceFile, tooLarge } from './storage/library.js';
import { openDatabase } from './storage/database.js';
import { openPieceStore } from './storage/piece-store.js';
import { openRunStore } from './storage/run-store.js';
import { createFingerStore, fingersFor } from './storage/fingers-store.js';
import { createGuideStore, createLoopTold, createTermsAccepted } from './storage/guide-store.js';
import { createNotesStore, notesText } from './storage/notes-store.js';
import { browserStorage, createSettings, handsAsked, layered } from './storage/settings.js';
import { createCourseStore } from './storage/course-store.js';
import { createFoldsStore } from './storage/folds-store.js';
import { LONG_PIECE, neighbours, stepOf } from './course/course.js';
import { atAnEnd, passagePlayed, passagesOf, stretchesOf } from './course/passages.js';
import { touchPlayed } from './course/touch.js';
import { afterDrill, afterFirstRound, afterLearn, afterPassage, afterRead, afterRun, begunAt, doneBy, drilledOf, drillsOf, isDone, partNext, passagesOpen, pieceOf, playing as playingStep, rungAt, rungOf, rungsOf, viewFor } from './course/progress.js';
import { createCalibrationPage } from './ui/calibration.js';
import { createContents } from './ui/contents.js';
import { createCover } from './ui/cover.js';
import { createGuide } from './ui/guide.js';
import { createKeyboard } from './ui/keyboard.js';
import { compassOf, wrongKeys } from './ui/keys.js';
import { layoutKind } from './ui/layout.js';
import { createCourse } from './ui/course.js';
import { createLesson } from './ui/lesson.js';
import { createManual, drawWords } from './ui/manual.js';
import { inline } from './ui/manual-text.js';
import { createReading } from './ui/reading.js';
import { createSpectrum } from './ui/spectrum.js';
import { atTempoText, backupFailedText, backupSavedText, barRangeText, calibrationFileName, calibrationSavedText, clearAskText, clearedText, clips, countInText, courseRunText, nextRungWord, CREDITS, fileFailedText, heardFileName, heardNowText, heardSavedText, heardText, inputStatusText, inputTroubleText, keptText, learnedText, LOOP_OFF, loopBarText, loopNoteText, notationFailedText, NOTHING_TO_REVIEW, notKeptText, OFF_PITCH_TEXT, passageText, passageWord, passText, pieceFailedText, playsNoteText, restoredText, readOnText, REVIEWING, reviewText, runEndText, runSavedText, sessionFileName, sizeText, tempoText, soundStatusText, stepTempo, TEMPO_PERCENT, tempoBpm, tempoNoteText, unreadText, tuningNoteText, tuningValueText, offPitchText, offlineText, versionText } from './ui/text.js';
import { readSwipes } from './ui/swipe.js';
import { createTouch, HOLD_MS, SLOP_PX } from './ui/touch.js';
import { createWheel, REST_MS } from './ui/wheel.js';
import { writeTitle, writeWord } from './ui/words.js';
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

/**
 * The settings in effect: the player's own, and over them, while a step's piece is open from
 * the course, the course's view of it (src/course/progress.js, `viewFor`). The course's view
 * changes nothing of the player's own (src/storage/settings.js, `layered`).
 */
const settings = layered(createSettings(browserStorage()));
/** The fingers the player set, by piece (docs/UI.md §4, *Fingering*). */
const fingerStore = createFingerStore(browserStorage());
/** Where the player stands in the course (docs/UI.md §9). */
const courseStore = createCourseStore(browserStorage());
/** What stands open on the Library's page and on the course's: each opens as it was left. */
const folds = createFoldsStore(browserStorage());
// A step's piece open in the course's view when the app was last closed: its view is laid before the first piece is read.
{
  const id = courseStore.state().playing;
  const step = id === null ? undefined : stepOf(id);
  if (step && pieceOf(step)) settings.lay(viewFor(step, rungOf(courseStore.state(), step)));
}
/** The parts of a step, as the foot of its piece names them. */
const PART_NAME = { learn: 'Learn', drill: 'Drill', play: 'Piece' };
/** Whether the last run of the step's piece passed a rung, until the next rung or another piece is opened. */
let coursePassed = false;
/** The record last judged for the course: a run noted again is not judged twice. */
let courseJudged = '';
/** What the last run of the step's piece fell short of, as the foot says it; empty where it passed, or was practice. */
let courseFell = '';
/** What the run at a tempo that passed was, as the foot says it; empty after any other. */
let courseKept = '';
/** What the foot says of the passage of a step's long piece that the run came to the end of last; null before the first, and once the run is begun anew. */
/** @type {{ which: number, right: boolean, said: string } | null} */
let passageEnded = null;

/**
 * What the app opens on: the score, or the course where the player was there last. On the very
 * first start, and whenever the guide's pages come first, it is the score.
 */
const FRONT = 'piano.front.v1';
const opensAt = (() => {
  try {
    const kept = window.localStorage.getItem(FRONT);
    return kept === 'course' ? 'course' : 'score';
  } catch {
    return 'score';
  }
})();
/** @param {'course' | 'score'} front */
function keepFront(front) {
  try {
    window.localStorage.setItem(FRONT, front);
  } catch {
    // Not kept: the next start is as the first one.
  }
}

/** The page of the menu that *Menu* opens: Settings the first time, and from then on the one that was open last. */
const MENU_PAGE = 'piano.menu.v1';
/** @type {'course' | 'contents' | 'settings'} */
let menuPage = (() => {
  try {
    const kept = window.localStorage.getItem(MENU_PAGE);
    return kept === 'contents' || kept === 'course' ? kept : 'settings';
  } catch {
    return 'settings';
  }
})();
/** @param {'course' | 'contents' | 'settings'} page */
function keepMenuPage(page) {
  menuPage = page;
  try {
    window.localStorage.setItem(MENU_PAGE, page);
  } catch {
    // Not kept: the next start begins at Settings again.
  }
}

/**
 * Said across a reload that another paper asked for (below, *The paper*): the app comes back at Settings, without its cover.
 */
const PAPER_NOTE = 'piano.paper-note';
/** Whether this load is the one another paper asked for. */
const paperAnew = (() => {
  try {
    const anew = window.sessionStorage.getItem(PAPER_NOTE) !== null;
    window.sessionStorage.removeItem(PAPER_NOTE);
    return anew;
  } catch {
    return false;
  }
})();

// The cover stands over the screen from the first frame, the music set under it, until it is touched or a key is pressed.
if (paperAnew) el('cover').hidden = true;
const cover = createCover(el('cover'));

// The guide (src/ui/guide.js; docs/UI.md §8, *The guide*): the pages after the cover. The
// first of them lies under the cover from the first frame, so that the cover turns away onto it.
// A start that another paper asked for is no new start: nothing of the guide is shown in it.
/** Whether the app is set up: until then the guide asks nothing of it. */
let appReady = false;
/** The text asked for on the Welcome before the app was set up. @type {string | null} */
let askedText = null;
const guide = createGuide({
  kept: createGuideStore(browserStorage()),
  terms: createTermsAccepted(browserStorage()),
  // What the music waits for is listened for once nothing lies over the page.
  shown: () => {
    if (!appReady) return;
    markAway();
    paintRun();
  },
  // The microphone is asked for once the last page is going, over the score.
  explained: () => appReady && listenWhileShown(),
  // A text named on the Welcome before the app is set up opens as soon as it is.
  read: (name) => {
    if (!appReady) askedText = name;
    else openReading(name, 'guide');
    return appReady;
  },
  uncovered: (then) => cover.whenGone(then),
});
if (paperAnew) guide.rest();
/** Whether the guide's pages came up at this start: the score follows them. */
const guided = !paperAnew && guide.start();

// ── The piece ────────────────────────────────────────────────────────────────
// The renderer is started first: its library loads while the piece is fetched and read.

/** @type {Piece | null} the piece on the page */
let piece = null;
/** Whether it has music for both hands: where it has, Settings have a row for the hands that play. */
let twoHands = false;
/**
 * The fingers of the piece on the page (src/score/fingering.js): a finger for every note struck (the file's, those the
 * player set, and for the others one that was worked out), by notehead, for the keyboard strip; the fingers the player
 * set; of those worked out the ones the page tells; where each hand's five fingers lie at every step; and whether any
 * finger is the file's or the player's (`firm`).
 * @type {{ fingering: Map<string, import('./score/fingering.js').Fingered>, set: Map<string, number>, told: Map<string, number>, rows: ReturnType<typeof handRows>, firm: boolean } | null}
 */
let worked = null;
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
/** Whether the piece is short and is drawn larger than the size chosen (src/render/box.js). */
let drawnLarger = false;
/** The size the player gave such a piece on its page, in percent: it holds until another piece is opened. Null: none. */
/** @type {number | null} */
let sizeHere = null;
/** @type {PageInfo | null} the page on screen */
let pageShown = null;
/** A page was turned by hand and is not on screen yet: the playing begins at its top once it is (below, *Practice*). */
let turnedByHand = false;
/**
 * While the app plays, a page turned by hand is only looked at: the playing and its marks stay
 * where they are. The page goes with the playing again once the playing reaches the page looked
 * at, and when it stops.
 */
let lookingAway = false;
/**
 * After a run was played through, a page turned by hand is only looked at: the marks stay. The
 * page the run ended on, kept while another is looked at; null otherwise. A key struck (or in
 * Play *Begin*) on another page begins the next run at that page's top.
 * @type {number | null}
 */
let endedOn = null;
/**
 * Practice, after a piece that was played through: what waits for its first notes (src/engine/again.js), and the last ones, which sound on.
 * @type {(ReturnType<typeof createAgain> & { sounding: readonly number[] }) | null}
 */
let again = null;
/**
 * The pages shown since the run began, each with the moment it came and the bar it begins at: in Play the page that
 * was open when the first key was struck says about where the run began.
 * @type {{ t: number, bar: number | null }[]}
 */
let pagesLooked = [];
/**
 * A run laid aside: while another page is looked at, or the app plays, the player's run stays as it is, and is taken up
 * again when the page it stands on comes back or the playing stops.
 * @typedef {{ session: ReturnType<typeof createSession>, bar: number, passes: { played: number, clean: number } }} LaidAside
 */
/**
 * The run whose page was turned away from by hand. The music waits at the top of the page shown, and a key played there
 * begins a run there and ends this one; its own page shown again before that, this one goes on.
 * @type {LaidAside | null}
 */
let left = null;
/** Set once the practice is wired up, further down. */
/** @type {(info: PageInfo) => void} */
let pageArrived = () => {};

const notation = createNotation(systems, {
  shown(info) {
    pageShown = info;
    pagesLooked.push({ t: performance.now(), bar: info.firstBarIndex });
    pageArrived(info);
    staffSpaceShown = info.staffSpacePx;
    drawnLarger = info.larger;
    systems.dataset.state = 'shown';
      systems.dataset.staffSpace = info.staffSpacePx.toFixed(2);
    el('page-number').textContent = String(info.page + 1);
    // In a lesson a piece of one page has no page number and no arrows (src/ui/style.css).
    el('page-number').closest('.foot')?.classList.toggle('one-page', info.pages === 1);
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
// cannot (Safari, so the iPad) or where the player chose it (*Technical*).

const scripted = new URLSearchParams(location.search).get('input') === 'script';
const hasMidi = typeof navigator.requestMIDIAccess === 'function';
const midi = scripted ? null : createMidiSource({ preferredId: settings.get('midiDeviceId') });
const sound = scripted ? null : createAudioSource();
sound?.select(settings.get('soundDeviceId'));
const inputs = midi && sound ? createInputSwitch([midi, sound], inputFor(settings.get('input'), { midi: hasMidi })) : null;
const input =
  inputs ??
  createScriptedSource(
    (firstScore ? perfectPerformance(firstScore) : []).map((event) => ({ ...event, t: event.t + 2000 })),
    { device: 'Played by the app', now: () => performance.now() },
  );
/** What the input says of itself, in the foot's words. */
const inputText = (named = false) => (input.id === 'sound' ? soundStatusText(input.status(), { named }) : inputStatusText(input.status(), input.label));

// ── Practice ─────────────────────────────────────────────────────────────────
// A session follows the playing in Practice while a piece is open. It begins at the
// top of the piece; a page turned by hand puts it at the top of that page, *From the beginning* at
// the beginning; a change of hands keeps its bar. Each of these begins a new run.
//
// In Play nothing follows the playing and the page shows nothing of it: the pages are
// turned by hand and only looked at. *Review* at the foot (or Space) ends the run and has it
// lined up with the music; the page then has what the run came to, until *Clear* (or Space)
// takes it away and a new run begins (below, *Play*).

/** @type {ReturnType<typeof createSession> | null} */
let session = null;
/** The hands it is asked of. @type {import('./score/model.js').Hands | null} */
let handsPlayed = null;
/** @type {Recording | null} the last run that was left behind with something played */
let keptRun = null;
/** @type {number[]} ms from a key to the frame that showed its mark, for the steps that moved the music on */
const delays = [];
const DELAYS_KEPT = 200;
/** @type {ReadonlySet<string>} */
const NOTHING_PLAYED = new Set();
/** A change that leaves the notes played as they are: the page is painted without going over all of them. @type {Change} */
const UNCHANGED = Object.freeze({ decisions: [], moved: false, added: [], cleared: false, wronged: false, halved: false, began: false, finished: false });

/** Whether the mode is Play: nothing follows the playing, and the page says afterwards how it went. */
const inPlay = () => settings.get('mode') === 'play';
/** The hands the music is asked of: in Play one hand chosen for Practice waits there, as the loop does. */
const handsNow = () => handsAsked(settings);
/** Whether a run in Play is counted in and has its click. */
const clicksOn = () => inPlay() && settings.get('click') === 'on';

const keyboard = createKeyboard(el('keyboard'));

/** The passage that is looped: bars counted from 0 along the file, both in it; null when none is. It is gone with its piece. */
/** @type {import('./engine/loop.js').BarRange | null} */
let loop = null;
/** The passage that is played: the loop belongs to Practice, and in Play it waits while the whole piece is played. */
const looping = () => (inPlay() ? null : loop);
/** The bars that were looped last, for the next *On*; null where there are none, or the player has put the music elsewhere since. */
/** @type {import('./engine/loop.js').BarRange | null} */
let loopKept = null;
/** How often the passage was played through since its playing was last begun, and how many of the last times were clean, one after the other. */
let passes = { played: 0, clean: 0 };
/** The bracket over the passage as the page was last told it: the same value while nothing of it changed. */
/** @type {{ first: number, last: number, mark: { bars: string[], label: string } } | null} */
let loopMark = null;

/** The bracket over the bars that are looped, for the page: a note of every bar, and the time through. */
function markOfLoop() {
  const passage = looping();
  if (!passage || !piece) return null;
  const label = passText(passes.played + 1);
  if (loopMark?.first !== passage.first || loopMark.last !== passage.last || loopMark.mark.label !== label) {
    const bars = piece.reading.bars.slice(passage.first, passage.last + 1).flatMap((bar) => bar.notes[0]?.ref ?? []);
    loopMark = { first: passage.first, last: passage.last, mark: { bars, label } };
  }
  return loopMark.mark;
}

/** The tempos where they changed, as the page was last told them: the same value for the same review. */
/** @type {{ of: object, marks: readonly { above: string, label: string }[] } | null} */
let tempoMarks = null;

/**
 * The tempo of a run reviewed in Play where it changed, for the page.
 * @param {import('./engine/session.js').Review | null} review
 */
function marksOfTempo(review) {
  if (!review) return NO_TEMPOS;
  if (tempoMarks?.of !== review) tempoMarks = { of: review, marks: review.sections.map(({ ref, bpm }) => ({ above: ref, label: tempoText(bpm) })) };
  return tempoMarks.marks;
}
/** @type {readonly { above: string, label: string }[]} */
const NO_TEMPOS = Object.freeze([]);

/** What the session's piece is, beside its recording: the printed bar of every step, and its score. */
/** @type {{ measures: number[], score: import('./score/model.js').Score } | null} */
let runPiece = null;
/** When the run that was noted last began, by the page's clock and by the calendar's: the same run noted again is the same record. */
/** @type {{ t: number, at: number } | null} */
let runClock = null;
/** The notes that are on their way into the browser's storage: the Library's records wait for them. */
let noted = Promise.resolve();

/** The runs the player dropped, by their id, since the app was opened: one that is still on and played further is not noted again. @type {Set<string>} */
const droppedRuns = new Set();
/** Those dropped since the Library was opened, by their piece: the last of each can still be kept. @type {Map<string, import('./progress/runs.js').RunRecord>} */
const justDropped = new Map();

/**
 * A run is noted for the records of practice (src/progress/runs.js): a small record of it is kept
 * in the browser's storage. Noted again (played on after the app was put away and come back
 * to), the record takes the place of itself. A run of under two steps is not kept.
 * @param {Recording | null} run
 * @param {ReturnType<typeof createSession> | null} [of]   the session that has the run
 */
function noteRun(run, of = session) {
  const began = run?.events[0];
  if (!run || !began || !runPiece) return;
  if (runClock?.t !== began.t) runClock = { t: began.t, at: Math.round(Date.now() - (performance.now() - began.t)) };
  // The tempo is as it was measured (its session still has the run that is noted), else as it was set.
  const bpm = of?.pace()?.bpm ?? null;
  const tempoPercent = bpm !== null ? Math.round((100 * bpm) / runPiece.score.meta.tempoBpm) : settings.get('tempoPercent');
  const record = runRecord(run, { at: runClock.at, tempoPercent, measures: runPiece.measures, bpm, of: of?.asks(), pulse: of?.pulse() });
  // Too little was struck to say anything of it.
  if (!record) {
    courseFell = '';
    return;
  }
  // One that cannot be written stays with the store, which tries again; Settings say so.
  if (!droppedRuns.has(record.id)) noted = noted.then(async () => (await runsReady).put(record)).catch(() => {});
  courseHeard(record, run);
}

/** The run that is on, and one that waits on another page, noted as far as they have come. */
function noteRunning() {
  if (left) noteRun(left.session.recording(), left.session);
  noteRun(session?.recording() ?? null);
}

/** A piece's last run is dropped: it counts for nothing any more. @param {string} id   the piece's */
async function dropRun(id) {
  const run = lastRuns((await keptNow()).runs).get(id);
  if (!run) return;
  droppedRuns.add(run.id);
  justDropped.set(id, run);
  try {
    await (await runsReady).remove(run.id);
  } catch (error) {
    droppedRuns.delete(run.id);
    justDropped.delete(id);
    contentsMessage = `The run could not be dropped: ${messageOf(error)}.`;
  }
  await paintContents();
}

/** The run of a piece that was dropped just now is kept after all. @param {string} id   the piece's */
async function keepDropped(id) {
  const run = justDropped.get(id);
  if (!run) return;
  justDropped.delete(id);
  droppedRuns.delete(run.id);
  await (await runsReady).put(run).catch(() => {});
  await paintContents();
}

/**
 * What the run was will be gone with the session: kept, for Settings to save, and noted for
 * the records in the Library. A run in which no key was struck (the keys of the pass before let go, at
 * the top of a loop) is not worth it.
 */
function keepRun() {
  // A run laid aside, for another page or for the app's playing, is over too: a new one begins.
  const aside = [left, listening?.aside?.run, listening?.aside?.left];
  left = null;
  if (listening) listening.aside = null;
  for (const of of [...aside.map((run) => run?.session ?? null), session]) {
    const run = of?.recording() ?? null;
    if (!run || run.decisions.length === 0) continue;
    keptRun = run;
    noteRun(run, of);
  }
}

/** @type {readonly [readonly number[], readonly number[]]} */
const NO_KEYS = Object.freeze(/** @type {const} */ ([[], []]));
/**
 * The keys the input is to listen for, and those that sound already: what the music waits for;
 * after a piece that was played through, what it begins again with, on the page it ended on or
 * on the one turned to since.
 * @param {import('./engine/session.js').View | null} view
 * @returns {readonly [readonly number[], readonly number[]]}
 */
function keysAsked(view) {
  if (!again || !session) return [view?.pitches ?? [], view?.sounding ?? []];
  if (performance.now() < again.opens) return NO_KEYS;
  const top = pageShown?.firstBarIndex ?? null;
  return [endedOn === null || notation.page() === endedOn || top === null ? again.pitches : session.firstAt(top), again.sounding];
}

/**
 * The page as the session has it, with the aids in effect (docs/UI.md §4): where the
 * music waits (a caret for *Quiet*, the wash otherwise), the notes played receded (not for
 * *Quiet*), the notes to play named (*Tutor*), the wrong keys beside the right ones, and the
 * keyboard strip (`paintStrip`); what the input is to listen for, and after the last step the
 * foot's line.
 * @param {Change} [change]   what an event changed; without it everything is looked at
 */
function paintRun(change) {
  const view = session?.view() ?? null;
  // The slip of fingers lies over a key of the step the music waits at: the music has moved on, or plays, and it is taken up.
  if (fingerSlip && (!view || view.step !== fingerSlip.step || listening)) showFingerSlip(null);
  const aids = settings.get('aids');
  notation.mark(
    {
      // In Play the page has no place, except while the app plays.
      now: inPlay() && !listening && !carried ? [] : (view?.now ?? []),
      played: aids === 'quiet' ? NOTHING_PLAYED : (view?.played ?? NOTHING_PLAYED),
      kept: view?.kept,
      struck: struckShown(view),
      system: handsNow() === 'both',
      position: aids === 'quiet' ? 'caret' : 'wash',
      names: aids === 'tutor' ? view?.names : undefined,
      wrong: view?.wrongs,
      steps: view?.marks,
      loop: markOfLoop(),
      tempos: marksOfTempo(view?.review ?? null),
    },
    change && !change.cleared ? (aids === 'quiet' ? [] : change.added) : undefined,
  );
  paintStrip(view);
  // While a page of the course is up, the input listens for what its drill asks (src/ui/lesson.js), while *Sound spectrum* is, for the key
  // asked for there; under a page of the guide and behind the pages of the menu the music waits for nothing.
  const asks = !listening && !guide.up() && !el('practice').hidden;
  if (el('lesson').hidden && !onSoundPage()) input.expect(...(asks ? keysAsked(view) : NO_KEYS));
  const through = view?.finished ?? false;
  const counting = countText();
  // The foot's line is there only while a run has something to say: the bar counted in, how
  // often a looped passage was played through, and after the last step what the run was.
  let note = '';
  if (view && !view.started) passageEnded = null;
  if (passageEnded && courseStep()) note = passageEnded.said;
  else if (view && through && courseFell !== '' && courseStep()) note = courseFell;
  else if (view && through) note = courseKept !== '' && courseStep() ? courseKept : view.review ? reviewText(view.review) : runEndText(input.caps.wrongNotes === 'none' ? null : view.wrong, session?.pace()?.bpm ?? null);
  else if (inPlay()) note = reviewing ? REVIEWING : counting !== '' ? counting : reviewNote;
  else if (loop) note = loopNoteText(passes);
  const foot = /** @type {HTMLElement} */ (el('run-note').closest('.foot'));
  if (through) foot.dataset.run = 'through';
  else if (count?.on) foot.dataset.run = 'on';
  else if (note !== '') foot.dataset.run = 'loop';
  else delete foot.dataset.run;
  el('run-note').hidden = note === '';
  if (el('run-note').textContent !== note) el('run-note').replaceChildren(...sayInParts(note));
  paintNext();
  paintTrouble();
  paintCourseWords();
  paintTempo();
  // The transport. In Practice *From the beginning* and *Listen*. In Play, with the click on, *Begin* (*Stop* while the
  // bar is counted in or the click goes on), then *Listen* and *Review* (*Clear* once the run is reviewed). *Listen* is
  // there wherever the app has something to play on; while the app plays the others are put away.
  const clicking = count?.on === true;
  button('from-the-top').hidden = inPlay();
  button('begin').hidden = !clicksOn() || !view || listening !== null;
  wordOf('begin').textContent = clicking ? 'Stop' : 'Begin';
  button('begin').toggleAttribute('data-on', clicking);
  // A new tune of the course is read, not heard first.
  button('listen').hidden = !view || clicking || !(piano.supported || midiOut.supported) || courseReads();
  wordOf('listen').textContent = listening ? 'Stop' : 'Listen';
  button('listen').toggleAttribute('data-on', listening !== null);
  button('review').hidden = !inPlay() || !view || listening !== null;
  button('review').disabled = reviewing || counting !== '';
  wordOf('review').textContent = through ? 'Clear' : 'Review';
  button('review').toggleAttribute('data-on', through);
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoSession: session, pianoLoop: { range: looping(), ...passes } });
}

/**
 * The foot's line, each of its counts in one piece with the dot after it: a narrow foot breaks the line between them, not within (*1* / *late*).
 * @param {string} line @returns {(string | HTMLElement)[]}
 */
const sayInParts = (line) =>
  line.split(/(?<= ·) /).flatMap((words, i) => {
    const part = document.createElement('span');
    part.textContent = words;
    return i === 0 ? [part] : [' ', part];
  });

/**
 * The keyboard strip as the session has it: the keys to strike, the keys that are down, the
 * fingers of both over the keys with the hands they belong to, and the keys struck that the
 * music did not ask for (docs/UI.md §4, *Keys*).
 * @param {import('./engine/session.js').View | null} [view]
 */
function paintStrip(view = session?.view() ?? null) {
  const aids = settings.get('aids');
  // The strip has a finger for every key: the file's, and where it has none the one worked out. A lesson's view may leave
  // out those worked out, or all of them.
  const fingers = settings.get('fingering');
  const numbered = (/** @type {readonly import('./ui/keys.js').StripKey[]} */ keys) => (fingers === 'suggested' ? keys : keys.map((key) => (fingers === 'printed' && !key.suggested ? key : { ...key, finger: null })));
  // Where a clock says when the notes come (the app plays), every key that is down has the moments its note
  // begins and ends, and its finger leaves by them; a key to strike is down from the moment of its note. In Practice the
  // player leads and there is no clock: a key to strike keeps its finger until it is struck, and a key kept down keeps its
  // dot while the music waits within its note, as the score has it (`held`), whatever the player's pace.
  const clock = listening && session ? momentsBy(session.time, listening.clock) : null;
  const strikes = clock !== null;
  // A key kept down has a filled dot for as long as its note lasts; one the run did not strike (begun again in the middle of
  // its note), an open one: the player is to hold it down.
  /** @type {import('./ui/keys.js').StripKey[]} */
  let marked = [...(view?.before ?? []).map((key) => ({ ...key, held: true, open: true })), ...(view?.held ?? []).map((key) => ({ ...key, held: true })), ...(view?.keys ?? []).map((key) => ({ ...key, held: key.struck ?? false }))];
  if (listening && clock && session && view) {
    const { began } = listening;
    const moment = clock.momentOf;
    // Keys struck before the playing began were not struck: the app's playing begins where it was asked to.
    const spans = session.spans(view.step, clock.quarterAt(performance.now()), began);
    marked = spans.map((span) => {
      // A key still down when it is to be struck again: its new finger waits until the old one has left.
      const down = span.held ? undefined : spans.find((other) => other.held && other.pitch === span.pitch);
      const key = { pitch: span.pitch, finger: span.finger, ...(span.suggested ? { suggested: true } : {}), held: span.held, after: down ? moment(down.until) : undefined };
      return span.held || strikes ? { ...key, on: moment(span.from), off: moment(span.until) } : key;
    });
  }
  // The row of fingers is there with the fingers: all of them with their hands, or the printed ones where the piece has any.
  const row = worked !== null && (fingers === 'suggested' || (fingers === 'printed' && worked.firm));
  const hands = handsNow();
  /** @type {(readonly number[])[]} */
  const rows = [];
  // In Play the music has no place, except while the app plays: no hand lies anywhere.
  if (worked && view && view.step >= 0 && fingers === 'suggested' && (listening || !inPlay())) {
    for (const hand of /** @type {const} */ (['L', 'R'])) {
      const lies = hands === 'both' || hands === hand ? worked.rows[hand][view.step] : null;
      if (lies) rows.push(lies);
    }
  }
  keyboard.show(numbered(marked), {
    names: aids === 'lettered' || aids === 'tutor',
    strikes,
    fingers: row,
    rows,
    // Of a chord half struck, the keys still missing.
    next: (view?.keys ?? []).filter((key) => !key.struck),
    wrong: astray,
  });
}

/** A session for the piece on the page as the settings are, at the top of the piece; or none (no piece). */
function sessionOfPiece() {
  if (!piece) return null;
  const range = looping();
  return createSession({
    app: VERSION,
    piece: { id: piece.id, title: piece.reading.score.meta.title || piece.title },
    score: piece.reading.score,
    ...(worked ? { fingers: worked.fingering } : {}),
    bars: piece.reading.bars,
    hands: handsNow(),
    caps: capsNow(),
    input: inputText(true),
    mode: settings.get('mode'),
    ...(range ? { range } : {}),
  });
}

/**
 * A new session for the piece on the page.
 * @param {number | null} [bar]   where its run begins, counted from 0 along the file; the top of the piece without it
 */
function newSession(bar = null) {
  keepRun();
  quietRun();
  session = sessionOfPiece();
  handsPlayed = handsNow();
  runPiece = piece ? { measures: piece.reading.score.steps.map((step) => step.measure), score: piece.reading.score } : null;
  if (session && bar !== null) session.startAt(bar);
  paintRun();
}

/** A new run from the beginning of the piece, on its first page. */
function fromTheTop() {
  if (!session) return;
  keepRun();
  quietRun();
  session.fromTheTop();
  const top = looping()?.first ?? 0;
  placedByHand(top);
  turnedByHand = false;
  notation.showBar(top);
  paintRun();
}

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

pageArrived = (info) => {
  // In Play the tempo mark is that of the page shown.
  paintTempo();
  // Another page looked at after the end: a run would begin with its first notes.
  if (again) paintRun(UNCHANGED);
  if (!turnedByHand) return;
  turnedByHand = false;
  if (!session || info.firstBarIndex === null) return;
  // On a page that has none of the bars last looped the next loop is a new one.
  if (loopKept && notation.pageOf(loopKept.first) !== info.page && notation.pageOf(loopKept.last) !== info.page) loopKept = null;
  if (left && notation.pageOf(left.bar) === info.page) {
    // The page the run stands on is back, and no key was played on another: the run goes on.
    const run = left;
    left = null;
    quietRun();
    takeUp(run);
  } else {
    // The run waits on its page. The music waits at the top of this one, for a run that begins with the first key played.
    const run = left ?? laidAside();
    if (!run) keepRun();
    quietRun();
    session = sessionOfPiece();
    session?.startAt(info.firstBarIndex);
    left = run;
  }
  paintRun();
};

/** The run that is on, to be laid aside; null where the music stands nowhere (played through). @returns {LaidAside | null} */
function laidAside() {
  const bar = session?.view().bar ?? null;
  return session && bar !== null ? { session, bar, passes } : null;
}

/** A run laid aside goes on where it was, with its notes played and its marks. @param {LaidAside} run */
function takeUp(run) {
  session = run.session;
  passes = run.passes;
  // A finger set meanwhile is this run's too.
  if (worked) session.finger(worked.fingering);
}

/** A key was played on the page turned to: the run that waited on another page is over, and noted. */
function endLeft() {
  if (!left) return;
  const run = left.session.recording();
  if (run && run.decisions.length > 0) noteRun(run, left.session);
  left = null;
}

/**
 * What an event changed is put on the page.
 * @param {Change} change
 * @returns {boolean} whether the music moved
 */
function show(change) {
  if (!session) return false;
  passageHeard(change);
  // A passage that is looped is played again when it was played through.
  if (change.finished && looping() && session.view().steps > 0) {
    passEnded();
    return true;
  }
  if (change.finished) {
    quietRun();
    endedOn = notation.page();
    endsRun(change);
    // Played through: noted now, and not only when the music is put somewhere else (the app may be closed first).
    noteRun(session.recording());
  }
  if (!change.moved) {
    // A wrong key moves nothing, and is drawn beside the note that is waited for.
    if (change.wronged || change.added.length > 0 || change.finished) paintRun(change);
    if (change.halved) paintHalf();
    return false;
  }
  const view = session.view();
  // The playing turns the page: the bar the music is at is shown.
  if (view.bar !== null) followTo(view.bar);
  paintRun(change);
  return true;
}

/**
 * How long a chord may be struck in part before the page shows it, in ms. The keys of a chord
 * never come at the same moment, and a page that greyed the first of them for that instant
 * would flicker with every chord. A guess, untested on device.
 */
const HALF_MS = 350;
/** @type {{ since: number, timer: ReturnType<typeof setTimeout> } | null} since when a part of the chord waited for is held */
let heldPart = null;

/**
 * Of the notes to play now, those that recede already: their keys are held, and the music
 * waits for the rest of the chord. So what is missing is what is still black.
 * @param {import('./engine/session.js').View | null} view
 * @returns {ReadonlySet<string>}
 */
function struckShown(view) {
  if (heldPart && (!view || view.struck.length === 0)) {
    clearTimeout(heldPart.timer);
    heldPart = null;
  }
  return view && heldPart && !listening && settings.get('aids') !== 'quiet' && performance.now() - heldPart.since >= HALF_MS ? new Set(view.struck) : NOTHING_PLAYED;
}

/** A key of the chord waited for was struck, or let go before the chord was there: the strip has it at once, the page after a moment. */
function paintHalf() {
  const view = session?.view() ?? null;
  if (view && view.struck.length > 0 && !heldPart) {
    heldPart = { since: performance.now(), timer: setTimeout(() => paintRun(UNCHANGED), HALF_MS + 1) };
    paintStrip(view);
  } else paintRun(UNCHANGED);
}

/** How long a quarter note of the piece's main tempo takes at the tempo set. @param {import('./score/model.js').Score} score */
function msPerQuarterSet(score) {
  return 60_000 / ((score.meta.tempoBpm * settings.get('tempoPercent')) / 100);
}

/** How long a quarter note takes where the player leads (Practice) and the music waits: at the player's own tempo once it is measured, before that at the tempo set. */
function playerMsPerQuarter() {
  return 60_000 / (session?.tempoNow() ?? tempoBpm(session?.tempoAt() ?? 100, settings.get('tempoPercent')));
}

/**
 * A pass of the looped passage ended: it is counted, and the passage begins again, the music
 * waiting at its first notes at once.
 */
function passEnded() {
  if (!session || !loop) return;
  passes = { played: passes.played + 1, clean: cleanPass(session.view()) ? passes.clean + 1 : 0 };
  keepRun();
  session.fromTheTop();
  followTo(loop.first);
  paintRun();
}

/**
 * In Practice, with one hand practised and the other played by the app: when a step is
 * played, the app plays what the other hand has from there up to the next step waited for
 * (src/engine/accompany.js, `following`): the notes that stand with the step at once, those
 * between at the tempo. A step played sooner than that drops what was still to come.
 *
 * Untested on device: the app has not played a key of the piano.
 * @param {Change} change
 */
function followWith(change) {
  if (!session || !piece || settings.get('accompany') !== 'on' || handsNow() === 'both') return;
  const out = voice();
  if (out.device() === null) return;
  const msPerQuarter = playerMsPerQuarter();
  for (const decision of change.decisions) {
    if (decision.type !== 'step' || !('next' in decision)) continue;
    // From the step on, at the player's tempo, and slower or quicker where the page asks for it.
    const at = session.score.steps[decision.step]?.tQuarter ?? 0;
    const { momentOf } = momentsBy(session.time, { t0: performance.now(), startQuarter: at, msPerQuarter: msPerQuarter / session.time.shareAt(at) });
    out.follow(following(session.score, { hands: handsNow(), step: decision.step, next: decision.next }).map((note) => ({ ...note, t: momentOf(at + note.quarter) })));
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
  // A key struck while a page of the course is up is the drill's.
  if (!el('lesson').hidden) lesson.key(event);
  // A key let go is let go, whatever is on the screen and whoever plays.
  if (event.type === 'off') strayed({ type: 'off', pitch: event.pitch });
  // A key struck while another view or a page of the guide is up is not played to the score; what is let go is still let go.
  if (!session || (event.type === 'on' && (el('practice').hidden || guide.up()))) return;
  // While the app plays the piece nothing is asked of the player: what comes in (through the microphone, the app's own sound) is let pass.
  if (listening) return;
  // A key tried while the bar is counted in is no part of the run.
  if (event.type === 'on' && count && event.t < count.opens) return;
  if (event.type === 'on' && !inPlay()) beginOnPageLooked();
  for (const one of beginAgain(event)) take(one);
}

/** What was played is the session's, and what it changes is put on the page. @param {InputEvent} event */
function take(event) {
  if (!session) return;
  const change = session.feed(event);
  if (change.decisions.length > 0) endLeft();
  if (change.began && inPlay()) playBegan = event.t;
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
// With a rung of the course passed and another waiting (the piece at a tempo, a new tune), the next beginning is that one's.
button('from-the-top').addEventListener('click', () => {
  const step = courseStep();
  if (step && coursePassed && rungWaits(step)) void playStep(step);
  else fromTheTop();
});

// ── What the app sounds ──────────────────────────────────────────────────────
// The click of a run in Play, the piece when it is listened to, and the hand that is not
// practised. (Untested on device: no click has been heard.)

const clicker = createClicker();
/** The instrument, played by the app: the other hand in Practice (src/engine/accompany.js), and the piece when it is listened to. */
const midiOut = createMidiOut();
/**
 * The app's own piano sound (src/output/piano.js), for where there is no instrument on the
 * cable: it is played like one, through a scheduler of its own.
 */
const piano = createPiano({ files: SAMPLE_FILES });
const pianoOut = createMidiOut({ requestAccess: piano.supported ? piano.access : null });
void pianoOut.start();

/**
 * What the app plays on (*Technical › Plays through*): the instrument on the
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
 * their moments, where the music stood when it began, and the player's run, laid aside
 * meanwhile (with the run left on another page, if one was). In Play the run is over.
 */
/** @type {{ out: ReturnType<typeof createMidiOut>, steps: { step: number, t: number }[], next: number, end: number, began: number, clock: import('./score/tempo.js').MusicClock, frame: number, aside: { run: LaidAside, left: LaidAside | null } | null } | null} */
let listening = null;
/** Counts the runs begun: a review that was asked of the sound and is answered when another run is on is dropped. */
let runsBegun = 0;
/** Play by the cable: when the run's first key was struck; null before. */
/** @type {number | null} */
let playBegan = null;
/** Play: a review asked of the sound that is not there yet. */
let reviewing = false;
/** Play: what the foot says where a review found nothing; gone with the next run. */
let reviewNote = '';
/** Counts the times *Listen* was asked for: one that was asked for and overtaken while its sound was fetched does not begin. */
let listenAsked = 0;
/**
 * A run in Play that was counted in (*Begin*), until the next one begins.
 * @typedef {Object} Count
 * @property {{ t: number, beat: number }[]} clicks   the clicks before its first note, by their moments, each with its beat in the bar
 * @property {number} counted   how many of them have come
 * @property {number} opens     a key struck before this moment is not the run's
 * @property {number} first     the moment of its first note, where nothing is counted any more
 * @property {number} silent    the moment the last click has sounded
 * @property {boolean} on       the clicks go on
 * @property {import('./engine/beat.js').RunClick | null} beats   the clicks that go on through the run, which its notes are held against; null where they stop at the first note
 */
/** @type {Count | null} */
let count = null;
/** @type {ReturnType<typeof setTimeout> | null} until the next moment at which the count changes */
let countTimer = null;
/** How long before its first click a run is begun: the audio system needs a moment's notice, ms. */
const RUN_LEAD_MS = 200;
/** From the last click before the first note to that note, the share of the way after which a key struck is the run's: by then the click is over, also for a microphone that hears it. */
const OPENS_AFTER = 0.4;

/** Since the run began, the times at which the score was out of sight, ms: behind another page, or under one of the guide. @type {{ from: number, to: number }[]} */
let away = [];
/** The score has gone out of sight, or come back: noted, since what the microphone hears meanwhile is no part of the run. */
function markAway() {
  const open = away.at(-1)?.to === Infinity ? away.at(-1) : undefined;
  const gone = el('practice').hidden || guide.up();
  if (gone && !open) away.push({ from: performance.now(), to: Infinity });
  else if (!gone && open) open.to = performance.now();
}

/** The run's sound and its clock are stopped; the session is left as it is. A passage's passes are counted anew from here. */
function quietRun() {
  clicker.stop();
  midiOut.stop();
  pianoOut.stop();
  listenAsked += 1;
  if (listening) cancelAnimationFrame(listening.frame);
  listening = null;
  if (countTimer !== null) clearTimeout(countTimer);
  countTimer = null;
  count = null;
  // The strip's wrong keys belong to the run that was on: a new one begins without them, also where a key was never told as let go.
  astray = [];
  passes = { played: 0, clean: 0 };
  lookingAway = false;
  endedOn = null;
  again = null;
  // Play: what was played so far is no part of the run that begins now.
  runsBegun += 1;
  playBegan = null;
  reviewNote = '';
  pagesLooked = pageShown ? [{ t: performance.now(), bar: pageShown.firstBarIndex }] : [];
  away = [];
  markAway();
  sound?.run();
}

/**
 * A run played through, and another page looked at since: the next run begins at the top of
 * the page shown. On the page the run ended on the piece begins again with its first notes (`beginAgain`).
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

/** The piece was played through: from now on its first notes begin it again. @param {Change} change   what ended the run */
function endsRun(change) {
  const last = change.decisions.findLast((decision) => decision.type === 'step');
  if (!session || inPlay() || !last) return;
  const hands = handsNow();
  const pitches = expectedPitches(session.score, last.step, hands);
  again = { ...createAgain(session.score, { t: last.t, pitches, hands, caps: capsNow() }), sounding: pitches };
  // Where the piece begins with a key it ended with, that key is listened for a moment later.
  const { opens } = again;
  if (opens > performance.now()) setTimeout(() => again?.opens === opens && paintRun(UNCHANGED), opens - performance.now() + 1);
}

/**
 * The first notes of a piece that was played through are there: it begins again, as with *From the beginning*.
 * @param {InputEvent} event
 * @returns {readonly InputEvent[]} what the session is to be told: the strikes of those notes, or the event as it is
 */
function beginAgain(event) {
  const strikes = again?.feed(event);
  if (!strikes) return [event];
  fromTheTop();
  return strikes;
}

// ── Play ─────────────────────────────────────────────────────────────────────
// Nothing follows the playing: the keys of the run are kept as they come (by the cable in the
// session, through the microphone as the strikes of the sound, in the listening worker).
// *Review* lines all of it up with the music (src/engine/lineup.js) and puts what it came to
// on the pages; *Clear* takes that away, and the next run begins.
//
// With the click on (the tempo's slip), *Begin* counts one bar in at the tempo set. By the
// cable the click goes on through the run; through the microphone it stops at the first note,
// since the microphone would hear it. Nothing waits for the player or hurries them while they
// play; the review of a run by the cable says which notes were clearly before or after their
// click (src/engine/beat.js), and that of any other run where its tempo changed.
//
// Untested on device.

/** The beats counted before the run's first note, for the foot; empty once it has come. */
function countText() {
  const last = count?.on && performance.now() < count.first ? count.clicks[count.counted - 1] : undefined;
  return last ? countInText(last.beat) : '';
}

/** The count moves on: at every click before the first note, at that note, and when the clicks are over. */
function countOn() {
  countTimer = null;
  if (!count?.on) return;
  const now = performance.now();
  while (count.counted < count.clicks.length && /** @type {{ t: number }} */ (count.clicks[count.counted]).t <= now) count.counted += 1;
  const next = [count.clicks[count.counted]?.t ?? count.first, count.first, count.silent].find((t) => t > now);
  if (next === undefined) count.on = false;
  else countTimer = setTimeout(countOn, next - now);
  paintRun();
}

/**
 * *Begin*: a bar is counted in, and a run begins at the top of the page shown; after a review at the beginning of the piece, unless another page was
 * turned to since.
 */
function beginRun() {
  if (!session || !piece || !clicksOn() || reviewing || el('practice').hidden) return;
  const anew = session.view().finished && notation.page() === endedOn;
  const top = anew ? 0 : (pageShown?.firstBarIndex ?? 0);
  keepRun();
  quietRun();
  session.startAt(top);
  if (anew) notation.showBar(top);
  const note = session.score.steps[session.view().step];
  if (!note) return paintRun();
  const plan = session.clicks();
  const msPerQuarter = msPerQuarterSet(piece.reading.score);
  const t0 = performance.now() + RUN_LEAD_MS;
  // The bar counted in goes at the tempo the run begins at.
  const begins = t0 + (note.tQuarter - plan.startQuarter) * session.time.shareAt(note.tQuarter) * msPerQuarter;
  const clock = { t0: begins, startQuarter: note.tQuarter, msPerQuarter };
  const { momentOf } = momentsBy(session.time, clock);
  const clicks = plan.clicks.map((click) => ({ ...click, t: momentOf(click.quarter) }));
  // (A click on the first note's own beat comes with it.)
  const before = clicks.filter((click) => click.t < begins - 1);
  const last = before.at(-1)?.t ?? t0;
  const heard = input.id === 'sound' ? before : clicks;
  clicker.start(heard);
  count = { clicks: before, counted: 0, opens: last + OPENS_AFTER * (begins - last), first: begins, silent: Math.max(begins, heard.at(-1)?.t ?? begins), on: true, beats: null };
  if (heard === clicks) count.beats = { ...clock, until: count.silent };
  turnedByHand = false;
  countOn();
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoRun: { t0, msPerQuarter, startQuarter: plan.startQuarter, endQuarter: plan.endQuarter, clicks: () => clicker.sounded(), given: heard.length, first: begins } });
}

/** The click stops. While the bar is still counted in, no run has begun; after that the run goes on without it. */
function stopClick() {
  if (!count?.on) return;
  if (performance.now() < count.opens) quietRun();
  else {
    clicker.stop();
    if (countTimer !== null) clearTimeout(countTimer);
    countTimer = null;
    count.on = false;
    if (count.beats) count.beats = { ...count.beats, until: performance.now() };
  }
  paintRun();
}

const toggleRun = () => (count?.on ? stopClick() : beginRun());
button('begin').addEventListener('click', toggleRun);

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

/** The run is reviewed, and what it came to is on the pages. */
async function reviewRun() {
  if (!session || !piece || !inPlay() || reviewing || listening || session.view().finished || countText() !== '') return;
  const counted = count;
  stopClick();
  /** @type {import('./input/source.js').NoteEvent[] | undefined} */
  let heard;
  if (input.id === 'sound' && sound) {
    // The strikes of the run are asked of the listening; another run begun meanwhile is not this one.
    const run = runsBegun;
    reviewing = true;
    paintRun();
    heard = await sound.review(...compassAsked());
    reviewing = false;
    if (run !== runsBegun || !session || !inPlay()) return paintRun();
    // What was heard while the bar was counted in (the clicks, a key tried) is not the run's.
    if (counted) heard = heard.filter((strike) => strike.t >= counted.opens);
    // Nor is what was played while the score was out of sight.
    heard = heard.filter((strike) => !away.some(({ from, to }) => strike.t >= from && strike.t < to));
  }
  // The page that was open when the first key was struck says about where the run began; a run that was counted in began where it was put.
  const firstAt = counted ? null : heard ? heard[0]?.t : playBegan;
  const page = firstAt === undefined || firstAt === null ? undefined : (pagesLooked.findLast((looked) => looked.t <= firstAt) ?? pagesLooked[0]);
  if (page && page.bar !== null) session.beganAt(page.bar);
  const change = session.review(heard, counted?.beats);
  if (!change.finished) {
    reviewNote = NOTHING_TO_REVIEW;
    return paintRun();
  }
  endedOn = notation.page();
  noteRun(session.recording());
  paintRun(change);
}

/** The review is taken off the pages, and a new run begins; the page shown stays. */
function clearReview() {
  if (!session || !inPlay()) return;
  keepRun();
  quietRun();
  session.fromTheTop();
  paintRun();
}

const toggleReview = () => (session?.view().finished ? clearReview() : void reviewRun());
button('review').addEventListener('click', toggleReview);

// ── Listening: the app plays the piece ───────────────────────────────────────
// *Listen* plays from where the music waits to the end of the piece, or of the passage that
// is looped, at the tempo, and the mark goes along. It plays what is asked: both hands, or in
// Practice the one hand chosen; the other hand too where the app plays it while practising. Stopped
// (*Stop*, or a tap on the page) or played to the end, the music is back where it waited, and
// the player's run goes on. The pencil, carried while the app plays, puts the music where it
// is put down.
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
  if (now >= listening.end) return endListen();
  listening.frame = requestAnimationFrame(listenTick);
}

/**
 * The app stops playing: the music is back where it waited, on its page, and the player's run goes on.
 * @param {boolean} [here]   the music stays where the playing was, for the pencil that is carried from there: the player's run is over
 */
function endListen(here = false) {
  if (!listening) return;
  if (here) keepRun();
  const { began, aside } = listening;
  quietRun();
  if (aside) {
    takeUp(aside.run);
    left = aside.left;
  } else if (!here) session?.startAtStep(began);
  const bar = session?.view().bar ?? null;
  if (bar !== null) notation.showBar(bar);
  paintRun();
}

/**
 * The app plays from where the music waits; from the top after a piece that was played through.
 * @param {boolean} [here]   from where the pencil was put down, in Play too
 */
async function beginListen(here = false) {
  if (!session || !piece || el('practice').hidden) return;
  if (inPlay() && !here) {
    // The page has no place in Play: the app plays from the top of the page shown, and the run that was on is over.
    keepRun();
    session.startAt(pageShown?.firstBarIndex ?? 0);
  }
  if (session.view().step === -1) fromTheTop();
  // (Not `keepRun`: the player's run goes on when the playing stops, with its passes of a looped passage.)
  const looped = passes;
  quietRun();
  passes = looped;
  // From the touch that asked for it: sound may begin.
  piano.wake();
  const asked = listenAsked;
  const out = await readyVoice();
  const from = session?.view().step ?? -1;
  if (asked !== listenAsked || !session || !piece || from === -1 || out.device() === null) return;
  const plan = listenPlan(session.score, { hands: handsNow(), other: settings.get('accompany') === 'on', from });
  if (!plan) return;
  if (out === pianoOut) await piano.prepare(plan.notes.map((note) => note.pitch));
  if (asked !== listenAsked || !session) return;
  const msPerQuarter = msPerQuarterSet(piece.reading.score);
  const t0 = performance.now() + LISTEN_LEAD_MS;
  const clock = { t0, startQuarter: plan.startQuarter, msPerQuarter };
  const { momentOf } = momentsBy(session.time, clock);
  out.play(plan.notes.map((note) => ({ ...note, t: momentOf(note.quarter) })));
  turnedByHand = false;
  // The mark goes with the playing in a session of its own; the player's run waits as it is.
  const run = inPlay() ? null : laidAside();
  const aside = run ? { run, left } : null;
  if (aside) {
    left = null;
    session = sessionOfPiece() ?? session;
    session.startAtStep(from);
  }
  listening = { out, steps: plan.steps.map((step) => ({ step: step.step, t: momentOf(step.quarter) })), next: 0, end: momentOf(plan.endQuarter), began: from, clock, frame: requestAnimationFrame(listenTick), aside };
  paintRun();
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoListen: { t0, msPerQuarter, startQuarter: plan.startQuarter, endQuarter: plan.endQuarter, notes: plan.notes.length, on: out.device(), sounded: () => piano.sounded() } });
}

const toggleListen = () => (listening ? endListen() : void beginListen());
button('listen').addEventListener('click', toggleListen);
document.addEventListener('keyup', (event) => {
  // In a drill that asks how long a note is, the space bar let go is the key let go.
  if (event.key === ' ' && !el('lesson').hidden && lesson.takesSpace()) lesson.space(event.timeStamp || performance.now(), false);
});
document.addEventListener('keydown', (event) => {
  if (event.key !== ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
  // Held down, it goes on sending itself: in a drill of time that is one press.
  if (event.repeat) {
    if (!el('lesson').hidden && lesson.takesSpace()) event.preventDefault();
    return;
  }
  // In a drill of time of the course the space bar is the key that is played; on a page to read it is *Read aloud*, and *Stop*.
  if (!el('lesson').hidden && lesson.takesSpace() && !(event.target instanceof HTMLElement && event.target.closest('input, select, textarea'))) {
    event.preventDefault();
    // A control touched last does not take it too, when the key comes up.
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    lesson.space(event.timeStamp || performance.now(), true);
    return;
  }
  if (el('practice').hidden) return;
  // The space bar starts and stops, wherever the page has the focus: a control touched last
  // does not take it (Enter still presses a button). A field to write in keeps it.
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  event.preventDefault();
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
  // While the app plays the piece it stops the playing. In Practice, where no run is begun by
  // hand, it has the app play again from where the music waits. In Play it asks for the review,
  // and takes it away again; with the click on it first begins the run, and while the bar is
  // counted in it calls it off.
  if (listening) endListen();
  else if (countText() !== '') stopClick();
  else if (clicksOn() && ((session?.view().finished ?? false) || (!count && playBegan === null))) beginRun();
  else if (inPlay()) toggleReview();
  else if (!courseReads()) void beginListen();
});
// What goes on by itself stops where nobody watches.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopClick();
  endListen();
  calibration.away();
  // The app put away in the middle of a run: what was played so far is noted, since a tablet may not bring the page back.
  noteRunning();
});

/** What the input in use can do. */
function capsNow() {
  // In Play the sound of a run is asked which keys its strikes were: a wrong key is told.
  return inPlay() && input.id === 'sound' ? { ...input.caps, wrongNotes: /** @type {const} */ ('heuristic') } : { ...input.caps };
}

// ── Practice: the piano's tuning ─────────────────────────────────────────────
// Through the microphone the app looks for a key's partials where the piano has them. Where
// that is, it hears on the page *Calibration* (*Technical › Calibrate*; src/ui/calibration.js,
// src/input/calibration.js) from seven keys, one C in every octave, and, where the player goes
// on, from keys played one by one. The keys as they were measured are kept in the settings;
// where every key is listened for is drawn from them (src/input/tuning.js) and given to the
// listening once that page is left.
// A key that the music waits for, that sounds and is not taken, is measured too: when such
// keys agree that the piano is not where the app listens, the foot of the page says so.
// Nothing else comes of it: what the app listens by changes by a calibration alone, never by playing.
//
// The same seven keys teach the listening the piano's own notes (src/input/note-listening.js):
// their run begins the notes anew, and each of them is learned from its strike. While pieces are
// played nothing is learned. What was learned is kept on the device (storage/notes-store.js),
// not in the settings: it belongs to this piano and this device.
//
// Untested on device; no acoustic piano has been measured.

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
});

/** The curve the app listens by: that of the tuning kept, unless concert pitch was chosen over it; null: concert pitch. */
let tuned = settings.get('tuning')?.off ? null : tuningOf(settings.get('tuning'));
/** What the app listens by: the curve; null: concert pitch. */
const listenedBy = () => tuned?.tuning ?? null;
sound?.tune(listenedBy());

/** Keys that sounded and were not taken are forgotten once this many keys in a row were taken. */
const OFF_PITCH_FORGOTTEN_AFTER = 24;

/** @type {{ pitch: number, cents: number }[]} keys that were waited for, sounded and were not taken, the newest last */
let offKeys = [];
/** Keys taken since the last of them. */
let takenSince = 0;
/** @type {{ pitch: number, cents: number }[]} keys that were named without being waited for (*What the app heard of a key played now*), the newest last */
let namedKeys = [];
/** How far from where the app listens the piano lies by either, cents; null: nothing says that it does. */
let offPitchNow = /** @type {number | null} */ (null);

/** The row *Calibration* on the page *Technical*: there while the app listens through the microphone. */
function paintTuning() {
  if (appReady) paintHeardNow();
  el('settings-calibration-row').hidden = !sound || input.id !== 'sound';
  const kept = settings.get('tuning');
  const own = tuningOf(kept);
  // Concert pitch or the piano's own tuning, the one listened by underlined; until the piano was measured there is
  // nothing to choose. The measurement is kept whichever is chosen.
  el('tuning-pitch').hidden = own === null;
  el('tuning-only').hidden = own !== null;
  if (own) button('tuning-piano').textContent = tuningValueText(pitchOfA(own.line));
  for (const choice of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#tuning-pitch button'))) choice.setAttribute('aria-pressed', String((choice.dataset.value === 'piano') === (tuned !== null)));
  el('tuning-note').textContent = tuningNoteText(kept && own ? { cents: 1200 * Math.log2(pitchOfA(own.line) / 440), own: own.own.length, at: kept.at } : null, Date.now());
}

/** The keys that sounded and were not taken are forgotten: the app listens elsewhere now, or they are old. */
function forgetOffKeys() {
  offKeys = [];
  namedKeys = [];
  takenSince = 0;
  weighOffPitch();
}

/** A newcomer's first keys are enough where each was measured by itself: so few of them, named, say that the piano is off. */
const NAMED_OFF_LEAST = 3;
/** What the keys heard say of the piano's pitch is weighed again, and said where it has changed. */
function weighOffPitch() {
  const off = offPitch(offKeys, listenedBy()) ?? offPitch(namedKeys, listenedBy(), { least: NAMED_OFF_LEAST });
  if (off === offPitchNow) return;
  offPitchNow = off;
  paintTrouble();
  paintHeardNow();
}

/** The app listens by what is kept now: by its curve, or at concert pitch. */
function listenByKept() {
  const kept = settings.get('tuning');
  tuned = kept?.off ? null : tuningOf(kept);
  sound?.tune(listenedBy());
  forgetOffKeys();
}

/** The learned notes as they were before the seven Cs were begun, given back where their run comes to nothing. @type {import('./input/notes.js').Learned | null} */
let notesBefore = null;
/** The page *Calibration* (src/ui/calibration.js), from *Technical*. */
const calibration = createCalibrationPage({
  root: el('calibration'),
  kept: () => settings.get('tuning'),
  keep: (kept) => settings.set('tuning', kept),
  measure: (pitch, teaches) => sound?.measure(pitch, teaches),
  notes: {
    // The notes are learned anew from the seven Cs: the piano, or where the device stands, may have changed.
    begin() {
      notesBefore = notesNew ?? notesStore.get();
      sound?.useNotes(null);
    },
    giveBack() {
      saveNotes(notesBefore);
      sound?.useNotes(notesBefore);
    },
  },
  record: (on) => sound?.record(on),
  save: () => saveHeard({ calibration: settings.get('tuning') }),
});

sound?.onKey((key) => {
  if (key.run) {
    awake.activity();
    calibration.hear(key);
    return;
  }
  // On the page *Sound spectrum* keys are tried out: nothing is concluded from where they sound.
  if (onSoundPage()) return;
  // A key the music waits for sounded and was not taken: where it sounds is noted.
  offKeys = [...offKeys.slice(1 - 2 * OFF_PITCH.last), { pitch: key.pitch, cents: key.cents }];
  takenSince = 0;
  weighOffPitch();
});
// Keys taken one after the other: whatever was not taken before them no longer says anything.
input.onEvent((event) => {
  if (event.type !== 'on' || input.id !== 'sound' || (offKeys.length === 0 && namedKeys.length === 0)) return;
  takenSince += 1;
  if (takenSince >= OFF_PITCH_FORGOTTEN_AFTER) forgetOffKeys();
});
sound?.onLevel(calibration.level);
// Concert pitch, or the piano's own tuning as measured: the keys measured are kept either way.
for (const choice of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#tuning-pitch button'))) {
  choice.addEventListener('click', () => {
    const kept = settings.get('tuning');
    if (!kept) return;
    const listened = { ...kept };
    delete listened.off;
    settings.set('tuning', choice.dataset.value === 'concert' ? { ...listened, off: true } : listened);
    listenByKept();
    paintTuning();
  });
}
paintTuning();

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Home' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || el('practice').hidden) return;
  event.preventDefault();
  fromTheTop();
});

// ── The page ─────────────────────────────────────────────────────────────────

const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

/**
 * @param {boolean} [now]   the page is as it is to be: the music is laid out for it at once
 * @returns {boolean} whether the music is laid out anew for it
 */
function draw(now = false) {
  const kind = layoutKind({ width: window.innerWidth, height: window.innerHeight, finePointer: finePointer.matches });
  root.dataset.layout = kind;
  if (systems.clientWidth === 0) return false; // the practice view is not on screen
  // What the strip leaves to the music, whether it is there now or not.
  const room = systems.clientHeight + el('keyboard').offsetHeight - keyboard.room(systems.clientWidth);
  return notation.fit({ percent: sizeHere ?? settings.get('notationSize'), ...(sizeHere === null ? { keyboard: room } : {}), now });
}

/**
 * A page was turned by hand: while the app plays, after a run played through, and in Play it
 * is only looked at; otherwise the playing begins at its top.
 */
function turnedTo() {
  if (listening) lookingAway = true;
  else if (inPlay()) return;
  else if (session?.view().finished && !loop) endedOn ??= notation.page();
  else turnedByHand = true;
}

/** @param {number} by   a page turned by hand @returns {boolean} whether there was a page to turn to */
function turnPage(by) {
  const from = notation.page();
  const to = Math.min(Math.max(0, from + by), Math.max(0, (pageShown?.pages ?? 1) - 1));
  if (to !== from) turnedTo();
  notation.turnTo(to);
  return to !== from;
}

/** For so long after a key a swipe is no way out of a step's piece, ms: the player is playing. */
const PLAYED_MS = 3000;
/** Nor for so long after a page was turned: the finger that turned the last page may still be turning. */
const TURNED_MS = 800;
/** When a key was last struck, and a page last turned by a finger, ms. */
let struckAt = -Infinity;
let swipedAt = -Infinity;
input.onEvent((event) => {
  if (event.type === 'on') struckAt = performance.now();
});

/**
 * A finger drawn sideways across the score turns the page. Back from the first page of a step's
 * piece and on from its last it does what the word at that side of the foot does, as on
 * the step's other pages (`sideways` in src/ui/lesson.js); not while something is played.
 * @param {-1 | 1} by
 */
function swipePage(by) {
  const now = performance.now();
  if (turnPage(by)) swipedAt = now;
  if (swipedAt === now || !courseStep()) return;
  const playing = listening !== null || count?.on === true || now - struckAt < PLAYED_MS || (inPlay() && playBegan !== null && !session?.view().finished);
  if (!playing && now - swipedAt >= TURNED_MS) button(by < 0 ? 'course-back' : 'course-link').click();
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
// kept like every choice. A short piece is drawn larger than that, as far as its page has room;
// sized on the page it keeps the size it was given there, and the choice stays for all others.

/** The size on screen, in percent: what two fingers, a key or a roll of the wheel start from. */
const percentShown = () => (staffSpaceShown > 0 ? (staffSpaceShown / STAFF_SPACE_PX) * 100 : settings.get('notationSize'));

function paintSize() {
  const percent = settings.get('notationSize');
  el('size-value').textContent = sizeText(percent);
  button('size-smaller').disabled = percent <= SIZE_PERCENT.min;
  button('size-larger').disabled = percent >= SIZE_PERCENT.max;
}

/** @param {number} percent @returns {boolean} whether the music is laid out anew for it */
function setSize(percent) {
  const next = sizeStep(percent);
  if (next === settings.get('notationSize') && sizeHere === null) return false;
  sizeHere = null;
  settings.set('notationSize', next);
  paintSize();
  return draw();
}

/** Sized on the page: a short piece alone, any other piece with all of them. @param {number} percent @returns {boolean} whether the music is laid out anew for it */
function sizePage(percent) {
  if (!drawnLarger && sizeHere === null) return setSize(percent);
  const next = sizeStep(percent);
  if (next === (sizeHere ?? sizeStep(percentShown()))) return false;
  sizeHere = next;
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
  if (systems.dataset.state === 'shown') sizePage((drawnLarger || sizeHere !== null ? sizeStep(percentShown()) : settings.get('notationSize')) + by * SIZE_PERCENT.step);
});

// ── The pencil in the hand ───────────────────────────────────────────────────
// The mark of where the music waits can be put anywhere on the page shown: taken along by a
// finger (or the mouse), it goes to the note nearest the finger, in the line the finger is
// in, and the music waits there. The app's own playing (*Listen*) stops when the pencil is
// taken up and goes on from where it is put down. To reach another page, turn to it first.

/** Whether the fingers (or the mouse) did something since they came down that was not a tap. */
let gestured = false;
/** Whether the app was playing when the pencil was taken up, to go on when it is put down; null while it is not in the hand. */
/** @type {{ heard: boolean } | null} */
let carried = null;
/** The notes the practised hands are asked for, each with the steps it is played at (a repeat plays a note twice), for the session they were read from. */
/** @type {{ of: object | null, notes: Map<string, number[]> }} */
let askedNotes = { of: null, notes: new Map() };

/** @returns {Map<string, number[]>} */
function notesAsked() {
  if (!session) return new Map();
  if (askedNotes.of !== session) {
    const hands = handsNow();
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
  carried = { heard: listening !== null };
  if (carried.heard) endListen(true);
  else {
    keepRun();
    quietRun();
  }
}

/** The pencil goes to the note nearest a point of the screen. @param {number} x @param {number} y */
function carryTo(x, y) {
  // In Play there is no pencil on the page to carry.
  if (!session || !piece || (inPlay() && !listening && !carried)) return;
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
  placedByHand(session.view().bar);
  paintRun();
}

/** The pencil is put down: what was on when it was taken up goes on from there. */
function dropPencil() {
  const was = carried;
  carried = null;
  if (!was) return;
  turnedByHand = false;
  if (was.heard) void beginListen(true);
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
  placedByHand(bar);
  if (bar !== null && bar !== undefined) notation.showBar(bar);
  paintRun();
}

/** @param {'left' | 'right' | 'up' | 'down'} way @returns {number} the step the pencil goes to; -1 for none */
function stepToward(way) {
  if (!session) return -1;
  const { score } = session;
  const hands = handsNow();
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
  if (!session || !piece || systems.dataset.state !== 'shown' || (inPlay() && !listening && !carried)) return;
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
// does not pass the other: the passage keeps one bar at least. Held in the margin past the last
// bar of the page the end turns the page and goes on there, and the beginning, before the first
// bar, turns it back. A run that was on ends when the bracket is taken up. (Untested on device.)

/** The end of the bracket that is in the hand, with the passage as it was when it was taken up. */
/** @type {{ end: 'first' | 'last', from: import('./engine/loop.js').BarRange } | null} */
let bracketHeld = null;
/** How long an end of the bracket is held in the margin before the page turns under it, ms. A guess, untested on device. */
const EDGE_MS = 500;
/** @type {ReturnType<typeof setTimeout> | null} */
let edgeResting = null;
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

/** The bracket's end is in the margin no more: the page stays. */
function leaveEdge() {
  if (edgeResting !== null) clearTimeout(edgeResting);
  edgeResting = null;
}

/** The end of the bracket that is in the hand goes to the bar nearest a point of the screen. @param {number} x @param {number} y */
function carryBracket(x, y) {
  if (!bracketHeld || !loop || !session) return;
  stopClick();
  if (listening) endListen();
  const past = notation.pastAt(x, y);
  if (past === (bracketHeld.end === 'last' ? 1 : -1)) {
    edgeResting ??= setTimeout(() => {
      edgeResting = null;
      const to = notation.page() + past;
      if (bracketHeld && to >= 0 && to < (pageShown?.pages ?? 1)) notation.turnTo(to);
    }, EDGE_MS);
    return;
  }
  leaveEdge();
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
  leaveEdge();
  const was = bracketHeld;
  bracketHeld = null;
  if (!was || !loop) return;
  if (was.from.first !== loop.first || was.from.last !== loop.last) setLoop(loop);
  // Put down in the margin of another page, where it took no bar: the page with that end is back.
  else notation.showBar(loop[was.end]);
}

// ── A passage taken on the page ──────────────────────────────────────────────
// Two fingers at rest on two bars, or the mouse drawn from one bar to another, loop the bars
// from the one to the other (in Practice; in Play the page is played from and not worked on).
// The bracket stands over them at once and follows; the passage is taken when they let go.
// (Untested on device.)

/** The loop as it was before this one began to be taken; null where none is being taken. */
/** @type {{ loop: import('./engine/loop.js').BarRange | null } | null} */
let spanning = null;

/** The bracket stands over the bars from one point of the screen to another, for the time being. @param {{ x: number, y: number }} from @param {{ x: number, y: number }} to */
function spanLoop(from, to) {
  if (!session || inPlay()) return;
  if (carried) dropPencil();
  stopClick();
  if (listening) endListen();
  const bars = notesOfBars();
  const [a, b] = [from, to].map(({ x, y }) => bars.get(notation.barAt(x, y, bars) ?? ''));
  if (a === undefined || b === undefined) return;
  // A finger that rested on the bracket's end first has that no more.
  spanning ??= { loop: bracketHeld?.from ?? loop };
  leaveEdge();
  bracketHeld = null;
  const next = { first: Math.min(a, b), last: Math.max(a, b) };
  if (loop && next.first === loop.first && next.last === loop.last) return;
  loop = next;
  paintLoop();
  paintRun();
}

/** They let go: the bars under the bracket are looped, or the loop is as it was before. @param {boolean} taken */
function endSpan(taken) {
  const was = spanning;
  spanning = null;
  if (!was) return;
  if (taken) {
    setLoop(loop);
    return;
  }
  loop = was.loop;
  paintLoop();
  paintRun();
}

// ── Fingers on the page: a page turned, the notation sized, bars looped ──────
// What the fingers mean is read by src/ui/touch.js. They are read on the whole view, margins
// included: of two fingers that size the notation one easily lands beside the paper. A mouse is
// not a finger: it takes up what it is pressed on and loops the bars it is drawn across, and has
// the arrows, the keys and the wheel (below).

{
  const paper = el('practice');
  const touch = createTouch({ width: () => systems.clientWidth, loops: () => !inPlay() });
  /** @param {number} factor   the notation is shown so many times its size for the time being: no smaller and no larger than it can become */
  const tryScale = (factor) => {
    const now = percentShown();
    notation.scale(Math.min(SIZE_PERCENT.max / now, Math.max(SIZE_PERCENT.min / now, factor)));
  };
  /** @param {number} percent   the size to take. If it is the size there was, the page goes back to it; otherwise it stays as it was left until the music is laid out for the new size. */
  const takeSize = (percent) => {
    if (!sizePage(percent)) notation.scale(1);
  };

  /** @param {import('./ui/touch.js').Act | null} act */
  const perform = (act) => {
    if (!act) return;
    // Whatever the fingers did, it was not a tap.
    gestured = true;
    if (act.type === 'drop') return bracketHeld ? dropBracket() : dropPencil();
    if (act.type === 'take' || act.type === 'leave') return endSpan(act.type === 'take');
    if (systems.dataset.state !== 'shown') return;
    if (act.type === 'carry') {
      if (bracketHeld) carryBracket(act.x, act.y);
      else carryTo(act.x, act.y);
    } else if (act.type === 'span') {
      spanLoop(act.from, act.to);
    } else if (act.type === 'pass') {
      passLoop(act.by);
    } else if (act.type === 'toggle') {
      toggleLoop();
    } else if (act.type === 'turn') {
      swipePage(act.by);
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
  /** Where the mouse was pressed on the music, beside the pencil and the bracket: drawn from there it loops the bars it goes across. */
  /** @type {{ x: number, y: number } | null} */
  let mouseFrom = null;
  const mouseLetsGo = () => {
    mouseFrom = null;
    if (spanning) perform({ type: 'take' });
  };
  let resting = 0;
  /** @param {PointerEvent} event */
  const onMusic = (event) => event.target instanceof Element && systems.contains(event.target);
  paper.addEventListener('pointerdown', (event) => {
    const shown = systems.dataset.state === 'shown' && onMusic(event);
    // Only the first finger (or the mouse) takes something up; with a bracket in the hand a second finger changes nothing of what is held.
    const takes = finger(event) ? event.isPrimary : event.button === 0;
    const end = shown && takes && looping() ? notation.loopEndAt(event.clientX, event.clientY) : null;
    if (takes) bracketHeld = end && loop ? { end, from: { ...loop } } : null;
    const onPencil = end !== null || (shown && notation.onNow(event.clientX, event.clientY));
    if (!finger(event)) {
      gestured = false;
      if (!onPencil && shown && event.button === 0) mouseFrom = { x: event.clientX, y: event.clientY };
      if (!onPencil || event.button !== 0) return;
      mouseCarries = true;
    }
    const act = touch.down(point(event), onPencil);
    if (event.isPrimary) gestured = false;
    perform(act);
    clearTimeout(resting);
    if (!act && onMusic(event)) resting = window.setTimeout(() => perform(touch.hold()), HOLD_MS);
  });
  paper.addEventListener('pointermove', (event) => {
    if (finger(event) || mouseCarries) return perform(touch.move(point(event)));
    if (!mouseFrom || inPlay()) return;
    // Let go where the page did not hear of it, outside the window.
    if ((event.buttons & 1) === 0) return mouseLetsGo();
    const to = { x: event.clientX, y: event.clientY };
    if (spanning || Math.hypot(to.x - mouseFrom.x, to.y - mouseFrom.y) >= SLOP_PX) perform({ type: 'span', from: mouseFrom, to });
  });
  window.addEventListener('pointerup', (event) => !finger(event) && mouseFrom && mouseLetsGo());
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

/** @typedef {'hands' | 'paper' | 'input' | 'click' | 'accompany' | 'plays' | 'readLessons'} ChoiceKey */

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

bindChoices('readLessons', () => {});

// ── The tempo ────────────────────────────────────────────────────────────────
// The tempo stands where a tempo mark stands, at the top left of the page: the metronome mark,
// at the share of the piece's own tempo that was chosen. It is the tempo of the app's own
// playing (*Listen*), of the hand the app plays and of the click. A touch on it lays a slip
// under it with a step slower and a step faster, and in Play the choice whether the beats
// click. Nothing on the page says that the mark can be touched. In Practice, where the player leads, the mark gives the tempo played once it is
// measured (src/engine/pace.js), and the slip the tempo set.

/** The tempo as the page says it: on the mark and on the slip under it. */
function paintTempo() {
  const percent = settings.get('tempoPercent');
  // Where the music changes its tempo, that of its section: in Play the one at the top of the page shown.
  const own = session?.tempoAt(inPlay() && !listening ? (pageShown?.firstBarIndex ?? null) : null) ?? 100;
  const bpm = tempoBpm(own, percent);
  // In Practice the player leads: the mark gives the tempo played, once it is measured, in italic; the tempo set is on the slip.
  const played = playedTempo();
  const mark = `= ${played === null ? bpm : Math.round(played)}`;
  if (el('tempo-mark-value').textContent !== mark) el('tempo-mark-value').textContent = mark;
  button('tempo-mark').toggleAttribute('data-played', played !== null);
  button('tempo-mark').setAttribute('aria-label', played === null ? `Tempo: ${bpm} to the minute. Change it` : `Tempo played: ${Math.round(played)} to the minute; set: ${bpm}. Change it`);
  el('tempo-value').textContent = `= ${bpm}`;
  button('tempo-slower').disabled = percent <= TEMPO_PERCENT.min;
  button('tempo-faster').disabled = percent >= TEMPO_PERCENT.max;
  el('tempo-note').textContent = tempoNoteText(percent, own);
  el('tempo-click').hidden = !inPlay();
}

/**
 * Practice: the tempo the player plays at, quarter notes to the minute: of the latest steps while a run is on, of the
 * whole run once it is played through. Null before enough was played, and in Play.
 */
function playedTempo() {
  if (!session || inPlay()) return null;
  return session.view().finished ? (session.pace()?.bpm ?? null) : session.tempoNow();
}

/** @param {number} direction */
function changeTempo(direction) {
  // The click goes at the tempo it was begun at: another tempo ends it.
  stopClick();
  settings.set('tempoPercent', stepTempo(settings.get('tempoPercent'), direction));
  paintTempo();
}

button('tempo-slower').addEventListener('click', () => changeTempo(-1));
button('tempo-faster').addEventListener('click', () => changeTempo(1));
// Whether a run in Play is counted in and has its click: *Begin* comes to the foot, or goes.
bindChoices('click', () => {
  stopClick();
  paintRun();
});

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
  // Where a lesson hides the fingers a touch on the strip is what it is without them.
  if (wokeMicrophone || slipDismissed || gestured || listening || !session || settings.get('fingering') === 'hidden') return;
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
/**
 * The bar the music is at, where that is on the page shown; else the top of that page: after a
 * piece that was played through, and in Play, where a page turned by hand moves no place.
 */
function barNow() {
  const at = session?.view().bar ?? null;
  return at !== null && notation.pageOf(at) === notation.page() ? at : (pageShown?.firstBarIndex ?? at);
}
/** The hands that play, and whether the app plays the other one, in Settings: the rows are there where the piece has music for both. */
function paintHands() {
  pressChoice('hands', settings.get('hands'));
  el('settings-hands-row').hidden = !twoHands;
  paintAccompany();
}
/**
 * What only Practice has was chosen (one hand, the other one played by the app, a loop): from Play
 * the app goes there with it, from a lesson's run at a tempo to the lesson's piece in Practice.
 * @param {() => void} [begin]
 */
function toPractice(begin) {
  const bar = barNow();
  const step = courseStep();
  const rung = step && practisedFirst(step);
  if (step && rung !== null) layPractised(step, rung, settings.get('hands'));
  takeMode('practice', begin ?? (() => newSession(bar)));
}
// Another choice begins the music anew in its bar.
bindChoices('hands', () => {
  paintAccompany();
  if (session && inPlay() && settings.get('hands') !== 'both') toPractice();
  else if (!session || handsPlayed !== handsNow()) newSession(barNow());
});

// *Practice · Play* at the foot: the mode chosen is underlined. Another mode begins a new run, and the page keeps its place.
const modeWords = /** @type {NodeListOf<HTMLButtonElement>} */ (el('modes').querySelectorAll('button'));
function paintMode() {
  for (const word of modeWords) word.setAttribute('aria-pressed', String(word.dataset.value === settings.get('mode')));
  /** @type {HTMLElement} */ (el('modes').closest('.foot')).dataset.mode = settings.get('mode');
  // The keyboard strip is there in Practice, and in Play it is put away and the music has its room; a lesson's view may have
  // it otherwise. The fingers worked out for the notes go with Practice too; those the player set stay on the page.
  keyboard.shown(settings.get('keyboard') === 'shown');
  notation.fingering(settings.get('fingering'));
}
/** @param {import('./engine/recorder.js').Mode} mode @param {() => void} begin   the new run, in that mode */
function takeMode(mode, begin) {
  if (settings.get('mode') === mode) return begin();
  settings.set('mode', mode);
  paintMode();
  begin();
  // The keyboard strip came or went: the lines of music go to their new places (src/render/notation.js), and the words that begin and stop come as softly.
  draw(true);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelector('.transport')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-in' });
}
for (const word of modeWords) {
  word.addEventListener('click', () => {
    const mode = /** @type {import('./engine/recorder.js').Mode} */ (word.dataset.value);
    const bar = barNow();
    if (settings.get('mode') === mode) return;
    takeMode(mode, () => {
      // Back in Practice the bars that were looped there are looped again, and the music waits at their first notes.
      const passage = looping();
      newSession(passage?.first ?? bar);
      if (passage) notation.showBar(passage.first);
    });
  });
}
paintMode();

// ── The word beside the run's line ───────────────────────────────────────────
// While bars are looped it is *Loop off*. In a step of the course it names the part of a long
// piece that is to be played (`passageNext`); the words at the foot's two sides say the rest
// (`paintCourseWords`). The page suggests nothing else after a run (docs/UI.md §8, *After a
// run*): what to do next is the player's choice.

/** What the word does. */
let nextDoes = () => {};

function paintNext() {
  const word = button('run-next');
  word.hidden = true;
  if (!session || !piece || listening) return;
  if (looping()) {
    writeWord(word, LOOP_OFF, 'off');
    nextDoes = () => setLoop(null);
    word.hidden = false;
    return;
  }
  const step = courseStep();
  if (!step) return;
  // It comes after the end of a part, or while no run's line stands.
  const part = passageEnded || el('run-note').hidden ? passageNext(step) : null;
  if (!part) return;
  writeWord(word, `${passageWord(part, passageEnded?.which === part.which ? 'again' : passagesOpen(courseStore.state(), step).length === step.play?.passages?.length ? 'first' : 'next')} ›`);
  nextDoes = () => passageBegun(part.which);
  word.hidden = false;
}
button('run-next').addEventListener('click', () => nextDoes());

// ── A passage looped ─────────────────────────────────────────────────────────
// *Settings › Practice › Loop › On* (or the L key) takes the bar the music waits at and the
// one after it, or the bars that were looped last; the two steppers under it move its first and
// its last bar, and so does a finger that takes an end of the bracket on the page (above, *The
// loop's bracket in the hand*). Two fingers, the mouse and the keys take a passage on the page
// itself, send it on and put it away (above, *A passage taken on the page*, and below); *Loop
// off* at the foot puts it away too (`paintNext`). The session then keeps to these bars
// (src/engine/session.js), and when they are played through, they are played again
// (`passEnded`, above). The page draws a bracket over them. The passage is the piece's: another
// piece has none. It is Practice's too: in Play the whole piece is played, and the passage waits
// until Practice is back (`looping`).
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

/** An end of the loop moved by the keys, before the passage begins at its first bar (`moveEnd`). */
/** @type {ReturnType<typeof setTimeout> | null} */
let endResting = null;

/**
 * The passage is set, or given up: a new run, at its first bar, or where the music waited.
 * @param {import('./engine/loop.js').BarRange | null} next
 */
function setLoop(next) {
  const bars = piece?.reading.bars.length ?? 0;
  const here = barNow();
  if (endResting !== null) clearTimeout(endResting);
  endResting = null;
  // Given up, the bars are kept for the next *On* (`loopOn`).
  if (!next && loop) loopKept = loop;
  if (next && bars > 0) {
    const from = Math.min(Math.max(0, next.first), bars - 1);
    loop = { first: from, last: Math.min(Math.max(from, next.last), bars - 1) };
  } else {
    loop = null;
  }
  // In Play the whole piece is played: given up there, the passage is no longer waiting, and the run goes on.
  if (!loop && inPlay()) return paintLoop();
  toPractice(() => {
    newSession(loop ? loop.first : here);
    if (loop) notation.showBar(loop.first);
  });
  paintLoop();
  tellLoop();
}

/** The bars looped last are looped again; where there are none, the bar the music waits at and the one after it. */
function loopOn() {
  const here = barNow() ?? 0;
  setLoop(loopKept ?? { first: here, last: here + 1 });
}
function toggleLoop() {
  if (loop === null) loopOn();
  else setLoop(null);
}
/** The player put the music at this bar: where that is outside the bars looped last, the next loop is a new one. @param {number | null | undefined} bar */
function placedByHand(bar) {
  if (loopKept && bar !== null && bar !== undefined && (bar < loopKept.first || bar > loopKept.last)) loopKept = null;
}
/** The loop goes on to the bars after it, or back to those before. @param {-1 | 1} by */
function passLoop(by) {
  const next = loop && sentOn(loop, by, piece?.reading.bars.length ?? 0);
  if (next) setLoop(next);
}
button('loop-on').addEventListener('click', () => loop === null && loopOn());
button('loop-off').addEventListener('click', () => loop !== null && setLoop(null));
for (const [id, end, by] of /** @type {const} */ ([['loop-first-less', 'first', -1], ['loop-first-more', 'first', 1], ['loop-last-less', 'last', -1], ['loop-last-more', 'last', 1]])) {
  button(id).addEventListener('click', () => {
    const next = loop && endMoved(loop, end, by, piece?.reading.bars.length ?? 0);
    if (next) setLoop(next);
  });
}

// The loop by the keys, in Practice: L takes it and gives it up. With Shift the keys that move the
// pencil and turn the page are the loop's: ← and → move its end by a bar, ↑ and ↓ its
// beginning; Enter (or Page Down) sends it on to the next bars, Backspace (or Page Up) back.
// Without a loop an arrow takes one.
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'l' || event.ctrlKey || event.metaKey || event.altKey || event.repeat || el('practice').hidden || inPlay()) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  toggleLoop();
});
/** @type {Map<string, ['first' | 'last', -1 | 1]>} */
const END_KEYS = new Map([['ArrowRight', ['last', 1]], ['ArrowLeft', ['last', -1]], ['ArrowUp', ['first', -1]], ['ArrowDown', ['first', 1]]]);
document.addEventListener('keydown', (event) => {
  if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || el('practice').hidden || inPlay() || systems.dataset.state !== 'shown') return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  const end = END_KEYS.get(event.key);
  const by = TURN_KEYS.get(event.key);
  if (!end && by === undefined) return;
  event.preventDefault();
  if (end) moveEnd(...end);
  else if (!event.repeat) passLoop(by === 1 ? 1 : -1);
});
/** The page shows the end that moves; once the keys have rested as long as the pencil's do the passage begins at its first bar. @param {'first' | 'last'} end @param {-1 | 1} by */
function moveEnd(end, by) {
  if (!loop) return loopOn();
  const next = endMoved(loop, end, by, piece?.reading.bars.length ?? 0);
  if (!next) return;
  stopClick();
  if (listening) endListen();
  loop = next;
  notation.showBar(next[end]);
  paintLoop();
  paintRun();
  if (endResting !== null) clearTimeout(endResting);
  endResting = setTimeout(() => loop && setLoop(loop), PENCIL_REST_MS);
}

// The first time bars are looped, however they were, a page of the guide says how they are taken
// on the music itself (src/ui/guide.js, `loop`): once, over the score, when the bracket has been
// seen for a moment. For a loop chosen in Settings that is when the score is back. Where it
// would be in the way (a finger on the page, a key played) it comes with the next loop.
const loopTold = createLoopTold(browserStorage());
/** How long the bracket is seen before the page comes, ms. */
const LOOP_SEEN_MS = 700;
let loopTelling = 0;
function tellLoop() {
  clearTimeout(loopTelling);
  if (!loop || loopTold.get()) return;
  loopTelling = window.setTimeout(() => {
    if (!loop || el('practice').hidden || inPlay() || guide.up() || bracketHeld || spanning || carried || listening || session?.view().started) return;
    loopTold.change(() => true);
    guide.loop();
  }, LOOP_SEEN_MS);
}
paintLoop();

// Whether the app plays the other hand: asked when a run begins, and there where one hand is chosen. Chosen, the instrument is looked for.
function paintAccompany() {
  el('settings-accompany-row').hidden = !twoHands || settings.get('hands') === 'both' || (!midiOut.supported && !piano.supported);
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
  if (settings.get('accompany') === 'on') {
    void readyVoice().then(paintPlays).then(prepareSound);
    if (session && inPlay()) toPractice();
  } else {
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
// With the other hand played by the app's own piano in Practice, a note may be due when no
// touch is near: sound is started with the first touch or key after the choice.
for (const type of ['pointerup', 'keydown']) {
  document.addEventListener(type, () => settings.get('accompany') === 'on' && handsNow() !== 'both' && voice() === pianoOut && piano.wake(), { capture: true });
}
// The paper. It is on the page before the page is first drawn (src/ui/paper-first.js). On a
// tablet WebKit paints the strip of the status bar in the colour of the strip fixed at the top
// edge (`.top-edge`), and looks at it only until the first touch after the page is loaded: a
// paper chosen later would leave the status bar in the old one. So the app starts anew with the
// paper chosen, back at Settings and without its cover, and the strip is looked at again.
/** The paper the page was loaded with. */
const paperLoaded = settings.get('paper');
bindChoices('paper', () => {
  root.dataset.paper = settings.get('paper');
  const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
  if (settings.get('paper') === paperLoaded || root.dataset.layout === 'laptop') return;
  try {
    window.sessionStorage.setItem(PAPER_NOTE, settings.get('paper'));
  } catch {
    // Back at the score, then, under the cover.
  }
  window.location.reload();
});

// ── Input status and settings ────────────────────────────────────────────────

/** @param {InputStatus} status */
function paintStatus(status) {
  const listens = input.id === 'sound';
  pressChoice('input', input.id);
  // A browser that cannot read the piano's keys (Safari, so the iPad) has no cable to choose: the piano's sound by its cable is a microphone there.
  // The choice stands on the page *Technical* and on the guide's page *Cable or microphone*.
  for (const cable of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.choices[data-setting="input"] [data-value="midi"]'))) {
    cable.hidden = !hasMidi;
    /** @type {HTMLElement} */ (cable.nextElementSibling).hidden = !hasMidi;
  }
  // With nothing to choose, *Technical* names the microphone in plain words.
  el('settings-input').hidden = !hasMidi;
  el('settings-input-only').hidden = hasMidi;
  paintHeardNow();
  paintDevices();
  el('settings-input-status').textContent = inputText(true);
  el('settings-input-status').dataset.state = status.state;
  el('settings-input-retry').hidden = status.state !== 'denied' && status.state !== 'error';
  // Through the microphone the app is told of the keys the music waits for and of no others: a count of
  // them would say that it does not hear the piano. What the page *Sound spectrum* shows says that it does.
  el('settings-keys-row').hidden = listens;
  paintMicrophones();
  paintTrouble();
}

/**
 * The page itself says nothing of the input while it works (the instrument and the microphone
 * are named on the page *Technical*). An input that was refused or has failed is said at the foot, where
 * a run's line would stand: nothing would be heard, and nothing else would say so.
 */
function paintTrouble() {
  const { state } = input.status();
  // Or it works, and the piano is not where it listens: said in the same place, and answered on the same page.
  const off = offPitchNow !== null && input.id === 'sound' && state === 'ready' ? OFF_PITCH_TEXT : '';
  const trouble = state === 'denied' || state === 'error' ? inputTroubleText(input.id === 'sound' ? 'sound' : 'midi', state) : off;
  button('input-trouble').hidden = trouble === '' || !el('run-note').hidden;
  if (button('input-trouble').textContent !== trouble) writeWord(button('input-trouble'), `${trouble} ›`);
}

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

// The instruments on the cable. With one to choose from there is no row: the line under *Listens through* names it.
function paintDevices() {
  if (!midi) return;
  const connected = midi.devices().filter((device) => device.connected);
  el('settings-devices-row').hidden = input.id !== 'midi' || connected.length < 2;
  paintChoiceOf(
    el('settings-devices'),
    connected,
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
  // While one is open the row says which; the one chosen may have come back since.
  const inUse = sound.rate() !== null;
  const taken = devices.some((device) => device.id === open) ? open : (devices.find((device) => named !== '' && (named === device.name || named.includes(device.name)))?.id ?? null);
  // One the browser lists apart from the others (the system's own, by its own name) stands first, where it is the one in use.
  const shown = taken === null && named !== '' && (inUse || !devices.some((device) => device.id === settings.get('soundDeviceId'))) ? [{ id: null, name: named }, ...devices] : devices;
  paintChoiceOf(el('settings-mics'), shown, inUse ? taken : settings.get('soundDeviceId'), taken, (id) => {
    settings.set('soundDeviceId', id);
    sound.select(id); // from the touch that chose it
    paintMicrophones();
  });
}
sound?.onDevices(paintMicrophones);

// ── The views: the score, the pages of the menu, and the pages under Settings ─
// Settings lead to the manual (the page *Reference*), to *Technical* and to *About*; *Technical*
// leads to *Calibration* and to *Sound spectrum*, and *About* to the texts that come with the app (the terms of use,
// the privacy notice, the list of the pieces, the licences). Each of them leads back to the page it was opened from.

const manual = createManual({ root: el('manual'), onClose: () => showView('settings') });
const reading = createReading({ root: el('reading'), onClose: closeReading });
/** The page that led to the text: *About*, or the guide's Welcome, which names the terms and the privacy notice. @type {'about' | 'guide'} */
let readingFrom = 'about';
/** A text that comes with the app. @param {string} name   one of `TEXTS` (src/ui/reading.js) @param {typeof readingFrom} [from] */
function openReading(name, from = 'about') {
  readingFrom = from;
  /** @type {HTMLElement} */ (el('reading-back').querySelector('span')).textContent = from === 'about' ? 'Back to About' : 'Back';
  showView('reading');
  void reading.open(name);
}
/** Back to the page that led here. Under the guide lies the score. */
function closeReading() {
  showView(readingFrom === 'about' ? 'about' : 'practice');
  if (readingFrom === 'guide') guide.back();
}

/**
 * The pages *Sound spectrum* (src/ui/spectrum.js) and *Calibration*, from *Technical*. They ask
 * the microphone, whichever input the app listens through: with the cable the microphone is open
 * while one of them is, and no longer.
 */
const spectrum = createSpectrum({
  root: el('spectrum'),
  watch: (times) => sound?.watch(times),
  ask: (pitch) => sound?.expect(pitch === null ? [] : [pitch]),
});
const soundPages = /** @type {const} */ ({ spectrum, calibration });
/** Whether one of them is up. */
function onSoundPage() {
  return !el('spectrum').hidden || !el('calibration').hidden;
}
sound?.onSeen(spectrum.see);
input.onEvent((event) => {
  if (input.id !== 'sound') spectrum.key(event);
});
for (const page of Object.values(soundPages)) sound?.onLevel((level) => clips(level) && page.clipped());
/** What keeps the pages from listening, if anything does. */
function paintSoundPages() {
  const status = sound?.status() ?? { state: /** @type {const} */ ('unsupported') };
  for (const page of Object.values(soundPages)) page.status({ text: status.state === 'ready' ? '' : soundStatusText(status), again: status.state === 'denied' || status.state === 'error' });
}
sound?.onStatus(paintSoundPages);
for (const id of ['spectrum-again', 'calibration-ask-again']) button(id).addEventListener('click', () => void sound?.start());
/** @param {keyof typeof soundPages} name */
function openSoundPage(name) {
  spectrum.uses({ tuning: tuned ? tuningValueText(pitchOfA(tuned.line)) : 'concert pitch', learned: learnedText(keysLearned()) });
  soundPages[name].open({ cable: input.id !== 'sound' });
  paintSoundPages();
  if (input.id !== 'sound') void sound?.start();
}
/** @param {keyof typeof soundPages} name */
function leaveSoundPage(name) {
  soundPages[name].close();
  // What was calibrated is listened by from now on.
  if (name === 'calibration') listenByKept();
  if (input.id !== 'sound') sound?.stop();
}

/** What each view reads when it is opened; filled in where the things are made, further down. */
/** @type {Record<'settings' | 'technical', (() => void)[]>} */
const onOpen = { settings: [], technical: [paintDevices, () => void readyVoice().then(paintPlays), paintTuning, paintToSave] };

/** Settings › Data: what it said last, and whether it has asked before clearing the records. */
const data = { message: '', asked: false };

/** @typedef {'practice' | 'contents' | 'course' | 'lesson' | 'settings' | 'technical' | 'spectrum' | 'calibration' | 'about' | 'reading' | 'manual'} View */
const VIEWS = /** @type {const} */ (['practice', 'contents', 'course', 'lesson', 'settings', 'technical', 'spectrum', 'calibration', 'about', 'reading', 'manual']);

/**
 * @param {View} view
 * @param {{ aside?: boolean }} [how]   `aside`: a page of the menu reached from the score by another way than *Menu* (the Library by the piece's title). *Menu* does not open there for that
 */
function showView(view, { aside = false } = {}) {
  viewsShown += 1;
  if ((view === 'course' || view === 'contents' || view === 'settings') && !aside) keepMenuPage(view);
  if (view === 'practice') keepFront('score');
  else if (view === 'course' || view === 'lesson') keepFront('course');
  const leavesScore = view !== 'practice' && !el('practice').hidden;
  if (leavesScore) {
    // Nothing sounds behind another page: the click and the app's own playing end where they are.
    stopClick();
    endListen();
    showSlip(false);
    showFingerSlip(null);
    // What is struck meanwhile is not played to the score.
    input.expect([]);
  }
  for (const page of /** @type {const} */ (['spectrum', 'calibration'])) if (view !== page && !el(page).hidden) leaveSoundPage(page);
  // What a step's page had going (a drill's clicks, the voice reading) ends when it is left.
  if (view !== 'lesson' && !el('lesson').hidden) {
    lesson.leave();
    input.expect([]);
  }
  for (const one of VIEWS) el(one).hidden = view !== one;
  markAway();
  // A page of the menu opens at its top, with its titles in sight, wherever it was left.
  if (view !== 'practice' && view !== 'lesson') el(view).querySelector('.front-body')?.scrollTo(0, 0);
  // What the Data section said, and asked, is over once Settings are left.
  if (view !== 'settings') Object.assign(data, { message: '', asked: false });
  if (view === 'settings' || view === 'technical') {
    for (const paint of onOpen[view]) paint();
  } else if (view === 'contents') {
    // The records have the run that is on, as far as it has come.
    noteRunning();
    justDropped.clear();
    // The lists say what was so when the page was left, and are read anew: out of sight until they are.
    el('contents-shelves').hidden = true;
    void paintContents().then(contents.place);
  } else if (view === 'course') {
    paintCourse();
  } else if (view === 'lesson' || view === 'manual' || view === 'reading' || view === 'about') {
    // Its page was painted by whoever showed it; *About* says the same at every opening.
  } else if (view === 'spectrum' || view === 'calibration') {
    openSoundPage(view);
  } else {
    contents.rest();
    draw();
    // The music waits again where it waited.
    paintRun();
    tellLoop();
    // What was chosen in Settings was marked on a page out of sight, where nothing can be measured.
    notation.layMarks();
  }
}

// *Menu* opens the menu at the page that was open last.
button('open-settings').addEventListener('click', () => showView(menuPage));
// The page *Technical* leads back to Settings, or to the score where the red line at the score's foot led to it.
/** @type {'settings' | 'practice'} */
let technicalFrom = 'settings';
/** @param {typeof technicalFrom} from */
function openTechnical(from) {
  technicalFrom = from;
  /** @type {HTMLElement} */ (el('close-technical').querySelector('span')).textContent = from === 'settings' ? 'Back to Settings' : 'Back to the score';
  showView('technical');
}
// The trouble is the piano's, and its rows are there: one touch to them, and one back to the music.
button('input-trouble').addEventListener('click', () => {
  if (input.status().state === 'ready' && input.id === 'sound') showView('calibration');
  else openTechnical('practice');
});
button('close-settings').addEventListener('click', () => showView('practice'));
button('open-manual').addEventListener('click', () => {
  showView('manual');
  void manual.open();
});
button('open-technical').addEventListener('click', () => openTechnical('settings'));
button('open-about').addEventListener('click', () => showView('about'));
button('open-sources').addEventListener('click', () => openReading('pieces'));
button('open-terms').addEventListener('click', () => openReading('terms'));
button('open-privacy').addEventListener('click', () => openReading('privacy'));
// The guide once more, from its first page. Under it the page is changed for the score, which follows it.
button('open-tutorial').addEventListener('click', () => {
  guide.again();
  showView('practice');
});
button('close-technical').addEventListener('click', () => showView(technicalFrom));
button('close-about').addEventListener('click', () => showView('settings'));
button('open-spectrum').addEventListener('click', () => showView('spectrum'));
button('open-calibration').addEventListener('click', () => showView('calibration'));
for (const id of ['close-spectrum', 'close-calibration']) button(id).addEventListener('click', () => showView('technical'));
for (const id of ['spectrum-to-score', 'calibration-to-score']) button(id).addEventListener('click', () => showView('practice'));
button('settings-input-retry').addEventListener('click', () => void input.start());
// Escape leads back: the slip is taken up, what sounds by itself stops, a page under Settings gives way to the page that led there, a step's page to the course, the pages of the menu to the score.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!el('tempo-slip').hidden) showSlip(false);
  else if (fingerSlip) showFingerSlip(null);
  else if (!el('practice').hidden && listening) endListen();
  else if (!el('practice').hidden && count?.on) stopClick();
  else if (!el('technical').hidden) showView(technicalFrom);
  else if (!el('about').hidden) showView('settings');
  else if (onSoundPage()) showView('technical');
  else if (!el('reading').hidden) closeReading();
  else if (!el('manual').hidden) manual.goBack();
  else if (!el('lesson').hidden) showView('course');
  else if (el('practice').hidden) showView('practice');
});

// ── The piece on the page, and the contents ──────────────────────────────────

/** What the contents page says about the last file or piece that could not be opened. */
let contentsMessage = '';
/** Counts what was asked for: of two pieces touched one after the other, the second is shown. */
let asked = 0;
/** Counts the pages shown: a piece that is still being read when the player goes to another page does not come over it. */
let viewsShown = 0;

/**
 * Hands the piece to the page: as its file has it, with the fingers the player set and those
 * worked out that the page tells written in. Which of them are seen the page is told apart
 * (`notation.fingering`): they keep their room, and the music does not move when they come or go.
 * @param {boolean} [same]   the piece is on the page already: its place and its marks stay
 */
function openPage(same = false) {
  if (!piece || !worked) return;
  // The fingers written in stand over their notes' staves, the left hand's between the two: under the lowest staff of a
  // full page a number would run past the page's lower edge. Only a lower voice's note with the upper voice's rest over
  // it has its number under it, or the rest would seem to be played with that finger.
  const underRests = new Set(piece.reading.bars.flatMap((bar) => bar.notes.filter((note) => note.underRest).map((note) => note.ref)));
  /** @type {Map<string, { finger: number, below: boolean }>} */
  const written = new Map();
  for (const [ref, finger] of worked.told) written.set(ref, { finger, below: underRests.has(ref) });
  for (const [ref, finger] of worked.set) written.set(ref, { finger, below: underRests.has(ref) });
  notation.open(withFingerings(piece.reading.xml, written), { suggested: new Set(worked.told.keys()), same });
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
  twoHands = /** @type {const} */ (['L', 'R']).every((hand) => next.reading.score.steps.some((step) => step.notes.some((note) => note.hand === hand)));
  settings.set('pieceId', next.id);
  const { meta } = next.reading.score;
  // The page names the piece and nothing more: the composer and the rest stand in the Library.
  writeTitle(el('piece-title'), meta.title || next.title);
  button('open-contents').setAttribute('aria-label', `${meta.title || next.title}. Library`);
  document.title = `${meta.title || next.title} · soivafermata`;
  // The page is empty until the first page of this piece is drawn.
  systems.dataset.state = 'loading';
  el('page-number').textContent = '';
  delete systems.dataset.bars;
  button('page-previous').disabled = true;
  button('page-next').disabled = true;
  showFingerSlip(null);
  worked = fingersOf(next);
  sizeHere = null;
  keyboard.compass(compassOf(next.reading.score));
  openPage();
  // The room the keyboard leaves to the music may be another for this piece's range.
  draw(true);
  // For the smoke test and for a look from the tablet's console.
  Object.assign(window, { pianoScore: next.reading.score, pianoBars: next.reading.bars.map((bar) => bar.notes[0]?.ref ?? null) });
  paintTempo();
  // The playing is followed from the top of the piece; a passage looped in the piece before is not this one's.
  turnedByHand = false;
  loop = null;
  loopKept = null;
  loopMark = null;
  newSession();
  paintLoop();
  paintHands();
  prepareSound();
}

async function paintContents() {
  try {
    const library = await libraryReady;
    // What was practised stands at the end of each piece's line; a run that is still being written is waited for.
    const { runs, failure } = await keptNow();
    const recent = await library.recent();
    const kept = (await runsReady).lasting;
    contents.show({
      recent,
      bundled: BUNDLED,
      levels: LEVELS,
      countries: COUNTRIES,
      stats: pieceStats(runs),
      last: lastRuns(runs),
      dropped: justDropped,
      putAway: settings.get('putAway'),
      currentId: piece?.id ?? null,
      remarks: piece?.reading.remarks ?? [],
      lasting: library.lasting,
      message: contentsMessage || (failure === null ? '' : unreadText(failure)),
      days: days(runs),
      kept,
      now: Date.now(),
    });
  } finally {
    // In sight again with what was read; and whatever went wrong on the way, the page is not left empty.
    el('contents-shelves').hidden = false;
  }
  // For the smoke test: the list is read from the browser's storage, a moment after the page is asked for.
  el('contents').dataset.painted = String(Number(el('contents').dataset.painted ?? 0) + 1);
}

/**
 * Another piece begins as it is written: with both hands, at its own tempo. The mode stays as it was.
 * @param {string} id   the piece that is opened
 */
function asPrinted(id) {
  if (id === settings.get('pieceId')) return;
  settings.set('hands', 'both');
  settings.set('tempoPercent', 100);
}

/** @param {string} id a line of the contents page was chosen */
async function openPiece(id) {
  const mine = (asked += 1);
  const from = viewsShown;
  contentsMessage = '';
  try {
    const found = await readPiece(id);
    if (mine !== asked || from !== viewsShown) return;
    if (found) {
      leaveCourse();
      asPrinted(id);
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
  const from = viewsShown;
  contentsMessage = '';
  try {
    const large = tooLarge(file.size);
    if (large !== null) throw new Error(large);
    const added = await (await libraryReady).add(file.name, new Uint8Array(await file.arrayBuffer()));
    if (mine !== asked) return;
    if (from !== viewsShown && added.notKept === undefined) {
      // The player went to another page meanwhile: the piece is on the list, and not opened.
      await paintContents();
      return;
    }
    const next = { id: added.entry.id, reading: added.reading, title: added.entry.title };
    leaveCourse();
    asPrinted(next.id);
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

/** What stands open on a page of the menu, kept for the next time. @param {import('./storage/folds-store.js').Folds} open */
const keepFolds = (open) => void folds.change((now) => ({ ...now, ...open }));

const contents = createContents({
  fold: keepFolds,
  open: (id) => void openPiece(id),
  add: (file) => void addFile(file),
  remove: (id) => void removePiece(id),
  // Put away from the pieces played recently, until it is played again. Its records stay.
  hide(id) {
    settings.set('putAway', { ...settings.get('putAway'), [id]: Date.now() });
    void paintContents();
  },
  drop: (id) => void dropRun(id),
  keep: (id) => void keepDropped(id),
  // A bar to look at, in a piece's record: the piece, with the music waiting at that bar (its first time through, where it is repeated).
  // A piece that is no longer kept is said so where the pieces are listed.
  async bar(id, number) {
    if (id !== piece?.id) {
      await openPiece(id);
      if (contentsMessage !== '') return;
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
}, folds.get());

button('open-contents').addEventListener('click', () => showView('contents', { aside: true }));
button('close-contents').addEventListener('click', () => showView('practice'));

// ── The course ───────────────────────────────────────────────────────────────
// The course's page lists the stages and steps (src/ui/course.js); a step's pages are *Learn*,
// *Drill* (src/ui/lesson.js) and *Play*, which is this practice page set as the course says:
// its view is laid over the player's settings (`settings.lay`) while the step's piece is open,
// and lifted when a piece is opened from the Library. A run played through in its view is judged
// by its record (src/course/progress.js, `afterRun`): well enough played, it passes the rung.
// The next rung is on the page at once where only an aid comes off; where the piece or the mode
// is another, the foot names it, and a touch there, or in Practice on *From the beginning*, opens it.
//
// Untested on device: run in headless Chrome only.

/** The step whose piece is open in the course's view, or null. */
function courseStep() {
  const id = courseStore.state().playing;
  return id === null ? null : (stepOf(id) ?? null);
}

/** The course's view is laid again over the player's settings, and the page is set by it. @param {Partial<import('./storage/settings.js').View>} view */
function layView(view) {
  settings.lay(view);
  applyView();
}

/** The course's view is lifted: the player's own settings hold again. */
function leaveCourse() {
  coursePassed = false;
  courseFell = '';
  courseKept = '';
  passageEnded = null;
  if (courseStore.state().playing === null && Object.keys(settings.laid()).length === 0) return;
  courseStore.keep(playingStep(courseStore.state(), null));
  settings.lift();
  applyView();
}

/** The page as the settings in effect say, after a view was laid or lifted. */
function applyView() {
  pressChoice('click', settings.get('click'));
  paintHands();
  paintMode();
  paintTempo();
  paintCourseWords();
}

/**
 * A step is opened: at the part asked for, or where it goes on.
 * @param {import('./course/course.js').Step} step @param {'learn' | 'drill' | 'play' | 'done' | null} part
 * @param {boolean} [backwards]   the player comes back to it from the part after
 */
function openStep(step, part, backwards = false) {
  const course = courseStore.state();
  const at = part ?? partNext(course, step);
  // Its stage stands open when the player comes back to the course, whichever way the step was come to.
  keepFolds({ stage: step.stage });
  if (at === 'play') {
    void playStep(step);
    return;
  }
  // In sight first: the page is laid out for the room it has.
  showView('lesson');
  lesson.show(step, at, course, backwards);
}

/** The step's piece, or its new tune, on this page, in the course's view at the rung the player is on. @param {import('./course/course.js').Step} step */
async function playStep(step) {
  const id = rungAt(step, rungOf(courseStore.state(), step))?.piece;
  if (!id) return;
  const mine = (asked += 1);
  const from = viewsShown;
  try {
    const found = await readPiece(id);
    if (mine !== asked || from !== viewsShown || !found) return;
    coursePassed = false;
    courseFell = '';
    courseKept = '';
    passageEnded = null;
    courseStore.keep(playingStep(courseStore.state(), step.id));
    layView(viewFor(step, rungOf(courseStore.state(), step)));
    showView('practice');
    showPiece(found);
  } catch (error) {
    if (mine !== asked || from !== viewsShown) return;
    contentsMessage = pieceFailedText(messageOf(error));
    showView('contents');
  }
}

/** What the course has on the page: the rung whose piece and mode are laid. */
function laidRung() {
  return { piece: settings.laid().pieceId, mode: settings.laid().mode, hands: settings.laid().hands };
}

/** Whether a new tune of the step is on the page to be read: it is not to be listened to before. */
function courseReads() {
  const step = courseStep();
  return step !== null && !step.play?.just && !coursePassed && (step.play?.onward !== undefined || laidRung().piece !== pieceOf(step));
}

/** Whether the rung the player is on is not the one on the page: another piece, another mode, or other hands. @param {import('./course/course.js').Step} step */
function rungWaits(step) {
  const next = rungsOf(step)[rungOf(courseStore.state(), step)];
  const on = laidRung();
  return next !== undefined && (next.piece !== on.piece || next.mode !== on.mode || next.hands !== on.hands);
}

/** Whether the step's piece is played as far as the step asks: on every rung, or once to its end where that is what makes the step done. @param {import('./course/course.js').Step} step */
function coursePlayed(step) {
  return doneBy(step) === 'work' ? rungOf(courseStore.state(), step) >= rungsOf(step).length : isDone(courseStore.state(), step);
}

/** The tempo that the piece begins at: the one that the mark over its first page shows, and that the course names. */
function beginsAt() {
  const score = piece?.reading.score;
  return score ? musicTime(score).bpmAt(0) : 100;
}

/** A run of the step's piece was noted: the course judges it. @param {import('./progress/runs.js').RunRecord} record @param {Recording} run */
function courseHeard(record, run) {
  const step = courseStep();
  // A run in Play that was reviewed before the piece was over is judged too: the foot says that it was not played to the end.
  if (!step || record.id === courseJudged || !(record.through || session?.view().review)) return;
  courseJudged = record.id;
  const rung = rungsOf(step)[rungOf(courseStore.state(), step)];
  const touch = rung?.touch && runPiece && run.piece.id === rung.piece ? touchPlayed(rung.touch, runPiece.score, run) : null;
  const { state, passed, short } = afterRun(courseStore.state(), step, record, Date.now(), { aids: settings.get('aids'), keyboard: settings.get('keyboard'), touch });
  const bpm = rung ? tempoBpm(beginsAt(), rung.tempoPercent) : 0;
  // The run's tempo is kept as at the piece's main one, and said as at its beginning, like the one asked.
  const said = record.bpm && rung && runPiece ? { ...record, bpm: (record.bpm * bpm) / tempoBpm(runPiece.score.meta.tempoBpm, rung.tempoPercent) } : record;
  courseFell = short !== null && rung ? courseRunText(short, { ...said, touch }, rung, bpm) : '';
  courseKept = passed && rung?.mode === 'play' ? (rung.within === undefined ? readOnText(said) : atTempoText(said, bpm)) : '';
  if (!passed) {
    if (courseFell !== '') paintRun();
    return;
  }
  courseStore.keep(state);
  coursePassed = true;
  passageEnded = null;
  // Only an aid comes off: from the next run on, the page is as the next rung has it. Another piece or another mode waits for the player's word.
  if (rungOf(state, step) < rungsOf(step).length && !rungWaits(step)) {
    settings.lay({ ...settings.laid(), ...viewFor(step, rungOf(state, step)), tempoPercent: settings.get('tempoPercent') });
    applyView();
  }
  paintRun();
}

/** The passages of the step's long piece on the page, as its steps come to them. @param {import('./course/course.js').Step} step */
const stretchesNow = (step) => (runPiece && step.play?.passages ? stretchesOf(step.play.passages, runPiece.measures) : []);

/**
 * What a key was answered with may be the end of a passage of the step's long piece: it is judged
 * there and then, while the run goes on, and the foot says how it went. Not with one hand alone,
 * and not a passage that counts already.
 * @param {Change} change
 */
function passageHeard(change) {
  const step = courseStep();
  if (!session || !step || !change.moved || inPlay() || handsNow() !== step.play?.hands || laidRung().piece !== pieceOf(step)) return;
  const open = passagesOpen(courseStore.state(), step);
  if (open.length === 0) return;
  const stretches = stretchesNow(step);
  if (!atAnEnd(change.decisions, stretches, session.score.steps.length)) return;
  const run = session.recording();
  const played = run ? passagePlayed(run, stretches) : null;
  const passage = played && passagesOf(step.play.passages ?? [], runPiece?.measures ?? [])[played.which];
  if (!played || !passage || !open.includes(played.which)) return;
  const { state, right, passed } = afterPassage(courseStore.state(), step, { ...played, clean: input.caps.wrongNotes === 'none' ? null : played.clean }, Date.now());
  passageEnded = { which: played.which, right, said: passageText(passage, { ...played, right, share: LONG_PIECE.right, last: passed !== null }) };
  if (right) courseStore.keep(state);
  if (passed) coursePassed = true;
}

/** The passage of the step's long piece that comes next: the first that does not count yet; null where the rung on the page is not the one they make up. @param {import('./course/course.js').Step} step */
function passageNext(step) {
  const open = coursePassed || rungWaits(step) ? [] : passagesOpen(courseStore.state(), step);
  return (runPiece && open[0] !== undefined && passagesOf(step.play?.passages ?? [], runPiece.measures)[open[0]]) || null;
}

/** The music is put at the beginning of a passage, for a run that begins there. @param {number} which   its place among the piece's */
function passageBegun(which) {
  const step = courseStep();
  if (loop) setLoop(null);
  const from = step ? stretchesNow(step).find((stretch) => stretch.which === which)?.from : undefined;
  if (!session || from === undefined) return;
  keepRun();
  quietRun();
  session.startAtStep(from);
  turnedByHand = false;
  lookingAway = false;
  notation.showBar(session.view().bar ?? 0);
  paintRun();
}

/**
 * The foot while a step's piece is open: at its left the way back, to the part before the piece,
 * or from a run in Play to the piece in Practice (`practisedFirst`); at its right the way on. That
 * is what comes next of this step once a rung is passed (the piece at a tempo, a new tune, the
 * drill where it is still open, or *Lesson done ›*), and otherwise *Next lesson ›*. The course
 * lays the mode of each run, so the two modes are not there to choose.
 */
function paintCourseWords() {
  const step = courseStep();
  const [back, link] = [button('course-back'), button('course-link')];
  back.hidden = link.hidden = step === null;
  back.closest('.foot')?.classList.toggle('with-course', step !== null);
  if (!step) return;
  const state = courseStore.state();
  const played = coursePlayed(step);
  const rungs = rungsOf(step);
  const at = rungOf(state, step);
  const [passed, coming] = [rungs[at - 1], rungs[at]];
  // A rung just passed: the word says what the next run will be. Come back to a piece whose rung is another's, it names that one.
  const laid = laidRung();
  const bpm = tempoBpm(beginsAt(), coming?.tempoPercent ?? 100);
  const further = coursePassed && passed && coming ? nextRungWord(passed, coming, bpm) : coming && rungWaits(step) ? nextRungWord({ ...coming, piece: laid.piece ?? '', mode: laid.mode ?? '', hands: laid.hands }, coming, bpm) : '';
  const next = !played ? further : isDone(state, step) ? 'Lesson done' : drilledOf(state, step) < drillsOf(step).length ? 'Drill' : '';
  // After a run that fell short nothing names another run: its line says what was missing.
  const goes = next !== '' && courseFell === '';
  link.dataset.go = goes ? 'step' : 'after';
  writeWord(link, `${goes ? next : stepAfter(step) ? 'Next lesson' : 'The course'} ›`);
  writeWord(back, `‹ ${practisedFirst(step) === null ? PART_NAME[partBefore(step)] : 'Practice'}`);
}

/** The part of a step before its piece. @param {import('./course/course.js').Step} step */
function partBefore(step) {
  return drillsOf(step).length > 0 ? 'drill' : 'learn';
}
/** The rung in Practice that comes before the run in Play on the page, on the same piece; null where nothing is played in Play, or the piece is only read there. @param {import('./course/course.js').Step} step */
function practisedFirst(step) {
  if (!inPlay()) return null;
  const at = rungsOf(step).findLastIndex((rung) => rung.mode === 'practice' && rung.piece === laidRung().piece);
  return at === -1 ? null : at;
}
/**
 * On the way from a run in Play back to the piece in Practice: the view its last rung there has. The mode
 * comes last (`takeMode`), by the way the word for it takes: the lines of music go to their new places.
 * @param {import('./course/course.js').Step} step @param {number} rung
 * @param {import('./score/model.js').Hands} [hands]   the hands chosen, where they are not to be the rung's
 */
function layPractised(step, rung, hands) {
  coursePassed = false;
  courseFell = '';
  courseKept = '';
  layView({ ...viewFor(step, rung), mode: 'play', ...(hands ? { hands } : {}) });
}
/** The step that comes after one in the course. @param {import('./course/course.js').Step} step */
function stepAfter(step) {
  return neighbours(step).after;
}

button('course-link').addEventListener('click', () => {
  const step = courseStep();
  if (!step) return;
  const after = stepAfter(step);
  if (button('course-link').dataset.go === 'step') openStep(step, !coursePlayed(step) ? 'play' : isDone(courseStore.state(), step) ? 'done' : 'drill');
  else if (after) openStep(after, 'learn');
  else showView('course');
});
button('course-back').addEventListener('click', () => {
  const step = courseStep();
  if (!step) return;
  const rung = practisedFirst(step);
  if (rung === null) openStep(step, partBefore(step), true);
  else {
    const bar = barNow();
    layPractised(step, rung);
    takeMode('practice', () => newSession(bar));
  }
});

// A step's line, and the way on at the foot, open the step where it goes on.
const course = createCourse({ open: (step) => openStep(step, null), fold: (stage) => keepFolds({ stage }) });
/** The course's page, with the stage open that was; before any was kept, that of the step last worked on. */
function paintCourse() {
  const state = courseStore.state();
  const { stage = stepOf(state.at ?? '')?.stage ?? null } = folds.get();
  course.show(state, stage);
}
button('close-course').addEventListener('click', () => showView('practice'));

/** Counts the times a step's page was hushed: a sound whose recordings are still being fetched then does not begin. */
let hushed = 0;

/** Keys played by a step's page: on the instrument on the cable, or the app's own piano. Resolves with the moment the last ends. */
async function soundKeys(/** @type {number[][]} */ keys, /** @type {{ gap?: number, lengths?: number[], velocity?: number[] }} */ how = {}) {
  const from = hushed;
  piano.wake();
  const out = await readyVoice();
  if (out.device() === null || keys.length === 0) return performance.now();
  if (out === pianoOut) await piano.prepare(keys.flat());
  if (from !== hushed) return performance.now();
  const t0 = performance.now() + 80;
  /** @type {{ t: number, type: 'on' | 'off', pitch: number, velocity?: number }[]} */
  const notes = [];
  let t = t0;
  keys.forEach((chord, index) => {
    const length = how.lengths?.[index] ?? how.gap ?? 650;
    const held = Math.max(length * 0.92, index === keys.length - 1 ? 900 : 0);
    for (const pitch of chord) notes.push({ t, type: 'on', pitch, velocity: how.velocity?.[index] ?? 80 }, { t: t + held, type: 'off', pitch });
    t += length;
  });
  notes.sort((a, b) => a.t - b.t || (a.type === 'off' ? -1 : 1));
  out.play(notes);
  return Math.max(...notes.map((note) => note.t));
}

/** The course's record changed: kept, and the pages that show it told. @param {import('./course/progress.js').CourseState} next */
function keepCourse(next) {
  if (next === courseStore.state()) return;
  courseStore.keep(next);
  lesson.stood(courseStore.state());
}

const lesson = createLesson({
  sound: soundKeys,
  clicks(list) {
    // From the touch that asked for it: sound may begin.
    clicker.start(list);
  },
  quiet() {
    hushed += 1;
    clicker.stop();
    voice().stop();
  },
  listen: (pitches, sounding = [], any = false) => input.expect(pitches, sounding, any),
  input: () => ({ id: input.id, latencyMs: input.caps.latencyMs }),
  read: (step) => keepCourse(afterRead(courseStore.state(), step, Date.now())),
  drilled: (step, which) => keepCourse(afterDrill(courseStore.state(), step, Date.now(), which)),
  eased: (step, which) => keepCourse(afterFirstRound(courseStore.state(), step, Date.now(), which)),
  learnt: (step) => keepCourse(afterLearn(courseStore.state(), step, Date.now())),
  begin: (step) => keepCourse(begunAt(courseStore.state(), step)),
  go: (step, part) => openStep(step, part),
  course: () => showView('course'),
  piece: (id) => bundledPiece(id) ?? null,
  open: (id) => void openPiece(id),
  // The microphone is let go while the voice reads (*The microphone*, below), and asked for once it has stopped.
  voice: (on) => {
    const open = on && input.id === 'sound' && sound !== null && (sound.status().state === 'ready' || sound.status().state === 'starting');
    if (open) sound?.stop();
    soundFor(on ? 'playback' : 'auto');
    if (!on) listenWhileShown();
    return open;
  },
  readsItself: () => settings.get('readLessons') === 'on',
  hears: () => forgetHeard(),
  piano: () => guide.piano(),
});

// The menu: Course, Library and Settings each carry the titles of all three; a title leads to its
// page, and so does a finger moved sideways, to the title beside.
const MENU = /** @type {const} */ (['course', 'contents', 'settings']);
/** From a page of the menu to the one beside it, if there is one. @param {-1 | 1} by */
function menuSideways(by) {
  const at = MENU.findIndex((view) => !el(view).hidden);
  const to = at < 0 ? undefined : MENU[at + by];
  if (to) showView(to);
}
// A touch in a field, or on a control that is slid, is its own.
for (const view of MENU) readSwipes(/** @type {HTMLElement} */ (el(view).querySelector('.front-body')), 'input, select, textarea', menuSideways);

// The arrow keys do what a swipe does: on to a step's next part or back, or to the page of the menu beside.
document.addEventListener('keydown', (event) => {
  if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !el('practice').hidden) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return;
  event.preventDefault();
  const by = event.key === 'ArrowLeft' ? -1 : 1;
  if (el('lesson').hidden) menuSideways(by);
  else lesson.sideways(by);
});

for (const word of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.menu [data-menu]'))) {
  word.addEventListener('click', () => showView(/** @type {View} */ (word.dataset.menu)));
}

// ── Data: what is kept here, written as a file and read back ─────────────────
// Everything the app keeps is on this device: the settings, the player's own pieces, and the
// records of what was practised. *Save as a file* writes all of it as one JSON file
// (src/storage/backup.js), which the player puts where they like; *Restore from a file* takes such
// a file in. Reading adds to what is there and empties nothing; the settings become the
// file's. The app then starts anew, since the settings reach every corner of it, and says in
// Settings what it read. The records can be cleared, after a question.
//
// Untested on device: run in headless Chrome only. Above all how an iPad hands the file on
// (the share sheet, where the browser offers it for a file; else a download) is not tried.

/** Where the sentence about a backup that was read waits while the app starts anew. */
const DATA_NOTE = 'piano.data-note';

/** What is kept: the player's pieces and the runs noted; `failure`: why it could not be read. */
async function keptNow() {
  // A run that is still being written is waited for.
  await noted;
  const store = await pieceStoreReady;
  const records = await runsReady;
  /** @type {string | null} */
  let failure = null;
  const read = (/** @type {() => Promise<any[]>} */ all) =>
    all().catch((error) => {
      failure ??= messageOf(error);
      return [];
    });
  /** @type {import('./storage/library.js').PieceEntry[]} */
  const entries = await read(store.entries);
  /** @type {import('./progress/runs.js').RunRecord[]} */
  const runs = await read(records.all);
  return { store, records, entries, runs, unkept: records.unkept(), lasting: store.lasting && records.lasting, failure };
}

async function paintData() {
  const kept = await keptNow();
  el('data-kept').textContent = keptText({ pieces: kept.entries.length, runs: kept.runs.length, lasting: kept.lasting, unkept: kept.unkept, failure: kept.failure });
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

// *Technical › What it heard* hands over a file of what reached the app: through the microphone
// the last two minutes of the sound, with what the app asked and heard in them, as one WAV file
// (sound-file.js); by the cable the last run, the events of the input and what the engine made
// of them, which the tests can replay (src/engine/recorder.js).

/** The run that can be saved: the one being played, once a key was struck in it, or the last one left behind. */
function runToSave() {
  const run = (left?.session ?? session)?.recording() ?? null;
  return run && run.decisions.length > 0 ? run : keptRun;
}
/** What can be saved, by what the app listens through. What was said of the file before is over. */
function paintToSave() {
  const listens = input.id === 'sound';
  const run = listens ? null : runToSave();
  button('heard-save').hidden = !listens;
  button('run-save').hidden = run === null;
  el('heard-note').textContent = listens || run ? '' : 'Nothing played yet';
}
button('run-save').addEventListener('click', async () => {
  const run = runToSave();
  if (!run) return;
  const name = sessionFileName(run.piece.id, new Date());
  try {
    const handed = await handOver(name, `${JSON.stringify(run, null, 1)}\n`, 'application/json');
    el('heard-note').textContent = handed ? runSavedText(name, run.piece.title) : '';
  } catch (error) {
    el('heard-note').textContent = `It could not be saved: ${messageOf(error)}.`;
  }
});
/**
 * What the microphone heard, handed over as a file: the last two minutes, or what was heard since a calibration began, with what is kept of it.
 * @param {{ calibration?: import('./input/tuning.js').KeptTuning | null }} [of] @returns {Promise<string>} what is said of it
 */
async function saveHeard({ calibration: calibrated } = {}) {
  const heard = sound?.saveHeard() ?? null;
  if (!heard || heard.samples.length === 0) return 'Nothing heard yet: the microphone is not listening.';
  const at = new Date();
  const name = calibrated ? calibrationFileName(at) : heardFileName(at);
  const info = {
    app: VERSION,
    at: at.toISOString(),
    sampleRate: heard.sampleRate,
    from: heard.from,
    notes: heard.learned ? notesText(heard.learned) : null,
    events: heard.events,
    ...(calibrated ? { calibration: calibrated } : {}),
  };
  try {
    const handed = await handOver(name, soundFile({ sampleRate: heard.sampleRate, samples: heard.samples, info }), 'audio/wav');
    if (!handed) return '';
    return calibrated ? calibrationSavedText(name) : heardSavedText(name, heard.samples.length / heard.sampleRate);
  } catch (error) {
    return `It could not be saved: ${messageOf(error)}.`;
  }
}
button('heard-save').addEventListener('click', async () => {
  el('heard-note').textContent = await saveHeard();
});

button('backup-save').addEventListener('click', async () => {
  data.asked = false;
  try {
    const kept = await keptNow();
    // A file without the records would be taken for a backup of them.
    if (kept.failure !== null) throw new Error(kept.failure);
    /** @type {{ entry: import('./storage/library.js').PieceEntry, bytes: Uint8Array }[]} */
    const pieces = [];
    for (const entry of kept.entries) {
      const bytes = await kept.store.bytes(entry.id);
      if (bytes) pieces.push({ entry, bytes });
    }
    const at = Date.now();
    const name = backupFileName(at);
    const handed = await handOver(name, `${JSON.stringify(makeBackup({ app: VERSION, at, settings: settings.own.all(), pieces, runs: kept.runs, fingers: fingerStore.all(), course: courseStore.state() }))}\n`);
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
      // The settings last: they are the ones that take the place of what is here.
      const full = 'the browser’s storage may be full';
      if (!fingerStore.take(read.fingers) || !courseStore.take(read.course)) throw new Error(full);
      for (const [key, value] of Object.entries(read.settings)) {
        if (!settings.own.set(/** @type {keyof import('./storage/settings.js').Settings} */ (key), /** @type {never} */ (value))) throw new Error(full);
      }
    } catch (error) {
      throw new Error(`this device could not keep all of it (${messageOf(error)})`, { cause: error });
    }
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

// ── What the app heard of a key played now ───────────────────────────────────
// The course's first lesson asks for any key and says what came of it (src/ui/text.js,
// `heardNowText`). By the cable the app knows every key. The microphone listens for the keys a
// page asks for; only while that lesson is up it names a key by itself (src/input/key-naming.js),
// and where it is not sure of one, says that a sound came. What it says begins anew when the
// lesson is opened.

/** How far over the room's own level a sound through the microphone must be for the app to say that it heard one, dB. */
const HEARD_OVER_ROOM_DB = 12;
/** How long a key named through the microphone is said, ms: that it was let go is not heard, and the next one may not be named. */
const HEARD_KEY_MS = 2500;
/** The key last struck, where it is known; through the microphone whether a sound came. */
const heardNow = { pitch: /** @type {number | null} */ (null), sound: false };
let heardKeyGoes = 0;
function paintHeardNow() {
  const text = heardNowText(input.id, heardNow);
  const off = input.id === 'sound' && input.status().state === 'ready' ? offPitchNow : null;
  lesson.heard(off === null ? text : `${text} · ${offPitchText(off)}`);
}
function forgetHeard() {
  clearTimeout(heardKeyGoes);
  Object.assign(heardNow, { pitch: null, sound: false });
  paintHeardNow();
}
/** @param {number} pitch */
function markHeard(pitch) {
  clearTimeout(heardKeyGoes);
  heardNow.pitch = pitch;
  paintHeardNow();
}
input.onEvent((event) => {
  if (event.type === 'on' && input.id !== 'sound') markHeard(event.pitch);
});
sound?.onNamed((key) => {
  if (input.id !== 'sound') return;
  namedKeys = [...namedKeys.slice(1 - 2 * OFF_PITCH.last), key];
  weighOffPitch();
  heardNow.sound = true;
  markHeard(key.pitch);
  heardKeyGoes = setTimeout(() => {
    heardNow.pitch = null;
    paintHeardNow();
  }, HEARD_KEY_MS);
});
sound?.onLevel((level) => {
  sound.name(input.id === 'sound' && lesson.asksForKey());
  if (input.id !== 'sound' || heardNow.sound || !Number.isFinite(level.room) || level.db - level.room < HEARD_OVER_ROOM_DB) return;
  heardNow.sound = true;
  paintHeardNow();
});

input.onStatus(paintStatus);
midi?.onDevices(paintDevices);
paintStatus(input.status());

// ── The microphone ───────────────────────────────────────────────────────────
// The microphone listens whenever the score is on the screen (the tablet shows its sign all the
// while anyway): it is asked for once the cover has gone, so that the browser's question comes
// over the score and not over the cover, and when the app comes back; it is let go when the
// app is put away. Where the guide's pages follow the cover, it is asked for once they
// have gone too, the last of them explaining it. A browser that will not start
// sound without a touch (src/input/audio.js, *Starting*) leaves it waiting, and then the first
// touch or key anywhere starts it, and that touch does nothing else. A microphone the system
// took away is asked for again by itself, once. The page says nothing of it;
// The page *Technical* says what the microphone is doing. With the cable all of this holds while the page
// *Sound spectrum* or *Calibration* is open, and the microphone is let go with it.
//
// While the voice reads a page of the course, the microphone is let go, and not started, neither by
// a touch nor by itself: an iPad turns its sound down while a page has a microphone open
// (docs/TECHNICAL.md §4, *The voice*). It is asked for once the voice has stopped. Untested on device.

/**
 * Tells the device what the page's sound is for, where it can be told (WebKit's Audio Session):
 * `playback` while a voice reads, else what the browser makes of it. A microphone can be opened with `auto` only.
 * @param {'auto' | 'playback'} type
 */
function soundFor(type) {
  const { audioSession } = /** @type {{ audioSession?: { type: string } }} */ (navigator);
  if (audioSession) audioSession.type = type;
}

/** A microphone that was taken away is asked for again by itself no more often than this, ms. */
const MICROPHONE_AGAIN_MS = 10_000;

/** Whether the app listens through the microphone just now: always, or on the pages *Sound spectrum* and *Calibration*. */
const microphoneInUse = () => sound !== null && (input.id === 'sound' || onSoundPage());
/** Whether the microphone is not listening and may be asked for: never begun, or taken away. A refusal and a failure are tried again from the page *Technical*. */
function microphoneWaits() {
  if (!sound || !microphoneInUse()) return false;
  const { state, device } = sound.status();
  return state === 'idle' || (state === 'no-device' && device !== undefined);
}
/** The app is on the screen, and the cover and the guide's pages gone: the microphone listens, unless the voice is reading. */
function listenWhileShown() {
  if (!document.hidden && !cover.up() && !guide.explaining() && !lesson.reading() && microphoneWaits()) void sound?.start();
}

/** Whether the touch that is being handled started the microphone: it does nothing else. */
let wokeMicrophone = false;
/** @param {Event} event */
function wakeMicrophone(event) {
  wokeMicrophone = false;
  // The touch that takes the cover away does nothing else; the microphone is asked for once the cover is gone, and the guide's pages, which say what it is for.
  if (cover.up() || guide.explaining() || lesson.reading() || !microphoneWaits()) return;
  // The words that choose the microphone, on the page *Technical* and on the guide's, start it themselves.
  if (event.target instanceof Element && event.target.closest('.choices[data-setting="input"]')) return;
  wokeMicrophone = true;
  void sound?.start();
}
// Capturing, and on the way up of the finger: the touch that iPadOS counts as the player's.
document.addEventListener('pointerup', wakeMicrophone, { capture: true });
document.addEventListener('keydown', wakeMicrophone, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (!microphoneInUse()) return;
  if (document.hidden) sound?.stop();
  else listenWhileShown();
});
// Taken away by the system (a call, another app's sound): asked for again after a moment, and not over and over.
/** When the microphone was last asked for again by itself, ms. */
let askedAgain = -Infinity;
sound?.onStatus((status) => {
  if (!microphoneInUse() || status.state !== 'no-device' || !status.device || performance.now() - askedAgain < MICROPHONE_AGAIN_MS) return;
  askedAgain = performance.now();
  setTimeout(listenWhileShown, 1000);
});

// What the app listens through is chosen on the page *Technical*. Another input hears differently (the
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
    forgetOffKeys();
    const bar = session?.view().bar ?? null;
    newSession(bar);
    paintRun();
    paintStatus(input.status());
    paintDevices();
    paintTuning();
    paintToSave();
    forgetHeard();
  });
}

// A tap anywhere on the page, beside the controls too, stops the app's own playing. Otherwise
// it does nothing in Play; in Practice, while the app listens through the microphone, it takes
// a note the microphone did not hear for played (the cable hears every
// key), and the run's file says which steps were put in by hand.
/** @type {HTMLElement} */ (document.querySelector('#practice .desk')).addEventListener('click', (event) => {
  // The touch that started the microphone or took the tempo's slip up, a finger that turned the page or carried the pencil, and a touch on a control, in the top row or at the foot are no taps on the page.
  // Asked of the click's path, not of its target: a word that its control has just written anew is no longer on the page.
  if (wokeMicrophone || slipDismissed || gestured || event.composedPath().some((one) => one instanceof Element && one.matches('button, .top, .foot, .tempo-slip, .finger-slip'))) return;
  if (listening) return endListen();
  if (input.id !== 'sound' || input.status().state !== 'ready') return;
  const view = session?.view();
  if (!view || view.finished || view.pitches.length === 0) return;
  const t = performance.now();
  for (const pitch of view.pitches) follow({ type: 'on', pitch, t, manual: true });
});

// The page *Technical* says which keys reached the app, whatever the practice made of them: a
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
for (const type of ['pointerup', 'click', 'keydown']) {
  document.addEventListener(type, () => awake.activity(true), { passive: true });
}
input.onEvent((event) => {
  if (event.type === 'on') awake.activity();
});
awake.activity();

const offline = createOffline();
// *About*: the app's name and version, and under it whether it opens without a network.
el('version').textContent = versionText(VERSION);
const paintColophon = () => {
  el('colophon').textContent = offlineText(offline.status());
};
offline.onStatus(paintColophon);
paintColophon();
// Whose work the app is made of, and under which licences: said once, on the page *About*, a
// name and a paragraph each. A licence's name leads to its text: one that comes with the app
// opens on a page of the app, another on the web.
el('credits').replaceChildren(
  ...CREDITS.flatMap((credit) => {
    const name = document.createElement('dt');
    name.textContent = credit.name;
    const said = document.createElement('dd');
    said.append(...drawWords(inline(credit.text), { onText: (text) => openReading(text) }));
    return [name, said];
  }),
);

// ── Start ────────────────────────────────────────────────────────────────────

new ResizeObserver(() => void draw()).observe(systems);
window.addEventListener('resize', () => draw());
// For the smoke test and for a look from the tablet's console: what the renderer's work took, the model, what the marks took, and whether the screen is kept on.
Object.assign(window, { pianoNotation: notation, pianoScore: null, pianoDelays: delays, pianoAwake: awake });
if (typeof first === 'string') showNote(pieceFailedText(first));
else showPiece(first);
/** Another view laid over the piece on the page, as a lesson may have it. @param {Partial<import('./storage/settings.js').View>} view */
const layAnother = (view) => {
  layView(view);
  paintRun();
};
// For the smoke test and for a look from the tablet's console: where the player stands in the course, and the view laid.
Object.assign(window, { pianoCourse: { state: () => courseStore.state(), laid: () => settings.laid(), lay: layAnother, own: () => settings.own.all() } });
draw();
appReady = true;
// Another paper was chosen a moment ago and the app started anew with it: back at Settings.
if (paperAnew) showView('settings');
// The guide leads to the score, wherever the player was last: the score is what was in sight last from then on.
else if (guided) keepFront('score');
else if (opensAt === 'course' && courseStep() === null) showView('course');
if (askedText) guide.read(askedText);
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
