/**
 * The pages of a step of the course (docs/UI.md §9): *Learn*, a page to read or to hear read,
 * with its figure, its sounds and its pictures; *Drill*, a short exercise the
 * app checks (src/course/drill.js); and the page that says the step is done. *Play* is the
 * practice page itself, set by the course: `app.js` opens it.
 *
 * This module builds the pages from the course's data and from what it is told of where the
 * player stands; what the player does in a drill it judges with drill.js and reports. It keeps
 * nothing: `app.js` keeps the course (src/storage/course-store.js), plays the sounds, counts
 * the clicks in and listens to the instrument.
 *
 * A swipe sideways on these pages, or an arrow key, does what the words at the foot's two sides
 * do: on to the next part, or back (src/ui/swipe.js).
 *
 * Untested on device: the voice reading a page, the sounds, the clicks, the swipe and the
 * instrument in a drill have been run in headless Chrome only.
 */

import { chaptersAt, landmarksAt, neighbours, stageOf, stepOf, STEPS, WAY } from '../course/course.js';
import {
  asker, choicesOf, countWord, DRILL_PASSED, dueTimes, isKeyOf, keyHint, keysOf, LETTERS, lineDone, LINES, linesOf, mark, missedBy, momentsOf, newLine, newRound, noTaps, noteAnswer, notePool,
  parseRhythm, questionsOf, rhythmClicks, rhythmText, roundDone, roundEnd, sameNote, slipText, spare, strike, tally, tap, TOLERANCE_MS,
} from '../course/drill.js';
import { clipAddresses, clipsOf } from '../course/narration.js';
import { aidedFirst, doneBy, drilledOf, drillsOf, firstRoundDone, isDone, isDrilled, partsOf, pieceOf, recordOf, rungsOf } from '../course/progress.js';
import { askedIn } from '../course/questions.js';
import { RHYTHM_LINES, rhythmLine } from '../course/rhythms.js';
import { pageWords, utterances, voiceFor } from '../course/speech.js';
import { staffStep } from '../score/pitch.js';
import { composerText } from '../storage/bundled.js';
import { createClips } from './clips.js';
import { columnsOf, drillStaffSvg, figureSvg, keyboardSvg, lineDrillSvg, rhythmSvg } from './figures.js';
import { cardsDrill, fingersDrill, holdDrill } from './lesson-drills.js';
import { act, capital, DOT, drillText, make, roundPane, stretchOf, TICK, touchWord } from './lesson-parts.js';
import { pictureSvg } from './pictures.js';
import { createSpread } from './spread.js';
import { readSwipes } from './swipe.js';
import { recordingsLabel, whenText } from './text.js';
import { writeWord } from './words.js';

/** @typedef {import('../course/course.js').Step} Step */
/** @typedef {import('../course/course.js').Sound} Sound */
/** @typedef {import('../course/narration.js').Clip} Clip */
/** @typedef {import('../course/progress.js').CourseState} CourseState */
/** @typedef {import('../course/drill.js').DrillNote} DrillNote */
/** @typedef {import('../course/course.js').Drill} Drill */
/** @typedef {'learn' | 'drill' | 'done'} Part */

/**
 * One drill's page, and what it does with what is played: made by the functions here and in
 * src/ui/lesson-drills.js.
 * @typedef {Object} DrillAt
 * @property {Drill} drill
 * @property {string} label       over its title: which drill of the step it is
 * @property {Step} step
 * @property {() => void} passed  the drill was passed
 * @property {boolean} before     it was passed on an earlier day: its first round goes without the aid
 * @property {boolean} eased      its first round, with the aid, is behind the player, or it has none
 * @property {() => void} first   its first round, with the aid, was good
 * @property {(step: string) => boolean} met   whether a step is done: its questions may come back
 */

/** How long a right answer stands before the next note is asked, ms. */
const NEXT_AFTER_MS = 1200;
/** How long the line after a right answer, or after a line of rhythm, stands before what comes next, ms. */
const READ_AFTER_MS = 2400;
/** What the microphone hears of the app's own sound is let pass for this long after it ends, ms. */
const ECHO_MS = 400;
/** How long a clip of the recorded voice may take to begin before the device's voice reads on in its place, ms. */
const CLIP_PATIENCE_MS = 5000;
/** A lesson opened for the first time is read by itself this long after, ms: its title is read by the eye first. */
const READS_AFTER_MS = 1500;
/** Where the microphone was let go for the voice, a tablet takes this long to turn its sound up again, ms. */
const LOUD_AFTER_MS = 500;
/** A twentieth of a second of silence (WAV, 8 bits). Played in a touch, it leaves the player free to begin by itself later. */
const SILENCE = `data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACA${'gICA'.repeat(133)}`;
/** The keys a letter is listened for through the microphone. */
const HEARD_FROM = 36;
const HEARD_TO = 96;
/** The tempo of a rhythm drill: its steps and bounds, beats a minute. */
const TEMPO = Object.freeze({ step: 4, min: 40, max: 132 });

