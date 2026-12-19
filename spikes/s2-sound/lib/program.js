/**
 * The recording programme of spike S2: what is played, in which order, and by whom.
 *
 * Most takes are played by the piano itself: the page sends the notes to the Clavinova over
 * USB MIDI and records what comes back as sound. That needs nobody on the stool, covers every
 * key at three dynamics, and is the same every time it is run, so a later recording with
 * another microphone hears the same performance. Two short takes are played by a person,
 * because a detector also has to live with room noise and with real, uneven playing.
 *
 * Everything is generated from fixed seeds: the same version gives the same notes.
 *
 * Pure: no DOM, no Web MIDI. The Menuet comes from the app's own score model.
 */

import menuet from '../../../scores/minuet-in-g.js';
import { perfectPerformance } from '../../../src/score/performance.js';
import { scoreFromShorthand } from '../../../src/score/shorthand.js';

/** Raise when the notes of any take change: recordings of different versions do not line up. */
export const PROGRAM_VERSION = 1;

/**
 * @typedef {Object} Note
 * @property {number} t          ms from the start of the take
 * @property {number} pitch      MIDI note number
 * @property {number} velocity   1–127
 * @property {number} dur        ms the key is held
 * @property {boolean} [slate]   one of the sync notes that frame a take
 */
/** @typedef {{ t: number, down: boolean }} Pedal */
/** @typedef {{ t: number, bytes: number[] }} Message   one MIDI message, `t` in ms from the start of the take */
/** @typedef {{ notes: Note[], pedal?: Pedal[] }} Body  the music of a take, `t` from 0 */

/**
 * @typedef {Object} Take
 * @property {string} id
 * @property {'machine' | 'human' | 'quiet'} kind   who plays: the piano by MIDI, a person, nobody
 * @property {string} title
 * @property {string} say          what the page shows while the take runs
 * @property {number} ms           length of the recording
 * @property {number} bodyStart    ms at which the music (or the player's turn) begins
 * @property {number} bodyMs       length of the music or of the player's turn
 * @property {Note[]} notes        what the page plays, slate included; empty for `quiet`
 * @property {Pedal[]} pedal
 * @property {Message[]} messages  the same as MIDI, in time order
 * @property {boolean} voice       true when the take is likely to record people talking
 */

/**
 * Each take is framed by three short high notes, a "slate" with an uneven rhythm. Recordings
 * of the same take made on two devices can be lined up on it without knowing their clocks,
 * and it marks the player's turn in the takes a person plays.
 */
export const SLATE = Object.freeze({ pitch: 84, velocity: 80, dur: 70, at: Object.freeze([0, 200, 600]) });

export const TIMING = Object.freeze({
  preRoll: 1000, // recorded silence before the first sound: the noise floor of the take
  afterSlate: 800, // from the slate's last note to the music
  beforeEndSlate: 900, // from the last release to the closing slate
  postRoll: 1500, // recorded after the closing slate, so its decay is on the file
});

const SLATE_SPAN = /** @type {number} */ (SLATE.at[SLATE.at.length - 1]);

// ── Small tools ────────────────────────────────────────────────────────────────────────────

/** @param {number} seed @returns {() => number} mulberry32: 0 ≤ x < 1, the same sequence for the same seed */
export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** @template T @param {readonly T[]} items @param {() => number} rand @returns {T[]} */
export function shuffled(items, rand) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [/** @type {T} */ (list[j]), /** @type {T} */ (list[i])];
  }
  return list;
}

/** @param {number} from @param {number} to @returns {number[]} both ends included */
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** @param {number} tonic @param {number} octaves @returns {number[]} a major scale up and down again */
function scaleUpDown(tonic, octaves) {
  const up = range(0, octaves * 7).map((degree) => tonic + 12 * Math.floor(degree / 7) + /** @type {number} */ (MAJOR[degree % 7]));
  return [...up, ...up.slice(0, -1).reverse()];
}

// ── The takes' music ───────────────────────────────────────────────────────────────────────

/**
 * Every key once, in a shuffled order, each alone and damped before the next.
 * @param {number} velocity @param {number} seed @param {number} [limit] @returns {Body}
 */
export function singles(velocity, seed, limit = Infinity) {
  const pitches = shuffled(range(21, 108), rng(seed)).slice(0, limit);
  return { notes: pitches.map((pitch, i) => ({ t: i * 750, pitch, velocity, dur: 420 })) };
}

/**
 * A wandering line in which each note starts while the one before still sounds: every
 * interval up to an octave, up and down, six times, between C2 and C6.
 * @param {number} seed @param {number} [limit] @returns {Body}
 */
