/**
 * Reads a MusicXML file into the score model: what is printed, bar by bar, and from it the
 * steps in the order they are played (repeats, endings, D.C. and D.S., Fine, Coda), with ties
 * followed through that order.
 *
 * The same file goes to the renderer, so that a note of the model and a note on the page are
 * one thing: every `<note>` of the file is given an `id` here, the text with those ids is
 * handed back for the renderer, and the id is the note's `renderRef`.
 *
 * What is printed and not asked of the player (`docs/TECHNICAL.md` §3): grace notes, cue
 * notes and notes the file hides are left out of the steps (a hidden note still carries a tie:
 * MuseScore users hide the second voice that holds a note on); ornament signs, arpeggio signs,
 * pedal marks, dynamics and articulation are not read at all, so an ornamented note is asked
 * for as its main note and a rolled chord as its notes together.
 *
 * Hands: the upper staff is the right hand, every staff below it the left.
 *
 * Read so far: the files of `spikes/s1-renderer/pieces/make.js` and the test fixtures, which
 * follow MuseScore's export, and MuseScore's own MusicXML test files (outside the repository).
 * One piece exported from MuseScore 3.6 was held against MuseScore's MIDI file of it (docs/TECHNICAL.md §9).
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

import { validateScore } from './model.js';
import { bendsOf, holdsOf, tempoWord } from './bends.js';
import { mainTempo } from './tempo.js';
import { child, childrenOf, descendants, parseXml, textOf } from './xml.js';

/** @typedef {import('./model.js').Score} Score */
/** @typedef {import('./model.js').ScoreMeta} ScoreMeta */
/** @typedef {import('./model.js').ScoreNote} ScoreNote */
/** @typedef {import('./model.js').Step} Step */
/** @typedef {import('./model.js').Hand} Hand */
/** @typedef {import('./xml.js').XmlElement} XmlElement */

/** Positions are counted in these, so that triplets, quintuplets and septuplets stay whole numbers. */
export const TICKS_PER_QUARTER = 10080;

/** How far lengths that a program rounded may be off: a 128th note. */
const ROUNDING_TICKS = TICKS_PER_QUARTER / 32;

/** A file without a tempo is taken at this one, the default of MusicXML players. */
const DEFAULT_TEMPO_BPM = 120;

/** @type {Record<string, number>} */
const STEP_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const STEP_LETTERS = 'CDEFGAB';

/**
 * @typedef {Object} PrintedNote   a notehead of the file that the player is asked for
 * @property {string} ref          the id written into its `<note>`
 * @property {number} tick         from the start of its bar
 * @property {number} ticks        written length
 * @property {number} pitch        MIDI note number
 * @property {number} line         where it is written: its letter and octave as one number, C0 is 0, D0 is 1, middle C is 28 (`staffStep` of src/score/pitch.js)
 * @property {number} alter        as written: -1 flat, 0, 1 sharp (2 and -2 for the double ones)
 * @property {Hand} hand
 * @property {number} staff        counted from 1 over all parts
 * @property {boolean} tieStart    a tie leaves it
 * @property {boolean} tieStop     a tie arrives at it
 * @property {number} [finger]
 * @property {boolean} [hidden]    the file does not print it: not asked for, but a tie may run through it
 * @property {boolean} [underRest] it belongs to the lower of two voices, and the upper one has a rest here: what is printed over it stands over that rest
 */

/**
 * @typedef {Object} PrintedBar    a bar as it stands in the file
 * @property {number} index        its place in the file, from 0
 * @property {number} number       as printed; a pickup bar is 0, the second half of a divided bar has the number of the first
 * @property {number} ticks        how long it is, which for a pickup or a divided bar is less than the time signature says
 * @property {number} lead         what is missing before its first beat: a pickup's rest of the bar, a second half's first half
 * @property {[number, number]} timeSig
 * @property {number} fifths       the key signature in force at its end: sharps positive, flats negative
 * @property {PrintedNote[]} notes
 * @property {boolean} repeatStart
 * @property {number} repeatEnd    how many times the passage is played; 0 without a repeat sign at its end
 * @property {number[] | null} endings   the numbers of the ending (volta) it stands under
 * @property {boolean} daCapo
 * @property {string | null} dalSegno    the name of the sign to go back to
 * @property {string | null} segno       the name of the sign that stands here
 * @property {string | null} toCoda
 * @property {string | null} coda
 * @property {boolean} fine
 * @property {BarTempo[]} [tempos] the tempos written in it, in order; none in most bars
 * @property {import('./bends.js').TempoSign[]} [signs]   the words in it that slow the music, press it on or name its tempo, in order
 * @property {{ from: number, to: number }[]} [holds]     its fermatas: the last stretch of the note each stands over, in ticks
 * @property {true} [closes]       a double bar stands at its end
 */

