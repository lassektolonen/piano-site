/**
 * The pieces that come with the app, in `/scores`: public domain works, files under an open
 * licence, or self-made (CLAUDE.md); where each comes from, and by whose word, stands in
 * `scores/README.md`. What the contents page says of each stands here, so that the page needs
 * no file to list them; a unit test holds every line against its file.
 *
 * They are ordered as a library that begins at the beginning: five levels, from a
 * tune of three notes for one hand to pieces as their composers wrote them, and within a
 * level the order in which to take them. The levels are this project's own judgement, not a
 * syllabus's grades.
 *
 * Each file is addressed beside this module, which is how the service worker's list and the
 * published site find it (tests/sw.test.js, tools/site.js).
 */

/**
 * @typedef {Object} BundledPiece
 * @property {string} id         `app:` and the file's name without its ending
 * @property {string} title
 * @property {string} composer
 * @property {number} bars       numbered bars; a pickup bar is not counted
 * @property {number} level      1 to 5 (`LEVELS`); 0: one of the app's own studies, made to test it
 * @property {string} [teaches]  in the first two levels: what is new in this piece, in a few words
 * @property {string} url
 */

/**
 * @typedef {Object} Level
 * @property {number} level
 * @property {string} numeral   as a book numbers its parts; none for the app's studies
 * @property {string} name
 * @property {string} note      what the level is, in a line
 */

/** @type {readonly Level[]} in the order of the contents page */
export const LEVELS = Object.freeze([
  { level: 1, numeral: 'I', name: 'First steps', note: 'One hand, then two, the fingers in one place. Tunes set for this app, in the order to take them.' },
  { level: 2, numeral: 'II', name: 'Easy', note: 'Both hands together over a simple left hand; the first sharps and flats.' },
  { level: 3, numeral: 'III', name: 'Easy classics', note: 'Short pieces as their composers wrote them.' },
  { level: 4, numeral: 'IV', name: 'Intermediate', note: 'Longer pieces, more keys, the pedal.' },
  { level: 5, numeral: 'V', name: 'Advanced', note: 'Two voices at once, speed, wide chords.' },
  { level: 0, numeral: '', name: 'The app’s studies', note: 'Made to test the app: repeats and endings, grace notes, a coda.' },
]);

/** @type {BundledPiece} the piece a new visitor sees */
export const FIRST_PIECE = { id: 'app:menuet-in-g', title: 'Menuet', composer: 'Christian Petzold', bars: 32, level: 3, url: new URL('../../scores/menuet-in-g.musicxml', import.meta.url).href };

