/**
 * How strictly a step is judged by sound: one number, from forgiving (0) to strict (1), and
 * what it means for the two judgements that are asked about every step, the rules
 * (`detect.js`) and the learned notes (`note-judge.js`).
 *
 * **One structure.** At every strictness the keys count as struck by any of three ways, and
 * only the thresholds differ (`POSITIONS`, `hearingAt`):
 *
 * 1. the learned notes by themselves (`notes`);
 * 2. the rules by themselves (`rules`), asked `rulesAfterMs` after the step before was taken;
 * 3. the two together, each by less than it needs alone: the learned notes at looser
 *    thresholds (`notes.loose`) while the rules see a partial of each key's own risen
 *    (`stirs`), within `togetherMs` of each other. Left out at the strict positions.
 *
 * **The app chooses.** The strictness of a step is read off what the score says of it
 * (`kindOf`, `strictnessOf`, `AUTOMATIC`): the kinds of step that the hearing refuses most
 * are judged more forgivingly. It does not follow the player (`docs/hearing/PLAN.md`).
 *
 * The positions and the choice per kind were set on the drills of the check programme
 * (`spikes/s4-learned-notes/lib/check.js`; `docs/TECHNICAL.md` §4, *Strictness*): one
 * Clavinova, by the cable and through the iPad's microphone in two rooms.
 *
 * Pure module: no DOM, no AudioContext.
 */

/**
 * How one question is judged.
 * @typedef {Object} Hearing
 * @property {Partial<import('./detect.js').Asking>} rules   the rules' thresholds
 * @property {Partial<import('./note-judge.js').JudgeOptions>} notes   the learned notes' thresholds; `loose`: the looser ones of the two together
 * @property {number} rulesAfterMs   the rules are asked about a step this long after the step before was taken, ms: in that time
 *                                   the sound of the step before still swells and fades, and lenient rules can take that for a key
 * @property {number} [togetherMs]   the keys also count when the notes' looser thresholds are met and the rules have seen
 *                                   the keys stir within this long of each other, ms; left out: not asked
 */

/**
 * What the score says of a step that is waited for.
 * @typedef {Object} Step
 * @property {readonly number[]} keys       the keys waited for
 * @property {readonly number[]} previous   the keys of the step just taken; none where the question does not follow one
 * @property {readonly number[]} sounding   the keys that sound already, going by the score
 */

/** @typedef {'repeat' | 'covered' | 'chord' | 'pair' | 'low' | 'high' | 'single'} Kind */

const RULES_AFTER_MS = 150;
const TOGETHER_MS = 60;
/** The rules at the forgiving positions: a partial has risen at 1.5 dB, and a key all of whose partials a sounding key shares needs two of them risen together. */
const FORGIVING_RULES = Object.freeze({ riseDb: 1.5, settleDb: 1, spare: 1, spareMany: 2, unsureNeed: 2, fresh: true });

/**
 * The thresholds of each position, from the most forgiving to the strictest.
 * @type {readonly Readonly<Hearing>[]}
 */
export const POSITIONS = Object.freeze([
  Object.freeze({ rules: FORGIVING_RULES, notes: Object.freeze({ spareFrom: 3, loose: Object.freeze({ alpha: 3, theta: 1.5, rho: 0.2, hold: 1 }) }), rulesAfterMs: RULES_AFTER_MS, togetherMs: TOGETHER_MS }),
  Object.freeze({ rules: FORGIVING_RULES, notes: Object.freeze({ spareFrom: 3, fit: 0.1, loose: Object.freeze({ alpha: 2, theta: 2, hold: 1 }) }), rulesAfterMs: RULES_AFTER_MS, togetherMs: TOGETHER_MS }),
  Object.freeze({ rules: FORGIVING_RULES, notes: Object.freeze({ spareFrom: 3, fit: 0.2, loose: Object.freeze({ alpha: 2, theta: 2, hold: 1 }) }), rulesAfterMs: RULES_AFTER_MS, togetherMs: TOGETHER_MS }),
  Object.freeze({ rules: Object.freeze({ riseDb: 3, settleDb: 1.5, spare: 1, spareMany: 2, unsureNeed: 3, fresh: true }), notes: Object.freeze({ fit: 0.1 }), rulesAfterMs: RULES_AFTER_MS }),
  Object.freeze({ rules: Object.freeze({ riseDb: 6, settleDb: 2, spare: 0, spareMany: 0, unsureNeed: 3, fresh: true }), notes: Object.freeze({ fit: 0.2, hold: 3, theta: 4 }), rulesAfterMs: RULES_AFTER_MS }),
]);