export function melody(seed, limit = Infinity) {
  const rand = rng(seed);
  const steps = range(1, 6).flatMap(() => shuffled([...range(-12, -1), ...range(1, 12)], rand));
  let pitch = 60;
  /** @type {Note[]} */
  const notes = [{ t: 0, pitch, velocity: 72, dur: 420 }];
  for (const step of steps) {
    pitch = pitch + step >= 36 && pitch + step <= 84 ? pitch + step : pitch - step;
    notes.push({ t: notes.length * 350, pitch, velocity: 50 + Math.floor(rand() * 46), dur: 420 });
  }
  return { notes: notes.slice(0, limit) };
}

/**
 * One key struck again and again, at four speeds. With the pedal, the string is still
 * sounding at full strength when it is struck again: the hardest case for "was it played?".
 * @param {readonly number[]} pitches @param {boolean} pedalled @returns {Body}
 */
function repeats(pitches, pedalled) {
  const STRIKES = 4;
  /** @type {Note[]} */
  const notes = [];
  /** @type {Pedal[]} */
  const pedal = [];
  let t = 150;
  for (const pitch of pitches) {
    for (const ioi of [500, 300, 200, 140]) {
      const dur = Math.max(60, ioi - 40);
      for (let k = 0; k < STRIKES; k += 1) notes.push({ t: t + k * ioi, pitch, velocity: 72, dur });
      const released = t + (STRIKES - 1) * ioi + dur;
      if (pedalled) pedal.push({ t: t - 100, down: true }, { t: released + 250, down: false });
      t = released + (pedalled ? 950 : 500);
    }
  }
  return { notes, pedal };
}

/**
 * Two keys struck together: every interval up to an octave and four wider ones, in four
 * registers, then thirds, fifths, octaves and twelfths with one note much softer than the other.
 * @param {number} seed @param {number} [limit] @returns {Body}
 */
function intervals(seed, limit = Infinity) {
  /** @type {[number, number][][]} */
  const dyads = [];
  const sizes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 19, 24];
  for (const base of [36, 48, 60, 72]) {
    sizes.forEach((size, i) => {
      const low = base + ((i * 5) % 12);
      dyads.push([[low, 72], [low + size, 72]]);
    });
  }
  for (const low of [43, 55, 67]) {
    for (const size of [4, 7, 12, 19]) {
      dyads.push([[low, 40], [low + size, 100]]);
      dyads.push([[low, 100], [low + size, 40]]);
    }
  }
  const order = shuffled(dyads, rng(seed)).slice(0, limit);
  return {
    notes: order.flatMap((dyad, i) => dyad.map(([pitch, velocity]) => ({ t: i * 1000, pitch, velocity, dur: 600 }))),
  };
}

/** @returns {number[][]} 64 chords of three to eight notes */
export function chordList() {
  const TRIAD = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6] };
  /** @type {[number, keyof typeof TRIAD][]} the triads of C major */
  const DIATONIC = [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [9, 'min'], [11, 'dim']];
  /** @type {number[][]} */
  const list = [];
  // Close triads in four registers; the lowest ones are mud, which is the point.
  for (const base of [36, 48, 60, 72]) {
    for (const [degree, quality] of DIATONIC) list.push(TRIAD[quality].map((x) => base + degree + x));
  }
  // First and second inversions of C, F and G.
  for (const base of [48, 60]) {
    for (const root of [0, 5, 7]) {
      list.push([4, 7, 12].map((x) => base + root + x));
      list.push([7, 12, 16].map((x) => base + root + x));
    }
  }
  // Seventh chords.
  for (const [root, shape] of /** @type {[number, number[]][]} */ ([
    [43, [0, 4, 7, 10]], [55, [0, 4, 7, 10]], [48, [0, 4, 7, 11]], [50, [0, 3, 7, 10]],
    [45, [0, 3, 7, 10]], [60, [0, 4, 7, 11]], [62, [0, 3, 7, 10]], [67, [0, 4, 7, 10]],
  ])) {
    list.push(shape.map((x) => root + x));
  }
  // Two hands, as easy piano pieces set them: bass and chord, chord and one melody note.
  list.push(
    [36, 48, 64, 67, 72], [41, 48, 53, 69, 72, 77], [43, 50, 55, 71, 74, 79], [45, 52, 57, 72, 76, 81],
    [48, 52, 55, 72], [48, 52, 55, 76], [48, 52, 55, 79], [48, 52, 55, 84],
    [41, 45, 48, 77], [43, 47, 50, 74], [36, 43, 60, 64, 67, 72], [38, 45, 62, 65, 69, 74],
  );
  // Both hands full.
  list.push(
    [36, 43, 48, 52, 60, 64, 67, 72], [41, 48, 53, 57, 65, 69, 72, 77],
    [43, 47, 50, 55, 67, 71, 74, 79], [33, 40, 45, 48, 57, 60, 64, 69],
  );
  return list;
}