/**
 * @typedef {Object} BarTempo
 * @property {number} tick
 * @property {number} bpm          quarter notes to the minute
 * @property {boolean} sounded     what the file says of the sound; it goes before a metronome mark printed at the same place
 */

/**
 * @typedef {Object} OrderOptions
 * @property {boolean} [repeats]            play repeats and all endings (default); without, only the last ending
 * @property {boolean} [jumps]              follow D.C. and D.S. (default)
 * @property {boolean} [repeatsAfterJump]   repeat again after a D.C. or D.S. (default: not, as is the custom)
 */

/**
 * @typedef {Object} Reading
 * @property {Score} score
 * @property {string} xml           the file with an id on every `<note>`, for the renderer
 * @property {PrintedBar[]} bars    in the order of the file
 * @property {number[]} order       the bars' indices in the order they are played
 * @property {string[]} remarks     what a person may want to know about the reading: things left out or assumed
 */

/** @param {string | undefined} text */
const int = (text) => (text === undefined ? Number.NaN : Number.parseInt(text, 10));

/** A length in the file's divisions, which may be written as a decimal. @param {string | undefined} text */
const length = (text) => (text === undefined ? Number.NaN : Number.parseFloat(text));

/** @param {string | undefined} text */
function endingNumbers(text) {
  const numbers = (text ?? '').split(/[\s,]+/).map((part) => Number.parseInt(part, 10)).filter((n) => n > 0);
  return numbers.length > 0 ? numbers : [1];
}

/**
 * The file with an `id` on every `<note>`: `note-1`, `note-2`, … in the order of the file.
 * An id the file brought is replaced.
 * @param {string} source
 * @param {XmlElement[]} notes   the file's note elements, in its order
 */
function withNoteIds(source, notes) {
  /** @type {string[]} */
  const parts = [];
  let from = 0;
  notes.forEach((note, i) => {
    const tag = source.slice(note.start, note.end).replace(/\sid\s*=\s*(?:"[^"]*"|'[^']*')/, '');
    parts.push(source.slice(from, note.start), `<note id="note-${i + 1}"`, tag.slice('<note'.length));
    from = note.end;
  });
  parts.push(source.slice(from));
  return parts.join('');
}

/**
 * A file as `readMusicXml` hands it on (`xml`), with a finger written to some of its notes: a
 * `<fingering>` in the note's `<technical>`, which is made where the note has none, over the
 * staff or under it. A note that has a finger in the file gets the new number in its place,
 * where the file has it. A note that is not in the file is passed over.
 * @param {string} xml
 * @param {ReadonlyMap<string, { finger: number, below: boolean }>} fingers   by the note's `renderRef`
 * @returns {string}
 */
export function withFingerings(xml, fingers) {
  if (fingers.size === 0) return xml;
  return xml.replace(/<note id="(note-\d+)"[\s\S]*?<\/note>/g, (note, ref) => {
    const given = fingers.get(ref);
    if (!given) return note;
    if (/<fingering[\s>]/.test(note)) return note.replace(/(<fingering(?:\s[^>]*)?>)[^<]*(<\/fingering>)/, `$1${given.finger}$2`);
    const fingering = `<fingering placement="${given.below ? 'below' : 'above'}">${given.finger}</fingering>`;
    if (/<\/technical>/.test(note)) return note.replace('</technical>', `${fingering}</technical>`);
    if (/<technical\s*\/>/.test(note)) return note.replace(/<technical\s*\/>/, `<technical>${fingering}</technical>`);
    if (/<\/notations>/.test(note)) return note.replace('</notations>', `<technical>${fingering}</technical></notations>`);
    const notations = `<notations><technical>${fingering}</technical></notations>`;
    if (/<notations\s*\/>/.test(note)) return note.replace(/<notations\s*\/>/, notations);
    // In a note, the notations stand before the words sung to it and what follows them.
    const after = note.search(/<(?:lyric|play|listen)[\s>/]|<\/note>/);
    return `${note.slice(0, after)}${notations}${note.slice(after)}`;
  });
}

/**
 * What a `<sound>` or the words of a direction say about the way through the piece.
 * @param {XmlElement} measure
 */
function signsOf(measure) {
  const signs = { daCapo: false, dalSegno: /** @type {string | null} */ (null), segno: /** @type {string | null} */ (null), toCoda: /** @type {string | null} */ (null), coda: /** @type {string | null} */ (null), fine: false };
  for (const sound of descendants(measure, 'sound')) {
    const a = sound.attrs;
    if (a.dacapo === 'yes') signs.daCapo = true;
    if (a.dalsegno !== undefined) signs.dalSegno = a.dalsegno;
    if (a.segno !== undefined) signs.segno = a.segno;
    if (a.tocoda !== undefined) signs.toCoda = a.tocoda;
    if (a.coda !== undefined) signs.coda = a.coda;
    if (a.fine !== undefined && a.fine !== 'no') signs.fine = true;
  }
  // A file may print the sign and say nothing of how it sounds.
  for (const type of descendants(measure, 'direction-type')) {
    if (child(type, 'segno')) signs.segno ??= 'segno';
    if (child(type, 'coda')) signs.coda ??= 'coda';
    for (const words of childrenOf(type, 'words')) {
      const text = words.text.trim();
      if (/^fine\.?$/i.test(text)) signs.fine = true;
      else if (/^d\.?\s?c\.?(\s|$)/i.test(text) || /^da capo/i.test(text)) signs.daCapo = true;
      else if (/^d\.?\s?s\.?(\s|$)/i.test(text) || /^dal segno/i.test(text)) signs.dalSegno ??= 'segno';
      else if (/^to coda/i.test(text)) signs.toCoda ??= 'coda';
    }
  }
  return signs;
}

/** @param {XmlElement} type the `<metronome>` of a direction */
function metronomeBpm(type) {
  const perMinute = Number.parseFloat(textOf(type, 'per-minute') ?? '');
  /** @type {Record<string, number>} */
  const quarters = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };
  const unit = quarters[textOf(type, 'beat-unit') ?? ''];
  if (!(perMinute > 0) || unit === undefined) return Number.NaN;
  return perMinute * unit * (child(type, 'beat-unit-dot') ? 1.5 : 1);
}

