/**
 * The pieces that come with the app, in `/scores`: public domain works, files under an open
 * licence, or self-made (CLAUDE.md); where each comes from, and by whose word, stands in
 * `scores/README.md`. What the contents page says of each stands here, so that the page needs
 * no file to list them; a unit test holds every line against its file.
 *
 * They are ordered as a library that begins at the beginning: six levels, from a
 * tune of three notes for one hand to whole movements of the concert repertoire, and within a
 * level the order in which to take them. The levels are this project's own judgement, not a
 * syllabus's grades.
 *
 * What stands in a level is music people hear today, the first tunes of a beginner, and long
 * pieces to practise (docs/UI.md §8, *The collection*). The songs of a country have a list of
 * their own, which the player chooses in Settings (`COUNTRIES`). Pieces that only the course
 * needs are in neither: they are played from its lessons, and once played stand among what was
 * played recently.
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
 * @property {number} level      1 to 6 (`LEVELS`); 0: one of the app's own studies, made to test it
 * @property {CountryId | 'course'} [list]   the list that has it in place of its level's: a country's; `course`: none, it is played from a lesson
 * @property {string} url
 */

/** @typedef {'suomi' | 'slovensko'} CountryId */

/**
 * @typedef {Object} Country   whose songs are a list of their own
 * @property {CountryId} id
 * @property {string} name      as the country calls itself
 */

/**
 * @typedef {Object} Level
 * @property {number} level
 * @property {string} numeral   as a book numbers its parts; none for the app's studies
 * @property {string} name
 */

/** @type {readonly Level[]} in the order of the contents page */
export const LEVELS = Object.freeze([
  { level: 1, numeral: 'I', name: 'First steps' },
  { level: 2, numeral: 'II', name: 'Easy' },
  { level: 3, numeral: 'III', name: 'Early intermediate' },
  { level: 4, numeral: 'IV', name: 'Intermediate' },
  { level: 5, numeral: 'V', name: 'Advanced' },
  { level: 6, numeral: 'VI', name: 'Concert pieces' },
  { level: 0, numeral: '', name: 'The app’s studies' },
]);

/** @type {readonly Country[]} in the order of their names in the Library's list, after *The collection* */
export const COUNTRIES = Object.freeze([
  { id: 'suomi', name: 'Suomi' },
  { id: 'slovensko', name: 'Slovensko' },
]);

/** What the lists say for what a file of the app's own has in its composer's place, where that is no name. @type {Readonly<Record<string, string>>} */
const OWN = Object.freeze({ 'Made for this app': 'soivafermata', 'Test piece': 'Exercise' });

/**
 * Who a piece is by, as the lists say it. One without a composer says what it is, *Traditional*
 * or *Exercise*, and one made for the app names the app.
 * @param {string} composer   as the file has it
 */
export const composerText = (composer) => (Object.hasOwn(OWN, composer) ? /** @type {string} */ (OWN[composer]) : composer);