/**
 * The chords at a medium dynamic, every second one rolled a little as an unsure hand does
 * (15 to 40 ms from the lowest note to the highest); then a third of them soft and a third loud.
 * @param {number} seed @param {number} [limit] @returns {Body}
 */
function chords(seed, limit = Infinity) {
  const rand = rng(seed);
  const order = shuffled(chordList(), rand);
  /** @type {{ pitches: number[], velocity: number, spread: number }[]} */
  const plan = order.map((pitches, i) => ({ pitches, velocity: 72, spread: i % 2 ? 15 + rand() * 25 : 0 }));
  for (const velocity of [42, 104]) {
    order.forEach((pitches, i) => {
      if (i % 3 === (velocity === 42 ? 0 : 1)) plan.push({ pitches, velocity, spread: 0 });
    });
  }
  return {
    notes: plan.slice(0, limit).flatMap(({ pitches, velocity, spread }, i) => {
      const sorted = [...pitches].sort((a, b) => a - b);
      return sorted.map((pitch, k) => ({
        t: i * 1100 + Math.round((k * spread) / (sorted.length - 1)),
        pitch,
        velocity,
        dur: 700,
      }));
    }),
  };
}

/**
 * The pedal: arpeggios with a pedal change per harmony, a scale under a held pedal, chords
 * caught by the pedal with the hands lifted, an Alberti bass under a melody, single notes
 * into a held pedal.
 * @returns {Body}
 */
function withPedal() {
  /** @type {Note[]} */
  const notes = [];
  /** @type {Pedal[]} */
  const pedal = [];
  let t = 200;
  /** The foot comes up as the new harmony is struck and goes down again while the keys are held. */
  const change = () => pedal.push({ t, down: false }, { t: t + 90, down: true });
  /** @param {number} [after] */
  const lift = (after = 400) => {
    pedal.push({ t: t + after, down: false });
    t += after + 1000;
  };

  for (const octave of [0, 12]) {
    for (const [bass, third] of /** @type {[number, number][]} */ ([[36, 4], [33, 3], [29, 4], [31, 4]])) {
      change();
      [0, 12, 12 + third, 19, 24, 24 + third, 31, 36].forEach((x, k) => {
        notes.push({ t: t + k * 220, pitch: bass + octave + x, velocity: k ? 64 : 76, dur: 190 });
      });
      t += 8 * 220;
    }
  }
  lift();

  pedal.push({ t: t - 100, down: true });
  scaleUpDown(48, 2).slice(0, 15).forEach((pitch, k) => notes.push({ t: t + k * 200, pitch, velocity: 68, dur: 180 }));
  t += 15 * 200;
  lift(600);

  for (const chord of [[48, 55, 64, 72], [45, 52, 60, 69], [41, 48, 57, 65], [43, 50, 59, 67], [48, 55, 64, 72]]) {
    change();
    for (const pitch of chord) notes.push({ t, pitch, velocity: 70, dur: 200 });
    t += 1100;
  }
  lift(300);

  for (const [left, right] of /** @type {[number[], number[]][]} */ ([
    [[48, 55, 52, 55], [76, 79]], [[47, 55, 50, 55], [77, 74]], [[48, 55, 52, 55], [76, 72]], [[48, 57, 53, 57], [77, 81]],
  ])) {
    change();
    [...left, ...left].forEach((pitch, k) => notes.push({ t: t + k * 200, pitch, velocity: 56, dur: 180 }));
    right.forEach((pitch, k) => notes.push({ t: t + k * 800, pitch, velocity: 80, dur: 760 }));
    t += 1600;
  }
  lift();

  pedal.push({ t: t - 100, down: true });
  [60, 64, 67, 72, 76, 79, 84].forEach((pitch, k) => notes.push({ t: t + k * 600, pitch, velocity: 70, dur: 150 }));
  t += 7 * 600;
  pedal.push({ t: t + 400, down: false });

  return { notes, pedal };
}

/**
 * Passage work: scales at three speeds, the left hand alone, both hands, a chromatic run,
 * two trills, broken thirds.
 * @returns {Body}
 */
