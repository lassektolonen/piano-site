/**
 * The course's beginning, as data like the rest of it (src/course/course.js, which puts these
 * steps first): stages 0 to 3, from how the app works and the first key to a tune with
 * chords under it.
 *
 * What a page of music says is taught here one thing at a time: what is new in a step is named,
 * drawn beside its name, asked in a drill that cannot be passed without it, and met in a piece.
 * Nothing stands on a page of music that no step so far has taught (`teaches`;
 * tests/course-signs.test.js).
 *
 * The order is the order of this list. A step keeps its number when others come between.
 *
 * Draft for review: not read by a pianist (docs/course/PLAN.md, *Where this stands*).
 *
 * Pure module: data only.
 */

/** @typedef {import('./course.js').Figure} Figure */
/** @typedef {import('./course.js').Question} Question */
/** @typedef {import('./course.js').Step} Step */

/** What a step with a piece asks the player to listen for, beyond what the app hears. */
const EVEN = 'The notes even, none louder than its neighbours.';
const LONG = 'The long notes held for all their counts.';
const ROUND = 'The hand stays round, and the wrist does not sink.';

// ── Questions: what a *choose* drill shows and asks ──────────────────────────

const HIGHER = ['Higher', 'Lower', 'The same'];
const PLACE = ['On a line', 'In a space'];
const HOW_FAR = ['The same key', 'A step', 'A skip'];
const HANDS = ['The right hand', 'The left hand', 'Both hands'];
const WHEN = ['Together', 'One after the other'];
const HALF_WHOLE = ['A half step', 'A whole step'];
const DISTANCES = ['A second', 'A third', 'A fourth', 'A fifth', 'A sixth'];
const COUNT = ['One', 'Two', 'Three', 'Four'];

/**
 * A question whose answers always stand in one order: the right one, the likeliest mistake, the
 * others.
 * @param {string} id @param {string} ask @param {Figure} figure @param {readonly string[]} order
 * @param {number} right @param {number} mistake @param {string} why
 * @returns {Question}
 */
const ordered = (id, ask, figure, order, right, mistake, why) => ({
  id, ask, figure, order: [...order], right: String(order[right]), wrong: [mistake, ...order.keys()].filter((at, i, all) => at !== right && all.indexOf(at) === i).map((at) => String(order[at])), why,
});

/** @param {string} music @param {string} alt @returns {Figure} one note or rest, without a staff */
const alone = (music, alt) => ({ kind: 'rhythm', music, bare: true, alt });
/** @param {string} music @param {string} alt @returns {Figure} notes on five lines, before the clefs are taught */
const lines = (music, alt) => ({ kind: 'staff', staves: 'treble', clef: false, music, alt });
/** @param {'treble' | 'bass' | 'grand'} staves @param {string} music @param {string} alt @param {Partial<Figure>} [more] @returns {Figure} */
const staff = (staves, music, alt, more = {}) => ({ kind: 'staff', staves, music, alt, ...more });
/** @param {string} name @param {string} alt @returns {Figure} bars of a piece, as they are printed (tools/course-figures-list.js) */
const bars = (name, alt) => ({ kind: 'engraved', name, alt });
/** @param {string} music @param {string} alt @param {[number, number]} [time] @returns {Figure} a bar with a place for the note asked for */
const gap = (music, alt, time = [4, 4]) => ({ kind: 'rhythm', time, music, alt, counts: false });

/** @type {Question[]} */
const LENGTHS = [
  ordered('q-beats-quarter', 'How many beats does this note last?', alone('q', 'A quarter note.'), COUNT, 0, 1, 'A filled head with a stem is a quarter note: one beat.'),
  ordered('q-beats-half', 'How many beats does this note last?', alone('h', 'A half note.'), COUNT, 1, 3, 'A hollow head with a stem is a half note: two beats.'),
  ordered('q-beats-whole', 'How many beats does this note last?', alone('w', 'A whole note.'), COUNT, 3, 1, 'A hollow head without a stem is a whole note: four beats.'),
  { id: 'q-name-half', ask: 'What is this note called?', figure: alone('h', 'A half note.'), right: 'A half note', wrong: ['A whole note', 'A quarter note'], why: 'The head is hollow, and it has a stem: a half note.' },
  { id: 'q-name-whole', ask: 'What is this note called?', figure: alone('w', 'A whole note.'), right: 'A whole note', wrong: ['A half note', 'A quarter note'], why: 'No stem at all: a whole note.' },
  { id: 'q-name-quarter', ask: 'What is this note called?', figure: alone('q', 'A quarter note.'), right: 'A quarter note', wrong: ['A half note', 'A whole note'], why: 'The head is filled in: a quarter note.' },
  { id: 'q-two-quarters', ask: 'Which note lasts as long as these two together?', figure: alone('q q', 'Two quarter notes.'), right: 'A half note', wrong: ['A whole note', 'A quarter note'], why: 'One beat and one beat make two: a half note.' },
  { id: 'q-two-halves', ask: 'Which note lasts as long as these two together?', figure: alone('h h', 'Two half notes.'), right: 'A whole note', wrong: ['A half note', 'A quarter note'], why: 'Two beats and two beats make four: a whole note.' },
  { id: 'q-half-and-quarters', ask: 'Which note lasts as long as these three together?', figure: alone('h q q', 'A half note and two quarter notes.'), right: 'A whole note', wrong: ['A half note', 'A quarter note'], why: 'Two beats, one and one make four: a whole note.' },
  { id: 'q-press-once', ask: 'How many times do you press the key for this note?', figure: alone('h', 'A half note.'), right: 'Once', wrong: ['Twice', 'Four times'], why: 'Once, and then you hold the key down for two beats.' },
];

/** @type {Question[]} */
const RESTS = [
  { id: 'q-rest-quarter', ask: 'What is this sign?', figure: alone('qr', 'A quarter rest.'), right: 'A quarter rest', wrong: ['A half rest', 'A quarter note'], why: 'A crooked line standing upright is a quarter rest: one beat of silence.' },
  { id: 'q-rest-half', ask: 'What is this sign?', figure: staff('treble', 'hr', 'A half rest.', { clef: false }), right: 'A half rest', wrong: ['A whole rest', 'A quarter rest'], why: 'The block sits on its line: a half rest, two beats of silence.' },
  { id: 'q-rest-whole', ask: 'What is this sign?', figure: staff('treble', 'wr', 'A whole rest.', { clef: false }), right: 'A whole rest', wrong: ['A half rest', 'A quarter rest'], why: 'The block hangs under its line: a whole rest, as long as a whole note.' },
  ordered('q-rest-half-beats', 'How many beats of silence is this?', staff('treble', 'hr', 'A half rest.', { clef: false }), COUNT, 1, 3, 'A half rest is two beats, as long as a half note.'),
  ordered('q-rest-whole-beats', 'How many beats of silence is this?', staff('treble', 'wr', 'A whole rest.', { clef: false }), COUNT, 3, 1, 'A whole rest is four beats, as long as a whole note.'),
  ordered('q-rest-quarter-beats', 'How many beats of silence is this?', alone('qr', 'A quarter rest.'), COUNT, 0, 1, 'A quarter rest is one beat, as long as a quarter note.'),
];

/** @type {Question[]} */
const FILL = [
  { id: 'q-fill-1', ask: 'Four beats fill the bar. What is missing?', figure: gap('h ?h', 'A half note and a place for two beats.'), right: 'A half note', wrong: ['A quarter note', 'A whole note'], why: 'Two beats are there, and two more are needed.' },
  { id: 'q-fill-2', ask: 'Four beats fill the bar. What is missing?', figure: gap('q q q ?q', 'Three quarter notes and a place for one beat.'), right: 'A quarter note', wrong: ['A half note', 'A whole note'], why: 'Three beats are there, and one more is needed.' },
  { id: 'q-fill-3', ask: 'Four beats fill the bar. What is missing?', figure: gap('q ?h q', 'A quarter note, a place for two beats, a quarter note.'), right: 'A half note', wrong: ['A quarter note', 'A whole note'], why: 'One beat before it and one after it: two are needed.' },
  { id: 'q-fill-4', ask: 'Four beats fill the bar. What is missing?', figure: gap('?w', 'A place for four beats.'), right: 'A whole note', wrong: ['A half note', 'A quarter note'], why: 'The bar is empty, so one note must last all four beats.' },
  ordered('q-count-notes', 'How many beats do these notes fill?', alone('h q', 'A half note and a quarter note.'), COUNT, 2, 1, 'Two beats and one: three.'),
  { id: 'q-time-upper', ask: 'What does the upper number say?', figure: gap('q q q q', 'Four over four, and four quarter notes.'), right: 'How many beats a bar has', wrong: ['Which finger plays', 'How fast to play', 'How many bars there are'], why: 'The upper number counts the beats in a bar.' },
  { id: 'q-time-lower', ask: 'What does the lower number four say?', figure: gap('q q q q', 'Four over four, and four quarter notes.'), right: 'A quarter note lasts one beat', wrong: ['Four notes in every bar', 'Four fingers', 'Play four times'], why: 'Four stands for the quarter note: it gets one beat.' },
  { id: 'q-bar-line', ask: 'What does the thin line between the bars do?', figure: gap('h h | w', 'Two bars with a bar line between them.'), right: 'It ends one bar and begins the next', wrong: ['It tells you to stop', 'It is a silence of one beat', 'It ends the piece'], why: 'It only shows where a bar ends. The beat carries on across it.' },
];

/** @type {Question[]} */
const FILL_WITH_RESTS = [
  { id: 'q-fill-5', ask: 'Four beats fill the bar. What is missing?', figure: gap('h q ?q', 'A half note, a quarter note and a place for one beat.'), right: 'A quarter rest', wrong: ['A half rest', 'A half note', 'A whole note'], why: 'Two beats and one are three. One beat is missing, and a rest fills it just as a note would.' },
  { id: 'q-fill-6', ask: 'Four beats fill the bar. What is missing?', figure: gap('?h q q', 'A place for two beats, and two quarter notes.'), right: 'A half rest', wrong: ['A quarter rest', 'A quarter note', 'A whole note'], why: 'Two beats are there. A silence of two beats is a half rest.' },
];

/** @type {Question[]} */
const PLACES = [
  ordered('q-place-1', 'Where does this note sit?', lines('w G4', 'A note with a line through its head.'), PLACE, 0, 1, 'The line goes through the head: on a line.'),
  ordered('q-place-2', 'Where does this note sit?', lines('w A4', 'A note between two lines.'), PLACE, 1, 0, 'The head lies between two lines: in a space.'),
  ordered('q-place-3', 'Where does this note sit?', lines('w E4', 'A note on the lowest line.'), PLACE, 0, 1, 'The lowest line goes through the head: on a line.'),
  ordered('q-place-4', 'Where does this note sit?', lines('w C5', 'A note between two lines, higher up.'), PLACE, 1, 0, 'A line above it and a line below it: in a space.'),
  ordered('q-place-5', 'Where does this note sit?', lines('w B4', 'A note on the middle line.'), PLACE, 0, 1, 'The middle line goes through the head: on a line.'),
  ordered('q-higher-1', 'How does the second note sound?', lines('h F4 A4', 'The second note sits higher.'), HIGHER, 0, 1, 'It sits higher, so it sounds higher, and its key is further to the right.'),
  ordered('q-higher-2', 'How does the second note sound?', lines('h C5 G4', 'The second note sits lower.'), HIGHER, 1, 0, 'It sits lower, so it sounds lower, and its key is further to the left.'),
  ordered('q-higher-3', 'How does the second note sound?', lines('h A4 A4', 'Both notes sit in the same space.'), HIGHER, 2, 0, 'It sits in the same place: the same key again.'),
  ordered('q-higher-4', 'How does the second note sound?', lines('h B4 A4', 'The second note sits one place lower.'), HIGHER, 1, 2, 'From the line down to the next space: the next white key to the left.'),
  ordered('q-higher-5', 'How does the second note sound?', lines('h G4 A4', 'The second note sits one place higher.'), HIGHER, 0, 2, 'From the line up to the next space: the next white key to the right.'),
];

/** @type {Question[]} */
const WHICH_HAND = [
  ordered('q-hand-1', 'Which hand plays here?', staff('grand', 'q C4 D4 E4 F4 // R', 'Notes on the upper staff, a whole rest on the lower.'), HANDS, 0, 1, 'The notes are on the upper staff. The lower staff has a rest for the whole bar.'),
  ordered('q-hand-2', 'Which hand plays here?', staff('grand', 'R // q C3 E3 G3 E3', 'Notes on the lower staff, a whole rest on the upper.'), HANDS, 1, 0, 'The notes are on the lower staff. The upper staff has a rest for the whole bar.'),
  ordered('q-hand-3', 'Which hand plays here?', staff('grand', 'h E4 D4 // h C3 G3', 'Notes on both staves.'), HANDS, 2, 0, 'Both staves have notes, so both hands play.'),
  ordered('q-hand-4', 'Which hand plays here?', staff('grand', 'R // h F3 G3', 'Two notes on the lower staff.'), HANDS, 1, 0, 'The lower staff is for the left hand.'),
  ordered('q-hand-5', 'Which hand plays here?', staff('grand', 'h G4 E4 // R', 'Two notes on the upper staff.'), HANDS, 0, 1, 'The upper staff is for the right hand.'),
  { id: 'q-whole-bar-rest', ask: 'What does the upper staff tell the right hand here?', figure: staff('grand', 'R // q C3 D3 E3 F3', 'A whole rest in the middle of the upper staff.'), right: 'Wait for the whole bar', wrong: ['Play with the left hand', 'Hold the last note', 'Stop: the piece is over'], why: 'A whole rest in the middle of a bar means the whole bar is silent for that hand.' },
  { id: 'q-brace', ask: 'What does the curved bracket on the left mean?', figure: staff('grand', 'q C4 D4 E4 D4 // w C3', 'Two staves joined at the left by a brace.'), right: 'The two staves are read together', wrong: ['Play the upper staff first', 'Play it twice', 'Play softly'], why: 'The brace joins the two staves: one player reads both at once.' },
];

/** @type {Question[]} */
const STEP_SKIP = [
  ordered('q-step-1', 'From the first note to the second, what is it?', staff('treble', 'h C4 D4', 'C, then D.'), HOW_FAR, 1, 2, 'From its short line to the space below the staff: the next white key, a step.'),
  ordered('q-step-2', 'From the first note to the second, what is it?', staff('treble', 'h E4 G4', 'E, then G.'), HOW_FAR, 2, 1, 'From a line to the next line: one key is skipped, a skip.'),
  ordered('q-step-3', 'From the first note to the second, what is it?', staff('treble', 'h F4 F4', 'F twice.'), HOW_FAR, 0, 1, 'The note stays in its space: the same key again.'),
  ordered('q-step-4', 'From the first note to the second, what is it?', staff('treble', 'h G4 F4', 'G, then F.'), HOW_FAR, 1, 2, 'From a line down to the next space: a step down.'),
  ordered('q-step-5', 'From the first note to the second, what is it?', staff('treble', 'h F4 D4', 'F, then D.'), HOW_FAR, 2, 1, 'From a space down to the next space: a skip down.'),
  ordered('q-step-6', 'From the first note to the second, what is it?', staff('bass', 'h C3 E3', 'C, then E, on the lower staff.'), HOW_FAR, 2, 1, 'From a space to the next space: a skip.'),
  ordered('q-step-7', 'From the first note to the second, what is it?', staff('bass', 'h F3 G3', 'F, then G, on the lower staff.'), HOW_FAR, 1, 2, 'From a line to the next space: a step.'),
  ordered('q-step-8', 'From the first note to the second, what is it?', staff('bass', 'h F3 D3', 'F, then D, on the lower staff.'), HOW_FAR, 2, 1, 'From a line down to the next line: a skip down.'),
  ordered('q-step-9', 'From the first note to the second, what is it?', staff('bass', 'h E3 E3', 'E twice, on the lower staff.'), HOW_FAR, 0, 1, 'The note stays in its place: the same key again.'),
  ordered('q-step-10', 'From the first note to the second, what is it?', staff('bass', 'h E3 D3', 'E, then D, on the lower staff.'), HOW_FAR, 1, 0, 'From a space down to the next line: a step down.'),
];

/** @type {Question[]} */
const TOGETHER = [
  ordered('q-together-1', 'When are these two notes played?', staff('grand', 'h E4 hr // h C3 hr', 'Two notes, one above the other.'), WHEN, 0, 1, 'One is right above the other: together.'),
  ordered('q-together-2', 'When are these two notes played?', staff('grand', 'h E4 hr // hr h C3', 'A note above, then one below, further to the right.'), WHEN, 1, 0, 'The lower one is further to the right: it comes later.'),
  ordered('q-together-3', 'When are these two notes played?', staff('grand', 'hr h G4 // h C3 hr', 'A note below, then one above, further to the right.'), WHEN, 1, 0, 'The upper one is further to the right: it comes later.'),
  ordered('q-together-4', 'When are these two notes played?', staff('grand', 'hr h D4 // hr h G3', 'Two notes, one above the other, in the second half of the bar.'), WHEN, 0, 1, 'One is right above the other: together, on three.'),
  { id: 'q-together-5', ask: 'What does the left hand play with the first note of the right hand?', figure: staff('grand', 'h E4 D4 // h C3 G3', 'E over C, then D over G.'), right: 'C', wrong: ['G', 'E', 'Nothing'], why: 'C is right under the first note.' },
  { id: 'q-together-6', ask: 'What does the left hand do on the second beat?', figure: staff('grand', 'q E4 D4 C4 D4 // w C3', 'Four quarter notes over a whole note.'), right: 'It holds its note', wrong: ['It plays again', 'It is silent', 'It changes key'], why: 'Its whole note lasts all four beats.' },
];