/** @param {string} id */
function el(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with the id "${id}"`);
  return element;
}

/** A note's figure on the staff: its place, and its letter. @param {DrillNote} note */
const placed = (note) => ({ step: staffStep({ step: note.letter, alter: note.alter, octave: note.octave }), alter: note.alter, staff: note.staff, letter: note.letter });

const PART_NAME = { learn: 'Learn', drill: 'Drill', play: 'Piece', done: 'Done' };

/**
 * @typedef {Object} LessonHooks
 * @property {(keys: number[][], how?: { gap?: number, lengths?: number[], velocity?: number[] }) => Promise<number>} sound
 *   plays keys one after another; resolves when the last ends (ms, the page's clock), or at once with nothing to play on
 * @property {(clicks: { t: number, accent: boolean }[]) => void} clicks   counts a rhythm in, on the page's clock
 * @property {() => void} quiet                          the clicks and the sounds stop
 * @property {(pitches: number[], sounding?: number[], any?: boolean) => void} listen   what the microphone listens for now; `any`: one of the keys is enough
 * @property {() => { id: string, latencyMs: number }} input   the input in use: `midi`, `sound` or another; its delay
 * @property {(step: Step) => void} read                 the step's Learn page was opened
 * @property {(step: Step, which: number) => void} drilled   one of the step's drills was passed
 * @property {(step: Step, which: number) => void} eased     the first round of one of its drills, with the aid, was good
 * @property {(step: Step) => void} learnt               a step done by the player's word
 * @property {(step: Step) => void} begin                the player chose to begin the course at a step
 * @property {(step: Step, part: Part | 'play') => void} go   a part of a step was asked for
 * @property {() => void} course                         the course's page was asked for
 * @property {(id: string) => { title: string, composer: string } | null} piece   a piece the app carries, as the Library names it
 * @property {(id: string) => void} open                 a piece of the Library was asked for, beside the course
 * @property {(on: boolean) => boolean} voice            the voice begins or has ended reading a page; whether a microphone was let go for it
 * @property {() => boolean} readsItself                whether a lesson opened for the first time is read by itself
 * @property {() => void} hears                          a page that says what the app heard of a key played now was opened: it is told through `heard`
 * @property {() => void} piano                          the guide's page on the cable and the microphone was asked for
 */

/**
 * @param {LessonHooks} on
 */
export function createLesson(on) {
  const view = el('lesson');
  const body = el('lesson-body');
  const back = el('lesson-previous');
  const forward = el('lesson-next');
  const parts = el('lesson-parts');
  const speech = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null;

  /** The device's own voice for the page's language, or null. */
  const deviceVoice = () => voiceFor(speech?.getVoices() ?? []);
  // Asked once ahead: a browser that has not read its list of voices yet begins to.
  deviceVoice();

  /** @type {{ step: Step, part: Part, course: CourseState, which: number } | null} `which`: the drill shown, of the step's */
  let shown = null;
  /** Ends what the page has going: a drill's timers, its clicks, the voice. */
  let ending = () => {};
  /** Until when what comes in is the app's own sound (ms, the page's clock). */
  let quietUntil = 0;
  /** Counts the pages left: a sound of one before says nothing of when this one's end. */
  let hushes = 0;
  /** What the page does with a key struck on the instrument. */
  /** @type {(pitch: number, t: number) => void} */
  let onKey = () => {};
  /** What it does with a key let go. */
  /** @type {(pitch: number, t: number) => void} */
  let onRelease = () => {};
  /** What the page does with the space bar, pressed and let go. */
  /** @type {((t: number, down: boolean) => void) | null} */
  let onSpace = null;
  /** The line of a Learn page that says what the app heard of a key played now; null where the page has none. */
  /** @type {HTMLElement | null} */
  let heardLine = null;
  /** What the page does when the device comes on the internet or leaves it. */
  let onNetwork = () => {};
  window.addEventListener('online', () => onNetwork());
  window.addEventListener('offline', () => onNetwork());
  /** While a drill's round is over and the drill not passed by it: the word that begins the next round, and what does it. The foot's way on. */
  /** @type {{ word: string, go: () => void } | null} */
  let onward = null;

  /** A drill's round pane says which word begins its next round; none while a round is on or the drill is passed. @param {string} word @param {() => void} go */
  function tellMore(word, go) {
    const changed = (onward?.word ?? '') !== word;
    onward = word === '' ? null : { word, go };
    if (changed && shown) paintFoot(shown.step, shown.part, shown.course, shown.which);
  }

  /**
   * Sounds played by the page: what the microphone hears of them is not taken for the player's.
   * @param {number[][]} keys @param {{ gap?: number, lengths?: number[], velocity?: number[] }} [how]
   */
  function sound(keys, how) {
    const length = (how?.lengths ?? []).reduce((sum, ms) => sum + ms, 0) || keys.length * (how?.gap ?? 650);
    quietUntil = Math.max(quietUntil, performance.now() + length + 1500);
    const from = hushes;
    void on.sound(keys, how).then((end) => {
      if (from !== hushes) return;
      quietUntil = Math.max(end + ECHO_MS, performance.now() + 200);
    });
  }

  // ── The voice ──────────────────────────────────────────────────────────────
  // *Read aloud* reads the page, one paragraph after another: with its teacher's clips where the
  // page has them all (src/course/narration.js), else with the device's own voice, one paragraph
  // to an utterance, each given to the voice when the one before has ended (src/course/speech.js);
  // the utterances are kept here until then, since one that is collected says nothing and tells no
  // end. While it reads, the word is *Stop*; stopped or ended, it is *Read aloud* again, and reads
  // from the beginning. The space bar does what the word does. Only these two, another part,
  // leaving the page or putting the app away stops it.
  //
  // A lesson opened for the first time is read by itself after a moment, by its teachers only;
  // come back to, it waits for the word. The word is *Stop* from the first moment.

  /** The reading under way: a new one, or one stopped, makes the ends of the one before say nothing more. */
  const reading = { run: 0, on: false, said: /** @type {SpeechSynthesisUtterance[]} */ ([]), word: /** @type {HTMLButtonElement | null} */ (null), timer: 0 };
  const clips = createClips(clipAddresses);
  /** One player for every clip: begun in the player's touch, it may go on by itself (WebKit's rule for sound). */
  const player = new window.Audio();
  player.preload = 'auto';

  /** @param {HTMLButtonElement} word @param {boolean} speaking */
  function setWord(word, speaking) {
    word.setAttribute('aria-pressed', String(speaking));
    writeWord(word, speaking ? 'Stop' : 'Read aloud', speaking ? 'stop' : 'listen');
  }

  function stopReading() {
    reading.run += 1;
    reading.said = [];
    window.clearTimeout(reading.timer);
    player.pause();
    if (speech && (speech.speaking || speech.pending)) speech.cancel();
    if (reading.word) setWord(reading.word, false);
    reading.word = null;
    if (reading.on) {
      reading.on = false;
      on.voice(false);
    }
  }

  /** The leaf is turned when the voice goes over to the next one, unless the player has turned to another by hand. @param {HTMLElement | undefined} before @param {HTMLElement | undefined} now */
  function turnWith(before, now) {
    if (spread && before && now && before !== now && spread.leafOf(before) === spread.at()) spread.turn(spread.leafOf(now));
  }

  /**
   * From the player's touch: the voice is begun in it, as WebKit asks, or the player is, with a
   * silence, where the voice waits a moment. The page is read from its beginning.
   * @param {readonly string[]} texts @param {HTMLButtonElement} word
   * @param {readonly HTMLElement[]} blocks   where each of the texts stands
   * @param {readonly Clip[] | null} recorded  the clip of each text, where the page has them all
   * @param {boolean} [byItself]               nobody asked for it: it begins after a moment, by its teachers or not at all
   */
  function startReading(texts, word, blocks, recorded, byItself = false) {
    stopReading();
    reading.word = word;
    reading.on = true;
    setWord(word, true);
    const letGo = on.voice(true);
    if (spread && blocks[0]) spread.turn(spread.leafOf(blocks[0]));
    const byTeachers = () => recorded !== null && (!deviceVoice() || clips.can(recorded.map((clip) => clip.address)));
    const wait = byItself ? READS_AFTER_MS : letGo && byTeachers() ? LOUD_AFTER_MS : 0;
    const begin = () => {
      if (recorded && byTeachers()) play(recorded, texts, blocks, byItself);
      else if (byItself) stopReading();
      else speak(texts, blocks);
    };
    if (wait === 0) {
      begin();
      return;
    }
    player.src = SILENCE;
    player.play().catch(() => undefined);
    reading.timer = window.setTimeout(begin, wait);
  }

  /** The page read by its teacher. @param {readonly Clip[]} recorded @param {readonly string[]} texts @param {readonly HTMLElement[]} blocks @param {boolean} byItself */
  function play(recorded, texts, blocks, byItself) {
    const run = reading.run;
    /** @param {number} index */
    const next = (index) => {
      if (run !== reading.run) return;
      const clip = recorded[index];
      if (!clip) {
        stopReading();
        return;
      }
      turnWith(blocks[index - 1], blocks[index]);
      let over = false;
      // A clip that does not come: the device's voice reads on from its line. A page that nobody asked to hear stays silent.
      const fail = () => {
        if (over || run !== reading.run) return;
        over = true;
        window.clearTimeout(reading.timer);
        player.pause();
        if (byItself && index === 0) stopReading();
        else speak(texts.slice(index), blocks.slice(index));
      };
      reading.timer = window.setTimeout(fail, CLIP_PATIENCE_MS);
      player.onplaying = () => {
        if (!over && run === reading.run) window.clearTimeout(reading.timer);
      };
      player.onended = () => {
        if (over || run !== reading.run) return;
        over = true;
        window.clearTimeout(reading.timer);
        reading.timer = window.setTimeout(() => next(index + 1), clip.pause);
      };
      player.onerror = fail;
      player.src = clips.source(clip.address);
      player.play().catch(fail);
    };
    next(0);
  }

  /** The page, or the rest of it, read by the device's voice. @param {readonly string[]} texts @param {readonly HTMLElement[]} blocks */
  function speak(texts, blocks) {
    const voice = deviceVoice();
    if (!speech || !voice) {
      stopReading();
      return;
    }
    const voices = speech;
    const run = reading.run;
    const spoken = texts.flatMap((text, index) => utterances([text]).map((part) => ({ part, block: blocks[index] })));
    reading.said = spoken.map(({ part: text }) => {
      const said = new SpeechSynthesisUtterance(text);
      said.lang = voice.lang;
      said.voice = voice;
      said.rate = 0.92;
      return said;
    });
    /** @param {number} index */
    const say = (index) => {
      if (run !== reading.run) return;
      const said = reading.said[index];
      if (!said) {
        stopReading();
        return;
      }
      turnWith(spoken[index - 1]?.block, spoken[index]?.block);
      said.onend = () => say(index + 1);
      said.onerror = () => {
        if (run === reading.run) stopReading();
      };
      voices.speak(said);
    };
    say(0);
  }

  // Put away, the app stops reading.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopReading();
  });

  // ── Learn ──────────────────────────────────────────────────────────────────
  // The page is made of blocks, which spread.js lays out over one leaf, or more where one does
  // not hold them; a leaf is turned by the foot, a swipe or an arrow key, and by the voice when
  // it comes to the next one.

  /** The leaves of the Learn page shown; null on another page. @type {ReturnType<typeof createSpread> | null} */
  let spread = null;
  /** Begins reading the Learn page shown, by itself; null where it cannot be read. @type {(() => void) | null} */
  let readByItself = null;
  /** The Learn page is come back to from the page after it: its last leaf is opened. */
  let fromAfter = false;

  /** A picture: its drawing, in the place the page has for it; while there is none, a frame with what it will show. @param {import('../course/course.js').Picture} picture */
  function plateOf(picture) {
    const plate = make('div', 'plate');
    plate.setAttribute('role', 'img');
    plate.setAttribute('aria-label', `A drawing: ${picture.shows}`);
    pictureSvg(picture.drawing).then((svg) => {
      plate.classList.add(svg ? 'drawing' : 'empty');
      if (svg) plate.innerHTML = svg;
      else plate.append(make('span', 'label', 'Drawing'), make('i', '', picture.shows));
    });
    return plate;
  }

  /** @param {Step} step */
  function learnPage(step) {
    const { say, keys, figure, places = [], hear = [], pictures = [], recordings = [] } = step.learn;
    /** @type {import('./spread.js').Piece[]} */
    const pieces = [];
    /** @param {import('./spread.js').Piece['kind']} kind @param {string} className @param {HTMLElement[]} inside @param {{ opens?: boolean }} [more] */
    const piece = (kind, className, inside, more = {}) => {
      const block = make('div', `block ${className}`);
      block.append(...inside);
      pieces.push({ el: block, kind, ...more });
      return block;
    };

    const head = make('div', 'block learn-head');
    if (step.year) head.append(make('p', 'label step-label', String(step.year)));
    head.append(make('h1', 'step-title', step.title));
    /** @type {HTMLButtonElement | null} */
    let word = null;
    /** What the voice reads, by the blocks it stands in. */
    const spoken = say.map((said) => piece('words', 'para', [make('p', 'said', said)]));
    if (keys) {
      const block = piece('words', 'opens', [make('h2', 'label', 'At the keys'), make('p', 'said', keys)], { opens: true });
      spoken.push(block, block);
      if (step.learn.hears) {
        // The page says what the app heard, and leads to the guide's page on the cable and the microphone.
        heardLine = make('p', 'status-text heard-now');
        heardLine.setAttribute('aria-live', 'polite');
        const more = touchWord('to-piano', 'Cable or microphone ›');
        more.addEventListener('click', () => on.piano());
        const row = make('div', 'heard-row');
        row.append(heardLine, more);
        block.append(row);
        on.hears();
      }
    }
    const recorded = clipsOf(step);
    if (recorded) {
      const stage = STEPS.filter((one) => one.stage === step.stage && one !== step).flatMap((one) => clipsOf(one) ?? []);
      void clips.show(recorded.map((clip) => clip.address), stage.map((clip) => clip.address));
    } else clips.leave();
    if (recorded || deviceVoice()) {
      const listen = touchWord('read-aloud', 'Read aloud', 'listen');
      listen.setAttribute('aria-pressed', 'false');
      const texts = pageWords(step);
      const toggle = () => (reading.word === listen ? stopReading() : startReading(texts, listen, spoken, recorded));
      listen.addEventListener('click', toggle);
      onSpace = (_, down) => {
        if (down) toggle();
      };
      if (recorded) readByItself = () => startReading(texts, listen, spoken, recorded, true);
      head.append(listen);
      word = listen;
    }
    if (figure) {
      const drawn = make('figure', 'fig-box');
      drawn.innerHTML = figureSvg(figure);
      piece('figure', 'drawn', [drawn]);
    }
    // Bars to try at the piano, each with the word that opens the stage they lead to.
    for (const { stage, figure: tried } of places) {
      const first = WAY.find((one) => one.stage === stage);
      if (!first) continue;
      const drawn = make('figure', 'fig-box');
      drawn.innerHTML = figureSvg(tried);
      const begin = touchWord('place-begin', `Begin with stage ${stage} ›`);
      begin.addEventListener('click', () => {
        on.begin(first);
        on.go(first, 'learn');
      });
      piece('words', 'place', [drawn, begin]);
    }
    if (hear.length > 0) {
      const sounds = make('div', 'hear');
      sounds.append(make('span', 'label', 'Hear it'));
      hear.forEach((one, index) => {
        if (index > 0) sounds.append(make('span', 'dot', '·'));
        const heard = act('hear-word', one.label);
        heard.addEventListener('click', () => sound(one.keys, { gap: one.gap, lengths: one.lengths, velocity: one.velocity }));
        sounds.append(heard);
      });
      piece('notes', 'heard', [sounds]);
    }
    if (recordings.length > 0) {
      const links = make('div', 'recordings');
      const label = make('h2', 'label');
      onNetwork = () => void (label.textContent = recordingsLabel(recordings, navigator.onLine));
      onNetwork();
      links.append(label);
      for (const one of recordings) {
        const link = make('a', 'recording');
        writeWord(link, one.label, 'listen');
        link.href = one.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        links.append(link);
      }
      piece('notes', 'opens', [links], { opens: true });
    }
    if (pictures.length > 0) piece('pictures', 'drawn pictures', pictures.map(plateOf));
    const first = step.play?.easier && on.piece(step.play.easier.piece);
    if (step.play?.easier && first) {
      const easier = pieceWord(step.play.easier.piece, first.title, first.composer);
      writeWord(/** @type {HTMLElement} */ (easier.firstElementChild), `${first.title} ›`);
      piece('notes', 'opens easier', [make('h2', 'label', 'An easier one first'), make('p', 'said', step.play.easier.why), easier], { opens: true });
    }
    if (step.listenFor && step.listenFor.length > 0) {
      const list = make('ul');
      list.append(...step.listenFor.map((one) => make('li', '', one)));
      piece('notes', 'opens listen-for', [make('h2', 'label', 'When you play it, listen for'), list], { opens: true });
    }

    /** The head of a leaf after the first: the title once more, small. */
    const again = () => {
      const block = make('div', 'block learn-again');
      block.append(make('p', 'label', step.title));
      return block;
    };
    spread = createSpread({
      body, head, again, word, pieces,
      turned: () => {
        if (shown) paintFoot(shown.step, shown.part, shown.course, shown.which);
      },
    });
    // A key of the figure, touched, sounds.
    spread.page.addEventListener('pointerdown', (event) => {
      const key = /** @type {Element} */ (event.target).closest('[data-pitch]');
      if (!key) return;
      const pitch = Number(key.getAttribute('data-pitch'));
      sound([[pitch]], { gap: 900 });
      key.classList.add('lit');
      setTimeout(() => key.classList.remove('lit'), 450);
    });
    ending = stopReading;
    return spread.page;
  }

  // The screen turned, the window drawn larger or smaller, a font come late: the page is laid out anew.
  new ResizeObserver(() => spread?.lay()).observe(body);
  document.fonts.addEventListener('loadingdone', () => spread?.lay(true));

  // ── Drill: notes, keys and lines ───────────────────────────────────────────

  /** @param {DrillAt} one */
  function notesDrill({ drill, step, label, passed, before, eased, first }) {
    const byKey = drill.kind === 'keys';
    const pool = byKey ? [...String(drill.letters)].map((letter) => /** @type {import('../score/pitch.js').StepName} */ (letter)) : notePool(String(drill.notes));
    const next = asker(/** @type {(string | DrillNote)[]} */ (pool), (a, b) => (typeof a === 'string' || typeof b === 'string' ? a === b : sameNote(a, b)));
    const fifths = drill.fifths ?? 0;
    const known = landmarksAt(step);
    const landmarks = notePool(known.join(' ') || 'C4').map(placed);
    const microphone = on.input().id === 'sound';
    let round = newRound(!before && !eased);
    let at = -1;
    /** @type {{ right: boolean, said: string, pitch?: number, letter?: string } | null} */
    let answer = null;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    const page = make('div', 'drill');
    const text = drillText(drill, label, byKey ? 'Play a key with that name on the piano, or touch it on the keys below.' : 'Name the note: touch its letter, or play its key.');

    const middle = make('div', 'drill-middle');
    const asking = make('div', 'drill-shown');
    const said = make('p', 'drill-said');
    said.setAttribute('aria-live', 'polite');
    const letters = make('div', 'letters');
    if (!byKey) {
      for (const letter of LETTERS) {
        const word = act('letter', letter, { letter });
        word.setAttribute('aria-label', `The note is ${letter}`);
        letters.append(word);
      }
    }
    const keys = make('div', 'drill-keys');
    middle.append(asking, said, ...(byKey ? [] : [letters]), keys);

    const { pane, again, paint: paintRound } = roundPane(tellMore);
    page.append(text, middle, pane);

    const [from, to] = stretchOf([48, 71, ...(byKey ? [] : /** @type {DrillNote[]} */ (pool).map((one) => one.pitch))]);

    function ask() {
      clearTimeout(timer);
      at = next();
      answer = null;
      paint();
      if (byKey) on.listen(microphone ? keysOf(/** @type {any} */ (pool[at]), HEARD_FROM, HEARD_TO) : [], [], true);
      else on.listen([/** @type {DrillNote} */ (pool[at]).pitch]);
    }

    /** @param {{ letter?: string, pitch?: number }} given @param {boolean} played   struck on the instrument */
    function answered(given, played) {
      if (answer || roundDone(round) || at < 0) return;
      clearTimeout(timer);
      if (byKey) {
        const letter = /** @type {import('../score/pitch.js').StepName} */ (pool[at]);
        const right = given.pitch !== undefined && isKeyOf(letter, given.pitch);
        answer = { right, said: '', pitch: given.pitch };
        if (!played && given.pitch !== undefined) sound([[given.pitch]], { gap: 900 });
      } else {
        const asked = /** @type {DrillNote} */ (pool[at]);
        const judged = noteAnswer(asked, /** @type {any} */ (given), known);
        answer = { ...judged, ...given };
        if (!played) sound(given.pitch !== undefined && !judged.right ? [[given.pitch], [asked.pitch]] : [[asked.pitch]], { gap: 600 });
      }
      round = mark(round, answer.right);
      on.listen([]);
      paint();
      if (roundDone(round)) {
        const end = roundEnd(round);
        if (end.passed) passed();
        else if (round.aid && !end.aidNext) first();
        return;
      }
      if (answer.right) timer = setTimeout(ask, NEXT_AFTER_MS);
    }

    function paint() {
      const asked = pool[at];
      const done = roundDone(round);
      if (byKey) {
        const letter = /** @type {import('../score/pitch.js').StepName} */ (asked);
        asking.innerHTML = '';
        asking.append(make('span', 'drill-letter', letter));
        /** @type {Record<number, 'lit' | 'wrong'>} */
        const lit = {};
        if (answer?.pitch !== undefined) lit[answer.pitch] = answer.right ? 'lit' : 'wrong';
        keys.innerHTML = keyboardSvg({ from, to, touch: true, groups: round.aid, named: round.aid ? { 48: 'C', 53: 'F', 60: 'C', 65: 'F' } : {}, lit, middle: true, title: 'The keys: touch the one asked for' });
        said.textContent = answer ? `${answer.right ? 'Yes' : 'Not that one'}: ${keyHint(letter)}.` : '';
      } else {
        const one = /** @type {DrillNote} */ (asked);
        const wrongKey = answer && !answer.right && answer.pitch !== undefined ? answer.pitch : null;
        const wrong = wrongKey === null ? null : (() => {
          const spelt = notePool(spellOf(wrongKey))[0];
          return spelt ? placed(spelt) : null;
        })();
        asking.innerHTML = drillStaffSvg(placed(one), { staves: drill.staves, fifths, landmarks: round.aid ? landmarks : [], wrong });
        /** @type {Record<number, 'lit' | 'wrong'>} */
        const lit = {};
        if (answer) {
          lit[one.pitch] = 'lit';
          if (wrongKey !== null) lit[wrongKey] = 'wrong';
        }
        keys.innerHTML = keyboardSvg({ from, to, touch: true, lit, middle: true, title: 'The keys: touch the note’s key' });
        for (const word of letters.querySelectorAll('button')) {
          const letter = /** @type {HTMLElement} */ (word).dataset.letter;
          word.className = `letter${answer && letter === one.letter ? ' right' : ''}${answer && !answer.right && answer.letter === letter ? ' wrong' : ''}`;
        }
        said.textContent = answer?.said ?? '';
        said.classList.toggle('wrong', Boolean(answer && !answer.right));
      }
      paintRound(round, byKey ? 'keys' : 'notes', answer !== null, done ? 'Ten more' : answer && !answer.right ? (byKey ? 'Next key ›' : 'Next note ›') : '');
    }

    again.addEventListener('click', () => {
      if (roundDone(round)) {
        const { aidNext } = roundEnd(round);
        round = newRound(round.aid && aidNext);
      }
      ask();
    });
    letters.addEventListener('click', (event) => {
      const word = /** @type {Element} */ (event.target).closest('[data-letter]');
      if (word instanceof HTMLElement) answered({ letter: word.dataset.letter }, false);
    });
    keys.addEventListener('pointerdown', (event) => {
      const key = /** @type {Element} */ (event.target).closest('[data-pitch]');
      if (key) answered({ pitch: Number(key.getAttribute('data-pitch')) }, false);
    });
    onKey = (pitch, t) => {
      // Through the microphone, what it hears of the app's own sound is not the player's.
      if (microphone && t < quietUntil) return;
      answered({ pitch }, true);
    };
    ending = () => {
      clearTimeout(timer);
      on.listen([]);
    };
    ask();
    return page;
  }

  /** A line of music, read and played key by key: the music waits, as in Practice. @param {DrillAt} one */
  function lineDrill({ drill, step, label, passed }) {
    const known = landmarksAt(step);
    const staves = drill.staves ?? 'treble';
    const lines = (drill.lines ?? []).map((music) => {
      const columns = columnsOf(music, staves);
      return { columns, moments: momentsOf(columns) };
    });
    const microphone = on.input().id === 'sound';
    let rounds = 0;
    let round = newRound(false, LINES);
    /** The line on the page. */
    let line = /** @type {typeof lines[number]} */ (lines[0]);
    let run = newLine();
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    const page = make('div', 'drill');
    const middle = make('div', 'drill-middle');
    const asking = make('div', 'drill-shown');
    const said = make('p', 'drill-said wrong');
    said.setAttribute('aria-live', 'polite');
    const keys = make('div', 'drill-keys');
    middle.append(asking, said, keys);
    const { pane, again, paint: paintRound } = roundPane(tellMore);
    page.append(drillText(drill, label, 'Play the line in your own time, on the piano or on the keys below.'), middle, pane);
    const [from, to] = stretchOf([48, 71, ...lines.flatMap((one) => one.moments.flatMap((moment) => moment.notes.map((note) => note.pitch)))]);

    function ask() {
      clearTimeout(timer);
      line = /** @type {typeof line} */ (lines[/** @type {number} */ (linesOf(lines.length, rounds)[round.marks.length])]);
      run = newLine();
      listen([]);
      paint();
    }

    /** @param {number} at   a moment of the line @returns {number[]} its keys */
    const keysAt = (at) => line.moments[at]?.notes.map((note) => note.pitch) ?? [];
    /** What the microphone listens for: the keys of the moment waited for, over the ones that sound still. @param {number[]} sounding */
    const listen = (sounding) => on.listen(keysAt(run.at), sounding);

    /** @param {number} pitch @param {boolean} played   struck on the instrument, which sounds by itself */
    function struck(pitch, played) {
      if (lineDone(run, line.moments)) return;
      const before = run.at;
      run = strike(run, line.moments, pitch);
      if (!played) sound([[pitch]], { gap: 900 });
      if (lineDone(run, line.moments)) {
        round = mark(round, run.slips === 0);
        on.listen([]);
        if (!roundDone(round)) timer = setTimeout(ask, NEXT_AFTER_MS);
        else if (roundEnd(round).passed) passed();
      } else if (run.at !== before) listen(keysAt(before));
      paint();
    }

    function paint() {
      const moment = line.moments[run.at];
      const waiting = moment ? moment.notes.filter((note) => !run.struck.includes(note.pitch)).map((note) => placed(note).step) : [];
      asking.innerHTML = lineDrillSvg(line.columns, { staves, fifths: drill.fifths, at: moment ? moment.column : line.columns.length, waiting });
      keys.innerHTML = keyboardSvg({ from, to, touch: true, lit: run.wrong === null ? {} : { [run.wrong]: 'wrong' }, middle: true, title: 'The keys: touch the notes of the line' });
      said.textContent = moment && run.wrong !== null ? slipText(moment, run.wrong, known) : '';
      paintRound(round, 'lines', moment === undefined, roundDone(round) ? 'Five more' : '');
    }

    again.addEventListener('click', () => {
      rounds += 1;
      round = newRound(false, LINES);
      ask();
    });
    keys.addEventListener('pointerdown', (event) => {
      const touched = /** @type {Element} */ (event.target).closest('[data-pitch]');
      if (touched) struck(Number(touched.getAttribute('data-pitch')), false);
    });
    onKey = (pitch, t) => {
      // Through the microphone, what it hears of the app's own sound is not the player's.
      if (microphone && t < quietUntil) return;
      struck(pitch, true);
    };
    ending = () => {
      clearTimeout(timer);
      on.listen([]);
    };
    ask();
    return page;
  }

  // ── Drill: a choice of answers ─────────────────────────────────────────────

  /**
   * A sign, some bars or a word is shown and asked about; the player touches an answer. A right
   * answer goes on by itself after its line of why could be read, a wrong one waits.
   * @param {DrillAt} one
   */
  function chooseDrill({ drill, label, passed, before, eased, first, met }) {
    const { fresh, earlier } = askedIn(drill, met);
    let rounds = 0;
    let round = newRound(!before && !eased);
    let asked = questionsOf(fresh, earlier, rounds);
    /** @type {string[]} */
    let choices = [];
    /** @type {string | null} the answer given */
    let given = null;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    const page = make('div', 'drill');
    const middle = make('div', 'drill-middle');
    const asking = make('div', 'drill-shown');
    const question = make('p', 'drill-ask');
    const answers = make('div', 'answers');
    const said = make('p', 'drill-said');
    said.setAttribute('aria-live', 'polite');
    middle.append(asking, question, answers, said);
    const { pane, again, paint: paintRound } = roundPane(tellMore);
    page.append(drillText(drill, label), middle, pane);

    const now = () => /** @type {import('../course/course.js').Question} */ (asked[Math.min(round.marks.length - (given === null ? 0 : 1), asked.length - 1)]);

    function ask() {
      clearTimeout(timer);
      given = null;
      const one = now();
      choices = choicesOf(one, round.aid);
      asking.innerHTML = one.figure ? figureSvg(one.figure) : '';
      asking.hidden = !one.figure;
      // A question that comes back says so: its subject is not this step's.
      question.textContent = earlier.includes(one) ? `From an earlier lesson. ${one.ask}` : one.ask;
      paint();
    }

    function paint() {
      const one = now();
      answers.replaceChildren(...choices.map((choice) => {
        const word = act(`answer${given !== null && choice === one.right ? ' right' : ''}${given === choice && choice !== one.right ? ' wrong' : ''}`, choice, { answer: choice });
        word.disabled = given !== null;
        return word;
      }));
      answers.classList.toggle('short', choices.every((choice) => choice.length <= 14));
      said.textContent = given === null ? '' : one.why;
      paintRound(round, 'choose', given !== null, roundDone(round) ? 'Ten more' : given !== null && given !== one.right ? 'Next ›' : '');
    }

    answers.addEventListener('click', (event) => {
      const word = /** @type {Element} */ (event.target).closest('[data-answer]');
      if (!(word instanceof HTMLElement) || given !== null || roundDone(round)) return;
      const one = now();
      given = String(word.dataset.answer);
      const right = given === one.right;
      // A question from an earlier step, answered wrong, is marked and does not fail the round.
      round = right || !earlier.includes(one) ? mark(round, right) : spare(round);
      paint();
      if (roundDone(round)) {
        const end = roundEnd(round);
        if (end.passed) passed();
        else if (round.aid && !end.aidNext) first();
      } else if (right) timer = setTimeout(ask, READ_AFTER_MS);
    });
    again.addEventListener('click', () => {
      if (roundDone(round)) {
        const { aidNext } = roundEnd(round);
        rounds += 1;
        round = newRound(round.aid && aidNext);
        asked = questionsOf(fresh, earlier, rounds);
      }
      ask();
    });
    ending = () => clearTimeout(timer);
    ask();
    return page;
  }

  // ── Drill: a rhythm on one key ─────────────────────────────────────────────

  /** One line, always the same (`music`), or three made anew from a bank of bars. @param {DrillAt} one */
  function rhythmDrill({ drill, label, step, passed }) {
    const time = drill.time ?? [4, 4];
    /** @type {string[]} the lines made, the one on the page last */
    const made = [drill.bank ? rhythmLine(drill.bank, drill.fresh ?? drill.bank) : String(drill.music)];
    let music = String(made[0]);
    let rhythm = parseRhythm(music);
    const lines = drill.bank ? RHYTHM_LINES : 1;
    let clean = 0;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const beat = drill.beat ?? 1;
    const bar = (time[0] * 4) / time[1];
    let bpm = drill.tempo ?? 72;
    const microphone = on.input().id === 'sound';
    /** @type {{ t0: number, due: number[], beatMs: number, quarterMs: number, frame: number, ends: number } | null} */
    let run = null;
    let taps = noTaps(rhythm.notes.length);
    let lit = -1;
    let said = '';

    const page = make('div', 'drill rhythm');
    const text = drillText(drill, label);

    // The values the line is made of, as the step's Learn page draws them.
    const values = make('div', 'drill-values');
    const figure = step.learn.figure;
    if (figure && (figure.kind === 'values' || figure.kind === 'rhythm')) values.innerHTML = figureSvg(figure);

    const middle = make('div', 'drill-middle');
    const controls = make('div', 'rhythm-controls');
    const tempo = make('span', 'rhythm-tempo');
    const slower = touchWord('', 'Slower', 'slower');
    const faster = touchWord('', 'Faster', 'faster');
    const begin = touchWord('rhythm-begin', 'Begin', 'begin');
    const stop = touchWord('rhythm-stop', 'Stop', 'stop');
    const pace = make('span', 'rhythm-pace');
    pace.append(slower, faster);
    const go = make('span', 'rhythm-go');
    go.append(begin, stop);
    // Lines made anew: a mark for each played well, and another line for one that will not come.
    const count = make('span', 'drill-marks rhythm-marks');
    const another = touchWord('', 'Another line ›');
    controls.append(tempo, pace, ...(lines > 1 ? [count, another] : []), go);
    const line = make('div', 'rhythm-line');
    const result = make('p', 'drill-said');
    result.setAttribute('aria-live', 'polite');
    const pad = act('tap-pad', '');
    pad.innerHTML = `<span class="label">Tap here</span><i>${microphone ? 'Or play middle C, or press the space bar' : on.input().id === 'midi' ? 'Or play any key on the piano, or press the space bar' : 'Or press the space bar'}</i>`;
    middle.append(controls, line, result, pad);
    page.append(text, values, middle);

    function paint() {
      tempo.innerHTML = `<svg aria-hidden="true" width="9" height="21" viewBox="0 0 12 28"><ellipse class="f-ink" cx="5.2" cy="23.4" rx="4.9" ry="3.4" transform="rotate(-22 5.2 23.4)"/><line class="s-ink" x1="9.6" y1="22.4" x2="9.6" y2="1" stroke-width="1.4"/></svg>${beat === 1.5 ? '<svg aria-hidden="true" width="6" height="21" viewBox="0 0 6 28"><circle class="f-ink" cx="3" cy="22" r="1.8"/></svg>' : ''}<span> = ${bpm}</span>`;
      line.innerHTML = rhythmSvg(music, { kind: 'rhythm', time, title: 'The rhythm to play', lit, counts: made.length === 1, marks: taps.results.map((r) => (r === null ? null : r === 'missed' || Math.abs(r) > TOLERANCE_MS ? 'bad' : 'ok')) });
      count.innerHTML = Array.from({ length: lines }, (_, index) => `<span>${index < clean ? TICK : DOT}</span>`).join('');
      count.setAttribute('aria-label', `${clean} of ${lines} lines`);
      another.disabled = run !== null;
      result.textContent = said;
      begin.hidden = run !== null;
      stop.hidden = run === null;
      slower.disabled = run !== null || bpm <= TEMPO.min;
      faster.disabled = run !== null || bpm >= TEMPO.max;
    }

    function halt(/** @type {boolean} */ finished) {
      if (!run) return;
      cancelAnimationFrame(run.frame);
      run = null;
      lit = -1;
      on.quiet();
      on.listen([]);
      if (finished) {
        const good = tally(taps).passed;
        if (good) clean += 1;
        said = rhythmText(taps, undefined, clean === lines ? DRILL_PASSED : `${capital(countWord(lines - clean))} more.`);
        if (good && clean === lines) passed();
        else if (good) timer = setTimeout(anew, READ_AFTER_MS);
      } else said = '';
      paint();
    }

    /** A line not played yet, its counts no longer under it. */
    function anew() {
      clearTimeout(timer);
      music = rhythmLine(drill.bank ?? [], drill.fresh ?? drill.bank ?? [], made);
      made.push(music);
      rhythm = parseRhythm(music);
      taps = noTaps(rhythm.notes.length);
      said = '';
      paint();
    }

    function tick() {
      if (!run) return;
      const now = performance.now() - run.t0;
      taps = missedBy(taps, run.due, now, run.beatMs);
      let next = -1;
      for (let index = 0; index < run.due.length; index += 1) {
        if (/** @type {number} */ (run.due[index]) <= now + run.beatMs / 4) next = index;
      }
      lit = now >= -run.beatMs / 4 ? next : -1;
      paint();
      if (performance.now() > run.ends) return halt(true);
      run.frame = requestAnimationFrame(tick);
    }

    function start() {
      halt(false);
      // Begun again after a line played well: another; after the last of them, three more.
      if (lines > 1 && tally(taps).passed) anew();
      if (clean === lines) clean = 0;
      clearTimeout(timer);
      const counted = rhythmClicks(rhythm, { bar, beat, bpm });
      const first = performance.now() + 300;
      const quarterMs = counted.beatMs / beat;
      taps = noTaps(rhythm.notes.length);
      said = time[0] === 6 ? 'Two bars of clicks, then play.' : 'One bar of clicks, then play.';
      run = { t0: first + counted.start, due: dueTimes(rhythm, quarterMs), beatMs: counted.beatMs, quarterMs, frame: 0, ends: first + counted.start + rhythm.length * quarterMs + counted.beatMs / 2 };
      on.clicks(counted.clicks.map((click) => ({ t: first + click.t, accent: click.accent })));
      on.listen(microphone ? [60] : []);
      run.frame = requestAnimationFrame(tick);
      paint();
    }

    /** @param {number} t   ms, the page's clock, the input's delay taken off */
    function struck(t) {
      if (!run) return;
      taps = tap(taps, run.due, t - run.t0, run.beatMs);
      if (microphone) on.listen([60], [60]);
      paint();
    }

    begin.addEventListener('click', start);
    another.addEventListener('click', anew);
    stop.addEventListener('click', () => halt(false));
    slower.addEventListener('click', () => {
      bpm = Math.max(TEMPO.min, bpm - TEMPO.step);
      paint();
    });
    faster.addEventListener('click', () => {
      bpm = Math.min(TEMPO.max, bpm + TEMPO.step);
      paint();
    });
    pad.addEventListener('pointerdown', (event) => {
      pad.classList.add('down');
      struck(event.timeStamp || performance.now());
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(type, () => pad.classList.remove('down'));
    onKey = (_pitch, t) => struck(t - on.input().latencyMs);
    onSpace = (t, down) => {
      if (down) struck(t);
    };
    ending = () => {
      clearTimeout(timer);
      halt(false);
    };
    paint();
    return page;
  }

  /** A drill of another file (lesson-drills.js): its page, with what it does with what is played. @param {import('./lesson-drills.js').Made} made */
  function madeDrill(made) {
    const microphone = on.input().id === 'sound';
    // Through the microphone, what it hears of the app's own sound is not the player's.
    onKey = (pitch, t) => {
      if (!(microphone && t < quietUntil)) made.key?.(pitch, t - on.input().latencyMs);
    };
    onRelease = (pitch, t) => made.release?.(pitch, t - on.input().latencyMs);
    onSpace = made.space ?? null;
    ending = made.end;
    return made.page;
  }

  /** One of the step's drills. @param {Step} step @param {CourseState} course @param {number} which */
  function drillPage(step, course, which) {
    const drills = drillsOf(step);
    const drill = /** @type {Drill} */ (drills[which]);
    const one = {
      drill, step, label: drills.length > 1 ? `Drill ${which + 1} of ${drills.length}` : 'Drill', passed: () => on.drilled(step, which), before: isDrilled(course, step, which),
      eased: firstRoundDone(course, step, which) || !aidedFirst(step, drill), first: () => on.eased(step, which),
      met: (/** @type {string} */ id) => {
        const from = stepOf(id);
        return from !== null && isDone(course, from);
      },
    };
    const with_ = { listen: on.listen, sound, clicks: on.clicks, quiet: on.quiet, microphone: on.input().id === 'sound', cable: on.input().id === 'midi', more: tellMore };
    if (drill.kind === 'rhythm') return rhythmDrill(one);
    if (drill.kind === 'lines') return lineDrill(one);
    if (drill.kind === 'choose') return chooseDrill(one);
    if (drill.kind === 'hold') return madeDrill(holdDrill(one, with_));
    if (drill.kind === 'cards') return madeDrill(cardsDrill(one, with_));
    if (drill.kind === 'fingers') return madeDrill(fingersDrill(one, with_));
    return notesDrill(one);
  }

  /** A piece by its title and who wrote it, which opens it. @param {string} id @param {string} title @param {string} composer */
  function pieceWord(id, title, composer) {
    const word = act('more-piece', '', { piece: id });
    word.append(make('span', 'piece-title', title), make('span', 'piece-composer', composerText(composer)));
    return word;
  }

  // ── Done ───────────────────────────────────────────────────────────────────

  /** @param {Step} step @param {CourseState} course */
  function donePage(step, course) {
    const record = recordOf(course, step.id);
    const page = make('div', 'done-page');
    const head = make('div', 'done-head');
    head.append(make('p', 'label step-label', 'Done'), make('h1', 'step-title', step.title));
    const learnt = make('section', 'done-column');
    learnt.append(make('h2', 'label', 'What you learnt'), make('p', 'said', step.learnt));
    if (pieceOf(step)) {
      const rungs = make('ol', 'rungs');
      rungsOf(step).forEach((rung, index) => {
        const when = record.rungs[index];
        const item = make('li', when === undefined ? '' : 'passed');
        item.innerHTML = when === undefined ? DOT : TICK;
        item.append(make('span', 'rung-name', step.play?.just ? (on.piece(rung.piece)?.title ?? rung.name) : rung.name), make('span', 'rung-when', when === undefined ? '' : whenText(when, Date.now())));
        rungs.append(item);
      });
      learnt.append(make('h2', 'label', 'How you played it'), rungs);
    }
    const ear = make('section', 'done-column');
    if (step.listenFor && step.listenFor.length > 0) {
      ear.append(make('h2', 'label', 'Listen for'));
      const list = make('ul', 'ticks');
      for (const one of step.listenFor) {
        const item = make('li');
        const box = act('tick-box', '');
        box.setAttribute('aria-pressed', 'false');
        box.setAttribute('aria-label', one);
        box.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><circle class="s-gr" cx="10" cy="10" r="6.5" fill="none" stroke-width="1.3"/><path class="s-ink tick-mark" d="M5 10.5 C7 11.5 8 13.5 8.8 15.5 C10.8 10 13.8 6 18 3" fill="none" stroke-width="1.7" stroke-linecap="round"/></svg>';
        box.addEventListener('click', () => box.setAttribute('aria-pressed', String(box.getAttribute('aria-pressed') !== 'true')));
        item.append(box, make('span', '', one));
        list.append(item);
      }
      ear.append(list);
    }
    const next = make('section', 'done-column');
    const { after } = neighbours(step);
    next.append(make('h2', 'label', 'Next'));
    if (after) {
      next.append(make('p', 'next-title', after.title), touchWord('next-go', 'Go on ›', undefined, { go: 'next' }));
    } else {
      next.append(touchWord('next-go', 'The course ›', undefined, { go: 'course' }));
    }
    const ways = make('div', 'next-ways');
    ways.append(...[...next.querySelectorAll('.next-go')]);
    const tunes = step.play?.just ? rungsOf(step).map((rung) => rung.piece) : [];
    if (pieceOf(step) && tunes.length === 0) ways.append(touchWord('', 'Play this one again', 'begin', { go: 'play' }));
    next.append(ways);
    // More to play: the pieces of the Library that ask for what the step taught, named as the Library names them; of a step for playing only, its own tunes.
    const more = make('ul', 'more-pieces');
    for (const id of [...tunes, ...(step.play?.also ?? [])]) {
      const piece = on.piece(id);
      if (!piece) continue;
      const item = make('li');
      item.append(pieceWord(id, piece.title, piece.composer));
      more.append(item);
    }
    // And the chapters beside the course's way whose pieces are within reach now.
    for (const chapter of chaptersAt(step)) {
      const word = act('more-piece', '', { chapter: chapter.id });
      word.append(make('span', 'piece-title', chapter.title), make('span', 'piece-composer', stageOf(chapter.stage)?.name ?? ''));
      const item = make('li');
      item.append(word);
      more.append(item);
    }
    if (more.children.length > 0) next.append(make('h2', 'label more-label', tunes.length > 0 ? 'Play them again' : 'More to play'), more);
    page.append(head, learnt, ear, next);
    return page;
  }

  // ── The page around them ───────────────────────────────────────────────────

  /** The foot: back, the parts, on. @param {Step} step @param {Part} part @param {CourseState} course @param {number} which   the drill shown */
  function paintFoot(step, part, course, which) {
    const has = partsOf(step);
    parts.replaceChildren(
      ...has.flatMap((one, index) => {
        const word = act(`label-link part${one === part ? ' chosen' : ''}`, PART_NAME[one], { go: one });
        if (one === part) word.setAttribute('aria-current', 'page');
        const done = (one === 'learn' && recordOf(course, step.id).read !== undefined && part !== 'learn') || (one === 'drill' && recordOf(course, step.id).drill !== undefined);
        if (done) word.setAttribute('aria-label', `${PART_NAME[one]}, done`);
        return index === 0 ? [word] : [make('span', 'dot', '·'), word];
      }),
    );
    const { before, after } = neighbours(step);
    const at = has.indexOf(/** @type {any} */ (part));
    /** @type {[string, string] | null} */
    let left = null;
    /** @type {[string, string] | null} */
    let right = null;
    // Between the drills of a step, the foot leads from one to the next.
    const drills = part === 'drill' ? drillsOf(step).length : 0;
    if (which > 0 && part === 'drill') left = [`‹ Drill ${which}`, 'drill-back'];
    else if (part === 'done') left = [`‹ ${PART_NAME[/** @type {'learn'} */ (has[has.length - 1])]}`, String(has[has.length - 1])];
    else if (at > 0) left = [`‹ ${PART_NAME[/** @type {'learn'} */ (has[at - 1])]}`, String(has[at - 1])];
    else if (before) left = [`‹ ${before.title}`, 'previous'];
    const nextPart = part === 'done' ? undefined : has[at + 1];
    if (which + 1 < drills) right = ['Next drill ›', 'drill-on'];
    else if (nextPart) right = [`Next · ${PART_NAME[nextPart]} ›`, nextPart];
    else if (part !== 'done' && isDone(course, step)) right = ['Lesson done ›', 'done'];
    else if (step.aside) right = ['The course ›', 'course'];
    else if (part === 'learn' && doneBy(step) === 'word') right = ['Lesson done ›', 'learnt'];
    else if (part !== 'done' && after) right = [`${after.title} ›`, 'next'];
    // A round is over and the drill not passed: the way on is the next round, not the next part.
    if (part === 'drill' && onward && !isDrilled(course, step, which)) right = [`${onward.word} ›`, 'more'];
    // Of a Learn page of several leaves, the leaf before and the one after come first.
    if (part === 'learn' && spread && spread.at() > 0) left = [`‹ Page ${spread.at()}`, 'leaf-before'];
    if (part === 'learn' && spread && spread.at() < spread.count() - 1) right = [`Page ${spread.at() + 2} ›`, 'leaf-after'];
    // On the Done page, Go on stands once: in its column, under what is next.
    for (const [word, said] of /** @type {[HTMLElement, [string, string] | null][]} */ ([[back, left], [forward, right]])) {
      word.hidden = said === null;
      writeWord(word, said?.[0] ?? '');
      word.dataset.go = said?.[1] ?? '';
    }
  }

  /** Where a word of the page, a swipe or an arrow key leads. @param {string} go @param {boolean} [backwards]   by the word, the swipe or the key that goes back */
  function follow(go, backwards = false) {
    if (!shown || !go) return;
    fromAfter = backwards && go === 'learn';
    const { step } = shown;
    const { before, after } = neighbours(step);
    if (go === 'leaf-before' || go === 'leaf-after') spread?.turn(spread.at() + (go === 'leaf-after' ? 1 : -1));
    else if (go === 'previous' && before) on.go(before, 'learn');
    else if (go === 'next' && after) on.go(after, 'learn');
    else if (go === 'drill-on' || go === 'drill-back') showDrill(step, shown.course, shown.which + (go === 'drill-on' ? 1 : -1));
    else if (go === 'course') on.course();
    else if (go === 'more') onward?.go();
    else if (go === 'learnt') {
      on.learnt(step);
      on.go(step, 'done');
    } else if (go === 'learn' || go === 'drill' || go === 'play' || go === 'done') on.go(step, go);
  }

  /**
   * Sideways, by a swipe or an arrow key: what the word at that side of the foot does; on from
   * the Done page, what its *Go on* does.
   * @param {-1 | 1} by
   */
  function sideways(by) {
    if (!shown) return;
    const word = by < 0 ? back : forward;
    if (!word.hidden && word.dataset.go) follow(word.dataset.go, by < 0);
    else if (by > 0 && shown.part === 'done') follow(neighbours(shown.step).after ? 'next' : 'course');
  }

  view.addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target).closest('[data-go]');
    if (target instanceof HTMLElement && target.dataset.go) follow(target.dataset.go, target === back);
    const piece = /** @type {Element} */ (event.target).closest('[data-piece]');
    if (piece instanceof HTMLElement && piece.dataset.piece) on.open(piece.dataset.piece);
    const chapter = /** @type {Element} */ (event.target).closest('[data-chapter]');
    const step = chapter instanceof HTMLElement && chapter.dataset.chapter ? stepOf(chapter.dataset.chapter) : null;
    if (step) on.go(step, 'learn');
  });
  el('lesson-back').addEventListener('click', () => on.course());

  // A finger moved sideways across the page goes on or back. A touch that plays a key or answers a drill is not a swipe.
  readSwipes(body, '.tap-pad, .drill-keys, [data-pitch], .letters, .answers', sideways);

  /** What the page had going ends, its sounds with it, and what is played is nobody's until the next page takes it. */
  function rest() {
    ending();
    ending = () => {};
    hushes += 1;
    on.quiet();
    quietUntil = Math.min(quietUntil, performance.now() + ECHO_MS);
    onKey = () => {};
    onRelease = () => {};
    onSpace = null;
    readByItself = null;
    heardLine = null;
    onward = null;
    onNetwork = () => {};
  }

  /** @param {Step} step @param {CourseState} course @param {number} which */
  function showDrill(step, course, which) {
    rest();
    shown = { step, part: 'drill', course, which };
    body.replaceChildren(drillPage(step, course, which));
    body.scrollTo(0, 0);
    paintFoot(step, 'drill', course, which);
  }

  return {
    /**
     * Shows a part of a step.
     * @param {Step} step @param {Part} part @param {CourseState} course
     * @param {boolean} [backwards]   the player comes back to it from the part after: Learn opens at its last leaf
     */
    show(step, part, course, backwards = false) {
      rest();
      // A step's drills go on at the first one not passed; with all of them passed, from the first.
      const passed = drilledOf(course, step);
      const which = part === 'drill' && passed < drillsOf(step).length ? passed : 0;
      shown = { step, part, course, which };
      el('lesson-stage').textContent = `${stageOf(step.stage)?.apart ? '' : `Stage ${step.stage} · `}${stageOf(step.stage)?.name ?? ''}`;
      const page = part === 'learn' ? learnPage(step) : part === 'drill' && drillsOf(step).length > 0 ? drillPage(step, course, which) : donePage(step, course);
      if (part !== 'learn') spread = null;
      body.replaceChildren(page);
      body.scrollTo(0, 0);
      paintFoot(step, part, course, which);
      spread?.lay();
      if ((fromAfter || backwards) && spread) spread.turn(spread.count() - 1);
      const cameBack = fromAfter || backwards;
      fromAfter = false;
      const first = recordOf(course, step.id).read === undefined;
      if (part === 'learn') on.read(step);
      if (part === 'learn' && first && !cameBack && on.readsItself()) readByItself?.();
      view.dataset.part = part;
    },
    /** What the player stands at, for the foot, after the course changed. @param {CourseState} course */
    stood(course) {
      if (!shown) return;
      shown = { ...shown, course };
      paintFoot(shown.step, shown.part, course, shown.which);
    },
    /** A key struck on the instrument or let go, while the page is up. @param {{ type: string, pitch?: number, t: number }} event */
    key(event) {
      if (event.pitch === undefined) return;
      if (event.type === 'on') onKey(event.pitch, event.t);
      else if (event.type === 'off') onRelease(event.pitch, event.t);
    },
    /** The space bar, pressed or let go, while the page is up. @param {number} t @param {boolean} down */
    space(t, down) {
      onSpace?.(t, down);
    },
    /** Whether the page takes the space bar now: a drill of time, or a page that can be read aloud. */
    takesSpace: () => onSpace !== null,
    /** The page is left: what it had going ends. */
    leave: rest,
    /** The step shown, if any. */
    step: () => shown?.step ?? null,
    /** An arrow key: on to the next part, or back. @param {-1 | 1} by */
    sideways,
    /** Whether the voice is reading a page. */
    reading: () => reading.on,
    /** Whether the page that is up asks for any key, and says what the app heard. */
    asksForKey: () => heardLine?.isConnected === true,
    /** What the app heard of a key played now, in words: said on a Learn page that has a line for it. @param {string} text */
    heard(text) {
      if (heardLine) heardLine.textContent = text;
    },
  };
}

/** A key as a note of the course's shorthand, spelt with sharps. @param {number} pitch */
function spellOf(pitch) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
}