/**
 * A tempo written in a bar. Of several at one place one counts: what the file says of the sound
 * before a printed mark, and of two alike the first.
 * @param {PrintedBar} bar
 * @param {BarTempo} tempo
 */
function tempoIn(bar, tempo) {
  const others = bar.tempos ?? [];
  const same = others.find((other) => other.tick === tempo.tick);
  if (same && (same.sounded || !tempo.sounded)) return;
  bar.tempos = [...others.filter((other) => other !== same), tempo].sort((a, b) => a.tick - b.tick);
}

/** A word of the tempo in a bar. The same word printed for both staves is one. @param {PrintedBar} bar @param {import('./bends.js').TempoSign} sign */
function signIn(bar, sign) {
  const others = bar.signs ?? [];
  if (!others.some((other) => other.tick === sign.tick && other.kind === sign.kind)) bar.signs = [...others, sign].sort((a, b) => a.tick - b.tick);
}

/**
 * The tempos of a performance, section by section. A bar goes at the tempo in force where it stands
 * on the page, however the playing came to it; what stands before the first tempo of the file goes at that one.
 * @param {PrintedBar[]} bars
 * @param {number[]} order
 * @returns {{ sections: import('./tempo.js').TempoSection[], end: number }} no section where the file has no tempo; `end`: where the music ends, in quarter notes
 */
function temposOf(bars, order) {
  let held = bars.flatMap((bar) => bar.tempos ?? [])[0]?.bpm;
  const comes = bars.map((bar) => {
    const before = held;
    held = bar.tempos?.at(-1)?.bpm ?? held;
    return before;
  });
  /** @type {import('./tempo.js').TempoSection[]} */
  const sections = [];
  let barStart = 0;
  for (const index of order) {
    const bar = /** @type {PrintedBar} */ (bars[index]);
    const own = bar.tempos ?? [];
    const before = comes[index];
    for (const { tick, bpm } of own[0]?.tick === 0 || before === undefined ? own : [{ tick: 0, bpm: before }, ...own]) {
      if (sections.at(-1)?.bpm !== bpm) sections.push({ tQuarter: (barStart + tick) / TICKS_PER_QUARTER, bpm });
    }
    barStart += bar.ticks;
  }
  return { sections, end: barStart / TICKS_PER_QUARTER };
}

/**
 * An ending whose bracket the file opens and does not close: it holds to the repeat sign that
 * ends it, else to the ending that follows it; and where neither says how far, for its first
 * bar, since what comes after the last ending is played however often the music came by.
 * @param {PrintedBar[]} bars
 * @param {number} from   the bar it starts in
 * @param {number} to     the last bar read as its own
 * @param {boolean} followed   the next ending of the same passage begins after it
 * @param {string[]} remarks
 */
function closeEnding(bars, from, to, followed, remarks) {
  let end = from;
  while (end < to && !(/** @type {PrintedBar} */ (bars[end]).repeatEnd > 0) && !bars[end + 1]?.repeatStart) end += 1;
  if (!(/** @type {PrintedBar} */ (bars[end]).repeatEnd > 0) && !(followed && end === to)) end = from;
  for (const bar of bars.slice(end + 1, to + 1)) bar.endings = null;
  remarks.push(`the ending that begins at bar ${/** @type {PrintedBar} */ (bars[from]).number} is not closed in the file: taken to end with bar ${/** @type {PrintedBar} */ (bars[end]).number}`);
}