/** @type {Question[]} */
const FAR = [
  ordered('q-far-1', 'How far is it?', staff('treble', 'h C4 G4', 'C, then G.'), DISTANCES.slice(0, 4), 3, 2, 'C, D, E, F, G: five letters, a fifth.'),
  ordered('q-far-2', 'How far is it?', staff('treble', 'h C4 F4', 'C, then F.'), DISTANCES.slice(0, 4), 2, 3, 'C, D, E, F: four letters, a fourth.'),
  ordered('q-far-3', 'How far is it?', staff('treble', 'h E4 G4', 'E, then G.'), DISTANCES.slice(0, 4), 1, 0, 'E, F, G: three letters, a third.'),
  ordered('q-far-4', 'How far is it?', staff('treble', 'h G4 F4', 'G, then F.'), DISTANCES.slice(0, 4), 0, 1, 'G and F: two letters, a second.'),
  ordered('q-far-5', 'How far is it?', staff('treble', 'h G4 D4', 'G, then D.'), DISTANCES.slice(0, 4), 2, 1, 'G, F, E, D: four letters, a fourth. It goes from a line to a space.'),
  ordered('q-far-6', 'How far is it?', staff('bass', 'h C3 G3', 'C, then G, on the lower staff.'), DISTANCES.slice(0, 4), 3, 2, 'From a space to a space, with one space between: a fifth.'),
  ordered('q-far-7', 'How far is it?', staff('bass', 'h F3 D3', 'F, then D, on the lower staff.'), DISTANCES.slice(0, 4), 1, 2, 'From a line to the next line: a third.'),
  ordered('q-far-8', 'How far is it?', staff('bass', 'h G3 D3', 'G, then D, on the lower staff.'), DISTANCES.slice(0, 4), 2, 3, 'G, F, E, D: four letters, a fourth.'),
  ordered('q-far-9', 'How far is it?', staff('bass', 'h E3 F3', 'E, then F, on the lower staff.'), DISTANCES.slice(0, 4), 0, 1, 'From a space to the next line: a second.'),
  ordered('q-far-10', 'How far is it?', staff('treble', 'h F4 D4', 'F, then D.'), DISTANCES.slice(0, 4), 1, 2, 'From a space to the next space: a third.'),
];

/** @type {Question[]} */
const BLACK_KEYS = [
  { id: 'q-black-1', ask: 'Which key is this?', figure: staff('treble', 'w F#4', 'F with a sharp before it.'), right: 'The black key just to the right of F', wrong: ['The black key just to the left of F', 'The white key F', 'The white key G'], why: 'The sharp sign raises F to the very next key on the right.' },
  { id: 'q-black-2', ask: 'Which key is this?', figure: staff('treble', 'w Eb4', 'E with a flat before it.'), right: 'The black key just to the left of E', wrong: ['The black key just to the right of E', 'The white key E', 'The white key D'], why: 'The flat sign lowers E to the very next key on the left.' },
  { id: 'q-black-3', ask: 'What is the coloured key called?', figure: { kind: 'keyboard', from: 60, to: 71, lit: [61], named: { 60: 'C', 65: 'F' }, alt: 'The black key between C and D.' }, right: 'C sharp', wrong: ['F sharp', 'B flat', 'E flat'], why: 'It lies just to the right of C: C sharp. From D it is D flat, the same key.' },
  { id: 'q-black-4', ask: 'What is the coloured key called?', figure: { kind: 'keyboard', from: 60, to: 71, lit: [70], named: { 60: 'C', 65: 'F' }, alt: 'The black key between A and B.' }, right: 'B flat', wrong: ['F sharp', 'E flat', 'C sharp'], why: 'It lies just to the left of B: B flat.' },
  { id: 'q-black-5', ask: 'What is the coloured key called?', figure: { kind: 'keyboard', from: 60, to: 71, lit: [66], named: { 60: 'C', 65: 'F' }, alt: 'The black key between F and G.' }, right: 'F sharp', wrong: ['C sharp', 'E flat', 'B flat'], why: 'It lies just to the right of F: F sharp.' },
  { id: 'q-black-6', ask: 'What is another name for G flat?', figure: { kind: 'keyboard', from: 60, to: 71, lit: [66], named: { 65: 'F', 67: 'G' }, alt: 'The black key between F and G.' }, right: 'F sharp', wrong: ['G sharp', 'E flat', 'A flat'], why: 'The key between F and G is just to the right of F and just to the left of G.' },
  { id: 'q-sign-sharp', ask: 'What is this sign?', figure: staff('treble', 'w G#4', 'G with a sharp before it.'), right: 'A sharp sign', wrong: ['A flat sign', 'A rest', 'A clef'], why: 'Two lines up and two across: the sharp sign. It raises the note.' },
  { id: 'q-sign-flat', ask: 'What is this sign?', figure: staff('treble', 'w Bb4', 'B with a flat before it.'), right: 'A flat sign', wrong: ['A sharp sign', 'A rest', 'A clef'], why: 'It looks like a thin letter b: the flat sign. It lowers the note.' },
];

/** @type {Question[]} */
const HOW_LONG = [
  { id: 'q-lasts-1', ask: 'Is the last F sharp?', figure: staff('treble', 'q F#4 G4 A4 F#4', 'A sharp before the first F, and another F later in the bar.'), right: 'Yes, the sharp still applies', wrong: ['No, it has no sign'], why: 'The sharp lasts until the end of its bar.' },
  { id: 'q-lasts-2', ask: 'Is the last F sharp?', figure: staff('treble', 'h F#4 G4 | w F4', 'A sharp before the first F, then a bar line, then F.'), right: 'No, the bar line ended it', wrong: ['Yes, the sharp still applies'], why: 'The sharp ends at the bar line.' },
  { id: 'q-lasts-3', ask: 'Is the last F sharp?', figure: staff('treble', 'q F#4 G4 h F4', 'A sharp before the first F, and a natural before the last.'), right: 'No, the natural ended it', wrong: ['Yes, the sharp still applies'], why: 'The natural sign makes it plain F again.' },
  { id: 'q-lasts-4', ask: 'Is the last E flat?', figure: staff('treble', 'h Eb4 F4 | w E4', 'A flat before the first E, then a bar line, then E.'), right: 'No, the bar line ended it', wrong: ['Yes, the flat still applies'], why: 'The flat ends at the bar line.' },
  { id: 'q-natural', ask: 'What does this sign do?', figure: staff('treble', 'h F#4 F4', 'A natural before the second F.', { point: { 2: 'this one' } }), right: 'It ends the sharp', wrong: ['It makes the note sharper', 'It makes the note flat', 'It makes the note longer'], why: 'A natural makes the note a plain white key again.' },
];

/** @type {Question[]} */
const UPBEAT = [
  ordered('q-upbeat-1', 'On which beat does this tune begin?', gap('q | w', 'One quarter note before the first bar line, four beats in a bar.'), COUNT, 3, 0, 'There is one beat before the bar line: it is the last one, four.'),
  ordered('q-upbeat-2', 'On which beat does this tune begin?', gap('q q | w', 'Two quarter notes before the first bar line, four beats in a bar.'), COUNT, 2, 1, 'There are two beats before the bar line: three and four.'),
  ordered('q-upbeat-3', 'On which beat does this tune begin?', gap('q | h.', 'One quarter note before the first bar line, three beats in a bar.', [3, 4]), COUNT.slice(0, 3), 2, 0, 'There is one beat before the bar line: it is the last one, three.'),
  ordered('q-upbeat-4', 'On which beat does this tune begin?', gap('q q q | w', 'Three quarter notes before the first bar line, four beats in a bar.'), COUNT, 1, 0, 'There are three beats before the bar line: two, three and four.'),
  ordered('q-upbeat-5', 'On which beat does this tune begin?', gap('q q q q | w', 'A full bar before the bar line.'), COUNT, 0, 3, 'The first bar is full, so there is no upbeat: the tune begins on one.'),
];

/** @type {Question[]} */
const LOUDNESS = [
  { id: 'q-p', ask: 'What does this letter ask for?', figure: { kind: 'engraved', name: 'sign-soft', alt: 'The letter p under a note.' }, right: 'Play softly', wrong: ['Play loudly', 'Play slowly', 'Play again'], why: 'It stands for piano, the Italian word for soft.' },
  { id: 'q-f', ask: 'What does this letter ask for?', figure: { kind: 'engraved', name: 'sign-loud', alt: 'The letter f under a note.' }, right: 'Play loudly', wrong: ['Play softly', 'Play fast', 'The note F'], why: 'It stands for forte, the Italian word for loud.' },
  { id: 'q-until', ask: 'How long does the letter p last?', figure: { kind: 'engraved', name: 'loud-then-soft', alt: 'A bar marked f, then a bar marked p.' }, right: 'Until another such letter comes', wrong: ['For one note', 'For one bar', 'For one line'], why: 'The letter lasts until another one takes its place.' },
  { id: 'q-how-loud', ask: 'How do you play louder?', right: 'The key goes down faster', wrong: ['The key is pressed harder at the bottom', 'The key is held longer', 'The hand is held flat'], why: 'Only the speed of the key counts. Pressing at the bottom changes nothing.' },
];

/** @type {Question[]} */
const TOUCH = [
  { id: 'q-tie-or-slur-1', ask: 'Is the curved line a tie or a slur?', figure: staff('treble', 'q (C4 D4 E4 F4)', 'A curved line over four different notes.'), right: 'A slur: play them joined', wrong: ['A tie: play the first and hold it'], why: 'It goes over different notes: a slur.' },
  { id: 'q-tie-or-slur-2', ask: 'Is the curved line a tie or a slur?', figure: staff('treble', 'h E4 G4~ | w G4', 'A curved line between two notes in the same place.'), right: 'A tie: play the first and hold it', wrong: ['A slur: play them joined'], why: 'It joins a note to the same note: a tie.' },
  { id: 'q-dot-over', ask: 'What does the dot over the note say?', figure: staff('treble', 'q B4. B4. B4. qr', 'Dots over the heads.'), right: 'Play it short', wrong: ['Hold it longer by half', 'Play it louder', 'Play it twice'], why: 'A dot over or under the head means short: staccato.' },
  { id: 'q-dot-after', ask: 'What does the dot beside the note say?', figure: staff('treble', 'h. G4', 'A dot to the right of the head.'), right: 'Hold it longer by half', wrong: ['Play it short', 'Play it louder', 'Play it twice'], why: 'A dot after the head makes the note longer.' },
  { id: 'q-dot-under', ask: 'What does the dot under the note say?', figure: staff('treble', 'q E4. F4. G4. qr', 'Dots under the heads.'), right: 'Play it short', wrong: ['Hold it longer by half', 'Play it softer', 'Play the key below'], why: 'Over or under the head, the dot means short.' },
];

/** @param {number} low @param {number} high @returns {Figure} */
const twoKeys = (low, high) => ({ kind: 'keyboard', from: 60, to: 71, lit: [low, high], named: { 60: 'C', 65: 'F' }, alt: 'Two keys coloured.' });

/** @type {Question[]} */
const HALF_STEPS = [
  ordered('q-half-1', 'How far apart are the coloured keys?', twoKeys(64, 65), HALF_WHOLE, 0, 1, 'No key lies between E and F: a half step.'),
  ordered('q-half-2', 'How far apart are the coloured keys?', twoKeys(60, 62), HALF_WHOLE, 1, 0, 'One key lies between C and D, the black one: a whole step.'),
  ordered('q-half-3', 'How far apart are the coloured keys?', twoKeys(66, 67), HALF_WHOLE, 0, 1, 'F sharp and G are neighbours: a half step.'),
  ordered('q-half-4', 'How far apart are the coloured keys?', twoKeys(64, 66), HALF_WHOLE, 1, 0, 'F lies between E and F sharp: a whole step.'),
  ordered('q-half-5', 'How far apart are the coloured keys?', twoKeys(69, 71), HALF_WHOLE, 1, 0, 'A black key lies between A and B: a whole step.'),
  ordered('q-half-6', 'How far apart are the coloured keys?', twoKeys(69, 70), HALF_WHOLE, 0, 1, 'A and B flat are neighbours: a half step.'),
  { id: 'q-half-white', ask: 'Which white keys have no black key between them?', figure: { kind: 'keyboard', from: 60, to: 83, named: { 60: 'C', 65: 'F', 72: 'C', 77: 'F' }, alt: 'Two octaves of keys.' }, right: 'E and F, and B and C', wrong: ['C and D, and F and G', 'Only B and C', 'A and B, and E and F'], why: 'Those two pairs are the half steps among the white keys.' },
  { id: 'q-half-major', ask: 'Where are the half steps in a major scale?', right: 'From three to four, and from seven to eight', wrong: ['From one to two, and from five to six', 'Between all its notes', 'Only at the end'], why: 'Whole, whole, half, then whole, whole, whole, half.' },
];

// ── The steps ────────────────────────────────────────────────────────────────

const IN_BEATS = ['Half a beat', 'One beat', 'A beat and a half', 'Three beats'];
/** @type {Question[]} */
const DOTS_AND_RESTS = [
  { id: 'q-rest-eighth', ask: 'What is this sign?', figure: alone('er', 'An eighth rest.'), right: 'An eighth rest', wrong: ['A quarter rest', 'An eighth note', 'A half rest'], why: 'A slanted line with one small hook is an eighth rest: half a beat of silence.' },
  ordered('q-rest-eighth-beats', 'How long is the silence?', alone('er', 'An eighth rest.'), IN_BEATS, 0, 1, 'An eighth rest is half a beat, as long as an eighth note.'),
  ordered('q-dotted-quarter', 'How long does this note last?', alone('q.', 'A quarter note with a dot.'), IN_BEATS, 2, 1, 'One beat, and the dot adds half of it.'),
  ordered('q-dotted-half', 'How long does this note last?', alone('h.', 'A half note with a dot.'), IN_BEATS, 3, 2, 'Two beats, and the dot adds one.'),
  ordered('q-eighth', 'How long does this note last?', alone('e', 'An eighth note.'), IN_BEATS, 0, 1, 'One flag on the stem: an eighth note, half a beat.'),
];

