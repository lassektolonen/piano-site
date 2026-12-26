/**
 * The course: its stages and the steps of the stages that are built, as
 * data (docs/course/PLAN.md; docs/TECHNICAL.md §4, *The course*). Everything a step says and
 * asks for is here, in the order of the steps: to move a step, move its record; the numbers are
 * its name and stay with it. A number that is retired is not given again (`RETIRED`).
 *
 * A step is one lesson in three parts: *Learn*, a page of text written to be heard, with a
 * figure and pictures; *Drill*, one short exercise or more that the app checks; *Play*, a piece
 * met with every aid and passed with the aids taken off, then played at a tempo, then new tunes
 * read from the page (`RUNGS`, `AT_A_TEMPO`, `NEW_TUNE`). A step may leave a part out, or name a piece still to
 * come; and a few steps teach nothing new, and have tunes to play and no more (`JUST_PLAY`). Its title says what one does, hears or sees in it.
 * The steps are in three files, stages 0 to 3 in early.js, stages 4 to 10 in later.js, *A century
 * of piano* in century.js; `STEPS` holds them all.
 *
 * Stage 0 begins with two pages that have a name for an id, and no number: a lesson on the app
 * (`app`), done by the player's word, and a page for whoever has played before (`begin`), which is
 * no lesson (`Step.aside`).
 *
 * *A century of piano* stands after the stages, without a number (`apart`): one chapter to a style
 * of music, with the year of that music (`Step.year`), for any day. Its steps are listed as stage
 * 11's, so that whoever goes through the course comes to them last.
 *
 * Every text here is written to be read aloud: short sentences, no brackets or signs that a
 * voice cannot say, letters and numbers as they are said, nothing that only makes sense to the
 * eye. The page and the voice say the same words.
 *
 * Draft for review: not read by a pianist (docs/course/PLAN.md, *Where this stands*).
 *
 * Pure module: data only.
 */

import { CENTURY } from './century.js';
import { EARLY } from './early.js';
import { LATER } from './later.js';

/** @typedef {import('../score/model.js').Hands} Hands */

/**
 * @typedef {Object} Stage
 * @property {number} stage
 * @property {string} name
 * @property {number} steps     how many steps the plan gives it
 * @property {boolean} open     built: its steps are listed and can be opened
 * @property {true} [apart]     beside the course's way: shown without a number, open on any day; a step of it is done once its piece has been played to its end, well or not
 */

/**
 * A drawing the app makes itself (src/ui/figures.js), where a drawing in lines is honest:
 * the keys, the staff, the values of notes. People and hands are drawings (src/course/pictures.js).
 * @typedef {Object} Figure
 * @property {'keyboard' | 'staff' | 'ladder' | 'values' | 'rhythm' | 'lengths' | 'engraved'} kind
 * @property {string} [name]               engraved: which engraving (tools/course-figures-list.js, src/ui/engravings.js)
 * @property {string} alt                  what it shows, in words: its name to a screen reader; not shown, not read aloud
 * @property {number} [from]               keyboard: its lowest key, a MIDI number (a C)
 * @property {number} [to]                 keyboard: its highest key (a B)
 * @property {Record<number, string>} [named]   keyboard: keys with a name under them
 * @property {Record<number, number>} [fingers] keyboard: keys with a finger's number over them
 * @property {boolean} [groups]            keyboard: the black keys bracketed as twos and threes
 * @property {boolean} [touch]             keyboard: a key touched sounds
 * @property {number[]} [lit]              keyboard, ladder: keys coloured
 * @property {[number, number, string][]} [spans]   keyboard: arcs from key to key, a word over them or none
 * @property {'treble' | 'bass' | 'grand'} [staves]   staff, ladder (a staff over the keys, each note right over its own)
 * @property {boolean} [clef]              staff, ladder: false for the five lines alone
 * @property {number} [fifths]             staff: the key signature, sharps above zero
 * @property {[number, number]} [time]     staff, rhythm: the time signature
 * @property {string} [music]              staff, rhythm, values: the notes in the shorthand of src/ui/figures.js
 * @property {boolean} [names]             staff: each note's letter under it
 * @property {boolean} [landmarks]         staff: the landmark notes named
 * @property {string[]} [under]            staff: a word under each moment, in their order (`a step`)
 * @property {Record<string, string>} [point]   staff, rhythm: its parts named, each with a line to it (`staffSvg`, `rhythmSvg`)
 * @property {boolean} [together]          staff: a dashed line through both staves wherever both hands strike
 * @property {string} [mark]               staff, ladder: letters whose notes are drawn in red
 * @property {boolean} [final]             staff: the piece ends here
 * @property {boolean} [counts]            rhythm: false for no counts under it
 * @property {boolean} [bare]              rhythm: the notes alone, without a line
 * @property {boolean} [oneLine]           staff: on one line, however many its notes
 */

