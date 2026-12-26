/**
 * *A century of piano*: the course's section beside its stages, as data like the rest of it
 * (src/course/course.js, which puts it last). Twelve chapters, one to a style of music, six from
 * before 1940 and six from after. Each names a real piece, whose year stands before its title and
 * puts it in its place (`year`), says what to listen for in it and where it can be heard, and has
 * a piece to play. The first says what the section is, and the last closes it. The ids are those
 * of the plan, with gaps: ticks are kept by them, and an id is not given again.
 *
 * Where the real piece is free of rights the player plays it, or its beginning made easier; where
 * it is not, a piece written for the app in the same style (tools/modern-pieces.js), and the page
 * says so. Nothing of a protected piece is quoted, neither its tune nor its accompaniment.
 *
 * The section can be opened on any day, so the pieces are met with every aid, and a chapter is
 * done once its piece has been played to its end (`apart`, src/course/course.js). The last words of
 * its text say what the piece asks and in which stage the course gets there: with the step of
 * `reach`, whose Done page names the chapter in turn.
 *
 * The addresses of the recordings are those of the artist, the label, the concert promoter or the
 * channel kept for the artist's label (docs/course/PLAN.md, *A century of piano*).
 *
 * Draft for review: not read by a pianist (docs/course/PLAN.md, *Where this stands*).
 *
 * Pure module: data only.
 */

/** @typedef {import('./course.js').Figure} Figure */
/** @typedef {import('./course.js').Recording} Recording */
/** @typedef {import('./course.js').Step} Step */

/** An engraved figure (tools/course-figures-list.js). @param {string} name @param {string} alt what it shows @returns {Figure} */
const bars = (name, alt) => ({ kind: 'engraved', name, alt });
/** A recording to listen to. @param {string} label what it is, and who plays @param {string} video its name at the place it is kept @returns {Recording} */
const heard = (label, video) => ({ label, url: `https://www.youtube.com/watch?v=${video}` });