function fast() {
  /** @type {Note[]} */
  const notes = [];
  let t = 0;
  /** @param {readonly number[][]} line   keys struck together at each step @param {number} ioi */
  const run = (line, ioi) => {
    line.forEach((pitches, k) => {
      for (const pitch of pitches) notes.push({ t: t + k * ioi, pitch, velocity: 72, dur: Math.round(ioi * 0.9) });
    });
    t += line.length * ioi + 900;
  };
  const solo = (/** @type {readonly number[]} */ pitches) => pitches.map((pitch) => [pitch]);
  const right = scaleUpDown(60, 2);
  run(solo(right), 250);
  run(solo(right), 167);
  run(solo(right), 125);
  run(solo(scaleUpDown(36, 2)), 167);
  run(scaleUpDown(48, 2).map((pitch) => [pitch, pitch + 12]), 200);
  run(solo([...range(60, 84), ...range(60, 83).reverse()]), 110);
  run(solo(range(0, 23).map((k) => 60 + 2 * (k % 2))), 100);
  run(solo(range(0, 23).map((k) => 72 + (k % 2))), 90);
  run(solo(range(0, 7).flatMap((degree) => [degree, degree + 2]).map((degree) => 60 + 12 * Math.floor(degree / 7) + /** @type {number} */ (MAJOR[degree % 7]))), 150);
  return { notes };
}

/**
 * The app's test piece, bars 1–16, both hands: once strictly in time, once slower with the
 * small unevenness of a person (onsets within ±15 ms, velocities 55 to 85).
 * @param {number} seed @returns {Body}
 */
function menuetTwice(seed) {
  const score = scoreFromShorthand(menuet);
  const rand = rng(seed);
  /** @type {Note[]} */
  const notes = [];
  let offset = 0;
  for (const pass of [{ bpm: 100, legato: 0.9, human: false }, { bpm: 80, legato: 0.8, human: true }]) {
    /** @type {Map<number, Note>} */
    const down = new Map();
    let end = 0;
    for (const event of perfectPerformance(score, { bpm: pass.bpm, legato: pass.legato, velocity: 70 })) {
      if (event.type === 'on') {
        const shift = pass.human ? Math.round((rand() - 0.5) * 30) : 0;
        const note = { t: offset + 20 + event.t + shift, pitch: event.pitch, velocity: pass.human ? 55 + Math.floor(rand() * 31) : 70, dur: 0 };
        down.set(event.pitch, note);
        notes.push(note);
      } else if (event.type === 'off') {
        const note = down.get(event.pitch);
        if (note) note.dur = Math.round(offset + 20 + event.t - note.t);
        end = Math.max(end, offset + 20 + event.t);
      }
    }
    offset = end + 2000;
  }
  return { notes: notes.map((note) => ({ ...note, t: Math.round(note.t) })) };
}

// ── Putting a take together ────────────────────────────────────────────────────────────────

/** @param {number} at @returns {Note[]} */
const slate = (at) => SLATE.at.map((t) => ({ t: at + t, pitch: SLATE.pitch, velocity: SLATE.velocity, dur: SLATE.dur, slate: true }));

/**
 * @param {readonly Note[]} notes @param {readonly Pedal[]} pedal
 * @returns {Message[]} channel 1, in time order; at one instant releases come before attacks
 */
export function toMessages(notes, pedal) {
  /** @type {(Message & { rank: number })[]} */
  const list = [];
  for (const note of notes) {
    list.push({ t: note.t, bytes: [0x90, note.pitch, note.velocity], rank: 2 });
    list.push({ t: note.t + note.dur, bytes: [0x80, note.pitch, 64], rank: 0 });
  }
  for (const event of pedal) list.push({ t: event.t, bytes: [0xb0, 64, event.down ? 127 : 0], rank: 1 });
  return list.sort((a, b) => a.t - b.t || a.rank - b.rank).map(({ t, bytes }) => ({ t, bytes }));
}

/**
 * @param {Object} spec
 * @param {string} spec.id
 * @param {Take['kind']} spec.kind
 * @param {string} spec.title
 * @param {string} spec.say
 * @param {Body} [spec.body]        the music, for a take the piano plays
 * @param {number} [spec.turnMs]    the length of the player's turn, or of the silence
 * @param {boolean} [spec.voice]
 * @returns {Take}
 */