/**
 * A picture (docs/course/PLAN.md §3, *Pictures*): a drawing by its name, or, while there is none
 * of that name, its place on the page with the words of what it will show.
 * @typedef {Object} Picture
 * @property {'drawing'} kind
 * @property {[number, number]} aspect   its width to its height
 * @property {string} [drawing]   its name (`PICTURES`, src/course/pictures.js)
 * @property {string} shows   what it shows, in words
 */

/**
 * A sound to hear on a Learn page: keys played one after another (each a chord, often of one key).
 * @typedef {Object} Sound
 * @property {string} label
 * @property {number[][]} keys
 * @property {number} [gap]          ms from one to the next; 650 without it
 * @property {number[]} [lengths]    ms from each to the next, where they are not all alike
 * @property {number[]} [velocity]   how hard each is struck, 1–127; 80 without it
 */

/**
 * A recording elsewhere, to listen to: the page has a link to it, and nothing of it comes with the app.
 * @typedef {Object} Recording
 * @property {string} label   what it is, and who plays
 * @property {string} url
 */

/**
 * @typedef {Object} Learn
 * @property {string[]} say         the page's paragraphs, read aloud in this order
 * @property {Recording[]} [recordings]   where the music the page speaks of can be heard played
 * @property {string} [keys]        *At the keys*: what to do at the instrument, read aloud after them
 * @property {boolean} [hears]      under *At the keys* the page says what the app heard of a key played now, and a word leads to the guide's page on the cable and the microphone
 * @property {Figure} [figure]
 * @property {{ stage: number, figure: Figure }[]} [places]   bars to try at the piano, and the stage to begin with where they go well: a word under them opens its first step
 * @property {Sound[]} [hear]
 * @property {Picture[]} [pictures]
 */

/**
 * A question on something shown: a sign, two notes, some bars, a word. Two answers are offered
 * with help and four without, the right one among them. `why` stands under the answer given.
 * @typedef {Object} Question
 * @property {string} id           its name among all the course's questions
 * @property {string} ask
 * @property {Figure} [figure]
 * @property {string} right
 * @property {string[]} wrong      one to three others, the likeliest mistake first
 * @property {string[]} [order]    the answers in the order they are always offered (line, space); by lot without it
 * @property {string} why
 */