/** In the order of the years. */
export const CENTURY = Object.freeze(/** @type {Step[]} */ ([
  {
    id: '11.2',
    stage: 11,
    year: 1902,
    reach: '4.5',
    title: 'A march with a limp',
    learnt: 'You know what makes ragtime: a left hand that marches, and a right hand that lands between its steps.',
    learn: {
      say: [
        'This is a walk through a hundred years of piano music, alongside the course. Take its chapters on any day, in any order. The last lines of a chapter say what its piece asks of you. Its tick means you have played the piece to the end.',
        'Around nineteen hundred, Black pianists in the American South and Midwest take the march and tear up its rhythm. They call it ragtime, ragged time.',
        'The left hand marches: a low note, a chord, a low note, a chord. The right hand plays its strong notes just before or just after the march. That pull between the hands is the whole joke, and the whole joy.',
        'Scott Joplin publishes The Entertainer in nineteen hundred and two. He writes “not fast” over it. He means it.',
        'You play the first tune, made easier: single notes in the right hand, while the left leaps from a low note to a chord and back. The course gets you there in stage four, Both hands have a tune. The whole piece comes in stage nine.',
      ],
      keys: 'Tap a steady beat with your left hand on your knee. Say the right hand’s rhythm over it before you play a note.',
      figure: bars('century-ragtime', 'The first bars of the tune: the right hand’s long notes begin between the beats of the left hand.'),
      recordings: [heard('The Entertainer, Joshua Rifkin', '3Hp1Y8R_dCw')],
    },
    play: { piece: 'app:entertainer-made-easy', hands: 'both', also: ['app:joplin-the-entertainer', 'app:joplin-maple-leaf-rag'] },
    teaches: ['upbeat'],
    listenFor: ['The left hand never hurries, whatever the right hand does.', 'The long notes between the beats a little stronger.'],
  },
  {
    id: '11.3',
    stage: 11,
    year: 1905,
    reach: '6.4',
    title: 'A chord is a colour',
    learnt: 'You know how Debussy uses the piano: for colour and light, with chords that do not have to go anywhere.',
    learn: {
      say: [
        'In Paris, Claude Debussy asks a new question. What if a chord is not a step on the way home, but simply a beautiful colour?',
        'He lets notes ring into each other under the pedal. He hides the beat, so that the music seems to float. Later, jazz pianists and film composers learn their chords from him.',
        'Clair de lune means moonlight. It is published in nineteen hundred and five. Listen to how long you must wait before you can feel the beat.',
        'You play the beginning, made easier and put into C. It is slow. It asks for two notes struck as one, very softly, and for a clean change of the pedal. The course gets you there in stage six, Colours and the pedal. The whole piece comes in stage ten.',
      ],
      keys: 'Put the pedal down, play two notes together, softly, and listen until they are gone. Now play the first bar in the same sound.',
      figure: bars('century-moonlight', 'The first bars: two notes together, coming in after the beat, over long low notes.'),
      recordings: [heard('Clair de lune, Seong-Jin Cho', '97_VJve7UVc')],
    },
    play: { piece: 'app:moonlight-made-easy', hands: 'both', free: true, also: ['app:debussy-clair-de-lune', 'app:debussy-arabesque-1'] },
    teaches: ['time 9/8', 'left hand in the treble clef'],
    listenFor: ['The upper note a shade louder than the one beneath it.', 'No bump where a new bar begins.'],
  },
  {
    id: '11.4',
    stage: 11,
    year: 1911,
    reach: '6.6',
    title: 'Music without a home',
    learnt: 'You have heard music without a key, where every note has to matter on its own.',
    learn: {
      say: [
        'Every piece so far has a home, one note where the music comes to rest. In Vienna, Arnold Schönberg takes the home away.',
        'This piece, from nineteen eleven, has nine bars. Two soft chords come and go like bells, and between them there are a few notes, hardly a tune. He is said to have written it after the funeral of his friend, the composer Gustav Mahler.',
        'Over the notes he writes, in German: very slow. And before the tune: with very tender expression. Twice he writes the letter p four times: as soft as you can play.',
        'It can sound cold at first. Do not look for a tune. Listen to the chords ring, and to the silence around them.',
        'Horror films and thrillers have used this language ever since. You know it better than you think.',
        'You play the real piece. The notes are few, and there is time to find them. But the right hand reaches a ninth, and every sound must be soft. The course gets you there in stage six, Colours and the pedal.',
      ],
      keys: 'Play the first chord, and let it ring while the second one comes in beneath it. Count, and do not hurry. The waiting is the music.',
      figure: bars('century-bells', 'The first bars: a high chord held long, and a lower one that comes in under it.'),
      recordings: [heard('Six Little Piano Pieces, number six, Maurizio Pollini', '_H0MAbiirVE')],
    },
    play: { piece: 'app:schoenberg-op19-6', hands: 'both', free: true },
    teaches: ['pppp', '“sehr langsam”', '“mit sehr zartem ausdruck”'],
    listenFor: ['The three notes of a chord struck as one.', 'How soft you can play and still have every note sound.'],
  },
  {
    id: '11.5',
    stage: 11,
    year: 1914,
    reach: '6.2',
    title: 'Call, call and answer',
    learnt: 'You know the shape of the blues: twelve bars, a line, the same line again, and an answer.',
    learn: {
      say: [
        'The blues grows out of the songs of Black Americans, long before anyone prints it. In nineteen fourteen W. C. Handy publishes the St. Louis Blues, and the word goes round the world.',
        'Most often a blues has twelve bars and three chords. The singer sings a line, sings it again, and then answers it.',
        'The blue notes are what you remember. The third is pushed down, somewhere between major and minor. A piano cannot bend a note, so it crushes two keys together.',
        'You play a new blues, made for this course in the old shape. Count the twelve bars as they go by. The same twelve bars carry boogie and rock and roll. The left hand goes down for a low note and back, slowly, while the right hand sings. The course gets you there in stage six, Colours and the pedal.',
      ],
      keys: 'Play E flat and slide into E with C and G around them. That small crush is the blues.',
      figure: bars('century-blues', 'Two bars: the call of the right hand, and a slow pulse of chords in the left.'),
      recordings: [heard('St. Louis Blues, Bessie Smith with Louis Armstrong', 'cwRbsULaQIo')],
    },
    play: { piece: 'app:empty-street-blues', hands: 'both' },
    teaches: ['time 12/8'],
    listenFor: ['The answer sounds like an answer, not like a third call.', 'Four slow beats in a bar, each of them rolling in three.'],
  },
  {
    id: '11.7',
    stage: 11,
    year: 1926,
    reach: '7.3',
    title: 'The blues puts on a suit',
    learnt: 'You have heard jazz and concert music in one piece.',
    learn: {
      say: [
        'George Gershwin writes songs for Broadway and wants the concert hall too. He sees no reason to choose.',
        'In nineteen twenty-six he plays his own preludes in New York. The second one is a blues, and he calls it a kind of lullaby. The left hand rocks slowly from side to side. Over it the right hand sings, late and lazy, with the blue notes you met before.',
        'Everything is written down, as in Chopin. Yet it must sound as if you had just thought of it.',
        'You play the beginning, made easier and put into A minor. The left hand has two notes at a time and must rock by itself, while the tune comes in where it likes. The course gets you there in stage seven, Longer stories.',
      ],
      keys: 'Rock the left hand alone, legato, which means joined, until you no longer think about it. Only then add the tune. A short line by a note asks for its full length.',
      figure: bars('century-gershwin', 'Three bars: the left hand rocks in two notes to a beat, and the tune comes in over it, late.'),
      recordings: [heard('Prelude number two, Isata Kanneh-Mason', '5Umd9KBlHqs')],
    },
    play: { piece: 'app:gershwin-made-easy', hands: 'both', free: true },
    teaches: ['“legato”', 'tenuto'],
    listenFor: ['The left hand as quiet as a rocking chair.', 'The tune a little late, never early.'],
  },
  {
    id: '11.9',
    stage: 11,
    year: 1939,
    reach: '5.5',
    title: 'Walk the bass, swing it',
    learnt: 'You know what makes music swing: long and short eighths, over a bass that walks a note to every beat.',
    learn: {
      say: [
        'In the nineteen thirties jazz is the pop music of the day, and people dance to big bands. The word for it is swing.',
        'Two things make it swing. The eighths are not even: the first is long, the second short. And the bass walks, one note to every beat, always on its way to the next chord.',
        'Billy Strayhorn writes Take the A Train in nineteen thirty-nine. The title comes from the directions to Duke Ellington’s house in Harlem.',
        'You play a new tune in the same shape: a tune, the tune again, something else, and the tune once more. Songs were built like that for thirty years. The left hand has a new note on every beat. The course gets you there in stage five, Smooth and quick.',
      ],
      keys: 'Walk the left hand alone. Then say long, short, long, short over it, and let the right hand say it too.',
      figure: bars('century-swing', 'Two bars: a long and a short note to a beat in the right hand, four walking notes in the left.'),
      recordings: [heard('Take the A Train, Duke Ellington and his orchestra', 'qj7qPypCX6w')],
    },
    play: { piece: 'app:late-for-the-tram', hands: 'both' },
    listenFor: ['A bass that leads forward, each note joined to the next.', 'The short notes light, and late.'],
  },
  {
    id: '11.10',
    stage: 11,
    year: 1957,
    reach: '7.1',
    title: 'Hands as drums',
    learnt: 'You know what rock and roll did to the piano: the blues, faster, straight and loud.',
    learn: {
      say: [
        'In the barrooms of Chicago the blues had become boogie-woogie: the same twelve bars, over a left hand that never stops. In the fifties it speeds up, meets country music, and frightens parents. The guitar gets most of the attention. But Little Richard and Jerry Lee Lewis do it at the piano, often standing up.',
        'Listen to Great Balls of Fire, from nineteen fifty-seven. The piano does not accompany. It hammers, the same chord again and again, and it slides down the keys with the back of the hand.',
        'The swing is gone: the eighths run even now, and they push.',
        'Yours is a new piece. Underneath it you will find twelve bars and three chords, your old friend the blues. Both hands go in quick eighths, with hardly a rest for the left. The course gets you there in stage seven, Longer stories.',
      ],
      keys: 'Repeat the first chord with a loose wrist, small and fast. If your arm gets tired, stop and shake it out. Never play on with a tight arm.',
      figure: bars('century-rock', 'Two bars: the left hand drives in even eighths, and the right hand strikes the same chord again and again.'),
      recordings: [heard('Great Balls of Fire, Jerry Lee Lewis', 'DA52eqewNSg')],
    },
    play: { piece: 'app:saturday-engine', hands: 'both' },
    listenFor: ['Even eighths, like an engine.', 'A loose wrist, from the first bar to the last.'],
  },
  {
    id: '11.11',
    stage: 11,
    year: 1962,
    reach: '7.6',
    title: 'Ahead of the beat',
    learnt: 'You know bossa nova: soft chords that come a little early, and a tune that takes its time.',
    learn: {
      say: [
        'Around nineteen sixty young musicians in Rio de Janeiro take the samba, a street dance with a hundred drums, and play it in a living room, quietly.',
        'They call it bossa nova, the new way. The chords are rich, as in Debussy and in jazz. They come just ahead of the beat, so that the music leans forward without getting louder.',
        'Antônio Carlos Jobim writes The Girl from Ipanema in nineteen sixty-two. Listen to how little the singer does, and how much you hear.',
        'You play a new bossa nova, made for the app. The left hand leaps softly from the bass to a chord that comes early, and the right hand must not hurry after it. The course gets you there in stage seven, Longer stories.',
      ],
      keys: 'Play the left hand alone. Count four, and put the second chord in just before three.',
      figure: bars('century-bossa', 'Two bars: the left hand’s second chord comes an eighth before the third beat.'),
      recordings: [heard('The Girl from Ipanema, Stan Getz and Astrud Gilberto', 's61-e29Vr6Q')],
    },
    play: { piece: 'app:late-ferry', hands: 'both' },
    listenFor: ['Everything soft, and nothing sleepy.', 'The bass exactly on the beat, the chords just before it.'],
  },
  {
    id: '11.12',
    stage: 11,
    year: 1970,
    reach: '6.3',
    title: 'Four chords and a song',
    learnt: 'You know how a pop ballad is made: four chords that go round, a verse, and a refrain that opens up.',
    learn: {
      say: [
        'In nineteen seventy the Beatles release Let It Be. It begins with the piano alone, plain chords, one to a beat, as in a church. Then a voice comes in.',
        'Four chords go round under it. They, or their cousins, have carried hundreds of songs since. The art is not in the chords. It is in knowing when to hold back and when to open up.',
        'The verse is low and thin. The refrain goes higher, the chords grow full, and everybody sings.',
        'You play a new song without words. The verse, the refrain and the verse again. In the refrain the right hand has two notes at a time, and the pedal changes in every bar. The course gets you there in stage six, Colours and the pedal.',
      ],
      keys: 'With your left hand find the low notes of the first line: G, F sharp, E and C. Each stands for a chord. Play them round and round, and hum anything over them. That is how songs are written.',
      figure: bars('century-ballad', 'Two bars of the refrain: full chords, one to a beat, with the tune on top.'),
      recordings: [heard('Let It Be, The Beatles', 'CGj85pVzRJs')],
    },
    play: { piece: 'app:the-light-left-on', hands: 'both' },
    listenFor: ['The refrain clearly bigger than the verse.', 'The top note of each chord sings.'],
  },
  {
    id: '11.13',
    stage: 11,
    year: 1974,
    reach: '5.3',
    title: 'Three, three and two',
    learnt: 'You know the beat of the new tango: eight eighths counted as three, three and two.',
    learn: {
      say: [
        'The tango comes from the harbour of Buenos Aires. Astor Piazzolla grows up far from it, in New York, where his father plays tango records. He studies Bach and jazz, and builds a new tango that is made for listening. Many of the old dancers are angry with him.',
        'His engine is one rhythm. A bar has eight eighths. He does not divide them into four and four, but into three, three and two.',
        'Libertango, from nineteen seventy-four, runs on it from the first bar to the last. The name joins two Spanish words: freedom and tango.',
        'You play a new tango on the same beat. Pop songs of today are full of it too. The left hand counts three, three and two, while the right often comes in after it. The course gets you there in stage five, Smooth and quick.',
      ],
      keys: 'Clap while you count aloud: one two three, one two three, one two. Clap only on the ones. Then play the left hand like that.',
      figure: bars('century-tango', 'Two bars: the left hand has two notes of three eighths and one of two.'),
      recordings: [heard('Libertango, Astor Piazzolla', 'yvtpT1ARF1o')],
    },
    play: { piece: 'app:corner-of-two-streets', hands: 'both' },
    listenFor: ['Three, three, two in every bar, even where the right hand sings.', 'Accents that bite, and a middle part that does not.'],
  },
  {
    id: '11.15',
    stage: 11,
    year: 1981,
    reach: '6.8',
    title: 'One note changes',
    learnt: 'You know how minimal music works: a small figure goes round, and the ear waits for one note to change.',
    learn: {
      say: [
        'In New York some composers are tired of music that nobody can follow. Steve Reich and Philip Glass begin again with very little: a few notes, repeated.',
        'At first nothing seems to happen. Then one note changes, and it feels like an event.',
        'Opening, by Glass, is the first piece on his record Glassworks, from the early eighties. The right hand goes in threes while the left goes in twos, so the pattern shimmers.',
        'In your new piece the wheel has four notes at first. In the middle it has three, while you still count four in a bar. So it begins each bar in a different place. The notes lie well under the hand. They must all sound alike. The course gets you there in stage six, Colours and the pedal.',
      ],
      keys: 'Play the first wheel until your fingers do it by themselves. Then change one note, and hear the whole room change colour.',
      figure: bars('century-wheels', 'Three bars: the same figure of four notes, and in the last bar one of its notes is new.'),
      recordings: [heard('Glassworks, Opening', '1P0SW0VskaQ')],
    },
    play: { piece: 'app:small-wheels', hands: 'both' },
    listenFor: ['Every note as loud as the one before it.', 'The one note that is new.'],
  },
  {
    id: '11.16',
    stage: 11,
    year: 2001,
    reach: '6.5',
    title: 'Film without a picture',
    learnt: 'You have walked a hundred years, from ragtime to the quiet piano of films, and heard old ideas come back.',
    learn: {
      say: [
        'In two thousand and one a French film sends thousands of people to the piano. In Amélie, Yann Tiersen plays a small piece in a minor key: a pattern in the left hand, and above it a tune a child could sing.',
        'It has the pattern of Bach, the repetition of Glass and the sadness of Chopin. Much of the piano music people play today is made like this. A hundred years on, the old ideas are all still there, and this walk ends with them.',
        'It is not hard to play the notes. It is hard to make the fourth time different from the first. Play it softer, or slower, or hold one note a little longer.',
        'You play a new piece in this style, made for the app. The left hand never rests and must stay under the tune, and the pedal changes in every bar. The course gets you there in stage six, Colours and the pedal.',
      ],
      keys: 'Play the left hand of the first four bars, changing the pedal at every bar. Then say one short thing over it with the right hand.',
      figure: bars('century-film', 'Two bars: a left hand that rocks in eighths, and a few slow notes over it.'),
      recordings: [heard('Comptine d’un autre été, Yann Tiersen', 'znfYwABeSZ0')],
    },
    play: { piece: 'app:first-snow', hands: 'both' },
    listenFor: ['The left hand in the background, like rain on a window.', 'A different colour each time the tune comes back.'],
  },
]));
