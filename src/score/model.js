/**
 * The score as the practice engine sees it: steps in performance order, each with the notes
 * that start at that moment. Nothing here knows how the score is drawn.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/** @typedef {'R' | 'L'} Hand */
/** @typedef {'both' | Hand} Hands   which hand or hands are being practised */

/**
 * @typedef {Object} ScoreMeta
 * @property {string} title
 * @property {string} [subtitle]
 * @property {string} composer
 * @property {string} [catalogue]            e.g. "BWV Anh. 114"
 * @property {string} [source]               where the text comes from; arrangement notes
 * @property {number} tempoBpm               quarter notes per minute
 * @property {[number, number]} timeSig      e.g. [3, 4]
 * @property {number} keySig                 fifths: sharps positive, flats negative
 */

/**
 * @typedef {Object} ScorePart
 * @property {string} id
 * @property {string} name
 * @property {'treble' | 'bass'} staff
 * @property {Hand} hand
 */

/**
 * @typedef {Object} ScoreNote
 * @property {number} pitch          MIDI note number, 0–127
 * @property {string} partId
 * @property {Hand} hand
 * @property {number} durQuarter     written length in quarter notes
 * @property {boolean} [tiedFrom]    continues a tie: it sounds on, and is not struck again
 * @property {number} [finger]       1–5
 * @property {string} renderRef      opaque handle by which the renderer finds the note; a repeated bar brings it again
 */

/**
 * @typedef {Object} Step
 * @property {number} index
 * @property {number} measure        bar number as printed; a pickup bar is 0
 * @property {number} beat           position in the bar, counted from 1 in units of the time signature's lower number; the upbeat of a pickup bar has the beat it would have in a whole bar
 * @property {number} tQuarter       onset in quarter notes from the start, in performance order
 * @property {[number, number]} [timeSig]   the bar's time signature, where it is not the piece's first one
 * @property {ScoreNote[]} notes
 */

/**
 * @typedef {Object} Score
 * @property {ScoreMeta} meta
 * @property {ScorePart[]} parts
 * @property {Step[]} steps          performance order; one step per distinct onset time
 */

/**
 * The notes the player has to strike at a step: those of the practised hand or hands, without
 * tied continuations.
 *
 * @param {Score} score
 * @param {number} index
 * @param {Hands} [hands]
 * @returns {ScoreNote[]}
 */
export function expectedNotes(score, index, hands = 'both') {
  const step = score.steps[index];
  if (!step) return [];
  return step.notes.filter((note) => !note.tiedFrom && (hands === 'both' || note.hand === hands));
}

/**
 * The keys to press at a step, each once, lowest first. Two hands meeting on one key give one pitch.
 *
 * @param {Score} score
 * @param {number} index
 * @param {Hands} [hands]
 * @returns {number[]}
 */
export function expectedPitches(score, index, hands = 'both') {
  return [...new Set(expectedNotes(score, index, hands).map((note) => note.pitch))].sort((a, b) => a - b);
}

/**
 * The first step at or after `from` that asks the player for something. Steps that hold only
 * the other hand's notes or tied continuations are passed over.
 *
 * @param {Score} score
 * @param {number} from
 * @param {Hands} [hands]
 * @returns {number} step index, or -1 when there is none
 */
export function nextExpectedStep(score, from, hands = 'both') {
  for (let index = Math.max(0, from); index < score.steps.length; index += 1) {
    if (expectedNotes(score, index, hands).length > 0) return index;
  }
  return -1;
}

/**
 * The last step at or before `from` that asks the player for something: `nextExpectedStep`
 * looking back.
 *
 * @param {Score} score
 * @param {number} from
 * @param {Hands} [hands]
 * @returns {number} step index, or -1 when there is none
 */
export function previousExpectedStep(score, from, hands = 'both') {
  for (let index = Math.min(score.steps.length - 1, from); index >= 0; index -= 1) {
    if (expectedNotes(score, index, hands).length > 0) return index;
  }
  return -1;
}

/**
 * Bar numbers in the order they are first played.
 * @param {Score} score
 * @returns {number[]}
 */
export function measureNumbers(score) {
  return [...new Set(score.steps.map((step) => step.measure))];
}

/**
 * Length of a full bar in quarter notes.
 * @param {ScoreMeta} meta
 */
export function barLengthQuarters(meta) {
  return (meta.timeSig[0] * 4) / meta.timeSig[1];
}

/**
 * Checks the invariants the engine and the renderer rely on.
 * @param {Score} score
 * @returns {string[]} problems found; empty when the score is sound
 */
export function validateScore(score) {
  /** @type {string[]} */
  const problems = [];
  const partHands = new Map(score.parts.map((part) => [part.id, part.hand]));
  const [beats, beatType] = score.meta.timeSig;
  if (!(score.meta.tempoBpm > 0)) problems.push('meta: tempoBpm must be positive');
  if (!(beats > 0) || ![1, 2, 4, 8, 16, 32, 64].includes(beatType)) problems.push('meta: timeSig is not a time signature');

  let previousT = -Infinity;
  score.steps.forEach((step, i) => {
    const at = `step ${i}`;
    if (step.index !== i) problems.push(`${at}: index is ${step.index}`);
    if (!(step.tQuarter > previousT)) problems.push(`${at}: tQuarter ${step.tQuarter} does not advance`);
    previousT = step.tQuarter;
    if (!Number.isInteger(step.measure) || step.measure < 0) problems.push(`${at}: measure ${step.measure}`);
    // A bar may be longer than its time signature says (a cadenza, a bar a program let grow), so there is no upper bound.
    if (!(step.beat >= 1)) problems.push(`${at}: beat ${step.beat} is before the bar`);
    if (step.notes.length === 0) problems.push(`${at}: no notes`);
    // One notehead is asked for once at a step; a repeat asks for it again at a later one.
    const refs = new Set();
    for (const note of step.notes) {
      if (!Number.isInteger(note.pitch) || note.pitch < 0 || note.pitch > 127) problems.push(`${at}: pitch ${note.pitch}`);
      if (!(note.durQuarter > 0)) problems.push(`${at}: durQuarter ${note.durQuarter}`);
      if (partHands.get(note.partId) !== note.hand) problems.push(`${at}: part ${note.partId} does not carry hand ${note.hand}`);
      if (note.finger !== undefined && ![1, 2, 3, 4, 5].includes(note.finger)) problems.push(`${at}: finger ${note.finger}`);
      if (refs.has(note.renderRef)) problems.push(`${at}: renderRef ${note.renderRef} is used twice`);
      refs.add(note.renderRef);
    }
  });
  return problems;
}