/**
 * A drill (src/course/drill.js). `say` is what the drill's page says before it begins.
 * @typedef {Object} Drill
 * @property {'keys' | 'notes' | 'lines' | 'rhythm' | 'hold' | 'cards' | 'fingers' | 'choose'} kind
 * @property {string} title
 * @property {string[]} say
 * @property {string} [letters]    keys: the letters asked for, one of them each time
 * @property {string} [notes]      notes: the notes shown, one of them each time (`C4`, `F#4`; `/b` puts middle C on the lower staff)
 * @property {string[]} [lines]    lines: short lines of music to read and play, in the shorthand of src/ui/figures.js; a round takes five of them. Fingers: rows of finger numbers, the hand first (`R 1 2 3`)
 * @property {'treble' | 'bass' | 'grand'} [staves]   lines, notes: what they are written on; the upper staff without it, for notes both
 * @property {number} [fifths]     notes, lines, cards: the key signature
 * @property {Question[]} [questions]   choose: what is new in the step, each asked in every round of ten
 * @property {string[]} [again]    choose: questions of earlier steps, by their ids, that fill the round
 * @property {[number, number]} [time]   rhythm, cards
 * @property {string} [music]      rhythm: the bars to play, in the shorthand of src/course/drill.js
 * @property {string[]} [bank]     rhythm: bars from which a new line is made each time, in the place of `music`; three lines pass
 * @property {string[]} [fresh]    rhythm: those of the bars that hold what the step teaches; two of them at least in every line
 * @property {string[]} [bars]     hold: the bars asked, each held for its length
 * @property {import('./cards.js').CardPlan} [card]   cards: what they are made of (src/course/cards.js)
 * @property {number} [tempo]      rhythm, hold: beats a minute to begin at
 * @property {number} [beat]       rhythm: a beat in quarter notes (1.5 in six eight); 1 without it
 * @property {true} [tune]         fingers: the rows are the lines of a tune, all in sight and played one after another; played to its end, it is passed
 */

/**
 * @typedef {Object} Play   the step's piece, met with the aids on and passed with them off (`RUNGS`)
 * @property {string} [piece]      a piece of the library, by its id
 * @property {Hands} [hands]
 * @property {string[]} [reading]  new tunes for the step, by id, each read once from the page alone after the piece (`NEW_TUNE`)
 * @property {number[]} [passages] a long piece is learnt in passages: the printed bar each begins at, the first of the piece among them; each counts by itself (src/course/passages.js)
 * @property {true} [free]         its tempo bends on the way: it is not asked at a tempo (`AT_A_TEMPO`)
 * @property {import('./touch.js').TouchAsked} [touch]   how its keys are to be played, where that is what the step teaches: looked at by the cable, on the last run in Practice (src/course/touch.js)
 * @property {true} [apart]        each hand plays it alone before the two play it together (`HANDS_APART`)
 * @property {string[]} [just]     the step is for playing only: more pieces, by id, and each of them, like the first, is played through once (`JUST_PLAY`)
 * @property {string[]} [onward]   the step is for reading on without stopping: more tunes, by id, and each of them, like the first, is read in Play (`READ_ON`)
 * @property {string[]} [also]     more pieces for the step, in the library
 * @property {{ piece: string, why: string }} [easier]   an easier piece to learn first, where this one is still too much, and what makes it easier, in a sentence
 * @property {string} [toCome]     no piece yet: why, in a sentence
 */

/**
 * @typedef {Object} Step
 * @property {string} id           the plan's number, `0.3`: stable, the step's name everywhere; `app` and `begin` for the two pages stage 0 begins with
 * @property {number} stage
 * @property {true} [aside]        a page to look something up on, and no lesson: the course never goes on to it, and it is not done
 * @property {number} [year]       of a chapter beside the way: the year of the real piece it names; it stands before the title
 * @property {string} [reach]      of a chapter beside the way: the step after which its piece is within reach, by its id; that step's Done page names the chapter
 * @property {string} title        what one does, hears or sees in it, 26 characters at most (docs/course/PLAN.md §4)
 * @property {string} learnt       what was learnt, in a sentence: said when it is done
 * @property {Learn} learn
 * @property {Drill | Drill[]} [drill]   one, or several taken one after another
 * @property {Play} [play]
 * @property {string[]} [teaches]     the signs of the page that the step names, draws and practises, as tools/signs.js calls them: no step's piece has a sign that no step so far has taught (tests/course-signs.test.js)
 * @property {string[]} [landmarks]   the notes it teaches to know at sight (`G4`): from then on the others are found from them
 * @property {string[]} [listenFor]   what the app cannot hear, for the player's own ear
 */