export function makeTake({ id, kind, title, say, body, turnMs = 0, voice = false }) {
  const framed = kind !== 'quiet';
  const bodyStart = TIMING.preRoll + (framed ? SLATE_SPAN + TIMING.afterSlate : 0);
  const music = body?.notes ?? [];
  const feet = body?.pedal ?? [];
  const released = Math.max(0, ...music.map((note) => note.t + note.dur), ...feet.map((event) => event.t));
  const bodyMs = kind === 'machine' ? released : turnMs;
  const endSlate = bodyStart + bodyMs + TIMING.beforeEndSlate;
  const notes = [
    ...(framed ? slate(TIMING.preRoll) : []),
    ...music.map((note) => ({ ...note, t: note.t + bodyStart })),
    ...(framed ? slate(endSlate) : []),
  ];
  const pedal = feet.map((event) => ({ ...event, t: event.t + bodyStart }));
  return {
    id,
    kind,
    title,
    say,
    ms: framed ? endSlate + SLATE_SPAN + SLATE.dur + TIMING.postRoll : bodyStart + bodyMs,
    bodyStart,
    bodyMs,
    notes,
    pedal,
    messages: toMessages(notes, pedal),
    voice,
  };
}

const PIANO_PLAYS = 'The piano plays by itself. Nothing to do.';

/**
 * The programme, in the order it is recorded: the two takes that need a person first, then
 * the piano alone, the takes that matter most first.
 *
 * @param {Object} [options]
 * @param {boolean} [options.short]   a few seconds of each take, for trying the page out
 * @returns {Take[]}
 */
export function buildProgram(options = {}) {
  const short = options.short ?? false;
  const limit = short ? 3 : Infinity;
  /** @param {Body} body @returns {Body} */
  const trimmed = (body) => {
    if (!short) return body;
    const until = 2500;
    const pedal = (body.pedal ?? []).filter((event) => event.t <= until);
    if (pedal.length && /** @type {Pedal} */ (pedal[pedal.length - 1]).down) pedal.push({ t: until + 100, down: false });
    return { notes: body.notes.filter((note) => note.t <= until), pedal };
  };

  return [
    makeTake({
      id: 'noise', kind: 'human', title: 'Room noise', turnMs: short ? 2000 : 30_000, voice: true,
      say: 'Leave the keys alone. Make the noise of an ordinary room: talk, cough, move the stool, turn pages.',
    }),
    makeTake({
      id: 'free', kind: 'human', title: 'Your own playing', turnMs: short ? 4000 : 120_000,
      say: 'Play what you are practising, both hands if you can, mistakes and all. Use the pedal if you normally do.',
    }),
    makeTake({ id: 'quiet', kind: 'quiet', title: 'Silence', turnMs: short ? 1500 : 15_000, say: 'Nothing plays. Keep the room as it is when you practise.' }),
    makeTake({ id: 'singles-mf', kind: 'machine', title: 'Every key, medium', say: PIANO_PLAYS, body: singles(72, 101, limit) }),
    makeTake({ id: 'intervals', kind: 'machine', title: 'Two keys together', say: PIANO_PLAYS, body: intervals(102, limit) }),
    makeTake({ id: 'chords', kind: 'machine', title: 'Chords', say: PIANO_PLAYS, body: chords(103, limit) }),
    makeTake({ id: 'melody', kind: 'machine', title: 'A line, notes overlapping', say: PIANO_PLAYS, body: melody(104, limit * 2) }),
    makeTake({ id: 'repeats', kind: 'machine', title: 'One key repeated', say: PIANO_PLAYS, body: trimmed(repeats([36, 43, 48, 55, 60, 67, 72, 79, 84], false)) }),
    makeTake({ id: 'pedal', kind: 'machine', title: 'With the pedal', say: PIANO_PLAYS, body: trimmed(withPedal()) }),
    makeTake({ id: 'fast', kind: 'machine', title: 'Scales and runs', say: PIANO_PLAYS, body: trimmed(fast()) }),
    makeTake({ id: 'menuet', kind: 'machine', title: 'Menuet in G, twice', say: PIANO_PLAYS, body: trimmed(menuetTwice(105)) }),
    makeTake({ id: 'singles-p', kind: 'machine', title: 'Every key, soft', say: PIANO_PLAYS, body: singles(36, 106, limit) }),
    makeTake({ id: 'singles-f', kind: 'machine', title: 'Every key, loud', say: PIANO_PLAYS, body: singles(104, 107, limit) }),
    makeTake({ id: 'repeats-pedal', kind: 'machine', title: 'One key repeated, pedal down', say: PIANO_PLAYS, body: trimmed(repeats([36, 48, 60, 72, 84], true)) }),
  ];
}

/** The sound check before the programme: four notes across the keyboard, played by the piano. */
export function testTake() {
  return makeTake({
    id: 'test', kind: 'machine', title: 'Sound check', say: 'The piano plays a few notes.',
    body: { notes: [48, 60, 72, 96].map((pitch, i) => ({ t: i * 700, pitch, velocity: 72, dur: 400 })) },
  });
}