/** @type {readonly BundledPiece[]} level by level, each in the order to take its pieces */
export const BUNDLED = Object.freeze([
  { id: 'app:five-fingers', title: 'Five Fingers', composer: 'Exercise', bars: 8, level: 1, url: new URL('../../scores/five-fingers.musicxml', import.meta.url).href },
  { id: 'app:hot-cross-buns', title: 'Hot Cross Buns', composer: 'Traditional', bars: 16, level: 1, url: new URL('../../scores/hot-cross-buns.musicxml', import.meta.url).href },
  { id: 'app:mary-had-a-little-lamb', title: 'Mary Had a Little Lamb', composer: 'Traditional', bars: 8, level: 1, url: new URL('../../scores/mary-had-a-little-lamb.musicxml', import.meta.url).href },
  { id: 'app:au-clair-de-la-lune', title: 'Au clair de la lune', composer: 'Traditional', bars: 16, level: 1, url: new URL('../../scores/au-clair-de-la-lune.musicxml', import.meta.url).href },
  { id: 'app:ukko-nooa', title: 'Ukko Nooa', composer: 'Carl Michael Bellman', bars: 12, level: 1, url: new URL('../../scores/ukko-nooa.musicxml', import.meta.url).href },
  { id: 'app:lightly-row', title: 'Lightly Row', composer: 'Traditional', bars: 16, level: 1, url: new URL('../../scores/lightly-row.musicxml', import.meta.url).href },
  { id: 'app:kuckuck', title: 'Kuckuck, Kuckuck', composer: 'Traditional', bars: 12, level: 1, url: new URL('../../scores/kuckuck.musicxml', import.meta.url).href },
  { id: 'app:twinkle-twinkle', title: 'Twinkle, Twinkle, Little Star', composer: 'Traditional', bars: 12, level: 1, url: new URL('../../scores/twinkle-twinkle.musicxml', import.meta.url).href },
  { id: 'app:when-the-saints', title: 'When the Saints Go Marching In', composer: 'Traditional', bars: 15, level: 1, url: new URL('../../scores/when-the-saints.musicxml', import.meta.url).href },
  { id: 'app:jingle-bells', title: 'Jingle Bells, the Chorus', composer: 'James Lord Pierpont', bars: 16, level: 1, url: new URL('../../scores/jingle-bells.musicxml', import.meta.url).href },
  { id: 'app:ode-to-joy-five-finger', title: 'Ode to Joy in C', composer: 'Ludwig van Beethoven', bars: 16, level: 1, url: new URL('../../scores/ode-to-joy-five-finger.musicxml', import.meta.url).href },
  { id: 'app:mary-in-the-left-hand', title: 'Mary Had a Little Lamb, Left Hand', composer: 'Traditional', bars: 8, level: 1, url: new URL('../../scores/mary-in-the-left-hand.musicxml', import.meta.url).href },
  { id: 'app:the-surprise', title: 'The Surprise', composer: 'Joseph Haydn', bars: 12, level: 1, url: new URL('../../scores/the-surprise.musicxml', import.meta.url).href },
  { id: 'app:big-ben', title: 'Big Ben', composer: 'Traditional', bars: 17, level: 1, url: new URL('../../scores/big-ben.musicxml', import.meta.url).href },
  { id: 'app:ode-to-joy-left-hand', title: 'Ode to Joy, Left Hand First', composer: 'Ludwig van Beethoven', bars: 12, level: 1, url: new URL('../../scores/ode-to-joy-left-hand.musicxml', import.meta.url).href },
  { id: 'app:mountain-king', title: 'The Mountain King, the Theme', composer: 'Edvard Grieg', bars: 16, level: 1, url: new URL('../../scores/mountain-king.musicxml', import.meta.url).href },
  { id: 'app:good-king-wenceslas', title: 'Good King Wenceslas', composer: 'Traditional', bars: 17, level: 1, url: new URL('../../scores/good-king-wenceslas.musicxml', import.meta.url).href },
  { id: 'app:aura-lee', title: 'Aura Lee', composer: 'George R. Poulton', bars: 16, level: 1, url: new URL('../../scores/aura-lee.musicxml', import.meta.url).href },
  { id: 'app:auld-lang-syne', title: 'Auld Lang Syne', composer: 'Traditional', bars: 16, level: 1, url: new URL('../../scores/auld-lang-syne.musicxml', import.meta.url).href },
  { id: 'app:nad-tatrou-sa-blyska', title: 'Nad Tatrou sa blýska', composer: 'Traditional', bars: 20, level: 1, list: 'slovensko', url: new URL('../../scores/nad-tatrou-sa-blyska.musicxml', import.meta.url).href },
  { id: 'app:ode-to-joy-in-g', title: 'Ode to Joy in G', composer: 'Ludwig van Beethoven', bars: 16, level: 2, url: new URL('../../scores/ode-to-joy-in-g.musicxml', import.meta.url).href },
  { id: 'app:kukulienka', title: 'Kukulienka, kde si bola', composer: 'Traditional', bars: 16, level: 2, list: 'slovensko', url: new URL('../../scores/kukulienka.musicxml', import.meta.url).href },
  { id: 'app:scarborough-fair', title: 'Scarborough Fair', composer: 'Traditional', bars: 16, level: 2, url: new URL('../../scores/scarborough-fair.musicxml', import.meta.url).href },
  { id: 'app:suvivirsi', title: 'Suvivirsi', composer: 'Traditional', bars: 16, level: 2, list: 'suomi', url: new URL('../../scores/suvivirsi.musicxml', import.meta.url).href },
  { id: 'app:oh-susanna', title: 'Oh! Susanna', composer: 'Stephen Foster', bars: 16, level: 2, url: new URL('../../scores/oh-susanna.musicxml', import.meta.url).href },
  { id: 'app:jingle-bells-whole', title: 'Jingle Bells', composer: 'James Lord Pierpont', bars: 32, level: 2, url: new URL('../../scores/jingle-bells-whole.musicxml', import.meta.url).href },
  { id: 'app:happy-birthday-to-you', title: 'Happy Birthday to You', composer: 'Mildred J. Hill and Patty Hill', bars: 16, level: 2, url: new URL('../../scores/happy-birthday-to-you.musicxml', import.meta.url).href },
  { id: 'app:silent-night', title: 'Silent Night', composer: 'Franz Xaver Gruber', bars: 24, level: 2, url: new URL('../../scores/silent-night.musicxml', import.meta.url).href },
  { id: 'app:tancuj-tancuj', title: 'Tancuj, tancuj', composer: 'Traditional', bars: 32, level: 2, list: 'slovensko', url: new URL('../../scores/tancuj-tancuj.musicxml', import.meta.url).href },
  { id: 'app:amazing-grace', title: 'Amazing Grace', composer: 'Traditional', bars: 16, level: 2, url: new URL('../../scores/amazing-grace.musicxml', import.meta.url).href },
  { id: 'app:maamme', title: 'Maamme', composer: 'Fredrik Pacius', bars: 20, level: 2, list: 'suomi', url: new URL('../../scores/maamme.musicxml', import.meta.url).href },
  { id: 'app:brahms-lullaby', title: 'Lullaby', composer: 'Johannes Brahms', bars: 16, level: 2, url: new URL('../../scores/brahms-lullaby.musicxml', import.meta.url).href },
  { id: 'app:bella-ciao-in-a-minor', title: 'Bella ciao', composer: 'Traditional', bars: 16, level: 2, url: new URL('../../scores/bella-ciao-in-a-minor.musicxml', import.meta.url).href },
  { id: 'app:karjalan-kunnailla', title: 'Karjalan kunnailla', composer: 'Traditional', bars: 16, level: 2, list: 'suomi', url: new URL('../../scores/karjalan-kunnailla.musicxml', import.meta.url).href },
  { id: 'app:varpunen-jouluaamuna', title: 'Varpunen jouluaamuna', composer: 'Otto Kotilainen', bars: 16, level: 2, list: 'suomi', url: new URL('../../scores/varpunen-jouluaamuna.musicxml', import.meta.url).href },
  { id: 'app:swan-lake-theme', title: 'Theme from Swan Lake', composer: 'Pyotr Ilyich Tchaikovsky', bars: 16, level: 2, url: new URL('../../scores/swan-lake-theme.musicxml', import.meta.url).href },
  { id: 'app:kesapaiva-kangasalla', title: 'Kesäpäivä Kangasalla', composer: 'Gabriel Linsén', bars: 20, level: 2, list: 'suomi', url: new URL('../../scores/kesapaiva-kangasalla.musicxml', import.meta.url).href },
  { id: 'app:sylvian-joululaulu', title: 'Sylvian joululaulu', composer: 'Karl Collan', bars: 32, level: 2, list: 'suomi', url: new URL('../../scores/sylvian-joululaulu.musicxml', import.meta.url).href },
  { id: 'app:danny-boy', title: 'Danny Boy', composer: 'Traditional', bars: 16, level: 2, url: new URL('../../scores/danny-boy.musicxml', import.meta.url).href },
  { id: 'app:blue-danube', title: 'The Blue Danube', composer: 'Johann Strauss II', bars: 104, level: 2, url: new URL('../../scores/blue-danube.musicxml', import.meta.url).href },
  { id: 'app:first-snow', title: 'First Snow', composer: 'Made for this app', bars: 32, level: 2, list: 'course', url: new URL('../../scores/first-snow.musicxml', import.meta.url).href },
  { id: 'app:small-wheels', title: 'Small Wheels', composer: 'Made for this app', bars: 32, level: 2, list: 'course', url: new URL('../../scores/small-wheels.musicxml', import.meta.url).href },
  { id: 'app:the-light-left-on', title: 'The Light Left On', composer: 'Made for this app', bars: 32, level: 2, list: 'course', url: new URL('../../scores/the-light-left-on.musicxml', import.meta.url).href },
  { id: 'app:menuet-in-g', title: 'Menuet', composer: 'Christian Petzold', bars: 32, level: 3, url: new URL('../../scores/menuet-in-g.musicxml', import.meta.url).href },
  { id: 'app:swan-lake-scene', title: 'Swan Lake', composer: 'Pyotr Ilyich Tchaikovsky', bars: 32, level: 3, url: new URL('../../scores/swan-lake-scene.musicxml', import.meta.url).href },
  { id: 'app:fur-elise-made-easy', title: 'Für Elise, Made Easy', composer: 'Ludwig van Beethoven', bars: 101, level: 3, url: new URL('../../scores/fur-elise-made-easy.musicxml', import.meta.url).href },
  { id: 'app:mountain-king-whole', title: 'In the Hall of the Mountain King', composer: 'Edvard Grieg', bars: 64, level: 3, url: new URL('../../scores/mountain-king-whole.musicxml', import.meta.url).href },
  { id: 'app:carol-of-the-bells', title: 'Carol of the Bells', composer: 'Mykola Leontovych', bars: 37, level: 3, url: new URL('../../scores/carol-of-the-bells.musicxml', import.meta.url).href },
  { id: 'app:pathetique-made-easy', title: '“Pathétique” Adagio, Made Easy', composer: 'Ludwig van Beethoven', bars: 73, level: 3, url: new URL('../../scores/pathetique-made-easy.musicxml', import.meta.url).href },
  { id: 'app:canon-in-d', title: 'Canon in D', composer: 'Johann Pachelbel', bars: 65, level: 3, url: new URL('../../scores/canon-in-d.musicxml', import.meta.url).href },
  { id: 'app:entertainer-simplified', title: 'The Entertainer, Made Easy', composer: 'Scott Joplin', bars: 88, level: 3, url: new URL('../../scores/entertainer-simplified.musicxml', import.meta.url).href },
  { id: 'app:musette-in-d', title: 'Musette in D major', composer: 'Anonymous', bars: 20, level: 3, list: 'course', url: new URL('../../scores/musette-in-d.musicxml', import.meta.url).href },
  { id: 'app:menuet-in-g-minor', title: 'Menuet in G minor', composer: 'Christian Petzold', bars: 32, level: 3, list: 'course', url: new URL('../../scores/menuet-in-g-minor.musicxml', import.meta.url).href },
  { id: 'app:tchaikovsky-old-french-song', title: 'Old French Song', composer: 'Pyotr Ilyich Tchaikovsky', bars: 32, level: 3, list: 'course', url: new URL('../../scores/tchaikovsky-old-french-song.musicxml', import.meta.url).href },
  { id: 'app:tchaikovsky-morning-prayer', title: 'Morning Prayer', composer: 'Pyotr Ilyich Tchaikovsky', bars: 24, level: 3, list: 'course', url: new URL('../../scores/tchaikovsky-morning-prayer.musicxml', import.meta.url).href },
  { id: 'app:tchaikovsky-russian-song', title: 'Russian Song', composer: 'Pyotr Ilyich Tchaikovsky', bars: 30, level: 3, list: 'course', url: new URL('../../scores/tchaikovsky-russian-song.musicxml', import.meta.url).href },
  { id: 'app:tchaikovsky-wooden-soldiers', title: 'March of the Wooden Soldiers', composer: 'Pyotr Ilyich Tchaikovsky', bars: 48, level: 3, list: 'course', url: new URL('../../scores/tchaikovsky-wooden-soldiers.musicxml', import.meta.url).href },
  { id: 'app:burgmuller-la-candeur', title: 'La candeur', composer: 'Friedrich Burgmüller', bars: 23, level: 3, list: 'course', url: new URL('../../scores/burgmuller-la-candeur.musicxml', import.meta.url).href },
  { id: 'app:burgmuller-arabesque', title: 'L’Arabesque', composer: 'Friedrich Burgmüller', bars: 33, level: 3, url: new URL('../../scores/burgmuller-arabesque.musicxml', import.meta.url).href },
  { id: 'app:jesu-joy-of-mans-desiring', title: 'Jesu, Joy of Man’s Desiring', composer: 'Johann Sebastian Bach', bars: 44, level: 3, url: new URL('../../scores/jesu-joy-of-mans-desiring.musicxml', import.meta.url).href },
  { id: 'app:clementi-sonatina-op36-1', title: 'Sonatina in C major, 1st movement', composer: 'Muzio Clementi', bars: 38, level: 3, url: new URL('../../scores/clementi-sonatina-op36-1.musicxml', import.meta.url).href },
  { id: 'app:empty-street-blues', title: 'Empty Street Blues', composer: 'Made for this app', bars: 24, level: 3, list: 'course', url: new URL('../../scores/empty-street-blues.musicxml', import.meta.url).href },
  { id: 'app:late-ferry', title: 'Late Ferry', composer: 'Made for this app', bars: 32, level: 3, list: 'course', url: new URL('../../scores/late-ferry.musicxml', import.meta.url).href },
  { id: 'app:corner-of-two-streets', title: 'Corner of Two Streets', composer: 'Made for this app', bars: 32, level: 3, list: 'course', url: new URL('../../scores/corner-of-two-streets.musicxml', import.meta.url).href },
  { id: 'app:late-for-the-tram', title: 'Late for the Tram', composer: 'Made for this app', bars: 32, level: 3, list: 'course', url: new URL('../../scores/late-for-the-tram.musicxml', import.meta.url).href },
  { id: 'app:saturday-engine', title: 'Saturday Engine', composer: 'Made for this app', bars: 24, level: 3, list: 'course', url: new URL('../../scores/saturday-engine.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-7', title: 'Prelude in A major', composer: 'Frédéric Chopin', bars: 16, level: 4, url: new URL('../../scores/chopin-prelude-op28-7.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-20', title: 'Prelude in C minor', composer: 'Frédéric Chopin', bars: 13, level: 4, list: 'course', url: new URL('../../scores/chopin-prelude-op28-20.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-4', title: 'Prelude in E minor', composer: 'Frédéric Chopin', bars: 25, level: 4, url: new URL('../../scores/chopin-prelude-op28-4.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-6', title: 'Prelude in B minor', composer: 'Frédéric Chopin', bars: 26, level: 4, list: 'course', url: new URL('../../scores/chopin-prelude-op28-6.musicxml', import.meta.url).href },
  { id: 'app:bach-prelude-in-c', title: 'Prelude in C major', composer: 'Johann Sebastian Bach', bars: 35, level: 4, url: new URL('../../scores/bach-prelude-in-c.musicxml', import.meta.url).href },
  { id: 'app:beethoven-sonata-op49-2-1', title: 'Sonata in G major, 1st movement', composer: 'Ludwig van Beethoven', bars: 122, level: 4, url: new URL('../../scores/beethoven-sonata-op49-2-1.mxl', import.meta.url).href },
  { id: 'app:beethoven-sonata-op49-2-2', title: 'Sonata in G major, 2nd movement', composer: 'Ludwig van Beethoven', bars: 120, level: 4, url: new URL('../../scores/beethoven-sonata-op49-2-2.musicxml', import.meta.url).href },
  { id: 'app:burgmuller-ballade', title: 'Ballade', composer: 'Friedrich Burgmüller', bars: 96, level: 4, url: new URL('../../scores/burgmuller-ballade.musicxml', import.meta.url).href },
  { id: 'app:satie-gymnopedie-1', title: 'Gymnopédie No. 1', composer: 'Erik Satie', bars: 47, level: 4, url: new URL('../../scores/satie-gymnopedie-1.musicxml', import.meta.url).href },
  { id: 'app:clair-de-lune-simplified', title: 'Clair de lune, Made Easy', composer: 'Claude Debussy', bars: 69, level: 4, url: new URL('../../scores/clair-de-lune-simplified.musicxml', import.meta.url).href },
  { id: 'app:merikanto-valse-lente', title: 'Valse lente, Op. 33', composer: 'Oskar Merikanto', bars: 52, level: 4, list: 'suomi', url: new URL('../../scores/merikanto-valse-lente.musicxml', import.meta.url).href },
  { id: 'app:schoenberg-op19-6', title: 'Little Piano Piece, Op. 19 No. 6', composer: 'Arnold Schönberg', bars: 9, level: 4, list: 'course', url: new URL('../../scores/schoenberg-op19-6.musicxml', import.meta.url).href },
  { id: 'app:beethoven-sonata-op49-1-1', title: 'Sonata in G minor, 1st movement', composer: 'Ludwig van Beethoven', bars: 110, level: 4, list: 'course', url: new URL('../../scores/beethoven-sonata-op49-1-1.musicxml', import.meta.url).href },
  { id: 'app:beethoven-sonata-op49-1-2', title: 'Sonata in G minor, 2nd movement', composer: 'Ludwig van Beethoven', bars: 164, level: 4, list: 'course', url: new URL('../../scores/beethoven-sonata-op49-1-2.mxl', import.meta.url).href },
  { id: 'app:fur-elise', title: 'Für Elise', composer: 'Ludwig van Beethoven', bars: 103, level: 4, url: new URL('../../scores/fur-elise.musicxml', import.meta.url).href },
  { id: 'app:tchaikovsky-seasons-january', title: 'January (At the Fireside)', composer: 'Pyotr Ilyich Tchaikovsky', bars: 103, level: 4, list: 'course', url: new URL('../../scores/tchaikovsky-seasons-january.mxl', import.meta.url).href },
  { id: 'app:brahms-waltz-op39-15', title: 'Waltz in A-flat major', composer: 'Johannes Brahms', bars: 44, level: 5, list: 'course', url: new URL('../../scores/brahms-waltz-op39-15.musicxml', import.meta.url).href },
  { id: 'app:bach-invention-8', title: 'Invention No. 8 in F major', composer: 'Johann Sebastian Bach', bars: 34, level: 5, list: 'course', url: new URL('../../scores/bach-invention-8.musicxml', import.meta.url).href },
  { id: 'app:bach-invention-4', title: 'Invention No. 4 in D minor', composer: 'Johann Sebastian Bach', bars: 52, level: 5, list: 'course', url: new URL('../../scores/bach-invention-4.musicxml', import.meta.url).href },
  { id: 'app:bach-invention-13', title: 'Invention No. 13 in A minor', composer: 'Johann Sebastian Bach', bars: 25, level: 5, url: new URL('../../scores/bach-invention-13.musicxml', import.meta.url).href },
  { id: 'app:schumann-traumerei', title: 'Träumerei', composer: 'Robert Schumann', bars: 24, level: 5, url: new URL('../../scores/schumann-traumerei.musicxml', import.meta.url).href },
  { id: 'app:chopin-waltz-op69-2', title: 'Waltz in B minor', composer: 'Frédéric Chopin', bars: 144, level: 5, list: 'course', url: new URL('../../scores/chopin-waltz-op69-2.mxl', import.meta.url).href },
  { id: 'app:joplin-the-entertainer', title: 'The Entertainer', composer: 'Scott Joplin', bars: 92, level: 5, url: new URL('../../scores/joplin-the-entertainer.mxl', import.meta.url).href },
  { id: 'app:beethoven-pathetique-2', title: 'Sonata “Pathétique”, 2nd movement', composer: 'Ludwig van Beethoven', bars: 73, level: 5, url: new URL('../../scores/beethoven-pathetique-2.mxl', import.meta.url).href },
  { id: 'app:chopin-nocturne-op9-2', title: 'Nocturne in E-flat major', composer: 'Frédéric Chopin', bars: 34, level: 5, url: new URL('../../scores/chopin-nocturne-op9-2.musicxml', import.meta.url).href },
  { id: 'app:chopin-prelude-op28-15', title: 'Prelude in D-flat major (“Raindrop”)', composer: 'Frédéric Chopin', bars: 89, level: 5, url: new URL('../../scores/chopin-prelude-op28-15.mxl', import.meta.url).href },
  { id: 'app:bach-sinfonia-1', title: 'Sinfonia No. 1 in C major', composer: 'Johann Sebastian Bach', bars: 21, level: 5, list: 'course', url: new URL('../../scores/bach-sinfonia-1.musicxml', import.meta.url).href },
  { id: 'app:mozart-sonata-k331-1', title: 'Sonata in A major, 1st movement (Andante grazioso)', composer: 'Wolfgang Amadeus Mozart', bars: 137, level: 5, url: new URL('../../scores/mozart-sonata-k331-1.mxl', import.meta.url).href },
  { id: 'app:mozart-rondo-alla-turca', title: 'Rondo alla Turca', composer: 'Wolfgang Amadeus Mozart', bars: 128, level: 5, url: new URL('../../scores/mozart-rondo-alla-turca.mxl', import.meta.url).href },
  { id: 'app:mozart-fantasia-k397', title: 'Fantasia in D minor', composer: 'Wolfgang Amadeus Mozart', bars: 104, level: 5, url: new URL('../../scores/mozart-fantasia-k397.mxl', import.meta.url).href },
  { id: 'app:debussy-arabesque-1', title: 'Arabesque No. 1', composer: 'Claude Debussy', bars: 107, level: 6, url: new URL('../../scores/debussy-arabesque-1.mxl', import.meta.url).href },
  { id: 'app:debussy-clair-de-lune', title: 'Clair de lune', composer: 'Claude Debussy', bars: 72, level: 6, url: new URL('../../scores/debussy-clair-de-lune.mxl', import.meta.url).href },
  { id: 'app:joplin-maple-leaf-rag', title: 'Maple Leaf Rag', composer: 'Scott Joplin', bars: 84, level: 6, url: new URL('../../scores/joplin-maple-leaf-rag.mxl', import.meta.url).href },
  { id: 'app:schubert-impromptu-op90-3', title: 'Impromptu in G-flat major', composer: 'Franz Schubert', bars: 86, level: 6, url: new URL('../../scores/schubert-impromptu-op90-3.mxl', import.meta.url).href },
  { id: 'app:schubert-impromptu-op90-2', title: 'Impromptu in E-flat major', composer: 'Franz Schubert', bars: 283, level: 6, list: 'course', url: new URL('../../scores/schubert-impromptu-op90-2.mxl', import.meta.url).href },
  { id: 'app:brahms-intermezzo-op118-2', title: 'Intermezzo in A major', composer: 'Johannes Brahms', bars: 116, level: 6, url: new URL('../../scores/brahms-intermezzo-op118-2.mxl', import.meta.url).href },
  { id: 'app:beethoven-pathetique-3', title: 'Sonata “Pathétique”, 3rd movement', composer: 'Ludwig van Beethoven', bars: 210, level: 6, url: new URL('../../scores/beethoven-pathetique-3.mxl', import.meta.url).href },
  { id: 'app:schubert-impromptu-op90-4', title: 'Impromptu in A-flat major', composer: 'Franz Schubert', bars: 277, level: 6, url: new URL('../../scores/schubert-impromptu-op90-4.mxl', import.meta.url).href },
  { id: 'app:chopin-waltz-op64-1', title: 'Waltz in D-flat major (“Minute”)', composer: 'Frédéric Chopin', bars: 125, level: 6, url: new URL('../../scores/chopin-waltz-op64-1.musicxml', import.meta.url).href },
  { id: 'app:grieg-wedding-day', title: 'Wedding Day at Troldhaugen', composer: 'Edvard Grieg', bars: 179, level: 6, url: new URL('../../scores/grieg-wedding-day.mxl', import.meta.url).href },
  { id: 'app:beethoven-pathetique-1', title: 'Sonata “Pathétique”, 1st movement', composer: 'Ludwig van Beethoven', bars: 312, level: 6, url: new URL('../../scores/beethoven-pathetique-1.mxl', import.meta.url).href },
  { id: 'app:beethoven-tempest-1', title: 'Sonata “Tempest”, 1st movement', composer: 'Ludwig van Beethoven', bars: 229, level: 6, list: 'course', url: new URL('../../scores/beethoven-tempest-1.mxl', import.meta.url).href },
  { id: 'app:tchaikovsky-dumka', title: 'Dumka', composer: 'Pyotr Ilyich Tchaikovsky', bars: 137, level: 6, list: 'course', url: new URL('../../scores/tchaikovsky-dumka.mxl', import.meta.url).href },
  { id: 'app:chopin-fantaisie-impromptu', title: 'Fantaisie-Impromptu', composer: 'Frédéric Chopin', bars: 138, level: 6, url: new URL('../../scores/chopin-fantaisie-impromptu.mxl', import.meta.url).href },
  { id: 'app:chopin-etude-op10-12', title: 'Étude in C minor (“Revolutionary”)', composer: 'Frédéric Chopin', bars: 84, level: 6, url: new URL('../../scores/chopin-etude-op10-12.mxl', import.meta.url).href },
  { id: 'app:study-in-f', title: 'Study in F', composer: 'Test piece', bars: 16, level: 0, url: new URL('../../scores/study-in-f.musicxml', import.meta.url).href },
  { id: 'app:study-in-d', title: 'Study in D', composer: 'Test piece', bars: 8, level: 0, url: new URL('../../scores/study-in-d.musicxml', import.meta.url).href },
]);

/** The piece a new visitor sees: a tune most people know, five keys to a hand. @type {BundledPiece} */
export const FIRST_PIECE = /** @type {BundledPiece} */ (BUNDLED.find((piece) => piece.id === 'app:ode-to-joy-five-finger'));

/**
 * The course's own exercises (tools/course-exercises.js), in the order of the course: played
 * from their steps, and in no list of the Library.
 * @type {readonly Omit<BundledPiece, 'level'>[]}
 */
export const EXERCISES = Object.freeze([
  { id: 'app:loud-and-soft', title: 'Loud and Soft', composer: 'Exercise', bars: 12, url: new URL('../../scores/course/loud-and-soft.musicxml', import.meta.url).href },
  { id: 'app:row-your-boat', title: 'Row, Row, Row Your Boat', composer: 'Traditional', bars: 16, url: new URL('../../scores/course/row-your-boat.musicxml', import.meta.url).href },
  { id: 'app:jesu-joy', title: 'Jesu, Joy, the First Bars', composer: 'Johann Sebastian Bach', bars: 8, url: new URL('../../scores/course/jesu-joy.musicxml', import.meta.url).href },
  { id: 'app:one-hard-place', title: 'One Hard Place', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/one-hard-place.musicxml', import.meta.url).href },
  { id: 'app:played-twice', title: 'Played Twice', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/played-twice.musicxml', import.meta.url).href },
  { id: 'app:two-voices', title: 'Two Voices in One Hand', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/two-voices.musicxml', import.meta.url).href },
  { id: 'app:frere-jacques', title: 'Frère Jacques, a Round', composer: 'Traditional', bars: 10, url: new URL('../../scores/course/frere-jacques.musicxml', import.meta.url).href },
  { id: 'app:home-again', title: 'Home Again', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/home-again.musicxml', import.meta.url).href },
  { id: 'app:near-and-far', title: 'Near and Far', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/near-and-far.musicxml', import.meta.url).href },
  { id: 'app:two-endings', title: 'Two Endings', composer: 'Exercise', bars: 9, url: new URL('../../scores/course/two-endings.musicxml', import.meta.url).href },
  { id: 'app:alberti-bass', title: 'Twinkle, with an Alberti Bass', composer: 'Traditional', bars: 12, url: new URL('../../scores/course/alberti-bass.musicxml', import.meta.url).href },
  { id: 'app:scarborough-left', title: 'Scarborough Fair, Left Hand', composer: 'Traditional', bars: 16, url: new URL('../../scores/course/scarborough-left.musicxml', import.meta.url).href },
  { id: 'app:scale-of-two-octaves', title: 'A Scale of Two Octaves', composer: 'Exercise', bars: 12, url: new URL('../../scores/course/scale-of-two-octaves.musicxml', import.meta.url).href },
  { id: 'app:two-homes', title: 'One Signature, Two Homes', composer: 'Exercise', bars: 16, url: new URL('../../scores/course/two-homes.musicxml', import.meta.url).href },
  { id: 'app:wide-waves', title: 'Wide Waves', composer: 'Exercise', bars: 16, url: new URL('../../scores/course/wide-waves.musicxml', import.meta.url).href },
  { id: 'app:home-and-away', title: 'Home and Away', composer: 'Exercise', bars: 10, url: new URL('../../scores/course/home-and-away.musicxml', import.meta.url).href },
  { id: 'app:first-pedal', title: 'First Pedal', composer: 'Exercise', bars: 16, url: new URL('../../scores/course/first-pedal.musicxml', import.meta.url).href },
  { id: 'app:slow-and-quick', title: 'Slow and Quick', composer: 'Exercise', bars: 24, url: new URL('../../scores/course/slow-and-quick.musicxml', import.meta.url).href },
  { id: 'app:small-invention', title: 'A Small Invention', composer: 'Exercise', bars: 12, url: new URL('../../scores/course/small-invention.musicxml', import.meta.url).href },
  { id: 'app:hold-and-walk', title: 'Hold and Walk', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/hold-and-walk.musicxml', import.meta.url).href },
  { id: 'app:a-small-menuet', title: 'A Small Menuet', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/a-small-menuet.musicxml', import.meta.url).href },
  { id: 'app:jump-the-stile', title: 'Jump the Stile', composer: 'Exercise', bars: 16, url: new URL('../../scores/course/jump-the-stile.musicxml', import.meta.url).href },
  { id: 'app:a-tail-at-the-end', title: 'A Tail at the End', composer: 'Exercise', bars: 12, url: new URL('../../scores/course/a-tail-at-the-end.musicxml', import.meta.url).href },
  { id: 'app:the-small-bagpipe', title: 'The Small Bagpipe', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/the-small-bagpipe.musicxml', import.meta.url).href },
  { id: 'app:grey-morning', title: 'Grey Morning', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/grey-morning.musicxml', import.meta.url).href },
  { id: 'app:the-toy-drum', title: 'The Toy Drum', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/the-toy-drum.musicxml', import.meta.url).href },
  { id: 'app:run-and-rest', title: 'Run and Rest', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/run-and-rest.musicxml', import.meta.url).href },
  { id: 'app:a-boat-at-rest', title: 'A Boat at Rest', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/a-boat-at-rest.musicxml', import.meta.url).href },
  { id: 'app:low-song', title: 'Low Song', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/low-song.musicxml', import.meta.url).href },
  { id: 'app:straight-on', title: 'Straight On', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/straight-on.musicxml', import.meta.url).href },
  { id: 'app:over-the-hill', title: 'Over the Hill', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/over-the-hill.musicxml', import.meta.url).href },
  { id: 'app:out-and-home', title: 'Out and Home', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/out-and-home.musicxml', import.meta.url).href },
  { id: 'app:an-old-dance', title: 'An Old Dance', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/an-old-dance.musicxml', import.meta.url).href },
  { id: 'app:slow-steps', title: 'Slow Steps', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/slow-steps.musicxml', import.meta.url).href },
  { id: 'app:footsteps', title: 'Footsteps', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/footsteps.musicxml', import.meta.url).href },
  { id: 'app:smaller-waves', title: 'Smaller Waves', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/smaller-waves.musicxml', import.meta.url).href },
  { id: 'app:entertainer-made-easy', title: 'The Entertainer, the First Tune', composer: 'Scott Joplin', bars: 16, url: new URL('../../scores/course/entertainer-made-easy.musicxml', import.meta.url).href },
  { id: 'app:moonlight-made-easy', title: 'Clair de lune, the Beginning', composer: 'Claude Debussy', bars: 9, url: new URL('../../scores/course/moonlight-made-easy.musicxml', import.meta.url).href },
  { id: 'app:gershwin-made-easy', title: 'Prelude No. 2, Made Easy', composer: 'George Gershwin', bars: 16, url: new URL('../../scores/course/gershwin-made-easy.musicxml', import.meta.url).href },
  { id: 'app:ode-to-joy-beginning', title: 'Ode to Joy, the Beginning', composer: 'Ludwig van Beethoven', bars: 8, url: new URL('../../scores/course/ode-to-joy-beginning.musicxml', import.meta.url).href },
  { id: 'app:up-and-down', title: 'Up and Down', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/up-and-down.musicxml', import.meta.url).href },
  { id: 'app:around-f', title: 'Around F', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/around-f.musicxml', import.meta.url).href },
  { id: 'app:question-and-answer', title: 'Question and Answer', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/question-and-answer.musicxml', import.meta.url).href },
  { id: 'app:three-keys-again', title: 'Three Keys, Another Tune', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/three-keys-again.musicxml', import.meta.url).href },
  { id: 'app:steps-and-skips-right', title: 'Steps and Skips, Right Hand', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/steps-and-skips-right.musicxml', import.meta.url).href },
  { id: 'app:steps-and-skips-left', title: 'Steps and Skips, Left Hand', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/steps-and-skips-left.musicxml', import.meta.url).href },
  { id: 'app:meeting-at-middle-c', title: 'Meeting at Middle C', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/meeting-at-middle-c.musicxml', import.meta.url).href },
  { id: 'app:half-a-bar-each', title: 'Half a Bar Each', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/half-a-bar-each.musicxml', import.meta.url).href },
  { id: 'app:the-left-hand-begins', title: 'The Left Hand Begins', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/the-left-hand-begins.musicxml', import.meta.url).href },
  { id: 'app:together-or-after', title: 'Together or After', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/together-or-after.musicxml', import.meta.url).href },
  { id: 'app:long-under-short', title: 'Long Under Short', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/long-under-short.musicxml', import.meta.url).href },
  { id: 'app:in-three', title: 'In Three', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/in-three.musicxml', import.meta.url).href },
  { id: 'app:counting-distances', title: 'Counting Distances', composer: 'Exercise', bars: 16, url: new URL('../../scores/course/counting-distances.musicxml', import.meta.url).href },
  { id: 'app:both-hands-move', title: 'Both Hands Move', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/both-hands-move.musicxml', import.meta.url).href },
  { id: 'app:two-notes-one-hand', title: 'Two Notes, One Hand', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/two-notes-one-hand.musicxml', import.meta.url).href },
  { id: 'app:one-black-key', title: 'One Black Key', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/one-black-key.musicxml', import.meta.url).href },
  { id: 'app:sharp-and-back', title: 'Sharp, and Back Again', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/sharp-and-back.musicxml', import.meta.url).href },
  { id: 'app:flat-and-back', title: 'Flat, and Back Again', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/flat-and-back.musicxml', import.meta.url).href },
  { id: 'app:every-f-is-sharp', title: 'Every F Is Sharp', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/every-f-is-sharp.musicxml', import.meta.url).href },
  { id: 'app:up-the-hill', title: 'Up the Hill', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/up-the-hill.musicxml', import.meta.url).href },
  { id: 'app:an-upbeat', title: 'Beginning on Three', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/an-upbeat.musicxml', import.meta.url).href },
  { id: 'app:over-the-bar-line', title: 'Over the Bar Line', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/over-the-bar-line.musicxml', import.meta.url).href },
  { id: 'app:eighths-in-a-tune', title: 'Eighths in a Tune', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/eighths-in-a-tune.musicxml', import.meta.url).href },
  { id: 'app:tie-and-dot', title: 'A Tie and a Dot', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/tie-and-dot.musicxml', import.meta.url).href },
  { id: 'app:a-gap-in-the-beat', title: 'A Gap in the Beat', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/a-gap-in-the-beat.musicxml', import.meta.url).href },
  { id: 'app:echo', title: 'Echo', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/echo.musicxml', import.meta.url).href },
  { id: 'app:signs-for-touch', title: 'Signs for Touch', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/signs-for-touch.musicxml', import.meta.url).href },
  { id: 'app:low-and-high', title: 'Low Notes and High', composer: 'Exercise', bars: 16, url: new URL('../../scores/course/low-and-high.musicxml', import.meta.url).href },
  { id: 'app:two-chords-again', title: 'Two Chords, Another Tune', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/two-chords-again.musicxml', import.meta.url).href },
  { id: 'app:bells', title: 'Bells', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/bells.musicxml', import.meta.url).href },
  { id: 'app:both-sharps', title: 'Both Sharps', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/both-sharps.musicxml', import.meta.url).href },
  { id: 'app:skip-to-my-lou', title: 'Skip to My Lou', composer: 'Traditional', bars: 8, url: new URL('../../scores/course/skip-to-my-lou.musicxml', import.meta.url).href },
  { id: 'app:four-on-a-beat', title: 'Four on a Beat', composer: 'Exercise', bars: 4, url: new URL('../../scores/course/four-on-a-beat.musicxml', import.meta.url).href },
  { id: 'app:a-little-waltz', title: 'A Little Waltz', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/a-little-waltz.musicxml', import.meta.url).href },
  { id: 'app:one-key-two-places', title: 'One Key, Two Places', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/one-key-two-places.musicxml', import.meta.url).href },
  { id: 'app:whole-and-broken', title: 'Whole, Then Broken', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/whole-and-broken.musicxml', import.meta.url).href },
  { id: 'app:in-f', title: 'A Tune in F', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/in-f.musicxml', import.meta.url).href },
  { id: 'app:in-a-minor', title: 'A Tune in A Minor', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/in-a-minor.musicxml', import.meta.url).href },
  { id: 'app:under-and-on', title: 'Under and On', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/under-and-on.musicxml', import.meta.url).href },
  { id: 'app:six-in-a-bar', title: 'Six in a Bar', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/six-in-a-bar.musicxml', import.meta.url).href },
  { id: 'app:threes-and-twos', title: 'Threes Among Quarters', composer: 'Exercise', bars: 8, url: new URL('../../scores/course/threes-and-twos.musicxml', import.meta.url).href },
]);

/** @param {string | null} id */
export const bundledPiece = (id) => BUNDLED.find((piece) => piece.id === id) ?? EXERCISES.find((piece) => piece.id === id) ?? null;