/**
 * How a step's piece is played on one rung.
 * @typedef {Object} Rung
 * @property {string} name          as the Done page lists it
 * @property {import('../engine/recorder.js').Mode} mode
 * @property {number} tempoPercent
 * @property {'quiet' | 'pencil' | 'tutor'} aids
 * @property {'shown' | 'hidden'} keyboard
 * @property {number} right         the share of its steps that must be right: in Practice at the first try, in Play of all the piece has
 * @property {import('./touch.js').TouchAsked} [touch]   how its keys are to be played, as far as the cable tells it
 * @property {number} [within]      Play: how far the tempo may lie from the one asked, faster or slower, as a share of it
 * @property {number} [pulse]       Play: the share of its notes that must come in their time (src/engine/pulse.js)
 */

/**
 * The aids coming off (docs/course/PLAN.md §6, point 4): what a step's piece is played with on
 * each rung. A run played through from the beginning, and well enough, moves the player up.
 * @type {readonly Rung[]}
 */
export const RUNGS = Object.freeze([
  { name: 'played with the names shown', mode: 'practice', tempoPercent: 100, aids: 'tutor', keyboard: 'shown', right: 1 },
  { name: 'played with the keys shown', mode: 'practice', tempoPercent: 100, aids: 'pencil', keyboard: 'shown', right: 1 },
  { name: 'played from the page alone', mode: 'practice', tempoPercent: 100, aids: 'pencil', keyboard: 'hidden', right: 1 },
]);

/**
 * The last step whose piece is met with the names of its notes. From there on it is met with the
 * keys shown, and played twice while the music waits, not three times: the notes from C to A on both
 * staves have been read by then, and what is new in a step is seldom which note it is. Judged, not tried.
 */
export const NAMES_UNTIL = '2.8';

/**
 * From stage 4 on the notes are read without names and without the keys shown: of `RUNGS` the
 * last alone is left. And the pieces are pages long, so that one wrong key does not send the
 * player back to the beginning: `right` of a piece's steps must be right at the first try, a
 * first guess.
 */
export const LONG_PIECE = Object.freeze({ stage: 4, right: 0.95 });

/**
 * A piece on the course's way with more steps than this is learnt in passages (`Play.passages`):
 * each of them, played from its first bar to its last with enough of its steps right, counts, on
 * whatever day and in whatever order.
 */
export const IN_PASSAGES = Object.freeze({ steps: 300 });

/**
 * Hands apart first, as a hard place is practised: where a step asks for it (`play.apart`), its
 * piece is played by the left hand alone and by the right hand alone before the two play it
 * together.
 */
export const HANDS_APART = Object.freeze(/** @type {const} */ ([{ name: 'the left hand alone', hands: 'L' }, { name: 'the right hand alone', hands: 'R' }]));

/**
 * From this stage on a drill of questions is one round of ten, with every answer to choose from:
 * before it, a first round with two answers to each question comes before that one.
 */
export const ONE_ROUND = Object.freeze({ stage: 4 });

/**
 * From stage 1 on, once more in Play, at a tempo: without it a note's length is never needed,
 * since the music waits. A bar is counted in at a slow tempo; the run passes with nearly every
 * note right, with a pulse, and at about the tempo that was asked, faster or slower. Whether
 * the notes fell with the click is not asked: how late an input tells of a strike is not known
 * well enough, and a player's own pulse is what the lesson is after. The figures are a first
 * guess.
 * @type {Rung}
 */
export const AT_A_TEMPO = Object.freeze({ name: 'played at a slow, steady tempo', mode: 'play', tempoPercent: 60, aids: 'pencil', keyboard: 'hidden', right: 0.9, within: 0.1, pulse: 0.75 });

/**
 * Last, a tune not met before, with the signs of the step: the third run of a known tune may be
 * played from memory, this one is read. No names, no keys, no *Listen*.
 * @type {Rung}
 */
export const NEW_TUNE = Object.freeze({ name: 'a new tune, read from the page', mode: 'practice', tempoPercent: 100, aids: 'quiet', keyboard: 'hidden', right: 0.9 });