/**
 * The bars of the file, the notes of all parts laid into them.
 * @param {XmlElement} root
 * @param {string[]} remarks
 * @returns {{ bars: PrintedBar[], notes: XmlElement[], keySig: number }}
 */
function readBars(root, remarks) {
  /** @type {PrintedBar[]} */
  const bars = [];
  /** @type {XmlElement[]} every `<note>` of the file, in its order: the n-th gets the id `note-n` */
  const notes = [];
  let keySig = Number.NaN;
  let stavesBefore = 0;
  /** The clef the file's first staff begins in. */
  let firstClef = '';
  const left = { grace: 0, cue: 0, hidden: 0, unpitched: 0 };

  childrenOf(root, 'part').forEach((part, partIndex) => {
    let divisions = 1;
    let staves = 1;
    /** @type {[number, number]} */
    let timeSig = [4, 4];
    /** @type {number[] | null} */
    let openEnding = null;
    /** The bar the open ending starts in. */
    let openedAt = -1;
    /** The key signature in force, by the first part. */
    let fifthsNow = 0;

    childrenOf(part, 'measure').forEach((measure, index) => {
      const first = partIndex === 0;
      const implicit = measure.attrs.implicit === 'yes';
      const before = bars[index - 1];
      const isNew = bars[index] === undefined;
      /** @type {PrintedBar} */
      const bar = bars[index] ?? {
        index,
        number: 0,
        ticks: 0,
        lead: 0,
        timeSig,
        fifths: fifthsNow,
        notes: [],
        repeatStart: false,
        repeatEnd: 0,
        endings: null,
        daCapo: false,
        dalSegno: null,
        segno: null,
        toCoda: null,
        coda: null,
        fine: false,
      };
      bars[index] = bar;

      /** @param {number} units in the file's divisions */
      const tick = (units) => Math.round((units * TICKS_PER_QUARTER) / divisions);
      let cursor = 0;
      let reached = 0;
      let chordAt = 0;
      let endingClosed = false;
      /** @type {{ tick: number, staff: number, voice: string | undefined }[]} the rests this part prints in the bar */
      const rests = [];
      /** @type {{ note: PrintedNote, voice: string | undefined }[]} and its notes with their stems down */
      const stemsDown = [];
      /** @type {{ from: number, to: number }[]} the notes and rests of this part that have a fermata */
      const fermatas = [];

      for (const item of measure.children) {
        if (item.name === 'attributes') {
          const d = length(textOf(item, 'divisions'));
          if (d > 0) {
            // A new unit in the middle of a bar: what was counted so far is counted in it.
            cursor = (cursor * d) / divisions;
            reached = (reached * d) / divisions;
            chordAt = (chordAt * d) / divisions;
            divisions = d;
          }
          const s = int(textOf(item, 'staves'));
          if (s > 0) staves = s;
          if (partIndex === 0 && firstClef === '') firstClef = textOf(childrenOf(item, 'clef').find((clef) => (int(clef.attrs.number) || 1) === 1), 'sign') ?? '';
          const time = child(item, 'time');
          const beats = (textOf(time, 'beats') ?? '').split('+').reduce((sum, part_) => sum + int(part_), 0);
          const beatType = int(textOf(time, 'beat-type'));
          if (beats > 0 && beatType > 0) {
            timeSig = [beats, beatType];
            if (cursor === 0 && first) bar.timeSig = timeSig;
          }
          const fifths = int(textOf(child(item, 'key'), 'fifths'));
          if (Number.isNaN(keySig) && !Number.isNaN(fifths)) keySig = fifths;
          if (first && !Number.isNaN(fifths)) {
            fifthsNow = fifths;
            bar.fifths = fifths;
          }
        } else if (item.name === 'backup') {
          cursor = Math.max(0, cursor - (length(textOf(item, 'duration')) || 0));
        } else if (item.name === 'forward') {
          cursor += length(textOf(item, 'duration')) || 0;
          reached = Math.max(reached, cursor);
        } else if (item.name === 'sound' || item.name === 'direction') {
          const sounded = Number.parseFloat((item.name === 'sound' ? item : child(item, 'sound'))?.attrs.tempo ?? '');
          const bpm = sounded > 0 ? sounded : descendants(item, 'metronome').map(metronomeBpm).find((marked) => marked > 0);
          if (bpm !== undefined) tempoIn(bar, { tick: tick(cursor), bpm, sounded: sounded > 0 });
          const word = tempoWord(descendants(item, 'words').map((words) => words.text).join(' '));
          if (word) signIn(bar, { ...word, tick: tick(cursor) });
        } else if (item.name === 'barline' && first) {
          if (item.attrs.location !== 'left' && /^(?:light|heavy)-/.test(textOf(item, 'bar-style') ?? '')) bar.closes = true;
          const repeat = child(item, 'repeat');
          if (repeat?.attrs.direction === 'forward') bar.repeatStart = true;
          if (repeat?.attrs.direction === 'backward') bar.repeatEnd = Math.max(2, int(repeat.attrs.times) || 2);
          const ending = child(item, 'ending');
          if (ending?.attrs.type === 'start') {
            const numbers = endingNumbers(ending.attrs.number);
            if (openEnding) closeEnding(bars, openedAt, index - 1, Math.min(...numbers) > Math.max(...openEnding), remarks);
            openEnding = numbers;
            openedAt = index;
          } else if (ending) endingClosed = true;
        } else if (item.name === 'note') {
          notes.push(item);
          const ref = `note-${notes.length}`;
          const duration = length(textOf(item, 'duration'));
          const isChord = child(item, 'chord') !== undefined;
          if (child(item, 'grace')) {
            left.grace += 1;
            continue;
          }
          if (!(duration > 0)) continue; // nothing that takes time: not a note to wait for
          const at = isChord ? chordAt : cursor;
          if (!isChord) {
            chordAt = cursor;
            cursor += duration;
            reached = Math.max(reached, cursor);
          }
          const staff = stavesBefore + (int(textOf(item, 'staff')) || 1);
          const voice = textOf(item, 'voice');
          if (childrenOf(item, 'notations').some((notations) => child(notations, 'fermata'))) fermatas.push({ from: tick(at), to: tick(at + duration) });
          if (child(item, 'rest')) {
            if (item.attrs['print-object'] !== 'no') rests.push({ tick: tick(at), staff, voice });
            continue;
          }
          if (child(item, 'cue')) {
            left.cue += 1;
            continue;
          }
          const pitch = child(item, 'pitch');
          if (!pitch) {
            left.unpitched += 1;
            continue;
          }
          const semitones = STEP_SEMITONES[textOf(pitch, 'step') ?? ''];
          const octave = int(textOf(pitch, 'octave'));
          if (semitones === undefined || Number.isNaN(octave)) throw new Error(`bar ${measure.attrs.number ?? index + 1}: a note without a pitch that can be read`);
          const alter = Math.round(Number.parseFloat(textOf(pitch, 'alter') ?? '0')) || 0;
          const ties = [...childrenOf(item, 'tie'), ...childrenOf(child(item, 'notations'), 'tied')].map((tie) => tie.attrs.type);
          const finger = int(textOf(child(child(item, 'notations'), 'technical'), 'fingering'));
          /** @type {PrintedNote} */
          const note = {
            ref,
            tick: tick(at),
            ticks: tick(at + duration) - tick(at),
            pitch: (octave + 1) * 12 + semitones + alter,
            line: octave * 7 + STEP_LETTERS.indexOf(textOf(pitch, 'step') ?? ''),
            alter,
            hand: staff === 1 ? 'R' : 'L',
            staff,
            tieStart: ties.includes('start'),
            tieStop: ties.includes('stop'),
          };
          if (finger >= 1 && finger <= 5) note.finger = finger;
          if (item.attrs['print-object'] === 'no') {
            left.hidden += 1;
            note.hidden = true;
          }
          bar.notes.push(note);
          if (textOf(item, 'stem') === 'down') stemsDown.push({ note, voice });
        }
      }
      for (const { note, voice } of stemsDown) {
        if (rests.some((rest) => rest.tick === note.tick && rest.staff === note.staff && rest.voice !== voice)) note.underRest = true;
      }

      if (fermatas.length > 0) bar.holds = holdsOf([...(bar.holds ?? []), ...fermatas], bar.notes.map((note) => note.tick));
      bar.ticks = Math.max(bar.ticks, tick(reached));
      // Tuplets whose lengths a program rounded may miss the bar's end by a hair.
      const whole = (bar.timeSig[0] * 4 * TICKS_PER_QUARTER) / bar.timeSig[1];
      if (Math.abs(bar.ticks - whole) <= ROUNDING_TICKS) bar.ticks = whole;
      if (first || isNew) {
        // An ending holds from the bar it starts in to the bar it is closed in.
        bar.endings = openEnding;
        if (endingClosed) openEnding = null;
        const printed = int(measure.attrs.number);
        const secondHalf = implicit && before !== undefined;
        bar.number = index === 0 ? (implicit || Number.isNaN(printed) ? 0 : printed) : secondHalf || Number.isNaN(printed) ? /** @type {PrintedBar} */ (before).number : printed;
        Object.assign(bar, signsOf(measure));
        const full = (bar.timeSig[0] * 4 * TICKS_PER_QUARTER) / bar.timeSig[1];
        if (index === 0 && bar.ticks < full) bar.lead = full - bar.ticks;
        else if (secondHalf && before && before.ticks + bar.ticks <= full) bar.lead = before.lead + before.ticks;
      }
    });
    if (openEnding) closeEnding(bars, openedAt, bars.length - 1, false, remarks);
    stavesBefore += staves;
  });

  if (left.grace > 0) remarks.push(`${left.grace} grace ${left.grace === 1 ? 'note is' : 'notes are'} printed and not asked for`);
  if (left.cue > 0) remarks.push(`${left.cue} cue ${left.cue === 1 ? 'note is' : 'notes are'} printed and not asked for`);
  if (left.hidden > 0) remarks.push(`${left.hidden} hidden ${left.hidden === 1 ? 'note is' : 'notes are'} not asked for`);
  if (left.unpitched > 0) remarks.push(`${left.unpitched} ${left.unpitched === 1 ? 'note' : 'notes'} without a pitch (percussion) left out`);
  const long = bars.filter((bar) => bar.lead + bar.ticks > (bar.timeSig[0] * 4 * TICKS_PER_QUARTER) / bar.timeSig[1] + ROUNDING_TICKS).map((bar) => bar.number);
  if (long.length > 0) remarks.push(`${long.length === 1 ? 'bar' : 'bars'} ${long.slice(0, 5).join(', ')}${long.length > 5 ? ' and others' : ''}: longer than the time signature says`);
  if (descendants(root, 'measure-repeat').length > 0) remarks.push('signs that repeat the bar before are not followed: those bars are empty');
  if (stavesBefore > 2) remarks.push(`${stavesBefore} staves: the upper one is taken as the right hand, the others as the left`);
  // One staff alone, in the bass clef: the left hand's.
  if (stavesBefore === 1 && firstClef === 'F') for (const bar of bars) for (const note of bar.notes) note.hand = 'L';
  return { bars, notes, keySig };
}