/**
 * The thresholds where any one of several keys is enough (a key of a name, in whatever octave): the score says nothing of
 * which it will be, every key asked for is one more that a wrong strike can be taken for, and the question stays open for
 * as long as the player looks for the key. So the rules are the strictest position's, and the learned notes have to
 * explain half of all that is new. Set on three recordings of every key struck once (`docs/TECHNICAL.md` §4, *Strictness*).
 * @type {Readonly<Hearing>}
 */
export const ONE_OF_MANY = Object.freeze({ rules: /** @type {Hearing} */ (POSITIONS.at(-1)).rules, notes: Object.freeze({ fit: 0.5, hold: 3, theta: 4 }), rulesAfterMs: RULES_AFTER_MS });

/** The number of a position of the development control (0: the most forgiving) as a strictness. @param {number} position */
export const strictnessAt = (position) => Math.max(0, Math.min(POSITIONS.length - 1, position)) / (POSITIONS.length - 1);

/**
 * The thresholds at a strictness: those of the nearest position.
 * @param {number} strictness   0 (forgiving) to 1 (strict)
 * @returns {Readonly<Hearing>}
 */
export function hearingAt(strictness) {
  const position = Math.round(Math.max(0, Math.min(1, strictness)) * (POSITIONS.length - 1));
  return /** @type {Readonly<Hearing>} */ (POSITIONS[position]);
}

/** A key this many semitones over a key that sounds or was just struck has every one of its partials among that key's. */
const COVERS = Object.freeze([12, 19, 24]);
/** Under this key is the lowest octave and a quarter, over the other the highest octave: where the ear has the fewest partials to go by. */
const LOW_UNDER = 36; // C2
const HIGH_OVER = 96; // C7

/**
 * The kind of a step, as far as the score tells: the hardest that applies.
 *
 * - `repeat`: a key of the step was a key of the step before, struck again;
 * - `covered`: a key of the step lies an octave, a twelfth or two octaves over a key of the step before or one that sounds;
 * - `chord`: three keys or more;
 * - `pair`: two keys;
 * - `low`, `high`: one key in the lowest or highest octave;
 * - `single`: one key in the middle of the keyboard.
 *
 * @param {Step} step
 * @returns {Kind}
 */
export function kindOf({ keys, previous, sounding }) {
  if (keys.some((key) => previous.includes(key))) return 'repeat';
  if (keys.some((key) => [...previous, ...sounding].some((under) => COVERS.includes(key - under)))) return 'covered';
  if (keys.length >= 3) return 'chord';
  if (keys.length === 2) return 'pair';
  const [key = 60] = keys;
  if (key < LOW_UNDER) return 'low';
  if (key > HIGH_OVER) return 'high';
  return 'single';
}

/**
 * The position the app judges each kind of step at.
 * @type {Readonly<Record<Kind, number>>}
 */
export const AUTOMATIC = Object.freeze({ repeat: 1, covered: 0, chord: 0, pair: 0, low: 0, high: 1, single: 2 });

/**
 * The strictness the app chooses for a step.
 * @param {Step} step
 * @returns {number} 0 (forgiving) to 1 (strict)
 */
export const strictnessOf = (step) => strictnessAt(AUTOMATIC[kindOf(step)]);