/** In the order of the course. */
export const EARLY = Object.freeze(/** @type {Step[]} */ ([
  // ── Stage 0. The app, the keys and the page ────────────────────────────────
  {
    id: 'app',
    stage: 0,
    title: 'How the course works',
    learnt: 'You know how a lesson goes, what passes it, and which marks on the page are the app’s own.',
    learn: {
      say: [
        'The course takes you from the first key to concert pieces, in short lessons. Each builds on the one before, so take them in order, at your own pace.',
        'A lesson has up to three parts. Learn tells you one new thing. Drill practises it. Piece puts it into music.',
        'Learn is a page like this one. The first time you open it, it is read aloud to you. Touch Read aloud to hear it again.',
        'A drill checks every answer, and says how many must be right. If you fall short, try again, as often as you like.',
        'Most of what you see on a page of music is printed that way everywhere, and the course teaches you to read it. The soft mark behind the next note, the names of the notes and the keyboard are the app’s own. They help you at first.',
        'You play a lesson’s piece a few times. First the names of the notes are on the page. Then they go, then the keyboard goes, and you read from the page alone. Then you play it at a slow, steady tempo, and finally a tune you have never seen. The foot of the page shows what comes next.',
        'When you have passed the drills and played the piece, the lesson gets a tick. Every lesson is open at any time. If you have played before, the page with that title helps you find your place.',
      ],
      keys: 'Play any key on your piano. The app shows what it heard.',
      hears: true,
      pictures: [
        { kind: 'drawing', aspect: [3, 2], drawing: 'app-page-marks', shows: 'A line of music on the app’s page: which marks are music, and which are the app’s own, the names, the next note and the next key.' },
      ],
    },
  },

  // For whoever has played before: beside the course's way. Its bars are pieces of the stage before each place, and hold signs that the lessons teach later.
  {
    id: 'begin',
    stage: 0,
    aside: true,
    title: 'If you have played before',
    learnt: 'You know where in the course to begin.',
    learn: {
      say: [
        'The course begins with the very first key. If you have played before, you can begin further on.',
        'Here are a few bars from six places in the course, the easiest first. Play them slowly, from the page. The app does not listen here. You are the judge.',
        'Under the bars is the stage that follows them. Begin with the last one whose bars went well. If you are between two, take the earlier.',
        'The lessons before it stay open. If a title there is new to you, read that lesson too.',
      ],
      places: [
        { stage: 2, figure: bars('before-hands', 'Four bars of Au clair de la lune: one hand at a time, in quarter notes and half notes.') },
        { stage: 3, figure: bars('before-travel', 'Four bars of Jingle Bells: a tune in the right hand over long notes in the left.') },
        { stage: 4, figure: bars('before-tunes', 'Four bars of a lullaby by Brahms: a tune in the right hand over broken chords in the left.') },
        { stage: 5, figure: bars('before-smooth', 'Four bars of a menuet: eighth notes in the right hand, and a tune of its own in the left.') },
        { stage: 6, figure: bars('before-colours', 'Three bars of a sonatina by Clementi: a quick tune that ends in a run, over a light left hand.') },
        { stage: 8, figure: bars('before-voices', 'Three bars of a sonata by Beethoven: chords in both hands, and a run of triplets.') },
      ],
    },
  },

  {
    id: '0.1',
    stage: 0,
    title: 'Take a seat',
    learnt: 'You sit at the middle of the keyboard, at a height where your forearms are level with the keys, feet on the floor and shoulders down.',
    learn: {
      say: [
        'Before the first note, we sit. How you sit decides how your arms can move, and the arms play the piano as much as the fingers do.',
        'Sit in front of the middle of the keyboard, on the front half of the bench.',
        'Set the height so that your forearms are level with the keys. If your elbows hang below the keys, sit higher. If you have to reach down, sit lower.',
        'Put both feet flat on the floor. Let your shoulders drop. The weight of your arms should rest in your hands, and your hands on the keys.',
        'Sit far enough back that your elbows are a little in front of your body. Your arms should be free to move along the keyboard, left and right.',
      ],
      keys: 'Sit down at the piano. Rest your hands on your knees. Now lift them, one at a time, and lay them on the keys. Feel the weight of your arms come down into the keys.',
      pictures: [
        { kind: 'drawing', aspect: [3, 2], drawing: 'sitting', shows: 'Sitting at the piano, seen from the side: the forearm level with the keys, the feet on the floor.' },
        { kind: 'drawing', aspect: [3, 2], drawing: 'bench-height', shows: 'The bench at the height that levels the forearm, with a line from elbow to keys.' },
      ],
    },
  },
  {
    id: '0.2',
    stage: 0,
    title: 'A round, easy hand',
    learnt: 'The hand is rounded as if it held a ball, the fingers play on their tips, the thumb on its side, and the wrist stays level and loose.',
    learn: {
      say: [
        'Now the hand. Let your arm hang down at your side for a moment, completely loose. Look at your hand. It is already round. That is the shape we want on the keys.',
        'Keep that shape and lay your hand on the keys. Your hand is rounded, as if it held a small ball. The fingers stand on their tips. The thumb lies on its side.',
        'Your knuckles are the highest part of the hand. Your wrist is level with them, and loose. It does not sink below the keys, and it does not rise up high.',
        'A rounded hand can move each finger freely. A flat hand cannot.',
      ],
      keys: 'Lay your right hand on any five white keys next to each other, one finger on each. Make the round shape. Press the keys down gently, all together, and let them up. Then the left hand.',
      pictures: [
        { kind: 'drawing', aspect: [3, 2], drawing: 'round-hand', shows: 'The hand rounded as if it held a ball: the knuckles highest, the fingertips on the keys, the thumb on its side.' },
        { kind: 'drawing', aspect: [3, 2], drawing: 'hands-on-keys', shows: 'Both hands resting on the keys in their round shape.' },
      ],
    },
  },
  {
    id: '0.3',
    stage: 0,
    title: 'Twos and threes',
    learnt: 'The black keys come in twos and threes. C is just to the left of every two, F just to the left of every three, and the white keys are named C, D, E, F, G, A and B, over and over.',
    learn: {
      say: [
        'Look at the black keys. They come in twos and threes, all along the keyboard. That pattern is the whole map.',
        'C is the white key just to the left of every two. F is just to the left of every three. From C, the white keys are named C, D, E, F, G, A and B. Then the names begin again. If you learnt that last key as H, it is B here, and your B is B flat, the black key to its left.',
        'Left is low and right is high. The next C to the right sounds the same, only higher. From one C to the next is an octave.',
        'Middle C is the C nearest the middle. The first tunes begin there.',
      ],
      keys: 'Find the two black keys nearest the middle. Put your right thumb on the white key to their left, and play it. That is middle C. Then play every C, and every F.',
      figure: { kind: 'keyboard', from: 48, to: 83, groups: true, named: { 48: 'C', 53: 'F', 60: 'C', 65: 'F', 72: 'C', 77: 'F' }, touch: true, alt: 'The pattern of the black keys. Touch any key to hear it.' },
      hear: [
        { label: 'Every C', keys: [[36], [48], [60], [72], [84]] },
        { label: 'The seven names, C to C', keys: [[60], [62], [64], [65], [67], [69], [71], [72]], gap: 450 },
      ],
      pictures: [{ kind: 'drawing', aspect: [3, 2], drawing: 'thumb-on-c', shows: 'The right thumb on middle C, on its side, the hand rounded behind it.' }],
    },
    drill: {
      kind: 'keys',
      title: 'Find the key',
      letters: 'CCFFDEGAB',
      say: ['A letter appears. Find a key with that name and play it. Any octave will do.', 'Look for the twos and threes first. Find C and F from them. For the others, go up from C or F, one white key for each letter.'],
    },
  },
  {
    id: '0.4',
    stage: 0,
    title: 'Fingers have numbers',
    learnt: 'The thumbs are one and the little fingers five, in both hands, and the two hands mirror each other.',
    learn: {
      say: [
        'A page of music often tells you which finger to use, with a small number. So each finger has a number. Often it is written only where the hand begins or moves.',
        'The thumb is one. Then come two, three and four, and the little finger is five. It is the same in both hands.',
        'So the two hands mirror each other. Going up the keys, the right hand counts from one to five, and the left hand from five to one.',
        'Lay five fingers on five white keys next to each other. Each finger has its own key, and the hand can stay still. We call that a position. In the drawing, both hands are in the position on C.',
      ],
      keys: 'Put your right thumb on middle C, and the other fingers on the next four white keys. Play up and back, and say the numbers aloud. Then the left hand, its little finger on the C below middle C.',
      figure: { kind: 'keyboard', from: 48, to: 71, fingers: { 48: 5, 50: 4, 52: 3, 53: 2, 55: 1, 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 }, named: { 48: 'C', 60: 'C' }, touch: true, alt: 'Both hands in the position on C, the fingers numbered.' },
      pictures: [{ kind: 'drawing', aspect: [3, 2], drawing: 'two-hands-numbers', shows: 'Two hands seen from above, palms down, each finger with its number from one to five.' }],
    },
    drill: {
      kind: 'fingers',
      title: 'Which finger',
      say: ['Put both hands in the position on C. A row of finger numbers appears, with the hand that plays it. Play the keys under those fingers, one after another.'],
      lines: ['R 1 2 3 4 5', 'L 5 4 3 2 1', 'R 3 1 2 5', 'L 1 3 2 5', 'R 5 3 4 2 1', 'L 2 4 3 5 1'],
    },
  },
  {
    id: '0.15',
    stage: 0,
    title: 'A tune by finger numbers',
    learnt: 'You played a whole tune with each hand, by finger numbers.',
    learn: {
      say: [
        'You know your fingers by their numbers, and each has a key. That is enough for a tune.',
        'This one is by Beethoven. In his last symphony it is played, and then sung, to words about joy. You have almost certainly heard it.',
        'It is written here in numbers. Read each line from left to right. The same number twice is the same key twice. Where the tune takes a breath, hold the key a little longer.',
        'Take your time. The app waits for every key, and a wrong one does no harm.',
        'You will soon meet this tune again, written in notes.',
      ],
      keys: 'Lay your right hand in the position on C. The tune begins with finger three. Then do the same with the left hand. It begins with finger three too, but then goes the other way, because the hands mirror each other.',
      figure: { kind: 'keyboard', from: 48, to: 71, fingers: { 48: 5, 50: 4, 52: 3, 53: 2, 55: 1, 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 }, named: { 48: 'C', 60: 'C' }, lit: [52, 64], touch: true, alt: 'Both hands in the position on C, the fingers numbered. The two keys under the third fingers are coloured.' },
      hear: [{ label: 'The tune', keys: [[64], [64], [65], [67], [67], [65], [64], [62], [60], [60], [62], [64], [64], [62], [62], [64], [64], [65], [67], [67], [65], [64], [62], [60], [60], [62], [64], [62], [60], [60]], lengths: [480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 1100, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 480, 1100] }],
    },
    drill: [
      {
        kind: 'fingers',
        title: 'With the right hand',
        tune: true,
        say: ['Right hand in the position on C. Play the key under each finger, line after line, to the end.'],
        lines: ['R 3 3 4 5 5 4 3 2', 'R 1 1 2 3 3 2 2', 'R 3 3 4 5 5 4 3 2', 'R 1 1 2 3 2 1 1'],
      },
      {
        kind: 'fingers',
        title: 'With the left hand',
        tune: true,
        say: ['The same tune, lower down. Left hand in the position on C, and different numbers for the same ups and downs.'],
        lines: ['L 3 3 2 1 1 2 3 4', 'L 5 5 4 3 3 4 4', 'L 3 3 2 1 1 2 3 4', 'L 5 5 4 3 4 5 5'],
      },
    ],
  },
  {
    id: '0.7',
    stage: 0,
    title: 'One beautiful sound',
    learnt: 'A key is played with the weight of the arm, not pushed by the finger alone, and loud and soft come from how fast the key goes down.',
    learn: {
      say: [
        'Now one sound, made well. Let the weight of your arm fall into one finger, and the key goes down. Then hold it. Listen to the sound as it fades.',
        'Do not push the key with the finger alone. The finger is firm, like a table leg, and the arm gives the weight.',
        'Loud and soft are not made by pressing harder. They are made by how fast the key goes down. A key that goes down quickly sounds loud. A key that goes down slowly sounds soft.',
        'To join two sounds, play the second key as you let go of the first. There is no gap between them, and they do not sound together for long. We call that legato, which is Italian for joined.',
        'Nothing in playing should hurt. If a hand or an arm aches, stop, let it hang loose, and rest.',
      ],
      keys: 'Play middle C with your third finger, using the weight of your arm. Hold it until the sound is almost gone. Then play it again, softly. Then join two sounds, C and D, with no gap between them.',
      hear: [
        { label: 'Soft, then loud', keys: [[60], [60]], gap: 1400, velocity: [36, 100] },
        { label: 'Two notes joined', keys: [[60], [62]], gap: 700 },
      ],
      pictures: [{ kind: 'drawing', aspect: [3, 2], drawing: 'arm-weight', shows: 'The arm falling into one finger on a key, the wrist loose.' }],
    },
  },
  {
    id: '0.5',
    stage: 0,
    title: 'Walk with the beat',
    learnt: 'You count four beats evenly, and play a quarter note on each.',
    teaches: ['quarter note'],
    learn: {
      say: [
        'Music moves to a steady beat, like a slow walk. We count the beats aloud: one, two, three, four, and then one again.',
        'On the page, each sound is a note. This one has a round head, filled in, and a stem, which is the thin line beside it. We call it a quarter note. It lasts one beat.',
        'The stem may go up or down. That makes no difference to the sound.',
        'Notes are read like words, from left to right, and then line after line. Four quarter notes, four beats.',
        'The beat does not wait. If a finger slips, let it go, and be ready for the next beat.',
      ],
      keys: 'Put a finger on middle C. Count aloud, slowly and evenly, and play on every count: one, two, three, four. Hold each note until it is time for the next.',
      figure: { kind: 'lengths', music: 'q q q q', alt: 'Four quarter notes, one on each count, each as long as one beat.' },
      hear: [{ label: 'Four quarter notes', keys: [[60], [60], [60], [60]], gap: 830 }],
    },
    drill: {
      kind: 'hold',
      title: 'On the beat',
      bars: ['q q q q'],
      tempo: 72,
      say: ['First you hear four clicks. Then play a quarter note on every count, and hold each one until the next. The key does not matter. Only the timing matters.'],
    },
  },
  {
    id: '0.9',
    stage: 0,
    title: 'Long notes, short notes',
    learnt: 'You can tell a quarter, a half and a whole note by their shape, and hold each for its beats.',
    teaches: ['half note', 'whole note'],
    learn: {
      say: [
        'Notes can be long or short. The shape of a note shows how long it lasts.',
        'You know the quarter note: a filled head with a stem, one beat.',
        'A half note has a hollow head with a stem. It lasts two beats. A whole note has a hollow head and no stem. It lasts four beats.',
        'The names come from dividing. Cut a whole in two, and you have two halves. Cut it in four, and you have four quarters. In the drawing, all three rows take the same time.',
        'The strip under a note shows how long it sounds. You press the key once, at the start of the strip, and hold it to the end.',
      ],
      keys: 'One finger on middle C. Count to four again and again, and do not stop the count. Play one whole note, then two half notes, then four quarter notes.',
      figure: { kind: 'lengths', music: 'w / h h / q q q q', alt: 'One whole note, two half notes and four quarter notes: each row lasts four beats.' },
      hear: [
        { label: 'A whole note', keys: [[60]], gap: 3300 },
        { label: 'Two half notes', keys: [[60], [60]], gap: 1660 },
        { label: 'Four quarter notes', keys: [[60], [60], [60], [60]], gap: 830 },
      ],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Which note is it',
        say: ['Look at two things: is the head filled or hollow, and is there a stem?'],
        questions: LENGTHS,
      },
      {
        kind: 'hold',
        title: 'How long',
        bars: ['h h', 'w', 'q q h', 'h q q', 'q q q q', 'q h q'],
        tempo: 72,
        say: ['First you hear four clicks. Then play the notes, and hold each one for its length. Let go when its beats are over, not before.'],
      },
    ],
  },
  {
    id: '0.11',
    stage: 0,
    title: 'Count to four, and again',
    learnt: 'You know the bar line, the end of a piece and both numbers of the time signature, and you can tell when a bar is full.',
    teaches: ['time 4/4'],
    learn: {
      say: [
        'Beats come in groups. We call a group a bar. On the page, a thin line ends each bar. We call it a bar line.',
        'At the start are two numbers, one over the other: the time signature. The upper number says how many beats a bar has. The lower number says which note lasts one beat. Four stands for the quarter note.',
        'So four over four means four quarter notes in every bar, or any notes that last as long.',
        'The first beat of a bar is a little stronger than the others. The beat itself carries on across the bar line. A thin line and a thick one together end the piece.',
        'Under the notes in the drawing are the counts. A count in brackets is held, not played.',
        'A small number at the start of a line of music only counts the bars. It is not a finger number.',
      ],
      keys: 'Count one, two, three, four, over and over. Play middle C on every beat, and make beat one a little stronger. Then play only on one, and count the others.',
      figure: { kind: 'rhythm', time: [4, 4], music: 'q q q q | h h', point: { time: 'time signature', bar: 'bar line', end: 'the end' }, alt: 'Two bars of four beats: four quarter notes, and two half notes. The time signature, the bar line and the end are named.' },
    },
    drill: [
      {
        kind: 'choose',
        title: 'Fill the bar',
        say: ['Every bar must be full. Add up the beats that are there, and find what is missing.'],
        questions: FILL,
        again: LENGTHS.map((question) => question.id),
      },
      {
        kind: 'rhythm',
        title: 'Four in a bar',
        time: [4, 4],
        bank: ['q q q q', 'h h', 'w', 'h q q', 'q q h', 'q h q'],
        fresh: ['h h', 'h q q', 'q q h', 'q h q'],
        tempo: 72,
        say: ['Four bars, new each time. Count aloud: one, two, three, four. Play each note on its count. Three lines played well pass the drill.'],
      },
    ],
  },
  {
    id: '0.12',
    stage: 0,
    title: 'The ladder of five lines',
    learnt: 'You know a line from a space, and that the next place up on the staff is the next white key to the right.',
    learn: {
      say: [
        'You can read how long a note is. Now, which key? Music is written on five lines. We call them the staff.',
        'A note sits on a line, when the line goes through its head. Or it sits in a space, between two lines.',
        'The higher a note sits, the higher it sounds, and the further to the right its key lies.',
        'Look at the drawing. From a line to the next space is one white key. From that space to the next line is one more. The staff is a ladder: line, space, line, space, and every place is a key.',
        'The five lines alone do not say which keys they are. That takes one more sign, in the next lesson.',
      ],
      keys: 'Find the E just above middle C. From there play nine white keys going up, one after another, and follow the notes in the drawing with your eyes. Then come back down.',
      figure: { kind: 'ladder', staves: 'treble', clef: false, music: 'q E4 F4 G4 A4 B4 C5 D5 E5 F5', from: 64, to: 77, alt: 'Nine notes on five lines, each right over its own white key: line, space, line, space.' },
    },
    drill: {
      kind: 'choose',
      title: 'Lines and spaces',
      say: ['First, is the note on a line or in a space? Then, two notes: is the second one higher or lower?'],
      questions: PLACES,
    },
  },
  {
    id: '0.13',
    stage: 0,
    title: 'The curl around G',
    landmarks: ['C4', 'G4'],
    learnt: 'You read the five notes from middle C up to G on the upper staff, and played your first page of music.',
    teaches: ['treble clef'],
    learn: {
      say: [
        'Every staff, on every line of music, begins with a clef. It gives the lines their names. Without it, nobody can say which key a note is.',
        'This is the treble clef. The right hand mostly reads from it. It curls around the second line from the bottom, and makes that line G.',
        'From G, go down one place at a time: F, E, D. One more, and you are at middle C, under the staff on a short line of its own.',
        'G and middle C are your landmarks. Learn these two by sight, and find the others from the nearer one.',
        'After the drill comes your first page of music. It is the tune you played by numbers.',
      ],
      keys: 'Put your right thumb on middle C. Play up to G, one key at a time, and say the names. Then play C, then G, and look for each of them in the drawing.',
      figure: { kind: 'ladder', staves: 'treble', music: 'q C4 D4 E4 F4 G4', from: 60, to: 71, named: { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G' }, lit: [60, 67], alt: 'C, D, E, F and G on the staff with the treble clef, each over its key. Middle C and G are coloured.' },
      hear: [{ label: 'From C up to G', keys: [[60], [62], [64], [65], [67]], gap: 600 }],
    },
    drill: {
      kind: 'notes',
      title: 'C to G',
      staves: 'treble',
      notes: 'C4 D4 E4 F4 G4',
      say: ['Find each note from the nearer landmark: middle C on its short line, or G, where the clef curls.'],
    },
    play: { piece: 'app:ode-to-joy-beginning', hands: 'both', reading: ['app:up-and-down'] },
    listenFor: [EVEN, ROUND],
  },
  {
    id: '0.10',
    stage: 0,
    title: 'Silence counts too',
    learnt: 'You know the signs for silence, and you keep counting while your hand is up.',
    teaches: ['quarter rest', 'half rest', 'whole rest'],
    learn: {
      say: [
        'Silence has a length too. The sign for a silence is a rest. Every length of note has a rest to match.',
        'A quarter rest is one beat of silence. It is a crooked line, standing upright.',
        'A half rest is two beats, and a whole rest is four. Both are small blocks touching a line of the staff. The half rest sits on its line. The whole rest hangs under one. The longer silence is the heavier one, so it hangs.',
        'A rest fills its place in the bar, just as a note does. Let the key come up, but keep counting: the beat never stops.',
      ],
      keys: 'Count to four again and again. Play on one and three, and lift your hand on two and four. Then play on one, hold it for two beats, and be silent for two.',
      figure: { kind: 'lengths', music: 'q qr q qr / h hr / wr', alt: 'Quarter notes and quarter rests in turns; a half note and a half rest; a whole rest. No strip where it is silent.' },
      pictures: [{ kind: 'drawing', aspect: [3, 2], drawing: 'hand-over-rest', shows: 'The hand lifted over the keys during a rest, loose and still round.' }],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Which rest is it',
        say: ['A block on a line is a half rest, and a block under a line is a whole rest. Some of the notes come back as well.'],
        questions: [...RESTS, ...FILL_WITH_RESTS],
        again: [...LENGTHS, ...FILL].map((question) => question.id),
      },
      {
        kind: 'hold',
        title: 'Notes and silences',
        bars: ['q qr q qr', 'h hr', 'q q qr q', 'qr q q q', 'q qr h', 'hr h', 'q q hr'],
        tempo: 72,
        say: ['First you hear four clicks. Play and hold the notes, and let nothing sound during a rest.'],
      },
    ],
  },
  {
    id: '0.14',
    stage: 0,
    title: 'Two dots around F',
    landmarks: ['F3', 'C4/b'],
    learnt: 'You read the notes from C up to middle C on the lower staff, from the F between the two dots.',
    teaches: ['bass clef'],
    learn: {
      say: [
        'The left hand mostly plays the lower keys. Its notes have a staff of their own, with another clef.',
        'This is the bass clef. Its two dots sit on either side of the second line from the top, and make that line F, the F below middle C.',
        'The five lines look the same as before, but the clef gives them other names. So always look at the clef first.',
        'From F, go up: G, A, B, and then middle C, on a short line above the staff. Go down: E, D, C. F and middle C are your landmarks here.',
      ],
      keys: 'Put your left little finger on the C below middle C, and lay the others beside it. Play up to G, and say the names. Your index finger is on F, the line between the dots.',
      figure: { kind: 'ladder', staves: 'bass', music: 'q C3 D3 E3 F3 G3 A3 B3 C4', from: 48, to: 60, named: { 48: 'C', 50: 'D', 52: 'E', 53: 'F', 55: 'G', 57: 'A', 59: 'B', 60: 'C' }, lit: [53, 60], alt: 'The notes from C up to middle C on the staff with the bass clef, each over its key. F and middle C are coloured.' },
      hear: [{ label: 'From F up to middle C', keys: [[53], [55], [57], [59], [60]], gap: 600 }],
    },
    drill: {
      kind: 'notes',
      title: 'C to middle C',
      staves: 'bass',
      notes: 'C3 D3 E3 F3 G3 A3 B3 C4/b',
      say: ['Find each note from the nearer landmark: the F between the two dots, or middle C on its short line above the staff.'],
    },
    play: { piece: 'app:around-f', hands: 'both' },
    listenFor: [EVEN, ROUND],
  },
  {
    id: '0.6',
    stage: 0,
    title: 'One page, two hands',
    learnt: 'You know which staff is for which hand, read the two staves as one, and wait where a hand has a rest.',
    learn: {
      say: [
        'Piano music is written on two staves, one above the other. A curved bracket, the brace, joins them. One player reads both at once.',
        'The upper staff is for the right hand. The lower staff is for the left hand. That is how the page shows which hand plays.',
        'When a hand has nothing to play, a whole rest hangs in the middle of the bar on its staff. That hand waits for the whole bar, and the other plays.',
        'In this piece the hands take turns, like a question and its answer. Keep the beat when the hands change.',
      ],
      keys: 'Put both hands in the position on C. Play C and D with the right hand, two beats each, and then C and D with the left. The drawing shows just that.',
      figure: staff('grand', 'h C4 D4 | R // R | h C3 D3', 'Two staves joined by a brace: a bar for the right hand on the upper staff, then a bar for the left hand on the lower one, and a whole rest where a hand waits.', { time: [4, 4], point: { brace: 'brace', upper: 'right hand', lower: 'left hand' }, final: true }),
      pictures: [{ kind: 'drawing', aspect: [3, 2], drawing: 'hands-on-staves', shows: 'The two staves over the keyboard, and the hand that plays each of them.' }],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Which hand plays',
        say: ['Look at which staff has the notes, and which has a rest.'],
        questions: WHICH_HAND,
        again: ['q-rest-half', 'q-rest-whole', 'q-time-upper'],
      },
      {
        kind: 'notes',
        title: 'Landmarks',
        notes: 'C4 G4 F3 C4/b D4 E4 F4 B3 A3 G3 E3 D3 C3',
        say: ['Three landmarks: middle C, the G where the treble clef curls, and the F between the dots of the bass clef. Find every other note from the nearest of them.'],
      },
    ],
    play: { piece: 'app:question-and-answer', hands: 'both', reading: ['app:five-fingers'] },
    listenFor: ['No gap in the beat where the hands change.', EVEN],
  },

  // ── Stage 1. First tunes, one hand at a time ───────────────────────────────
  {
    id: '1.1',
    stage: 1,
    title: 'A tune for each hand',
    learnt: 'You played a tune on three keys, with each hand, from the page and at a steady tempo.',
    learn: {
      say: [
        'This tune uses three keys, C, D and E, under fingers one, two and three of the right hand.',
        'On the upper staff, C is on its short line, D hangs under the staff, and E is on the bottom line.',
        'The left hand plays the same tune lower down, with fingers five, four and three. On the lower staff, C is in the second space from the bottom, D on the middle line, and E in the space above.',
        'Look for bars that repeat. The first two come back straight away, and again at the end. What you have read once, you need not work out twice.',
        'When you know the tune, you play it at a tempo: the number at the top left, the beats in a minute. Touch Begin, and the app counts one bar. Then play to the end. Nothing waits, and nothing is marked. Touch Review, and the app shows the wrong notes and says whether you kept the tempo.',
      ],
      keys: 'Put your right thumb on middle C. Play E, D, C, slowly. Then the same with the left hand, its little finger on the C below.',
      figure: staff('grand', 'h E4 D4 | w C4 | R | R // R | R | h E3 D3 | w C3', 'The beginning of the tune, first in the right hand, then in the left: E, D, C.', { time: [4, 4] }),
      hear: [{ label: 'E, D, C', keys: [[64], [62], [60]], lengths: [1300, 1300, 1300] }],
    },
    drill: {
      kind: 'notes',
      title: 'The notes of the tune',
      notes: 'C4 D4 E4 C3 D3 E3 G4 F3 F4 G3',
      say: ['The six notes of the tune, and a few you know. Which staff, which landmark, and how far from it?'],
    },
    play: { piece: 'app:hot-cross-buns', hands: 'both', reading: ['app:three-keys-again'] },
    listenFor: [LONG, EVEN, ROUND],
  },
  {
    id: '1.2',
    stage: 1,
    title: 'Step, skip or stay',
    learnt: 'You read from one note to the next: a step, a skip or the same key again.',
    learn: {
      say: [
        'You do not need to name every note. Look at how far each is from the one before.',
        'From a line to the next space, or from a space to the next line, is the next white key. We call that a step.',
        'From a line to the next line, or from a space to the next space, skips one key. We call that a skip. The finger between is left out too.',
        'A note that stays in its place is the same key again.',
        'So find the first note from a landmark, and read on: a step up, a skip down, the same again. That is how a page is read quickly.',
      ],
      keys: 'Right hand in the position on C. Play C, then D: a step. Play C, then E: a skip. Play E, then G: a skip. Say step or skip aloud as you go.',
      figure: staff('treble', 'q C4 D4 F4 F4 | E4 C4', 'C to D, a step. D to F, a skip. F again, the same. F to E, a step. E to C, a skip.', { under: ['', 'a step', 'a skip', 'the same', 'a step', 'a skip'], oneLine: true }),
      hear: [
        { label: 'A step, E to F', keys: [[64], [65]] },
        { label: 'A skip, E to G', keys: [[64], [67]] },
      ],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Step, skip or the same',
        say: ['Two notes. Do not name them. Look only at how far the second is from the first.'],
        questions: STEP_SKIP,
      },
      {
        kind: 'lines',
        title: 'Lines to read',
        say: ['Find the first note from a landmark. Then look only at how far away the next one is.'],
        lines: ['q C4 D4 E4 D4', 'q E4 F4 G4 G4', 'q C4 E4 D4 C4', 'q G4 E4 F4 D4', 'q D4 F4 E4 G4', 'q C4 E4 G4 E4'],
      },
    ],
    play: { piece: 'app:mary-had-a-little-lamb', hands: 'R', reading: ['app:steps-and-skips-right', 'app:steps-and-skips-left'] },
    listenFor: ['Each note joined to the next: no gap, and no two sounding at once.', LONG, ROUND],
  },
  {
    id: '1.4',
    stage: 1,
    title: 'The hands take turns',
    learnt: 'You read a bar that the two hands share, each staff with its own notes and rests.',
    learn: {
      say: [
        'Until now, each hand has had whole bars to itself. Now the hands share a bar, one after the other.',
        'Each staff fills the bar by itself. Where a hand is silent, its own staff has a rest. Here the right hand plays on one and two, and rests on three and four. The left hand rests first, and then plays.',
        'What is further to the right comes later, on either staff. So let your eyes read both staves together, from left to right.',
      ],
      keys: 'Both hands in the position on C. Count four, and play the bar in the drawing: C and D with the right hand, then C and D with the left. The count goes straight on.',
      figure: staff('grand', 'q C4 D4 hr // hr q C3 D3', 'One bar: two quarter notes and a half rest on the upper staff, a half rest and two quarter notes on the lower one. The counts are below.', { time: [4, 4], under: ['one', 'two', 'three', 'four'], point: { upper: 'right hand', lower: 'left hand' } }),
    },
    drill: {
      kind: 'lines',
      title: 'From hand to hand',
      staves: 'grand',
      say: ['Read both staves together. The note furthest to the left comes first, whichever staff it is on.'],
      lines: ['q C4 D4 hr // hr q E3 F3', 'hr q G4 E4 // q C3 E3 hr', 'q E4 F4 hr // hr q G3 F3', 'q G4 qr E4 qr // qr C3 qr E3', 'hr q D4 C4 // h G3 hr', 'h C4 hr // hr q G3 E3'],
    },
    play: { piece: 'app:half-a-bar-each', hands: 'both', reading: ['app:the-left-hand-begins'] },
    listenFor: ['One even line, as if one hand played it.', EVEN],
  },
  {
    id: '1.3',
    stage: 1,
    title: 'One key, two addresses',
    learnt: 'You know middle C on either staff, and a tune passed from your right hand to your left without a gap.',
    learn: {
      say: [
        'Middle C lies between the two staves, so it can be written on either. On the upper staff it is on a short line below. On the lower staff it is on a short line above. It is the same key.',
        'The staff it sits on shows which hand plays it.',
        'In this tune both thumbs share middle C. The right hand plays the notes above it. The left hand plays the notes below it: B, A and G, with fingers two, three and four.',
        'On the lower staff, B sits just above the top line, A on the top line, and G in the space below it.',
        'When the tune passes from one hand to the other, nobody should hear the change. In one place the hands change in the middle of a bar.',
      ],
      keys: 'Put both thumbs on middle C, the left thumb just beside the right. Play C with the right thumb, then B, A and G with the left hand. Then go back up.',
      figure: { kind: 'ladder', staves: 'grand', music: 'q F3 G3 A3 B3 C4/b C4/t D4 E4 F4 G4', from: 53, to: 67, named: { 53: 'F', 55: 'G', 57: 'A', 59: 'B', 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G' }, lit: [60], alt: 'The two staves over the keys, from F to G. Middle C is on both staves, over one key.' },
      hear: [{ label: 'Up from C, then down', keys: [[60], [62], [64], [60], [59], [57], [55]], gap: 500 }],
    },
    drill: [
      {
        kind: 'notes',
        title: 'Around middle C',
        notes: 'C4 D4 E4 F4 G4 C4/b B3 A3 G3 F3',
        say: ['Notes on both staves, close to middle C. On the upper staff, go up from it. On the lower staff, go down from it.'],
      },
      {
        kind: 'lines',
        title: 'Over the middle',
        staves: 'grand',
        say: ['Lines that go from one staff to the other. The staff shows which hand plays.'],
        lines: ['q C4 B3 A3 G3', 'q E4 D4 C4 B3', 'q G3 A3 B3 C4/b', 'q D4 C4 B3 C4/b', 'q A3 B3 C4 D4', 'q C4 E4 B3 G3'],
      },
    ],
    play: { piece: 'app:au-clair-de-la-lune', hands: 'both', reading: ['app:meeting-at-middle-c'] },
    listenFor: ['No gap where the tune passes from hand to hand.', LONG, ROUND],
  },
  {
    id: '1.5',
    stage: 1,
    title: 'A tune you have never met',
    learnt: 'You looked before you played, and read tunes that nobody had played before you.',
    learn: {
      say: [
        'A tune you know plays itself, and the eyes go idle. A tune you have never met must be read. That is a skill of its own, and a little of it every day makes it grow.',
        'Before you play, look. Which clef? How many beats in a bar? Which key does each hand begin on? Where are the skips?',
        'Then play slowly, and look ahead. While one note sounds, your eyes are already on the next.',
        'If a key is wrong, do not go back to the beginning. Find the right one, and go on.',
      ],
      keys: 'Lay both hands in the position on C before the first card. Read the card with your eyes from start to finish. Then play it, slowly, and do not look at your hands.',
      figure: staff('treble', 'q C4 D4 E4 G4 | h F4 D4', 'Two bars with the questions to ask before playing them.', { time: [4, 4], point: { clef: 'which clef?', time: 'how many beats?', 1: 'which key first?', 4: 'a skip' }, oneLine: true }),
    },
    drill: {
      kind: 'cards',
      title: 'Cards at sight',
      time: [4, 4],
      say: ['Each card is new, so it can only be read. Nothing shows you where you are. Four cards make a round, and one wrong key in a card is forgiven.'],
      card: { hands: 'turns', right: 'C4 D4 E4 F4 G4', left: 'C3 D3 E3 F3 G3', bars: ['q q q q', 'q q h', 'h h', 'h q q', 'w'], home: 'C' },
    },
  },

  // ── Stage 2. Two hands at once ─────────────────────────────────────────────
  {
    id: '2.9',
    stage: 2,
    title: 'Both hands, now',
    learnt: 'You know that notes one above the other are played together, and you played them with both hands.',
    learn: {
      say: [
        'Now both hands play at the same moment. How does the page show it? The notes are one above the other.',
        'In the drawing, a dashed line goes through each pair. The two notes are struck exactly together. A note with nothing above it or below it is played alone.',
        'So you read the page in two ways at once: from left to right, for what comes next, and up and down, for what comes together.',
        'Go slowly. The app waits until both keys are down.',
      ],
      keys: 'Both hands in the position on C. Play E with the right hand and C with the left, exactly together. Then D and G together. Listen for one sound, not two.',
      figure: staff('grand', 'h E4 D4 | h C4 hr // h C3 G3 | hr h C3', 'Two bars on two staves. Dashed lines join the notes that are struck together.', { time: [4, 4], together: true }),
      hear: [{ label: 'Together', keys: [[52, 64], [55, 62]], gap: 1200 }],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Together or after',
        say: ['Two staves, and notes on both. Is one right above the other, or further to the right?'],
        questions: TOGETHER,
        again: ['q-hand-1', 'q-hand-3', 'q-whole-bar-rest', 'q-step-6'],
      },
      {
        kind: 'lines',
        title: 'One above the other',
        staves: 'grand',
        say: ['The left hand has only C and G, with the little finger and the thumb.', 'The app does not judge here whether the hands land together. Your own ear does.'],
        lines: ['h E4 D4 // h C3 G3', 'h C4 hr // h C3 G3', 'h G4 F4 // hr h G3', 'q E4 F4 h G4 // h C3 C3', 'q D4 E4 h D4 // h G3 G3', 'hr h C4 // h G3 C3'],
      },
    ],
    play: { piece: 'app:together-or-after', hands: 'both', touch: { kind: 'together' } },
    listenFor: ['One sound, not two, where both hands play together.', ROUND],
  },
  {
    id: '2.1',
    stage: 2,
    title: 'Hold below, sing above',
    learnt: 'You know that a long note is held while the other hand plays on, and you played lines like that.',
    learn: {
      say: [
        'The right hand plays the tune. Under it, the left hand plays one long note in each bar, and holds it. In two of the bars it changes halfway.',
        'Each staff keeps its own count. The whole note below lasts as long as the four quarter notes above. Both fill the same bar.',
        'The hard part is to do nothing. When the right hand moves, the left hand wants to move with it. Let it stay down until its count is over.',
        'The left hand plays only C and G in this tune, with the little finger and the thumb.',
      ],
      keys: 'Play middle C and the C below it with both hands together. Hold the left hand down, and play three more notes with the right. Then let both go.',
      figure: staff('grand', 'q C4 C4 C4 E4 | D4 D4 D4 F4 // w C3 | w G3', 'Two bars: four quarter notes in the right hand over one whole note in the left.', { time: [4, 4], together: true, oneLine: true }),
      hear: [{ label: 'The first bar', keys: [[60, 48], [60], [60], [64]], gap: 560 }],
    },
    drill: {
      kind: 'lines',
      title: 'Hold and play on',
      staves: 'grand',
      say: ['The left hand strikes once, and holds. The right hand goes on.', 'The app does not judge here how long you hold. Your own ear does.'],
      lines: ['q C4 D4 E4 C4 // w C3', 'q G4 F4 E4 D4 // w G3', 'q E4 G4 F4 D4 // h C3 G3', 'q D4 E4 F4 D4 // w G3', 'h C4 F4 // h C3 G3', 'q F4 E4 h D4 // w G3'],
    },
    play: { piece: 'app:ukko-nooa', hands: 'both', reading: ['app:long-under-short'], touch: { kind: 'held' } },
    listenFor: ['The held note still sounding at the end of the bar.', 'Both hands exactly together where they begin.', ROUND],
  },
  {
    id: '2.3',
    stage: 2,
    title: 'Round and round in three',
    learnt: 'You count three in a bar, hold a dotted half note for three beats, and keep counting through a rest.',
    teaches: ['time 3/4', 'dotted half'],
    learn: {
      say: [
        'Not all music walks in fours. A waltz turns in threes: one, two, three, one, two, three. The first beat is the strongest.',
        'The time signature says so: three over four, three quarter notes in every bar.',
        'Which single note fills a bar of three? A half note has two beats. A dot after a note adds half of its length, and two and one are three. We call it a dotted half note.',
        'A whole rest in the middle of a bar means that the whole bar is silent. In this time, that is three beats.',
        'In this tune the cuckoo calls twice, and then is silent for a beat. Lift your hand there, and keep counting.',
      ],
      keys: 'Count aloud in three, and lean on one. Play G and E on one and two, and lift your hand on three. Do it four times, without stopping the count.',
      figure: { kind: 'rhythm', time: [3, 4], music: 'q q q | h. | h q', point: { time: 'three beats', 4: 'a dot: three beats' }, alt: 'Three bars of three beats: three quarter notes, a dotted half note, a half note and a quarter note.' },
      hear: [{ label: 'The cuckoo', keys: [[67], [64]], gap: 540 }],
    },
    drill: {
      kind: 'rhythm',
      title: 'Counting in three',
      time: [3, 4],
      bank: ['q q q', 'h q', 'h.', 'q q qr', 'q h', 'q qr q', 'qr q q'],
      fresh: ['h.', 'q q qr', 'h q', 'q h', 'qr q q'],
      tempo: 84,
      say: ['Four bars of three, new each time. Count aloud: one, two, three. A dotted half note is played once, and lasts the whole bar.'],
    },
    play: { piece: 'app:kuckuck', hands: 'both', reading: ['app:in-three'] },
    listenFor: ['The rests silent: the hand lifted, the count going on.', 'The first beat a little stronger than the other two.', LONG],
  },
  {
    id: '2.2',
    stage: 2,
    title: 'How far is the next note?',
    learnt: 'You name the distance between two notes, from a second to a fifth, and see it on the staff.',
    learn: {
      say: [
        'A step and a skip have other names too. To name the distance between two notes, count the letters, including the first and the last.',
        'C to D is two letters: a second. C to E is three: a third. C to F is a fourth, and C to G a fifth.',
        'The staff shows it at once. A third goes from a line to the next line, or from a space to the next space. A fifth does the same, but leaves one out. A second and a fourth go from a line to a space, or from a space to a line.',
        'In a position, a third leaves out one finger. A fifth goes from the thumb to the little finger.',
      ],
      keys: 'Right hand in the position on C. Play C with D, then C with E, with F, and with G. Say the names: second, third, fourth, fifth. Listen to how the sound opens.',
      figure: staff('treble', 'q C4 D4 C4 E4 | C4 F4 C4 G4', 'From C up to D, E, F and G: a second, a third, a fourth and a fifth.', { under: ['', 'second', '', 'third', '', 'fourth', '', 'fifth'] }),
      hear: [
        { label: 'A second', keys: [[60], [62], [60, 62]] },
        { label: 'A third', keys: [[60], [64], [60, 64]] },
        { label: 'A fifth', keys: [[60], [67], [60, 67]] },
      ],
    },
    drill: [
      {
        kind: 'choose',
        title: 'How far is it',
        say: ['Line to line, or space to space: a third or a fifth. Line to space: a second or a fourth. Then count the letters.'],
        questions: FAR,
      },
      {
        kind: 'lines',
        title: 'Near and far',
        say: ['Find the first note, and then measure. Do not name the others.'],
        lines: ['q C4 G4 E4 C4', 'q G4 D4 E4 F4', 'q D4 G4 F4 D4', 'q C4 F4 E4 G4', 'q G4 C4 D4 E4', 'q E4 C4 F4 D4'],
      },
    ],
    play: { piece: 'app:lightly-row', hands: 'both', reading: ['app:counting-distances'] },
    listenFor: ['The thumb no louder than the other fingers.', LONG, ROUND],
  },
  {
    id: '2.4',
    stage: 2,
    title: 'Open the hand',
    learnt: 'Your hand opened to a sixth and closed again, and both hands moved in the same bar.',
    learn: {
      say: [
        'This tune leaps from C up to G, and then goes one key further, to A. From C to A is six letters: a sixth.',
        'Five fingers lie on five keys, so for a sixth the hand opens. The thumb stays on C, and the little finger reaches to A. Then the hand closes again.',
        'On the page, read A as a step from your landmark G. It sits in the space just above G.',
        'The left hand moves too. In nearly every bar it changes its note in the middle: two half notes, two beats each.',
      ],
      keys: 'Put your thumb on middle C, and reach your little finger up to A. Feel the hand open. Play C, then A, then let the hand close back into place.',
      figure: staff('treble', 'h C4 G4 | C4 A4', 'C up to G, a fifth. C up to A, a sixth, one place higher.', { under: ['', 'a fifth', '', 'a sixth'] }),
      hear: [{ label: 'C to A, a sixth', keys: [[60], [69], [60, 69]] }],
    },
    drill: {
      kind: 'lines',
      title: 'Up to the sixth',
      staves: 'grand',
      say: ['Wide leaps for the right hand, up to A. In the last lines the left hand changes its note in the middle of the bar.'],
      lines: ['q C4 A4 G4 C4', 'q G4 A4 F4 E4', 'q C4 G4 A4 F4', 'q F4 F4 E4 E4 // h F3 C3', 'q A4 A4 G4 G4 // h F3 C3', 'q D4 A4 G4 C4 // h G3 C3'],
    },
    play: { piece: 'app:twinkle-twinkle', hands: 'both', reading: ['app:both-hands-move'] },
    listenFor: ['The leaps without a gap in the beat.', 'The two halves of each left-hand bar alike.', ROUND],
  },
  {
    id: '2.8',
    stage: 2,
    title: 'Two notes, one hand',
    learnt: 'You read two notes on one stem, and your left hand carried a tune under them.',
    teaches: ['two notes at once'],
    learn: {
      say: [
        'Two notes can share one stem. Then one hand plays both at once.',
        'Read the lower one first. Then see how far above it the other one is. From C to E is a third, so one finger is left out.',
        'Two notes a second apart cannot sit right above each other, because there is no room. They sit side by side, touching, and are still struck together.',
        'In this piece the hands change roles. The left hand has a tune you know, and the right hand holds two notes above it. Play those softly, so that the tune is heard.',
      ],
      keys: 'With the right hand, play C and E together, with fingers one and three. Then D and F, with two and four. Both keys must go down at the same moment.',
      figure: staff('treble', 'h C4+E4 D4+F4 | w F4+G4', 'C and E on one stem, D and F on one stem, and F and G side by side.', { under: ['a third', 'a third', 'a second'] }),
      hear: [{ label: 'Two at once', keys: [[60, 64], [62, 65], [65, 67]], gap: 1000 }],
    },
    drill: {
      kind: 'lines',
      title: 'Two at a time',
      staves: 'grand',
      say: ['Both notes of a pair are struck together. In the last lines the left hand plays under a pair that is held.'],
      lines: ['h C4+E4 D4+F4', 'h E4+G4 C4+E4', 'h D4+F4 E4+F4', 'w C4+E4 // q C3 D3 E3 C3', 'w D4+F4 // q G3 F3 E3 D3', 'w C4+E4 // q E3 G3 E3 C3'],
    },
    play: { piece: 'app:mary-in-the-left-hand', hands: 'both', reading: ['app:two-notes-one-hand'] },
    listenFor: ['The tune in the left hand louder than the notes above it.', 'Both notes of a pair exactly together.', EVEN],
  },
  {
    id: '2.18',
    stage: 2,
    title: 'Three tunes, nothing new',
    learnt: 'You played three tunes from the page, with nothing to learn first.',
    learn: {
      say: [
        'Nothing new today. You can already read everything in these three tunes, so this lesson is for playing.',
        'The first is by Haydn. The music walks along quietly, and then, when nobody expects it, the whole orchestra strikes one loud chord. Yours comes at the very end. Play softly until then.',
        'The second is the great clock in London, and you are its bells: a quarter past, half past, and the hour. Then the biggest bell strikes. What time is it?',
        'The third is the tune you began with. In Beethoven’s symphony the low strings have it first, all alone. So here the left hand begins.',
        'Play each of them once. If a key is wrong, go on. Then play the one you like best again, as often as you like.',
      ],
      keys: 'Both hands in the position on C. In the first tune the left hand comes in higher up, with its thumb on the B beside middle C. After that it has a bar of rest to move down to its place.',
      figure: staff('grand', 'h C4+E4 // h C3+G3', 'Two notes in each hand, struck together: C and E above, C and G below.', { under: ['the loud chord'] }),
      hear: [{ label: 'Quiet, and then the chord', keys: [[60], [60], [64], [64], [67], [67], [64], [65], [65], [62], [62], [60], [48, 55, 60, 64]], lengths: [480, 480, 480, 480, 480, 480, 960, 480, 480, 480, 480, 960, 1600], velocity: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 32, 118] }],
    },
    play: { piece: 'app:the-surprise', hands: 'both', just: ['app:big-ben', 'app:ode-to-joy-left-hand'] },
    listenFor: ['Haydn’s tune soft, so that the last chord is a surprise.', 'Each stroke of the bell left to sound for its whole bar.', 'The tune in the left hand louder than the notes held above it.'],
  },
  {
    id: '2.10',
    stage: 2,
    title: 'The black keys join in',
    learnt: 'You know what a sharp and a flat do to a note, and you found the black keys they ask for.',
    teaches: ['sharp', 'flat'],
    learn: {
      say: [
        'So far you have played white keys only. A black key has no letter of its own. It takes its name from the white key beside it.',
        'The sharp sign raises a note to the very next key on the right. F sharp is the black key to the right of F. The flat sign lowers a note to the very next key on the left. E flat is to the left of E. B flat, to the left of B, is the key you may know as B.',
        'So one black key has two names. The one between F and G is F sharp, or G flat. The music chooses which.',
        'On the page the sign comes before the note, in the same space or on the same line. Said aloud, it comes after: F sharp.',
      ],
      keys: 'Play F, then the black key to its right: F sharp. Play E, then the black key to its left: E flat. Move the hand a little further in, so that the finger lies well on the black key.',
      figure: staff('treble', 'h F4 F#4 | E4 Eb4', 'F, then F sharp. E, then E flat.', { point: { 2: 'a sharp', 4: 'a flat' }, names: true }),
      hear: [
        { label: 'F, F sharp', keys: [[65], [66]] },
        { label: 'E, E flat', keys: [[64], [63]] },
      ],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Which black key',
        say: ['A sharp goes one key to the right, and a flat one key to the left.'],
        questions: BLACK_KEYS,
      },
      {
        kind: 'lines',
        title: 'One black key in a line',
        say: ['Each line has one sharp or one flat. The sign comes just before its note.'],
        lines: ['q D4 E4 F#4 G4', 'q C4 D4 Eb4 D4', 'q G4 F#4 G4 E4', 'q G4 A4 Bb4 A4', 'q A4 G#4 A4 F4', 'q D4 C#4 D4 F4'],
      },
    ],
    play: { piece: 'app:one-black-key', hands: 'both' },
    listenFor: ['The black key no louder than the white ones.', ROUND],
  },
  {
    id: '2.17',
    stage: 2,
    title: 'Sharp until the bar line',
    learnt: 'You know that a sharp sign or a flat sign lasts to the end of its bar, and that a natural ends it sooner.',
    teaches: ['natural'],
    learn: {
      say: [
        'A sharp sign or a flat sign lasts until the end of its bar. Every later note in the same place changes too, though no new sign is written.',
        'At the bar line it is over, and the note is what it was before.',
        'To end it sooner, there is a third sign, the natural. It makes the note a plain white key again.',
        'So ask two things at each note. Is there a sign before it? And was one there earlier in this bar?',
      ],
      keys: 'Play the notes in the drawing slowly, and say each F as you play it: sharp, still sharp, plain again, sharp, and plain.',
      figure: staff('treble', 'q F#4 G4 h F#4 | q F4 E4 F#4 F4', 'F sharp; F again in the same bar, still sharp; after the bar line, plain F; F sharp; and F with a natural before it.', { under: ['sharp', '', 'still sharp', 'plain', '', 'sharp', 'natural'], point: { 7: 'the natural' }, oneLine: true }),
      hear: [{ label: 'The drawing', keys: [[66], [67], [66], [65], [64], [66], [65]], lengths: [600, 600, 1200, 600, 600, 600, 900] }],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Is it still sharp',
        say: ['Look back to the start of the bar, and no further.'],
        questions: HOW_LONG,
        again: BLACK_KEYS.map((question) => question.id),
      },
      {
        kind: 'lines',
        title: 'To the end of the bar',
        say: ['Remember the sign until the bar line. After it, the note is plain.'],
        lines: ['q F#4 G4 F#4 E4', 'q F#4 G4 | F4 G4', 'q F#4 E4 F4 E4', 'q Eb4 D4 Eb4 F4', 'q Eb4 D4 | E4 F4', 'q G#4 A4 G#4 A4 | G4 A4'],
      },
    ],
    play: { piece: 'app:sharp-and-back', hands: 'both', reading: ['app:flat-and-back'] },
    listenFor: ['The second sharp of a bar not forgotten.', LONG],
  },
  {
    id: '2.5',
    stage: 2,
    title: 'One sign for every line',
    learnt: 'You read one sharp at the start of the line, and played every F as F sharp without being reminded.',
    teaches: ['one sharp'],
    learn: {
      say: [
        'Some music needs the same black key all the time. Then the sign is written once, at the start of every line, just after the clef. We call it the key signature.',
        'Here a sharp sits on the F line. It makes every F in the piece F sharp, high or low, on both staves. There is no sign before those notes. You must remember it. A natural before an F makes it a plain F, until the end of that bar.',
        'The word key has a second meaning here. It is the home of a piece, the note where it comes to rest. With this signature, the home is usually G. We say that the piece is in the key of G.',
        'So before you play, look at three things: the clef, the key signature and the time signature.',
      ],
      keys: 'Find F sharp above middle C, and F sharp below it. Then play G, F sharp, G with the right hand, and the same with the left. Hear how F sharp leans towards G.',
      figure: staff('grand', 'q G4 F#4 E4 F#4 | h G4 D4 // h G3 F#3 | w G3', 'One sharp in the key signature of both staves. The notes it changes are red.', { fifths: 1, mark: 'F', point: { signature: 'every F is F sharp' }, oneLine: true }),
    },
    drill: {
      kind: 'lines',
      title: 'Every F is sharp',
      staves: 'grand',
      fifths: 1,
      say: ['The notes have no sharps of their own. The key signature speaks for all of them.'],
      lines: ['q G4 F#4 G4 D4', 'q D4 E4 F#4 G4', 'q A4 F#4 G4 E4', 'q G3 F#3 E3 D3', 'q D3 F#3 G3 F#3', 'h G4 F#4 // h G3 D3'],
    },
    play: { piece: 'app:every-f-is-sharp', hands: 'both' },
    listenFor: ['Every F sharp, in both hands.', LONG, EVEN],
  },
  {
    id: '2.16',
    stage: 2,
    title: 'Climb up the staff',
    landmarks: ['C5'],
    learnt: 'You read from G up to D on the upper staff, with a new landmark, the C above middle C.',
    teaches: ['ledger lines'],
    learn: {
      say: [
        'The right hand moves up. Its thumb goes to G, and its little finger to the D above.',
        'Here is a new landmark: the C above middle C, in the third space from the bottom. Below it B is on the middle line, and A in the second space. Above it, D is on the fourth line.',
        'From the middle line up, stems point down, so that they stay on the staff. Nothing else changes.',
        'The left hand goes one step above middle C, to D. On the lower staff, D sits on top of the short line. These short lines are called ledger lines.',
      ],
      keys: 'Put your right thumb on the G above middle C. Play up to D, one key at a time, and back, and say the names. Then play middle C and the C above it.',
      figure: { kind: 'ladder', staves: 'grand', music: 'q C4/t D4/b G4 A4 B4 C5 D5', from: 60, to: 76, named: { 60: 'C', 62: 'D', 67: 'G', 69: 'A', 71: 'B', 72: 'C', 74: 'D' }, lit: [60, 67, 72], alt: 'On the upper staff middle C, and the notes from G up to D; on the lower staff the left hand’s D, on top of its ledger line. Each note is over its key, and the three landmarks are coloured.' },
      hear: [{ label: 'From G up to D', keys: [[67], [69], [71], [72], [74]], gap: 550 }],
    },
    drill: [
      {
        kind: 'notes',
        title: 'Up to D',
        notes: 'G4 A4 B4 C5 D5 C5 D4/b C4/b E4 F4',
        say: ['The new landmark is the C in the third space. Find B and D from it, and A from G.'],
      },
      {
        kind: 'lines',
        title: 'In the new place',
        say: ['The right thumb is on G. Read how far each note is from the one before.'],
        lines: ['q G4 A4 B4 C5', 'q C5 B4 A4 G4', 'q G4 B4 D5 C5', 'q D5 B4 C5 A4', 'q G4 C5 B4 D5', 'q C5 A4 B4 G4'],
      },
    ],
    play: { piece: 'app:up-the-hill', hands: 'both' },
    listenFor: [LONG, EVEN, ROUND],
  },
  {
    id: '2.11',
    stage: 2,
    title: 'Start before one',
    learnt: 'You began a tune before its first bar line, on the right beat.',
    teaches: ['upbeat'],
    learn: {
      say: [
        'Not every tune begins on the first beat. Many begin with one or more notes that lead into it. We call these the upbeat.',
        'On the page the first bar then looks too short. Its notes are the last beats of a bar that was never begun. Count the beats that are missing, and come in after them.',
        'This tune begins with three quarter notes in a bar of four. So count one, and play on two, three and four. The first long note comes on the next one.',
        'Often the last bar is short too. It is missing just what the upbeat has. The two together make one whole bar.',
      ],
      keys: 'Put your right thumb on G. Count four beats, and then again: one, and play G, B, C on two, three, four, and D on the next one. Oh when the saints.',
      figure: { kind: 'rhythm', time: [4, 4], music: 'q q q | w', point: { 1: 'the upbeat', bar: 'the first bar begins' }, alt: 'Three quarter notes before the first bar line, counted two, three, four; then a whole note on one.' },
      hear: [{ label: 'Oh when the saints', keys: [[67], [71], [72], [74]], lengths: [520, 520, 520, 1600] }],
    },
    drill: [
      {
        kind: 'choose',
        title: 'On which beat',
        say: ['How many beats does the bar have, and how many are there before the first bar line?'],
        questions: UPBEAT,
        again: ['q-fill-1', 'q-fill-3', 'q-fill-5', 'q-time-upper', 'q-count-notes'],
      },
      {
        kind: 'rhythm',
        title: 'Coming in late',
        time: [4, 4],
        bank: ['w', 'h h', 'h. q', 'qr q q q', 'q q h', 'hr q q', 'h. qr', 'q q q q'],
        fresh: ['qr q q q', 'hr q q', 'h. q'],
        tempo: 80,
        say: ['Lines in which notes lead into the next bar. Count every beat, the silent ones too.'],
      },
    ],
    play: { piece: 'app:when-the-saints', hands: 'both', reading: ['app:an-upbeat'] },
    listenFor: ['The first strong beat on the long note, not on the upbeat.', LONG],
  },
  {
    id: '2.12',
    stage: 2,
    title: 'Hold on, do not strike',
    learnt: 'You held a note over a bar line, and did not strike it again.',
    teaches: ['tie'],
    learn: {
      say: [
        'A curved line from a note to the same note again is a tie. The second note is not struck. The first one is held for the length of both.',
        'Why not write one longer note? Because no note can cross a bar line. A sound that lasts into the next bar is written as two tied notes.',
        'While one hand holds, the other goes on. Count through the held note as you count through a rest: without stopping.',
      ],
      keys: 'Play the notes in the drawing. Press E on beat three and hold it: three, four, and one in the next bar. Then play D. You have pressed E once, and held it for three beats.',
      figure: staff('treble', 'h C4 E4~ | q E4 D4 h C4', 'E at the end of the first bar is tied to E at the beginning of the second.', { time: [4, 4], under: ['', 'strike', 'hold', '', ''], point: { 2: 'the tie' }, oneLine: true }),
      hear: [{ label: 'The drawing', keys: [[60], [64], [62], [60]], lengths: [1200, 1800, 600, 1500] }],
    },
    drill: {
      kind: 'lines',
      title: 'Strike or hold',
      staves: 'grand',
      say: ['Do not strike a tied note again. Go on to the next one, or to the other hand.'],
      lines: ['h E4~ | q E4 D4', 'q C4 D4 h E4~ | q E4 F4 h G4', 'h G3~ | q G3 F3', 'h G4~ | q G4 E4 // h E3 | h C3', 'h D4 F4~ | h F4 E4 // w G3 | w C3', 'w E4~ | w E4 // h C3 E3 | h G3 C3'],
    },
    play: { piece: 'app:over-the-bar-line', hands: 'both', touch: { kind: 'held' } },
    listenFor: ['The tied note still sounding when the other hand moves.', LONG],
  },
  {
    id: '2.19',
    stage: 2,
    title: 'Three more, just to play',
    learnt: 'You played three more tunes from the page, with black keys and up to the high D.',
    learn: {
      say: [
        'Again there is nothing new, and three tunes to play. They have the black keys in them, and the notes higher up.',
        'The first is by Grieg. Someone creeps through the hall of the trolls, deep in the mountain. The right hand has the tune, and then the left. Begin softly, and let it grow.',
        'The second is more than four hundred years old. It was printed in a book of songs from Finland, as a song about spring. Today it is sung at Christmas, about good King Wenceslas.',
        'The third is an American love song. You may know it with newer words. The right hand sings, and the left holds one long note under every bar.',
        'Play each of them once, and go on if a key is wrong. Then go back to the one you like best.',
      ],
      keys: 'For the first tune, put your right thumb on the D beside middle C, and your left little finger on the D below. Play five keys up and back with each hand. That is where the creeping begins.',
      figure: staff('treble', 'q D4 E4 F4 G4 | A4 F4 h A4 | q G#4 E4 h G#4 | q G4 Eb4 h G4', 'The beginning of the first tune: five notes going up from D, and then the same skip from three places, each a little lower.', { time: [4, 4] }),
      hear: [{ label: 'The beginning of the first tune', keys: [[62], [64], [65], [67], [69], [65], [69], [68], [64], [68], [67], [63], [67]], lengths: [330, 330, 330, 330, 330, 330, 660, 330, 330, 660, 330, 330, 900], velocity: [44, 44, 46, 46, 48, 48, 50, 50, 50, 52, 52, 52, 54] }],
    },
    play: { piece: 'app:mountain-king', hands: 'both', just: ['app:good-king-wenceslas', 'app:aura-lee'] },
    listenFor: ['The first tune beginning softly, and louder when the left hand has it.', LONG, 'The low notes softer than the tune.'],
  },
  {
    id: '2.6',
    stage: 2,
    title: 'Walk and run',
    learnt: 'You played two even notes to a beat, and counted them: one and two and.',
    teaches: ['eighth note'],
    learn: {
      say: [
        'A beat can be divided. Two eighth notes fill one beat, and each lasts half a beat.',
        'An eighth note alone has a flag on its stem. Two or more are joined by a thick line. We call it a beam. It shows you at once what belongs to one beat.',
        'Count with a word between the numbers: one and two and three and four and. The numbers are the beats. The word and falls halfway between.',
        'Eighth notes are not hurried notes. The beat stays as it was, and there are two even sounds in it.',
      ],
      keys: 'On one key, play four quarter notes, and count one and two and three and four and. Then play on every word, two for each beat. The numbers must not come faster.',
      figure: { kind: 'rhythm', time: [4, 4], music: 'q e e q e e | q q e qr e', point: { 2: 'a beam', 9: 'a flag' }, alt: 'Quarter notes and eighth notes, with the counts under them: one, two and, three, four and.' },
      hear: [{ label: 'One, two and, three, four and', keys: [[60], [60], [60], [60], [60], [60]], lengths: [700, 350, 350, 700, 350, 700] }],
    },
    drill: {
      kind: 'rhythm',
      title: 'Two to a beat',
      time: [4, 4],
      bank: ['q q q q', 'q e e q q', 'e e e e h', 'e e q e e q', 'h e e q', 'q q e e q', 'h h', 'e e e e q q', 'q qr e e q'],
      fresh: ['q e e q q', 'e e e e h', 'e e q e e q', 'h e e q', 'q q e e q', 'e e e e q q', 'q qr e e q'],
      tempo: 66,
      say: ['Count one and two and, from the first click to the end. The clicks are the beats, and the second eighth note falls between two of them.'],
    },
    play: { piece: 'app:eighths-in-a-tune', hands: 'both' },
    listenFor: ['The eighth notes even, not hurried.', 'The beat the same before and after them.'],
  },
  {
    id: '2.13',
    stage: 2,
    title: 'The dot that adds half',
    learnt: 'You held a dotted quarter note for a beat and a half, and placed the short note after it.',
    teaches: ['dotted quarter', 'eighth rest'],
    learn: {
      say: [
        'You know the dot: it adds half of a note’s length. A quarter note with a dot lasts one beat and a half.',
        'Look at the drawing. The two bars sound the same. The first is written with a tie, and the second with a dot. The dot is just a quicker way to write it.',
        'An eighth note usually follows, and the two together fill two beats. It comes on the word and. Count one, two and, three, four.',
        'An eighth rest is half a beat of silence. It is a slanted line with one small hook. Where it falls on a number, the note after it comes on the word and.',
      ],
      keys: 'On one key, count one and two and three and four and. Play on one, hold it over two, and play again on the and after two. Then on three and on four.',
      figure: staff('treble', 'q E4~ e E4 D4 q C4 D4 | q. E4 e D4 q C4 D4', 'Two bars that sound alike: the first with a tie, the second with a dotted quarter note.', { time: [4, 4], under: ['one', 'two', 'and', 'three', 'four', 'one', 'and', 'three', 'four'], point: { 1: 'a tie', 6: 'a dot' }, oneLine: true }),
      hear: [{ label: 'The second bar', keys: [[64], [62], [60], [62]], lengths: [1050, 350, 700, 900] }],
    },
    drill: [
      {
        kind: 'choose',
        title: 'Dots and rests',
        say: ['A dot adds half of the note beside it. The hook on a rest is like the flag on a note.'],
        questions: DOTS_AND_RESTS,
        again: ['q-rest-quarter', 'q-rest-half', 'q-rest-whole', 'q-name-half', 'q-half-and-quarters'],
      },
      {
        kind: 'rhythm',
        title: 'Long and short',
        time: [4, 4],
        bank: ['q q q q', 'q. e h', 'q. e q q', 'h q. e', 'q q q. e', 'q er e h', 'q q q er e', 'e e q h', 'h h'],
        fresh: ['q. e h', 'q. e q q', 'h q. e', 'q q q. e', 'q er e h', 'q q q er e'],
        tempo: 66,
        say: ['Count one and two and, all the way. The short note after a dotted quarter comes on the word and, and so does the note after an eighth rest.'],
      },
    ],
    play: { piece: 'app:jingle-bells', hands: 'both', reading: ['app:tie-and-dot', 'app:a-gap-in-the-beat'], also: ['app:ode-to-joy-five-finger'] },
    listenFor: ['The dotted quarter held for its full length.', 'The short note light, and not late.', EVEN],
  },
  {
    id: '2.14',
    stage: 2,
    title: 'Whisper and call',
    learnt: 'You know the letters for soft and loud, and that each lasts until the next.',
    teaches: ['p', 'f'],
    learn: {
      say: [
        'The page also shows how loud to play. The signs are letters, printed between the staves in italics.',
        'The letter p stands for piano, which is Italian for soft. The letter f stands for forte, which is Italian for loud. Each lasts until the next one comes.',
        'The instrument takes its name from them. The harpsichord, which came before it, sounded the same however its keys were struck. The new one could play soft and loud, and it was called the pianoforte.',
        'You know how it is done. A key that goes down fast sounds loud, and a key that goes down slowly sounds soft. For soft, let the arm be light, and go down with the key.',
        'With a cable, the app sees whether loud is louder than soft. How it sounds is for your own ear.',
      ],
      keys: 'Play the five notes from C to G, loud. Then play them again, soft, like an echo from far away. The notes stay just as even.',
      figure: { kind: 'engraved', name: 'loud-then-soft', alt: 'A bar marked with an f, loud, and the same bar marked with a p, soft.' },
      hear: [{ label: 'Loud, then its echo', keys: [[64], [64], [65], [67], [67], [64], [64], [64], [65], [67], [67], [64]], lengths: [560, 560, 560, 560, 1120, 1120, 560, 560, 560, 560, 1120, 1120], velocity: [100, 100, 100, 100, 100, 95, 40, 40, 40, 40, 40, 36] }],
    },
    drill: {
      kind: 'choose',
      title: 'What does it say',
      say: ['The signs for loudness, and others you have learnt.'],
      questions: LOUDNESS,
      again: ['q-rest-half', 'q-rest-whole', 'q-rest-quarter', 'q-sign-flat', 'q-sign-sharp', 'q-natural', 'q-upbeat-2', 'q-beats-half'],
    },
    play: { piece: 'app:echo', hands: 'both', touch: { kind: 'loud', loud: [[1, 2], [5, 6]], soft: [[3, 4], [7, 8]] } },
    listenFor: ['The echo clearly softer, and no slower.', 'The left hand softer than the right.'],
  },
  {
    id: '2.7',
    stage: 2,
    title: 'Smooth or bouncy',
    learnt: 'You know a slur from a tie, and a dot that makes a note short from a dot that makes it long.',
    teaches: ['slur', 'staccato'],
    learn: {
      say: [
        'The page also shows how to touch the keys. A curved line over different notes is a slur. Play them joined, as one line: legato.',
        'You know a curved line already, the tie. Look at what it joins. The same note twice is a tie, and the second is held. Different notes are a slur, and all of them are struck.',
        'A dot over or under the head means short. We call it staccato. Let the key spring back up at once. A dot beside the head is the other dot, the one that makes a note longer.',
        'The app hears which keys you play, and when. Joined or short is for your own ear to judge.',
      ],
      keys: 'Play C, D, E and F joined, each held until the next. Then play G twice, short, as if the key were hot, and once more, held. The beat stays the same.',
      figure: staff('treble', 'q (C4 D4 E4 F4) | G4. G4. h G4', 'A slur over four different notes; then two notes with a dot under the head.', { point: { 1: 'a slur: joined', 5: 'dots: short' }, oneLine: true }),
      hear: [{ label: 'Joined', keys: [[60], [62], [64], [65]], gap: 450 }],
    },
    drill: {
      kind: 'choose',
      title: 'Curved lines and dots',
      say: ['Two curved lines, and two dots. Look at where they are.'],
      questions: TOUCH,
      again: ['q-p', 'q-f', 'q-lasts-1', 'q-lasts-2', 'q-far-1', 'q-far-2', 'q-together-2'],
    },
    play: { piece: 'app:loud-and-soft', hands: 'both', reading: ['app:signs-for-touch'] },
    listenFor: ['No gap under a slur.', 'The short notes short, and still in time.', 'Loud and soft clearly different.'],
  },
  {
    id: '2.15',
    stage: 2,
    title: 'New tunes for two hands',
    learnt: 'You read new tunes with both hands, in two keys.',
    learn: {
      say: [
        'You know enough now to read a good deal of music. So here are new tunes, for both hands at once.',
        'Look before you play. Clefs, key signature, time signature. Where does each hand begin? Which notes come together?',
        'Then set a beat so slow that the hardest bar will go well, and keep it.',
        'Look for what repeats, and for what moves by step. Good readers do not read note by note. They see small groups, as you see words and not letters.',
      ],
      keys: 'Both hands in the position on C for the first drill. For the second, put your right thumb and your left little finger on G. The key signature has one sharp.',
      figure: staff('grand', 'q G4 A4 B4 G4 | h C5 B4 // w G3 | h C4/b G3', 'Two bars to look at before playing: the key signature, where each hand begins, and what comes together.', { fifths: 1, time: [4, 4], point: { signature: 'every F is F sharp', time: 'how many beats?', 1: 'which keys first?' }, together: true, oneLine: true }),
    },
    drill: [
      {
        kind: 'cards',
        title: 'Cards in C',
        time: [4, 4],
        say: ['New each time, for both hands. The left hand has long notes.'],
        card: { hands: 'both', right: 'C4 D4 E4 F4 G4', left: 'C3 D3 E3 F3 G3', bars: ['q q q q', 'q q h', 'h q q', 'h h', 'q e e q q', 'q. e h'], under: ['w', 'h h'], home: 'C' },
      },
      {
        kind: 'cards',
        title: 'Cards in G',
        time: [4, 4],
        fifths: 1,
        say: ['One sharp in the key signature, and the hands in a new place: the right thumb on G, and the left little finger on the G below middle C.'],
        card: { hands: 'both', right: 'G4 A4 B4 C5 D5', left: 'G3 A3 B3 C4 D4', bars: ['q q q q', 'q q h', 'h q q', 'h h', 'h. q'], under: ['w', 'h h'], home: 'G' },
      },
    ],
  },

  // ── Stage 3. The left hand accompanies; the hand leaves its place ───────────
  {
    id: '3.12',
    stage: 3,
    title: 'Down low and up high',
    landmarks: ['G2', 'F5'],
    learnt: 'You read down to the bottom line of the lower staff, and up over the top line of the upper one.',
    learn: {
      say: [
        'The hands now leave their places, so you need the whole of both staves. Two more landmarks help.',
        'The bottom line of the lower staff is G. From there go up: A, B, C, and you are at the C where the left hand began.',
        'The top line of the upper staff is F. Go down from it: E, D, C. Go up one step, and G sits on top of the staff.',
        'Look at the drawing from its middle outwards. Middle C. Then F below and G above. Then the C in the third space. At the edges G below, and F above. Between two landmarks no note is far away.',
      ],
      keys: 'Play the six landmarks from the lowest to the highest, and say their names: G, F, middle C, G, C, F. Then play them in any order, and look for each one on the staff.',
      figure: staff('grand', 'h G2 F3 C4 G4 C5 F5', 'The six landmarks: G on the bottom line and F on the lower staff, middle C, and G, C and F on the top line of the upper staff.', { landmarks: true }),
    },
    drill: [
      {
        kind: 'notes',
        title: 'To the edges',
        notes: 'G2 A2 B2 C3 D3 C5 D5 E5 F5 G5',
        say: ['The low notes from the bottom line, G. The high ones from the top line, F, or from the C in the third space.'],
      },
      {
        kind: 'lines',
        title: 'Low lines and high',
        staves: 'grand',
        say: ['Find the first note from the nearest landmark. Then read on by steps and skips.'],
        lines: ['q C5 D5 E5 F5', 'q G5 F5 E5 C5', 'q G2 A2 B2 C3', 'q C3 A2 B2 G2', 'q E5 G5 F5 D5', 'q G2 B2 D3 C3'],
      },
    ],
    play: { piece: 'app:low-and-high', hands: 'both' },
    listenFor: [LONG, EVEN, ROUND],
  },
  {
    id: '3.1',
    stage: 3,
    title: 'Stack up a chord',
    learnt: 'You played chords of three notes in the left hand and changed between two of them in time.',
    teaches: ['chord'],
    learn: {
      say: [
        'Three or more notes, played together, make a chord. The simplest is a third with another third on top of it: G, B, D. All three sit on lines, or all three in spaces.',
        'Read a chord from the bottom up. The lowest note tells you where the hand goes. Then read the distances above it.',
        'This piece has two chords. The home chord is G, B and D. The other leans towards home: F sharp, C and D. The thumb stays on D. The little finger goes down to F sharp, and finger two takes C.',
        'The right hand plays the Ode to Joy, by Beethoven, in the key of G.',
      ],
      keys: 'With the left hand, play G, B and D together, with fingers five, three and one. Then move to F sharp, C and D, and back. Do it until the change is easy without looking.',
      figure: staff('bass', 'w G3+B3+D4 | F#3+C4+D4 | G3+B3+D4', 'The two chords of the left hand, and home again.', { fifths: 1, under: ['home', 'leaning', 'home'] }),
      hear: [{ label: 'The two chords, and home', keys: [[55, 59, 62], [54, 60, 62], [55, 59, 62]], gap: 1000 }],
    },
    drill: {
      kind: 'lines',
      title: 'Two chords',
      say: ['The two chords of the left hand, first one note after another, then all three together. Read each one from the bottom up.'],
      staves: 'bass',
      fifths: 1,
      lines: ['q G3 B3 h D4 | w G3+B3+D4', 'q F#3 C4 h D4 | w F#3+C4+D4', 'h G3+B3+D4 F#3+C4+D4', 'h F#3+C4+D4 G3+B3+D4', 'w F#3+C4+D4 | w G3+B3+D4 | w F#3+C4+D4', 'h G3+B3+D4 G3+B3+D4 | w F#3+C4+D4'],
    },
    play: { piece: 'app:ode-to-joy-in-g', hands: 'both', reading: ['app:two-chords-again'], also: ['app:karjalan-kunnailla'], touch: { kind: 'together' } },
    listenFor: ['All three notes of a chord struck exactly together.', 'The chords softer than the tune.', EVEN],
  },
  {
    id: '3.2',
    stage: 3,
    title: 'Fifths, like far bells',
    learnt: 'You held open fifths in the left hand and moved the right hand to a new place, led by its finger numbers.',
    learn: {
      say: [
        'The left hand plays fifths, two notes held together, such as D and A. A fifth sounds open and old, like a bell far away.',
        'The tune is old too. It uses only white keys, but its home is D, and not C. That gives it its own colour.',
        'The right hand moves to a new place three times. Each time, the first note of the new place has a finger number. Read the number, and put that finger there.',
        'Move the hand during a long note, not at the last moment.',
      ],
      keys: 'Play D and A together with the left hand, fingers five and one. Hold them, and listen to the open sound. Then find the first note of the tune, D, with the right thumb.',
      figure: staff('bass', 'h. D3+A3 | C3+G3', 'Two fifths of the left hand: D and A, both on lines, then C and G, both in spaces.', { time: [3, 4], under: ['D and A', 'C and G'] }),
      hear: [{ label: 'A fifth', keys: [[50, 57]], gap: 1200 }],
    },
    drill: {
      kind: 'lines',
      title: 'Fifths',
      say: ['The fifths of the left hand, then a tune moving above one of them. Both notes of a fifth sit on lines, or both sit in spaces.'],
      staves: 'grand',
      lines: ['h. D3+A3 | C3+G3', 'h. F3+C4/b | D3+A3', 'h. G3+D4/b | F3+C4/b | C3+G3', 'q D4 F4 A4 // h. D3+A3', 'q E4 D4 C4 // h. C3+G3', 'q A4 G4 F4 // h. F3+C4'],
    },
    play: { piece: 'app:scarborough-fair', hands: 'both', reading: ['app:bells'] },
    listenFor: ['The fifths held through the bar, under the tune.', 'No gap where the right hand moves to a new place.', LONG],
  },
  {
    id: '3.11',
    stage: 3,
    title: 'Big steps, small steps',
    learnt: 'You know a half step from a whole step, and the pattern of them that makes a major scale.',
    learn: {
      say: [
        'You have met steps from one white key to the next. They are not all the same size.',
        'From one key to the very next, black or white, is a half step. Two half steps make a whole step, with one key between.',
        'Most white keys have a black key between them, so they are a whole step apart. Two pairs have none: E and F, and B and C. They are half steps.',
        'Play the eight white keys from C to C. This is a scale: the notes of a key in order, from home to home. Its pattern is called major. Whole, whole, half. Then whole, whole, whole, half.',
        'A major scale can begin on any key, if the pattern is kept. That is what black keys, and key signatures, are for.',
      ],
      keys: 'Share the scale between the hands: left hand C, D, E, F with fingers five to two, right hand G, A, B, C with fingers two to five. Say the pattern aloud. Then begin on G. You will need one black key: F sharp.',
      figure: { kind: 'keyboard', from: 60, to: 72, named: { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G', 69: 'A', 71: 'B', 72: 'C' }, spans: [[60, 62, ''], [62, 64, ''], [64, 65, 'half'], [65, 67, ''], [67, 69, ''], [69, 71, ''], [71, 72, 'half']], touch: true, alt: 'The keys from C to C, with an arc for each step of the scale. From E to F and from B to C are half steps, the others whole steps.' },
      hear: [
        { label: 'A major scale', keys: [[60], [62], [64], [65], [67], [69], [71], [72]], gap: 450 },
        { label: 'A half step, a whole step', keys: [[64], [65], [64], [66]], lengths: [600, 1100, 600, 900] },
      ],
    },
    drill: {
      kind: 'choose',
      title: 'Half or whole',
      say: ['Is there a key between the two, black or white? Then it is a whole step.'],
      questions: HALF_STEPS,
      again: ['q-black-3', 'q-black-4', 'q-black-6', 'q-lasts-3'],
    },
  },
  {
    id: '3.3',
    stage: 3,
    title: 'Two sharps, F and C',
    learnt: 'You played in D major with two sharps, F sharp and C sharp, over a bass of half notes.',
    teaches: ['two sharps'],
    learn: {
      say: [
        'Here the key signature has two sharps, where F and C sit. So every F and every C is played on the black key to its right.',
        'Sharps always come in the same order. One sharp is always F. Two sharps are always F and C.',
        'Two sharps usually mean the key of D major. Begin on D and keep the pattern of the major scale, whole, whole, half, whole, whole, whole, half, and you need just these two black keys.',
        'This piece begins with an upbeat of two eighth notes. The third finger of the right hand often plays F sharp: feel where the black key lies. The piece has no C, but the tune after it has both sharps.',
      ],
      keys: 'Share the scale of D major between the hands. The left hand plays D, E, F sharp and G with fingers five, four, three, two. The right hand goes on with A, B, C sharp and D, fingers two, three, four, five.',
      figure: { kind: 'ladder', staves: 'treble', fifths: 2, music: 'q D4 E4 F#4 G4 A4 B4 C#5 D5', from: 62, to: 74, mark: 'FC', named: { 62: 'D', 74: 'D' }, alt: 'The scale of D major over its keys. The key signature has two sharps, and F and C, in red, lie on black keys.' },
      hear: [{ label: 'The scale of D major', keys: [[62], [64], [66], [67], [69], [71], [73], [74]], gap: 420 }],
    },
    drill: {
      kind: 'lines',
      title: 'Two sharps',
      say: ['Lines in D major. The notes have no sharps of their own. Every F is F sharp, and every C is C sharp.'],
      fifths: 2,
      lines: ['q D4 E4 F#4 G4', 'q A4 B4 C#5 D5', 'q A4 F#4 E4 D4', 'q D5 C#5 A4 F#4', 'q B4 C#5 A4 F#4', 'q F#4 A4 B4 C#5'],
    },
    play: { piece: 'app:oh-susanna', hands: 'both', reading: ['app:both-sharps'] },
    listenFor: ['The bass even under the tune, each half note full.', 'Every F sharp, though there is no sign before it.', EVEN],
  },
  {
    id: '3.13',
    stage: 3,
    title: 'Four quick notes to a beat',
    learnt: 'You played four notes in one beat, and changed between two, three and four while the beat stayed the same.',
    teaches: ['sixteenth note'],
    learn: {
      say: [
        'A beat can be divided into two eighth notes. Divide each of those once more, and four notes fill the beat. We call them sixteenth notes.',
        'An eighth note has one beam, or one flag. A sixteenth note has two. So count the beams. Where a quarter note is the beat, one beam means two notes to a beat, and two beams four.',
        'Each beam halves the length. Whole, half, quarter, eighth, sixteenth: every one is half of the one before.',
        'Say four even syllables on each beat: wa ter mel on. Two eighth notes are only the first and the third of them.',
        'An eighth note and two sixteenths fill a beat as well: one long, two short. Your tune is full of them.',
      ],
      keys: 'On one key, play four quarter notes, then eight eighth notes, then four sixteenth notes on each beat for two beats. Keep the beat slow, so that the quickest notes stay even.',
      figure: { kind: 'rhythm', time: [4, 4], music: 'q e e s s s s e s s', point: { 2: 'one beam: two', 4: 'two beams: four' }, alt: 'One beat with a quarter note, one with two eighth notes, one with four sixteenth notes, one with an eighth note and two sixteenths.' },
      hear: [{ label: 'One, two, four to a beat', keys: [[60], [60], [60], [60], [60], [60], [60], [60]], lengths: [840, 420, 420, 210, 210, 210, 210, 800] }],
    },
    drill: {
      kind: 'rhythm',
      title: 'Four to a beat',
      time: [4, 4],
      bank: ['q q q q', 'q e e q q', 's s s s q h', 'q s s s s h', 'e e s s s s h', 'q q s s s s q', 'h e e q', 's s s s e e h', 'q q e s s q', 'e s s q h', 'h h'],
      fresh: ['s s s s q h', 'q s s s s h', 'e e s s s s h', 'q q s s s s q', 's s s s e e h', 'q q e s s q', 'e s s q h'],
      tempo: 52,
      say: ['The clicks are slow, one on each beat. Four sixteenth notes go from one click to the next, and the first of them comes on the click.'],
    },
    play: { piece: 'app:skip-to-my-lou', hands: 'both', reading: ['app:four-on-a-beat'] },
    listenFor: ['The two short notes light, and not hurried.', 'The beat as slow in the quick bars as in the others.'],
  },
  {
    id: '3.4',
    stage: 3,
    title: 'A rhythm with a hop',
    learnt: 'You played a dotted eighth with a sixteenth, leapt an octave, and kept a waltz bass going.',
    teaches: ['dotted eighth'],
    learn: {
      say: [
        'An eighth note is two sixteenths long. With a dot, it is three. One sixteenth more fills the beat. So a dotted eighth and a sixteenth make one beat, very long and very short, like the word happy.',
        'On the page the two share a beam, and the short one has a small stub of a second beam.',
        'In the middle, Happy Birthday leaps up an octave, from one G to the next. Let the hand travel, and look at the key where it lands.',
        'The second time through, the left hand plays a waltz bass: a low note on one, and two notes together on two and on three. Keep the low note a little stronger, and the others light.',
      ],
      keys: 'Clap or play the opening on one key: happy, birth, day, to, you. The first beat is long, short. Then with the left hand play C, then E and G together twice: one, two, three.',
      figure: { kind: 'rhythm', time: [3, 4], music: 'e. s q q | h e. s', point: { 1: 'long', 2: 'short' }, alt: 'A bar of three: a dotted eighth and a sixteenth in one beat, then two quarter notes.' },
      hear: [
        { label: 'Long, short', keys: [[67], [67], [69], [67]], lengths: [560, 190, 750, 900] },
        { label: 'The waltz bass', keys: [[48], [52, 55], [52, 55]], gap: 520 },
      ],
    },
    drill: {
      kind: 'rhythm',
      title: 'Long and very short',
      time: [3, 4],
      bank: ['q q q', 'e. s q q', 'h e. s', 'h.', 'q e. s q', 'q q e. s', 'h q', 'q e e q'],
      fresh: ['e. s q q', 'h e. s', 'q e. s q', 'q q e. s'],
      tempo: 60,
      say: ['The sixteenth note comes just before the next click, and leads into it. Hold the dotted eighth until then.'],
    },
    play: { piece: 'app:happy-birthday-to-you', hands: 'both', reading: ['app:a-little-waltz'], also: ['app:maamme', 'app:varpunen-jouluaamuna'] },
    listenFor: ['The long and short notes crisp, not even.', 'The waltz bass light on two and three.', 'The leap of an octave landing on time.'],
  },
  {
    id: '3.15',
    stage: 3,
    title: 'Extra rungs on the ladder',
    learnt: 'You read notes above and below both staves, and know that the same key can be written on either.',
    learn: {
      say: [
        'The staff ends, but the ladder goes on. For notes beyond it, short pieces of line are added: ledger lines. You know the first of them, middle C.',
        'Below the upper staff, middle C is on the first ledger line. B hangs under that line, and A is on the second. Above the lower staff, D sits on top of the first ledger line, and E is on the second.',
        'So the keys around middle C can be written on either staff. The staff shows which hand plays them. In the drawing, both staves have the same five keys.',
        'Above the upper staff, G comes first, just over the top line, and A is on the first ledger line. Below the lower staff, F comes first, just under the bottom line, and E is on the first ledger line.',
      ],
      keys: 'With the right hand, play A, B, middle C, D, E, and follow the upper staff. Then play the very same keys with the left hand, and follow the lower staff.',
      figure: staff('grand', 'q A3 B3 C4 D4 E4 // q A3 B3 C4 D4 E4', 'The five keys from A to E around middle C, written below the upper staff and above the lower one.', { together: true, under: ['A', 'B', 'C', 'D', 'E'], oneLine: true }),
    },
    drill: {
      kind: 'notes',
      title: 'Beyond the staff',
      notes: 'A3/t B3/t C4 D4/b E4/b C4/b G5 A5 F2 E2',
      say: ['Count the ledger lines like lines of the staff. Below the upper staff, and above the lower one, middle C is on the first.'],
    },
    play: { piece: 'app:one-key-two-places', hands: 'both' },
    listenFor: ['The same sound from either hand.', EVEN],
  },
  {
    id: '3.5',
    stage: 3,
    title: 'Chords that unfold',
    learnt: 'You recognise a chord when it is broken, and you held tied notes above it.',
    learn: {
      say: [
        'A chord need not be played all at once. Its notes can come one after another. We call that a broken chord.',
        'Look for the chord inside. Three notes that go up by thirds, G, B, D, are one shape under one hand. Read the shape once, and lay the whole hand on it before the first note sounds.',
        'In this piece the left hand plays a broken chord in most bars, one note on each beat. Some of its notes sit on ledger lines above the staff.',
        'The right hand holds long notes over the bar line. You know the tie: do not strike the second note.',
      ],
      keys: 'With the left hand, lay fingers five, three and one on G, B and D. Play them together. Then play them one after another, each one held, and hear that it is the same chord.',
      figure: staff('bass', 'w G3+B3+D4 | q G3 B3 h D4', 'The chord G, B, D played at once, and the same chord broken into its notes.', { under: ['a chord', 'the same', 'one by', 'one'], oneLine: true }),
      hear: [{ label: 'Together, then broken', keys: [[55, 59, 62], [55], [59], [62]], lengths: [1300, 500, 500, 1200] }],
    },
    drill: {
      kind: 'lines',
      title: 'Find the chord',
      say: ['Lay the hand on the whole chord before you play its first note. The last lines have a tie above the broken chord.'],
      staves: 'grand',
      fifths: 1,
      lines: ['q G3 B3 D4/b B3', 'q D3 F#3 A3 F#3', 'q C3 E3 G3 E3', 'q G3+B3+D4/b G3 B3 D4/b', 'h. D5~ | h D5 q B4 // q G3 B3 D4 | G3 B3 D4', 'h. G4~ | h G4 q A4 // q C3 E3 G3 | C3 E3 G3'],
    },
    play: { piece: 'app:amazing-grace', hands: 'both', reading: ['app:whole-and-broken'], touch: { kind: 'held' } },
    listenFor: ['Tied notes held, not struck again.', 'The broken chord even, its top note no louder.', LONG],
  },
  {
    id: '3.6',
    stage: 3,
    title: 'Every B a little lower',
    learnt: 'You played in F major with one flat, B flat, over a rocking left hand.',
    teaches: ['one flat'],
    learn: {
      say: [
        'Now a flat in the key signature. It sits on the middle line of the upper staff, the B line. So every B in the piece is B flat, the black key just to its left, which you may know as B.',
        'One flat is always B flat, and it usually means the key of F major. Begin on F and keep the major pattern, and you need just this one black key.',
        'The left hand rocks: a low note on the first beat, then two notes held together for the rest of the bar.',
        'Play this lullaby softly. Brahms wrote it for a friend who had a new baby.',
      ],
      keys: 'Find B flat, the black key to the left of B. Play F, G, A, B flat and C with the right hand, thumb on F. Then rock the left hand: F, and then A and C together.',
      figure: { kind: 'ladder', staves: 'treble', fifths: -1, music: 'q F4 G4 A4 Bb4 C5 D5 E5 F5', from: 65, to: 77, mark: 'B', named: { 65: 'F', 77: 'F' }, alt: 'The scale of F major over its keys. The key signature has one flat, and B, in red, lies on a black key.' },
      hear: [{ label: 'The scale of F major', keys: [[65], [67], [69], [70], [72], [74], [76], [77]], gap: 420 }],
    },
    drill: {
      kind: 'lines',
      title: 'Every B is flat',
      say: ['Lines for the right hand, and the left hand rocking: a low note, then two notes together. The key signature makes every B a B flat.'],
      staves: 'grand',
      fifths: -1,
      lines: ['q F4 G4 A4 Bb4', 'q F3 h A3+C4/b | q C3 h G3+Bb3', 'q D5 C5 Bb4 A4', 'q C3 h G3+Bb3 | q F3 h A3+C4/b', 'q G4 Bb4 D5 C5', 'q F3 h Bb3+D4/b | q F3 h A3+C4/b'],
    },
    play: { piece: 'app:brahms-lullaby', hands: 'both', reading: ['app:in-f'], also: ['app:suvivirsi', 'app:danny-boy'] },
    listenFor: ['Soft throughout, as a lullaby is.', 'The left hand rocking evenly, its first beat gentle.', LONG],
  },
  {
    id: '3.7',
    stage: 3,
    title: 'The darker side',
    learnt: 'You played in A minor, and know what makes a minor key sound darker.',
    learn: {
      say: [
        'Music in a major key sounds bright. There is a darker kind, called minor. The difference you hear most is one note: the third note of the scale is a half step lower.',
        'This song is in A minor. It has no sharps or flats at the start of the line, just like C major. But its home is A. The last low note of the left hand tells you where home is.',
        'One key is borrowed: G sharp. It leans up to A, and makes home feel near. Its sign is not in the key signature, but before the note each time it is needed. A sign like this is called an accidental, and it lasts to the end of its bar, as you know.',
        'The left hand plays a low note, and then the rest of the chord above it.',
      ],
      keys: 'With the left hand, play A, C and E together: the chord of A minor. Then E, G sharp and B, which leans back home. Then A, C and E again.',
      figure: staff('bass', 'w A2+C3+E3 | E3+G#3+B3 | A2+C3+E3', 'The chord of A minor, the chord with G sharp, and A minor again.', { under: ['home', 'leaning', 'home'], point: { 2: 'G sharp' } }),
      hear: [
        { label: 'Home, leaning, home', keys: [[45, 48, 52], [52, 56, 59], [45, 48, 52]], gap: 1100 },
        { label: 'Major, then minor', keys: [[57, 61, 64], [57, 60, 64]], gap: 1300 },
      ],
    },
    drill: {
      kind: 'lines',
      title: 'A and G sharp',
      say: ['Lines in A minor. A sharp sign lasts to the end of its bar, and after the bar line G is plain again.'],
      staves: 'grand',
      lines: ['q A4 G#4 A4 B4', 'q G#4 A4 G#4 A4', 'q A4 G#4 | A4 G4', 'h E3 G#3+B3 | A2 C3+E3', 'q G#4 B4 G#4 | G4', 'h A2 C3+E3 | E3 G#3+B3'],
    },
    play: { piece: 'app:bella-ciao-in-a-minor', hands: 'both', reading: ['app:in-a-minor'] },
    listenFor: ['The low note, then the chord, as two clear sounds.', 'The tune singing over the left hand.', 'The tied note at the end held, not struck again.'],
  },
  {
    id: '3.8',
    stage: 3,
    title: 'The thumb slips under',
    learnt: 'Your thumb passed under to carry a run beyond five keys, over held chords in the left hand.',
    learn: {
      say: [
        'Five fingers reach five keys. To go further without a jump, the thumb passes under the hand.',
        'Play B, C and D with fingers one, two and three. While finger three holds D, the thumb slips under it to E. Now the hand is in a new place, and the run goes on.',
        'On the page you see it in the finger numbers: one, two, three, and then one again, though the notes still go up.',
        'Under the run, the left hand holds chords for a whole bar.',
      ],
      keys: 'Play B, C, D with fingers one, two, three, and pass your thumb under to E. Do it slowly, ten times, until the hand turns smoothly.',
      figure: { kind: 'keyboard', from: 60, to: 83, fingers: { 71: 1, 72: 2, 74: 3, 76: 1, 77: 2, 79: 3 }, named: { 71: 'B', 76: 'E' }, touch: true, alt: 'The thumb passes under: B, C, D with fingers one, two, three, then the thumb on E.' },
      hear: [{ label: 'The run in bar nine', keys: [[71], [72], [74], [76], [77], [79]], gap: 380 }],
      pictures: [{ kind: 'drawing', aspect: [3, 2], drawing: 'thumb-under', shows: 'The right thumb passing under the hand while the third finger holds its key, seen from the left.' }],
    },
    drill: {
      kind: 'lines',
      title: 'Runs past five notes',
      say: ['Each run starts on a different key. Play its first three notes with fingers one, two and three, pass the thumb under to the fourth, and go on.'],
      lines: ['q B4 C5 D5 E5', 'q G4 A4 B4 C5 D5 E5', 'q B4 C5 D5 E5 F5 G5', 'q A4 B4 C5 D5 E5 F5', 'q C5 D5 E5 F5 G5 A5', 'q D5 E5 F5 G5 A5 B5'],
    },
    play: { piece: 'app:swan-lake-theme', hands: 'both', reading: ['app:under-and-on'] },
    listenFor: ['No bump where the thumb passes under.', 'The eighths even above the held chords.', 'The dotted quarters given their full length.'],
  },
  {
    id: '3.9',
    stage: 3,
    title: 'Rocking in six',
    learnt: 'You count six eighths in a bar, and feel them as two beats of three.',
    teaches: ['time 6/8'],
    learn: {
      say: [
        'Look at the lower number of this time signature. It is an eight, so now the eighth note is what we count. The upper number says six of them to a bar.',
        'Count one, two, three, four, five, six, quite quickly, and lean on one and on four. Soon you stop counting to six, and feel two slow beats, each with three quick notes in it. So here the beat you feel is longer than the note the lower number names.',
        'Each slow beat lasts three eighths. That is a dotted quarter note. A dotted half note fills the whole bar. A quarter note is two of the six, and an eighth usually follows it.',
        'It gives the music a lilt, like a boat on the water. Row, row, row your boat.',
      ],
      keys: 'On one key, play six eighths, and make the first and the fourth a little stronger. Then play only those two, each held for three counts.',
      figure: { kind: 'rhythm', time: [6, 8], music: 'e e e q e | q. q.', point: { time: 'six eighths' }, alt: 'Two bars of six eighths: three eighth notes, a quarter and an eighth; two dotted quarter notes. The counts are below.' },
      hear: [{ label: 'Six, felt as two', keys: [[60], [60], [60], [60], [60], [60]], gap: 330, velocity: [98, 60, 60, 90, 60, 60] }],
    },
    drill: {
      kind: 'rhythm',
      title: 'Two beats of three',
      time: [6, 8],
      bank: ['q. q.', 'q e q.', 'e e e e e e', 'h.', 'q e q e', 'e e e q.', 'q. e e e', 'q. q e'],
      fresh: ['q e q.', 'e e e e e e', 'q e q e', 'e e e q.', 'q. e e e', 'q. q e'],
      tempo: 52,
      beat: 1.5,
      say: ['The clicks are the two slow beats, on one and on four. Count the six eighths between them.'],
    },
    play: { piece: 'app:row-your-boat', hands: 'both', reading: ['app:six-in-a-bar'], also: ['app:kesapaiva-kangasalla'] },
    listenFor: ['Two swinging beats to a bar, not six equal ones.', 'The short note after a quarter light.'],
  },
  {
    id: '3.10',
    stage: 3,
    title: 'Three share a beat',
    learnt: 'You played triplets, three even notes in one beat.',
    teaches: ['triplet'],
    learn: {
      say: [
        'Two eighth notes share a beat. Sometimes three notes share it instead. We call them a triplet.',
        'On the page they look like three eighth notes joined by a beam, with a small three over or under them. The three is not a finger number. It says: three in the time of two. In a long run of triplets, the three is often dropped after the first bar.',
        'In six eight every beat has three notes, and no sign is needed. A triplet is a visitor from there in music that counts in twos.',
        'Say a word of three even syllables on the beat: straw ber ry.',
      ],
      keys: 'On one key, play a quarter note, then a triplet, then a quarter note, then a triplet. Say: one, straw ber ry, three, straw ber ry.',
      figure: { kind: 'rhythm', time: [4, 4], music: 'q e e 3e q', point: { 2: 'two', 4: 'three' }, alt: 'A quarter note, two eighth notes, a triplet and a quarter note: one, two and three notes in a beat.' },
      hear: [{ label: 'One, two, three in a beat', keys: [[60], [60], [60], [60], [60], [60], [60]], lengths: [840, 420, 420, 280, 280, 280, 800] }],
    },
    drill: {
      kind: 'rhythm',
      title: 'Threes among twos',
      time: [4, 4],
      bank: ['q q q q', 'q q 3e q', '3e 3e h', 'q 3e q q', 'q 3e q 3e', 'q e e 3e q', 'h 3e q', 'h h'],
      fresh: ['q q 3e q', '3e 3e h', 'q 3e q q', 'q 3e q 3e', 'q e e 3e q', 'h 3e q'],
      tempo: 56,
      say: ['Keep the three notes of a triplet even, and land on the next click exactly.'],
    },
    play: { piece: 'app:jesu-joy', hands: 'both', reading: ['app:threes-and-twos'] },
    listenFor: ['The three notes even, none of them late.', 'The bass walking calmly under them.', 'The beat the same with two notes and with three.'],
  },
  {
    id: '3.14',
    stage: 3,
    title: 'New tunes, new black keys',
    learnt: 'You read new tunes in F major and in D major, and in bars of three.',
    learn: {
      say: [
        'Once more, tunes that nobody has played before. This time the key signature matters in every bar.',
        'Before each card, say to yourself which letters are changed. One flat: B. Two sharps: F and C. Find those black keys under your hands before you begin.',
        'Then look for shapes. A run by steps. A broken chord. A bar that comes again. One look takes in the whole shape, and leaves time to look ahead.',
        'Read something new every day, a few lines, always easier than what you are learning. Nothing else makes you a reader as surely.',
      ],
      keys: 'For the first drill, put the right thumb on the F above middle C, and the left little finger on the F below it. For the second, the right thumb on D, and the left little finger on the D below.',
      figure: staff('grand', 'q F4 A4 C5 A4 | h Bb4 G4 // w F3 | h Bb3 C4', 'Two bars in F major, with what to look for: one flat, a broken chord, and the hands together.', { fifths: -1, time: [4, 4], point: { signature: 'every B is B flat', 1: 'a broken chord' }, together: true, oneLine: true }),
    },
    drill: [
      {
        kind: 'cards',
        title: 'Cards in F major',
        time: [4, 4],
        fifths: -1,
        say: ['New each time, for both hands, with one flat.'],
        card: { hands: 'both', right: 'F4 G4 A4 Bb4 C5', left: 'F3 G3 A3 Bb3 C4', bars: ['q q q q', 'q q h', 'h q q', 'q e e q q', 'q. e h', 'h. q'], under: ['w', 'h h'], home: 'F' },
      },
      {
        kind: 'cards',
        title: 'Cards in D major',
        time: [3, 4],
        fifths: 2,
        say: ['Three beats in a bar now, and two sharps. With the hands in this place, only F sharp comes up.'],
        card: { hands: 'both', right: 'D4 E4 F#4 G4 A4', left: 'D3 E3 F#3 G3 A3', bars: ['q q q', 'h q', 'h.', 'q e e q', 'q. e q'], under: ['h.', 'h q'], home: 'D' },
      },
    ],
  },
]));