/**
 * Where a repeat sign at the end of bar `i` sends the player back to: the nearest sign that
 * opens a repeat, or the bar after the repeat before this one, or the beginning.
 * @param {PrintedBar[]} bars
 * @param {number} i
 */
function repeatStartOf(bars, i) {
  let from = i;
  if (bars[i]?.endings) while (from > 0 && bars[from - 1]?.endings) from -= 1; // the endings are one passage
  for (let at = from; at >= 0; at -= 1) {
    const bar = /** @type {PrintedBar} */ (bars[at]);
    if (bar.repeatStart) return at;
    if (at < from && bar.repeatEnd > 0) {
      let after = at + 1;
      if (bar.endings) while (bars[after]?.endings) after += 1;
      return Math.min(after, i);
    }
  }
  return 0;
}

/**
 * The bars in the order they are played.
 * @param {PrintedBar[]} bars
 * @param {OrderOptions} [options]
 * @returns {number[]} indices into `bars`
 */
export function barOrder(bars, options = {}) {
  const { repeats = true, jumps = true, repeatsAfterJump = false } = options;

  // For every bar under an ending: how often the passage it belongs with is played. That is the highest number among its
  // endings, or once more than the first where only the first has a bracket: the last time goes past it.
  const times = bars.map(() => 0);
  for (let i = 0; i < bars.length; i += 1) {
    if (!bars[i]?.endings || bars[i - 1]?.endings) continue;
    let end = i;
    let top = 0;
    for (let numbers = bars[end]?.endings; numbers; end += 1, numbers = bars[end]?.endings) top = Math.max(top, bars[end]?.repeatEnd ?? 0, ...numbers);
    times.fill(top, i, end);
  }
  /** @param {string | null} name @param {'segno' | 'coda'} kind @param {number} after */
  const signed = (name, kind, after) => {
    const named = bars.findIndex((bar, i) => i > after && bar[kind] !== null && bar[kind] === name);
    return named !== -1 ? named : bars.findIndex((bar, i) => i > after && bar[kind] !== null);
  };

  /** @type {number[]} */
  const order = [];
  let takeRepeats = repeats;
  let pass = 1;
  /** The last bar of the passage being repeated, its endings included; -1 outside one. */
  let passageEnd = -1;
  let jumped = false;
  const jumpsTaken = new Set();
  const most = bars.length * 32 + 32;

  let i = 0;
  while (i < bars.length) {
    const bar = /** @type {PrintedBar} */ (bars[i]);
    if (passageEnd !== -1 && i > passageEnd) {
      passageEnd = -1;
      pass = 1;
    }
    if (bar.endings && !(takeRepeats ? bar.endings.includes(pass) : bar.endings.includes(/** @type {number} */ (times[i])))) {
      i += 1;
      continue;
    }
    if (order.length >= most) throw new Error('the repeats of this piece do not come to an end');
    order.push(i);

    if (jumped && bar.fine) break;
    if (jumped && bar.toCoda !== null) {
      const coda = signed(bar.toCoda, 'coda', i);
      if (coda !== -1) {
        passageEnd = -1;
        pass = 1;
        i = coda;
        continue;
      }
    }
    if (takeRepeats && bar.repeatEnd > 0) {
      if (pass < Math.max(bar.repeatEnd, /** @type {number} */ (times[i]))) {
        let end = i;
        if (bar.endings) while (bars[end + 1]?.endings) end += 1;
        passageEnd = end;
        pass += 1;
        i = repeatStartOf(bars, i);
        continue;
      }
      if (!bar.endings) {
        passageEnd = -1;
        pass = 1;
      }
    }
    if (jumps && !jumpsTaken.has(i) && (bar.daCapo || bar.dalSegno !== null)) {
      const to = bar.daCapo ? 0 : signed(bar.dalSegno, 'segno', -1);
      if (to !== -1) {
        jumpsTaken.add(i);
        jumped = true;
        takeRepeats = repeats && repeatsAfterJump;
        passageEnd = -1;
        pass = 1;
        i = to;
        continue;
      }
    }
    i += 1;
  }
  return order;
}

