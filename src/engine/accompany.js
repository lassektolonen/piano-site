/**
 * The accompaniment: what the app plays of the hand that is not practised.
 *
 * In Practice there is no clock to play to: the app follows the player (`following`). When a
 * step of the practised hand is played, the app plays what the other hand has from that step
 * up to the next one the player is asked for: the notes that stand with the step at once,
 * those between at the tempo, counted from the step.
 *
 * With both hands practised there is nothing to play.
 *
 * Pure module: no DOM, no Web MIDI.
 */

/** @typedef {import('../score/model.js').Score} Score */
/** @typedef {import('../score/model.js').Hands} Hands */

/**
 * @typedef {Object} PlayedNote   a key the app presses or lets go
 * @property {number} quarter     when, in quarter notes: from the step played (`following`), or from the piece's first step (src/engine/listen.js)
 * @property {'on' | 'off'} type
 * @property {number} pitch       MIDI note number
 * @property {number} [velocity]  on a key pressed
 */

/** How hard the app strikes: a moderate mezzo piano, under a hand that plays out. */
export const ACCOMPANY_VELOCITY = 56;

const NEAR = 1e-6;

/**
 * What the app plays of the other hand when the player has played a step. It
 * is that hand's part from the step played up to the next step the practised hand is asked
 * for, as written: each note at its distance from the step played, held for most of its
 * written length, a tie held through, also where it reaches past the next step. A note tied
 * over from before the step is not struck again.
 * @param {Score} score
 * @param {Object} at
 * @param {Hands} at.hands          the hands that are practised
 * @param {number} at.step          the step that was played
 * @param {number} at.next          the step that is waited for now; -1: nothing more, the other hand plays on to the end
 * @param {number} [at.velocity]
 * @param {number} [at.legato]      share of its written length each note is held
 * @returns {PlayedNote[]} in time order, `quarter` counted from the step played (0: with it); a key is let go before it is pressed again
 */
export function following(score, { hands, step, next, velocity = ACCOMPANY_VELOCITY, legato = 0.9 }) {
  const played = score.steps[step];
  if (hands === 'both' || !played) return [];
  const other = hands === 'R' ? 'L' : 'R';
  const until = next === -1 ? score.steps.length : next;
  /** @type {{ pitch: number, start: number, end: number }[]} */
  const spans = [];
  /** The most recent span of each pitch: what a tie, or the same key at the same moment, is added to. */
  /** @type {Map<number, { pitch: number, start: number, end: number }>} */
  const latest = new Map();
  let reach = played.tQuarter;
  for (let index = step; index < score.steps.length; index += 1) {
    const here = /** @type {import('../score/model.js').Step} */ (score.steps[index]);
    // Past the stretch only ties are followed, as long as a note of it still sounds.
    if (index >= until && here.tQuarter > reach + NEAR) break;
    for (const note of here.notes) {
      if (note.hand !== other) continue;
      const end = here.tQuarter + note.durQuarter;
      const before = latest.get(note.pitch);
      if (note.tiedFrom || before?.start === here.tQuarter) {
        if (before && before.end >= here.tQuarter - NEAR) {
          before.end = Math.max(before.end, end);
          reach = Math.max(reach, before.end);
        }
        continue;
      }
      // A key struck anew past the stretch is the next step's to play; the tie before it ends here.
      latest.delete(note.pitch);
      if (index >= until) continue;
      const span = { pitch: note.pitch, start: here.tQuarter, end };
      spans.push(span);
      latest.set(note.pitch, span);
      reach = Math.max(reach, end);
    }
  }
  /** @type {PlayedNote[]} */
  const notes = [];
  for (const span of spans) {
    notes.push({ quarter: span.start - played.tQuarter, type: 'on', pitch: span.pitch, velocity });
    notes.push({ quarter: span.start - played.tQuarter + (span.end - span.start) * legato, type: 'off', pitch: span.pitch });
  }
  // Releases before attacks at the same instant, so a repeated key is up before it goes down again.
  return notes.sort((a, b) => a.quarter - b.quarter || Number(a.type === 'on') - Number(b.type === 'on'));
}