/**
 * A tune played for its own sake: with the keys shown, once, and whatever was wrong in it, it is
 * played.
 * @type {Rung}
 */
export const JUST_PLAY = Object.freeze({ name: 'played through', mode: 'practice', tempoPercent: 100, aids: 'pencil', keyboard: 'shown', right: 0 });

/**
 * A tune not met before, read in Play from the first note to the last, whatever happens on the way:
 * at a tempo of the player's choosing, with a share of the notes that leaves room for what had to be
 * left out. No tempo and no pulse are asked for. The share is a first guess.
 * @type {Rung}
 */
export const READ_ON = Object.freeze({ name: 'a new tune, read on to the end', mode: 'play', tempoPercent: 100, aids: 'quiet', keyboard: 'hidden', right: 0.75 });

/** @type {readonly Stage[]} */
export const STAGES = Object.freeze([
  { stage: 0, name: 'Getting started', steps: 16, open: true },
  { stage: 1, name: 'First tunes', steps: 5, open: true },
  { stage: 2, name: 'Two hands together', steps: 19, open: true },
  { stage: 3, name: 'The hands go travelling', steps: 15, open: true },
  { stage: 4, name: 'Both hands have a tune', steps: 12, open: true },
  { stage: 5, name: 'Smooth and quick', steps: 9, open: true },
  { stage: 6, name: 'Colours and the pedal', steps: 8, open: true },
  { stage: 7, name: 'Longer stories', steps: 5, open: true },
  { stage: 8, name: 'Two voices in conversation', steps: 6, open: true },
  { stage: 9, name: 'The deep end', steps: 6, open: true },
  { stage: 10, name: 'The concert stage', steps: 6, open: true },
  { stage: 11, name: 'A century of piano', steps: 12, open: true, apart: true },
]);

/** A step's number that is no longer given, with the step that takes its record. */
export const RETIRED = Object.freeze(/** @type {Record<string, string>} */ ({ '0.8': 'app' }));

/** In the order of the course. */
export const STEPS = Object.freeze(/** @type {Step[]} */ ([...EARLY, ...LATER, ...CENTURY]));

/** @param {string} id @returns {Step | null} */
export const stepOf = (id) => STEPS.find((step) => step.id === id) ?? null;

/** @param {number} stage @returns {Stage | null} */
export const stageOf = (stage) => STAGES.find((one) => one.stage === stage) ?? null;

/** The chapters beside the course's way whose pieces are within reach once a step is done (`Step.reach`). @param {Step} step */
export const chaptersAt = (step) => STEPS.filter((one) => one.reach === step.id);
/** Whether a step stands beside the course's way (`Stage.apart`, `Step.aside`). @param {Step} step */
export const isApart = (step) => step.aside === true || stageOf(step.stage)?.apart === true;

/** The steps one after another as the course goes: all but the pages to look something up on (`Step.aside`). */
export const WAY = Object.freeze(STEPS.filter((step) => !step.aside));

/**
 * The step before and the step after one, as the course goes; a page beside the way has the step
 * it is listed after before it, and none after it.
 * @param {Step} step
 * @returns {{ before: Step | undefined, after: Step | undefined }}
 */
export function neighbours(step) {
  if (step.aside) return { before: STEPS[STEPS.indexOf(step) - 1], after: undefined };
  const at = WAY.indexOf(step);
  return { before: WAY[at - 1], after: WAY[at + 1] };
}

/**
 * The landmarks taught by the time a step is reached, its own among them.
 * @param {Step} step
 * @returns {string[]}   notes, as the course writes them
 */
export const landmarksAt = (step) => STEPS.slice(0, STEPS.indexOf(step) + 1).flatMap((one) => one.landmarks ?? []);

/** How many steps the course has in all, built or not. */
export const ALL_STEPS = STAGES.reduce((sum, stage) => sum + stage.steps, 0);