/**
 * The steps of a performance: one for every moment at which a notehead stands, with ties
 * followed in the order played. A tie counts when the same key was struck or held with a tie
 * leaving it and ends where this note begins; a tie sign that arrives from a bar that was not
 * played before it (the first ending's, in the second) is a note to strike.
 * @param {PrintedBar[]} bars
 * @param {number[]} order
 * @param {[number, number]} metre   the piece's first time signature
 * @returns {Step[]}
 */
function stepsOf(bars, order, metre) {
  /** @type {Step[]} */
  const steps = [];
  /** @type {Map<number, { end: number, down: boolean }[]>} of each key the ties that leave it: where the note ends, whether the key went down for it. More than one where two voices share the key */
  const ties = new Map();
  let barStart = 0;
  for (const index of order) {
    const bar = /** @type {PrintedBar} */ (bars[index]);
    /** @type {Map<number, PrintedNote[]>} */
    const byTick = new Map();
    for (const note of bar.notes) byTick.set(note.tick, [...(byTick.get(note.tick) ?? []), note]);
    for (const tick of [...byTick.keys()].sort((a, b) => a - b)) {
      const at = barStart + tick;
      /** @type {Step} */
      const step = {
        index: steps.length,
        measure: bar.number,
        beat: 1 + ((bar.lead + tick) * bar.timeSig[1]) / (4 * TICKS_PER_QUARTER),
        tQuarter: at / TICKS_PER_QUARTER,
        notes: [],
      };
      if (bar.timeSig[0] !== metre[0] || bar.timeSig[1] !== metre[1]) step.timeSig = bar.timeSig;
      const here = /** @type {PrintedNote[]} */ (byTick.get(tick));
      // Which of them are tied is settled before any of them takes the key's place.
      const tiedFrom = here.map((note) => note.tieStop && (ties.get(note.pitch) ?? []).some((tie) => tie.down && Math.abs(tie.end - at) <= ROUNDING_TICKS));
      /** @type {Map<number, { ends: number[], down: boolean }>} what each key carries on from here */
      const carried = new Map();
      here.forEach((printed, n) => {
        const key = carried.get(printed.pitch) ?? { ends: [], down: false };
        carried.set(printed.pitch, key);
        if (printed.tieStart) key.ends.push(at + printed.ticks);
        // A hidden note is not asked for: the key is down under it only if a note that is printed
        // here puts it down, or it was held into this moment.
        if (printed.hidden) {
          key.down ||= tiedFrom[n] === true;
          return;
        }
        key.down = true;
        /** @type {ScoreNote} */
        const note = { pitch: printed.pitch, partId: printed.hand === 'R' ? 'RH' : 'LH', hand: printed.hand, durQuarter: printed.ticks / TICKS_PER_QUARTER, renderRef: printed.ref };
        if (tiedFrom[n]) note.tiedFrom = true;
        if (printed.finger !== undefined) note.finger = printed.finger;
        step.notes.push(note);
      });
      // A tie of another voice that lasts beyond this moment stays: the key struck again inside it is held on to its end.
      for (const [pitch, { ends, down }] of carried) {
        const lasting = (ties.get(pitch) ?? []).filter((tie) => tie.end > at + ROUNDING_TICKS);
        ties.set(pitch, [...lasting, ...ends.map((end) => ({ end, down }))]);
      }
      if (step.notes.length > 0) steps.push(step);
    }
    barStart += bar.ticks;
  }
  return steps;
}