/** @type {readonly BundledPiece[]} level by level, each in the order to take its pieces */
export const BUNDLED = Object.freeze([
  { id: 'app:hot-cross-buns', title: 'Hot Cross Buns', composer: 'Traditional', bars: 16, level: 1, teaches: 'three notes, each hand alone', url: new URL('../../scores/hot-cross-buns.musicxml', import.meta.url).href },
  { id: 'app:mary-had-a-little-lamb', title: 'Mary Had a Little Lamb', composer: 'Traditional', bars: 8, level: 1, teaches: 'the right hand alone: four notes and a skip', url: new URL('../../scores/mary-had-a-little-lamb.musicxml', import.meta.url).href },
  { id: 'app:au-clair-de-la-lune', title: 'Au clair de la lune', composer: 'Traditional', bars: 16, level: 1, teaches: 'both thumbs on middle C; the tune passes from hand to hand', url: new URL('../../scores/au-clair-de-la-lune.musicxml', import.meta.url).href },
  { id: 'app:ukko-nooa', title: 'Ukko Nooa', composer: 'Carl Michael Bellman', bars: 12, level: 1, teaches: 'hands together: one held note under each bar', url: new URL('../../scores/ukko-nooa.musicxml', import.meta.url).href },
  { id: 'app:lightly-row', title: 'Lightly Row', composer: 'Traditional', bars: 16, level: 1, teaches: 'all five fingers, steps and skips, over held notes', url: new URL('../../scores/lightly-row.musicxml', import.meta.url).href },
  { id: 'app:kuckuck', title: 'Kuckuck, Kuckuck', composer: 'Traditional', bars: 12, level: 1, teaches: 'three beats in a bar; rests', url: new URL('../../scores/kuckuck.musicxml', import.meta.url).href },
  { id: 'app:twinkle-twinkle', title: 'Twinkle, Twinkle, Little Star', composer: 'Traditional', bars: 12, level: 1, teaches: 'the hand opens to a sixth; the left hand changes in mid-bar', url: new URL('../../scores/twinkle-twinkle.musicxml', import.meta.url).href },
  { id: 'app:when-the-saints', title: 'When the Saints Go Marching In', composer: 'Traditional', bars: 15, level: 1, teaches: 'a new place for the hands, one sharp, an upbeat', url: new URL('../../scores/when-the-saints.musicxml', import.meta.url).href },
  { id: 'app:jingle-bells', title: 'Jingle Bells', composer: 'James Lord Pierpont', bars: 16, level: 1, teaches: 'dotted quarter notes and eighths', url: new URL('../../scores/jingle-bells.musicxml', import.meta.url).href },
  { id: 'app:ode-to-joy-five-finger', title: 'Ode to Joy in C', composer: 'Ludwig van Beethoven', bars: 16, level: 1, teaches: 'a long tune in one place of the hand', url: new URL('../../scores/ode-to-joy-five-finger.musicxml', import.meta.url).href },
  { id: 'app:ode-to-joy-in-g', title: 'Ode to Joy in G', composer: 'Ludwig van Beethoven', bars: 16, level: 2, teaches: 'chords of three notes in the left hand', url: new URL('../../scores/ode-to-joy-in-g.musicxml', import.meta.url).href },
  { id: 'app:scarborough-fair', title: 'Scarborough Fair', composer: 'Traditional', bars: 16, level: 2, teaches: 'held fifths; the right hand changes its place', url: new URL('../../scores/scarborough-fair.musicxml', import.meta.url).href },
  { id: 'app:oh-susanna', title: 'Oh! Susanna', composer: 'Stephen Foster', bars: 16, level: 2, teaches: 'two sharps; a bass of half notes', url: new URL('../../scores/oh-susanna.musicxml', import.meta.url).href },
  { id: 'app:happy-birthday-to-you', title: 'Happy Birthday to You', composer: 'Mildred J. Hill and Patty Hill', bars: 16, level: 2, teaches: 'a dotted rhythm, a leap of an octave, a waltz bass', url: new URL('../../scores/happy-birthday-to-you.musicxml', import.meta.url).href },
  { id: 'app:amazing-grace', title: 'Amazing Grace', composer: 'Traditional', bars: 16, level: 2, teaches: 'broken chords in the left hand; ties', url: new URL('../../scores/amazing-grace.musicxml', import.meta.url).href },
  { id: 'app:brahms-lullaby', title: 'Lullaby', composer: 'Johannes Brahms', bars: 16, level: 2, teaches: 'one flat; a rocking left hand', url: new URL('../../scores/brahms-lullaby.musicxml', import.meta.url).href },
  { id: 'app:bella-ciao-in-a-minor', title: 'Bella ciao', composer: 'Traditional', bars: 16, level: 2, teaches: 'a minor key; the bass, then the chord', url: new URL('../../scores/bella-ciao-in-a-minor.musicxml', import.meta.url).href },
  { id: 'app:swan-lake-theme', title: 'Theme from Swan Lake', composer: 'Pyotr Ilyich Tchaikovsky', bars: 16, level: 2, teaches: 'runs of eighths over held chords; the thumb passes under', url: new URL('../../scores/swan-lake-theme.musicxml', import.meta.url).href },
  { id: 'app:danny-boy', title: 'Danny Boy', composer: 'Traditional', bars: 16, level: 2, teaches: 'a tune of an octave and a half: the hand moves at the long notes', url: new URL('../../scores/danny-boy.musicxml', import.meta.url).href },
  FIRST_PIECE,
  { id: 'app:musette-in-d', title: 'Musette in D major', composer: 'Anonymous', bars: 20, level: 3, url: new URL('../../scores/musette-in-d.musicxml', import.meta.url).href },
  { id: 'app:menuet-in-g-minor', title: 'Menuet in G minor', composer: 'Christian Petzold', bars: 32, level: 3, url: new URL('../../scores/menuet-in-g-minor.musicxml', import.meta.url).href },
  { id: 'app:tchaikovsky-old-french-song', title: 'Old French Song', composer: 'Pyotr Ilyich Tchaikovsky', bars: 32, level: 3, url: new URL('../../scores/tchaikovsky-old-french-song.musicxml', import.meta.url).href },
  { id: 'app:burgmuller-la-candeur', title: 'La candeur', composer: 'Friedrich Burgmüller', bars: 23, level: 3, url: new URL('../../scores/burgmuller-la-candeur.musicxml', import.meta.url).href },
  { id: 'app:burgmuller-arabesque', title: 'L’Arabesque', composer: 'Friedrich Burgmüller', bars: 33, level: 3, url: new URL('../../scores/burgmuller-arabesque.musicxml', import.meta.url).href },
  { id: 'app:clementi-sonatina-op36-1', title: 'Sonatina in C major, 1st movement', composer: 'Muzio Clementi', bars: 38, level: 3, url: new URL('../../scores/clementi-sonatina-op36-1.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-7', title: 'Prelude in A major', composer: 'Frédéric Chopin', bars: 16, level: 4, url: new URL('../../scores/chopin-prelude-op28-7.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-20', title: 'Prelude in C minor', composer: 'Frédéric Chopin', bars: 13, level: 4, url: new URL('../../scores/chopin-prelude-op28-20.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-4', title: 'Prelude in E minor', composer: 'Frédéric Chopin', bars: 25, level: 4, url: new URL('../../scores/chopin-prelude-op28-4.musicxml', import.meta.url).href },
  { id: 'app:bach-prelude-in-c', title: 'Prelude in C major', composer: 'Johann Sebastian Bach', bars: 35, level: 4, url: new URL('../../scores/bach-prelude-in-c.musicxml', import.meta.url).href },
  { id: 'app:burgmuller-ballade', title: 'Ballade', composer: 'Friedrich Burgmüller', bars: 96, level: 4, url: new URL('../../scores/burgmuller-ballade.musicxml', import.meta.url).href },
  { id: 'app:satie-gymnopedie-1', title: 'Gymnopédie No. 1', composer: 'Erik Satie', bars: 47, level: 4, url: new URL('../../scores/satie-gymnopedie-1.musicxml', import.meta.url).href },
  { id: 'app:fur-elise', title: 'Für Elise', composer: 'Ludwig van Beethoven', bars: 103, level: 4, url: new URL('../../scores/fur-elise.musicxml', import.meta.url).href },
  { id: 'app:brahms-waltz-op39-15', title: 'Waltz in A-flat major', composer: 'Johannes Brahms', bars: 44, level: 5, url: new URL('../../scores/brahms-waltz-op39-15.musicxml', import.meta.url).href },
  { id: 'app:bach-invention-8', title: 'Invention No. 8 in F major', composer: 'Johann Sebastian Bach', bars: 34, level: 5, url: new URL('../../scores/bach-invention-8.musicxml', import.meta.url).href },
  { id: 'app:mozart-rondo-alla-turca', title: 'Rondo alla Turca', composer: 'Wolfgang Amadeus Mozart', bars: 128, level: 5, url: new URL('../../scores/mozart-rondo-alla-turca.mxl', import.meta.url).href },
  { id: 'app:study-in-f', title: 'Study in F', composer: 'Test piece', bars: 16, level: 0, url: new URL('../../scores/study-in-f.musicxml', import.meta.url).href },
  { id: 'app:study-in-d', title: 'Study in D', composer: 'Test piece', bars: 8, level: 0, url: new URL('../../scores/study-in-d.musicxml', import.meta.url).href },
]);

/** @param {string | null} id */
export const bundledPiece = (id) => BUNDLED.find((piece) => piece.id === id) ?? null;