/**
 * Title, composer and the like, from where notation programs put them.
 * @param {XmlElement} root
 */
function readHeader(root) {
  const work = child(root, 'work');
  const identification = child(root, 'identification');
  /** @param {string} type */
  const credit = (type) => {
    const found = childrenOf(root, 'credit').find((c) => textOf(c, 'credit-type') === type);
    return found ? childrenOf(found, 'credit-words').map((w) => w.text.trim()).join(' ').trim() : undefined;
  };
  /**
   * MuseScore 1 and 2 print the head of a page as credits without a type. The title is the
   * largest print on the first page, the composer what stands at the right under it ("By …",
   * "Arr. …" and the like stay: an arranger is as much a name on the page as a composer).
   * @returns {{ title?: string, composer?: string }}
   */
  const printed = () => {
    const credits = childrenOf(root, 'credit')
      .filter((c) => !textOf(c, 'credit-type') && (c.attrs.page ?? '1') === '1')
      .map((c) => {
        const words = childrenOf(c, 'credit-words');
        return { text: words.map((w) => w.text.replace(/\s+/g, ' ').trim()).filter(Boolean).join(', '), size: Number(words[0]?.attrs['font-size'] ?? 0) || 0, right: words[0]?.attrs.justify === 'right' };
      })
      .filter((c) => c.text);
    const title = credits.reduce((best, c) => (best === undefined || c.size > best.size ? c : best), /** @type {(typeof credits)[number] | undefined} */ (undefined));
    const composer = credits.find((c) => c !== title && c.right);
    return { title: title?.text, composer: composer?.text.replace(/^by\s+/i, '') };
  };
  const movement = textOf(root, 'movement-title');
  const workTitle = textOf(work, 'work-title');
  const composer = childrenOf(identification, 'creator').find((c) => c.attrs.type === 'composer')?.text.trim();
  return {
    // A movement of a larger work is the piece; the work it is from stands under it.
    title: movement || workTitle || credit('title') || printed().title || '',
    subtitle: credit('subtitle') || (movement && workTitle && movement !== workTitle ? workTitle : undefined),
    composer: composer || credit('composer') || printed().composer || '',
    catalogue: textOf(work, 'work-number') || undefined,
    source: textOf(identification, 'source') || undefined,
  };
}

/**
 * @param {string} text            the file: uncompressed MusicXML, `score-partwise`
 * @param {OrderOptions} [options]
 * @returns {Reading}
 * @throws {Error} when the text is not MusicXML that can be read, or holds no notes
 */
export function readMusicXml(text, options = {}) {
  const root = parseXml(text);
  if (root.name === 'score-timewise') throw new Error('this file is written bar by bar across the parts (score-timewise); export it part by part (score-partwise)');
  if (root.name !== 'score-partwise') throw new Error(`not a MusicXML score: the file begins with <${root.name}>`);

  /** @type {string[]} */
  const remarks = [];
  const { bars, notes, keySig } = readBars(root, remarks);
  if (!bars.some((bar) => bar.notes.length > 0)) throw new Error('the file holds no notes');
  const order = barOrder(bars, options);
  const { sections, end } = temposOf(bars, order);
  if (sections.length === 0) remarks.push(`no tempo in the file: taken at ${DEFAULT_TEMPO_BPM} quarter notes a minute`);

  const first = /** @type {PrintedBar} */ (bars[0]);
  const header = readHeader(root);
  /** @type {ScoreMeta} */
  const meta = { title: header.title, composer: header.composer, tempoBpm: sections.length === 0 ? DEFAULT_TEMPO_BPM : mainTempo(sections, end), timeSig: first.timeSig, keySig: Number.isNaN(keySig) ? 0 : keySig };
  if (header.subtitle) meta.subtitle = header.subtitle;
  if (header.catalogue) meta.catalogue = header.catalogue;
  if (header.source) meta.source = header.source;

  /** @type {Score} */
  const score = {
    meta,
    parts: [
      { id: 'RH', name: 'Right hand', staff: 'treble', hand: 'R' },
      { id: 'LH', name: 'Left hand', staff: 'bass', hand: 'L' },
    ],
    steps: stepsOf(bars, order, first.timeSig),
  };
  if (sections.length > 1) score.tempos = sections;
  const bends = bendsOf(bars, order, sections.length > 0 ? sections : [{ tQuarter: 0, bpm: DEFAULT_TEMPO_BPM }], TICKS_PER_QUARTER);
  if (bends.length > 0) score.bends = bends;
  const problems = validateScore(score);
  if (problems.length > 0) throw new Error(`the file was read into a score that does not hold together: ${problems.slice(0, 3).join('; ')}`);

  return { score, xml: withNoteIds(text, notes), bars, order, remarks };
}
