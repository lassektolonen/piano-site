/**
 * The service worker: keeps a copy of the app's files on the device, so that the app opens
 * without a network once it has been opened with one.
 *
 * The page, its style sheet and its scripts must be of one version, those that a worker of the
 * page loads minutes later too. So they are kept as a set: a set is fetched whole, or it is not
 * used, and a page has every one of its files from the set it was opened from. At every opening
 * the server is asked for the page. Is it another than the newest set's, the new set is fetched
 * and the page opened from it; is it the same, or does the server not answer within
 * PATIENCE_MS, the page is opened from the set there is. With a network the app is therefore
 * the newest one at every start. Behind the page all files of the set are asked for again, so
 * that a change without a new version is there at the next opening. See docs/TECHNICAL.md §5.
 *
 * What does not change with the version (the notation library, the piano's recordings, the
 * pieces) is asked for file by file, the network first: the server's answer, with which the
 * copy is renewed, or the copy when the server does not answer in time.
 *
 * It answers for the app's own files only. Everything else under the same address goes to the
 * network as if this file were not there: the spikes' pages, and the clips of the course's
 * recorded voices (`voice/`), which the lesson's page fetches and keeps by itself, a stage at a
 * time (src/ui/clips.js).
 *
 * A classic script, not a module: Firefox learned module service workers late, and this file
 * needs nothing from the app. It lies at the root because a service worker can only answer for
 * addresses at or below its own.
 *
 * Untested on device: run in headless Chrome (tools/smoke.js) and against fakes
 * (tests/sw.test.js) only.
 */

/* The app's files, relative to this one. A test (tests/sw.test.js) follows index.html, the
   style sheet, the scripts' imports and the manifest, and fails when this list and what it
   finds differ: add a new file here when the test asks for it. './' is index.html. A worker of
   the version before reads the list out of the new version's text (listIn): one file a line. */
const FILES = [
  './',
  'docs/PRIVACY.md',
  'docs/TERMS.md',
  'docs/USER_MANUAL.md',
  'LICENSE',
  'manifest.webmanifest',
  'lib/fonts/old-standard-tt/OFL.txt',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-400-italic.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-400-normal.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-700-normal.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-ext-400-italic.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-ext-400-normal.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-ext-700-normal.woff2',
  'lib/salamander/LICENSE-CC-BY-3.0.txt',
  'lib/salamander/A0v8.mp3',
  'lib/salamander/A1v8.mp3',
  'lib/salamander/A2v8.mp3',
  'lib/salamander/A3v8.mp3',
  'lib/salamander/A4v8.mp3',
  'lib/salamander/A5v8.mp3',
  'lib/salamander/A6v8.mp3',
  'lib/salamander/A7v8.mp3',
  'lib/salamander/C1v8.mp3',
  'lib/salamander/C2v8.mp3',
  'lib/salamander/C3v8.mp3',
  'lib/salamander/C4v8.mp3',
  'lib/salamander/C5v8.mp3',
  'lib/salamander/C6v8.mp3',
  'lib/salamander/C7v8.mp3',
  'lib/salamander/C8v8.mp3',
  'lib/salamander/Ds1v8.mp3',
  'lib/salamander/Ds2v8.mp3',
  'lib/salamander/Ds3v8.mp3',
  'lib/salamander/Ds4v8.mp3',
  'lib/salamander/Ds5v8.mp3',
  'lib/salamander/Ds6v8.mp3',
  'lib/salamander/Ds7v8.mp3',
  'lib/salamander/Fs1v8.mp3',
  'lib/salamander/Fs2v8.mp3',
  'lib/salamander/Fs3v8.mp3',
  'lib/salamander/Fs4v8.mp3',
  'lib/salamander/Fs5v8.mp3',
  'lib/salamander/Fs6v8.mp3',
  'lib/salamander/Fs7v8.mp3',
  'lib/verovio/COPYING',
  'lib/verovio/COPYING.LESSER',
  'lib/verovio/NOTICES',
  'lib/verovio/verovio-module.mjs',
  'lib/verovio/verovio.mjs',
  'scores/SOURCES.md',
  'scores/amazing-grace.musicxml',
  'scores/au-clair-de-la-lune.musicxml',
  'scores/auld-lang-syne.musicxml',
  'scores/aura-lee.musicxml',
  'scores/bach-invention-13.musicxml',
  'scores/bach-invention-4.musicxml',
  'scores/bach-invention-8.musicxml',
  'scores/bach-prelude-in-c.musicxml',
  'scores/bach-sinfonia-1.musicxml',
  'scores/beethoven-pathetique-1.mxl',
  'scores/beethoven-pathetique-2.mxl',
  'scores/beethoven-pathetique-3.mxl',
  'scores/beethoven-sonata-op49-1-1.musicxml',
  'scores/beethoven-sonata-op49-1-2.mxl',
  'scores/beethoven-sonata-op49-2-1.mxl',
  'scores/beethoven-sonata-op49-2-2.musicxml',
  'scores/beethoven-tempest-1.mxl',
  'scores/bella-ciao-in-a-minor.musicxml',
  'scores/big-ben.musicxml',
  'scores/blue-danube.musicxml',
  'scores/brahms-intermezzo-op118-2.mxl',
  'scores/brahms-lullaby.musicxml',
  'scores/brahms-waltz-op39-15.musicxml',
  'scores/burgmuller-arabesque.musicxml',
  'scores/burgmuller-ballade.musicxml',
  'scores/burgmuller-la-candeur.musicxml',
  'scores/canon-in-d.musicxml',
  'scores/carol-of-the-bells.musicxml',
  'scores/chopin-etude-op10-12.mxl',
  'scores/chopin-fantaisie-impromptu.mxl',
  'scores/chopin-nocturne-op9-2.musicxml',
  'scores/chopin-prelude-op28-15.mxl',
  'scores/chopin-prelude-op28-20.musicxml',
  'scores/chopin-prelude-op28-4.musicxml',
  'scores/chopin-prelude-op28-6.musicxml',
  'scores/chopin-prelude-op28-7.musicxml',
  'scores/chopin-waltz-op64-1.musicxml',
  'scores/chopin-waltz-op69-2.mxl',
  'scores/clair-de-lune-simplified.musicxml',
  'scores/clementi-sonatina-op36-1.musicxml',
  'scores/course/a-boat-at-rest.musicxml',
  'scores/course/a-gap-in-the-beat.musicxml',
  'scores/course/a-little-waltz.musicxml',
  'scores/course/a-small-menuet.musicxml',
  'scores/course/a-tail-at-the-end.musicxml',
  'scores/course/alberti-bass.musicxml',
  'scores/course/an-old-dance.musicxml',
  'scores/course/an-upbeat.musicxml',
  'scores/course/around-f.musicxml',
  'scores/course/bells.musicxml',
  'scores/course/both-hands-move.musicxml',
  'scores/course/both-sharps.musicxml',
  'scores/course/counting-distances.musicxml',
  'scores/course/echo.musicxml',
  'scores/course/eighths-in-a-tune.musicxml',
  'scores/course/entertainer-made-easy.musicxml',
  'scores/course/every-f-is-sharp.musicxml',
  'scores/course/first-pedal.musicxml',
  'scores/course/flat-and-back.musicxml',
  'scores/course/footsteps.musicxml',
  'scores/course/four-on-a-beat.musicxml',
  'scores/course/frere-jacques.musicxml',
  'scores/course/gershwin-made-easy.musicxml',
  'scores/course/grey-morning.musicxml',
  'scores/course/half-a-bar-each.musicxml',
  'scores/course/hold-and-walk.musicxml',
  'scores/course/home-again.musicxml',
  'scores/course/home-and-away.musicxml',
  'scores/course/in-a-minor.musicxml',
  'scores/course/in-f.musicxml',
  'scores/course/in-three.musicxml',
  'scores/course/jesu-joy.musicxml',
  'scores/course/jump-the-stile.musicxml',
  'scores/course/long-under-short.musicxml',
  'scores/course/loud-and-soft.musicxml',
  'scores/course/low-and-high.musicxml',
  'scores/course/low-song.musicxml',
  'scores/course/meeting-at-middle-c.musicxml',
  'scores/course/moonlight-made-easy.musicxml',
  'scores/course/near-and-far.musicxml',
  'scores/course/ode-to-joy-beginning.musicxml',
  'scores/course/one-black-key.musicxml',
  'scores/course/one-hard-place.musicxml',
  'scores/course/one-key-two-places.musicxml',
  'scores/course/out-and-home.musicxml',
  'scores/course/over-the-bar-line.musicxml',
  'scores/course/over-the-hill.musicxml',
  'scores/course/played-twice.musicxml',
  'scores/course/question-and-answer.musicxml',
  'scores/course/row-your-boat.musicxml',
  'scores/course/run-and-rest.musicxml',
  'scores/course/scale-of-two-octaves.musicxml',
  'scores/course/scarborough-left.musicxml',
  'scores/course/sharp-and-back.musicxml',
  'scores/course/signs-for-touch.musicxml',
  'scores/course/six-in-a-bar.musicxml',
  'scores/course/skip-to-my-lou.musicxml',
  'scores/course/slow-and-quick.musicxml',
  'scores/course/slow-steps.musicxml',
  'scores/course/small-invention.musicxml',
  'scores/course/smaller-waves.musicxml',
  'scores/course/steps-and-skips-left.musicxml',
  'scores/course/steps-and-skips-right.musicxml',
  'scores/course/straight-on.musicxml',
  'scores/course/the-left-hand-begins.musicxml',
  'scores/course/the-small-bagpipe.musicxml',
  'scores/course/the-toy-drum.musicxml',
  'scores/course/three-keys-again.musicxml',
  'scores/course/threes-and-twos.musicxml',
  'scores/course/tie-and-dot.musicxml',
  'scores/course/together-or-after.musicxml',
  'scores/course/two-chords-again.musicxml',
  'scores/course/two-endings.musicxml',
  'scores/course/two-homes.musicxml',
  'scores/course/two-notes-one-hand.musicxml',
  'scores/course/two-voices.musicxml',
  'scores/course/under-and-on.musicxml',
  'scores/course/up-and-down.musicxml',
  'scores/course/up-the-hill.musicxml',
  'scores/course/whole-and-broken.musicxml',
  'scores/course/wide-waves.musicxml',
  'scores/corner-of-two-streets.musicxml',
  'scores/danny-boy.musicxml',
  'scores/debussy-arabesque-1.mxl',
  'scores/debussy-clair-de-lune.mxl',
  'scores/empty-street-blues.musicxml',
  'scores/entertainer-simplified.musicxml',
  'scores/first-snow.musicxml',
  'scores/five-fingers.musicxml',
  'scores/fur-elise-made-easy.musicxml',
  'scores/fur-elise.musicxml',
  'scores/good-king-wenceslas.musicxml',
  'scores/grieg-wedding-day.mxl',
  'scores/happy-birthday-to-you.musicxml',
  'scores/hot-cross-buns.musicxml',
  'scores/jesu-joy-of-mans-desiring.musicxml',
  'scores/jingle-bells-whole.musicxml',
  'scores/jingle-bells.musicxml',
  'scores/joplin-maple-leaf-rag.mxl',
  'scores/joplin-the-entertainer.mxl',
  'scores/karjalan-kunnailla.musicxml',
  'scores/kesapaiva-kangasalla.musicxml',
  'scores/kuckuck.musicxml',
  'scores/kukulienka.musicxml',
  'scores/late-ferry.musicxml',
  'scores/late-for-the-tram.musicxml',
  'scores/lightly-row.musicxml',
  'scores/maamme.musicxml',
  'scores/mary-had-a-little-lamb.musicxml',
  'scores/mary-in-the-left-hand.musicxml',
  'scores/menuet-in-g-minor.musicxml',
  'scores/menuet-in-g.musicxml',
  'scores/merikanto-valse-lente.musicxml',
  'scores/mountain-king-whole.musicxml',
  'scores/mountain-king.musicxml',
  'scores/mozart-fantasia-k397.mxl',
  'scores/mozart-rondo-alla-turca.mxl',
  'scores/mozart-sonata-k331-1.mxl',
  'scores/musette-in-d.musicxml',
  'scores/nad-tatrou-sa-blyska.musicxml',
  'scores/ode-to-joy-five-finger.musicxml',
  'scores/ode-to-joy-in-g.musicxml',
  'scores/ode-to-joy-left-hand.musicxml',
  'scores/oh-susanna.musicxml',
  'scores/pathetique-made-easy.musicxml',
  'scores/satie-gymnopedie-1.musicxml',
  'scores/saturday-engine.musicxml',
  'scores/scarborough-fair.musicxml',
  'scores/schoenberg-op19-6.musicxml',
  'scores/schubert-impromptu-op90-2.mxl',
  'scores/schubert-impromptu-op90-3.mxl',
  'scores/schubert-impromptu-op90-4.mxl',
  'scores/schumann-traumerei.musicxml',
  'scores/silent-night.musicxml',
  'scores/small-wheels.musicxml',
  'scores/study-in-d.musicxml',
  'scores/study-in-f.musicxml',
  'scores/suvivirsi.musicxml',
  'scores/swan-lake-scene.musicxml',
  'scores/swan-lake-theme.musicxml',
  'scores/sylvian-joululaulu.musicxml',
  'scores/tancuj-tancuj.musicxml',
  'scores/tchaikovsky-dumka.mxl',
  'scores/tchaikovsky-morning-prayer.musicxml',
  'scores/tchaikovsky-old-french-song.musicxml',
  'scores/tchaikovsky-russian-song.musicxml',
  'scores/tchaikovsky-seasons-january.mxl',
  'scores/tchaikovsky-wooden-soldiers.musicxml',
  'scores/the-light-left-on.musicxml',
  'scores/the-surprise.musicxml',
  'scores/twinkle-twinkle.musicxml',
  'scores/varpunen-jouluaamuna.musicxml',
  'scores/ukko-nooa.musicxml',
  'scores/when-the-saints.musicxml',
  'src/app.js',
  'src/course/century.js',
  'src/course/clips.js',
  'src/course/course.js',
  'src/course/drill.js',
  'src/course/rhythms.js',
  'src/course/cards.js',
  'src/course/early.js',
  'src/course/later.js',
  'src/course/narration.js',
  'src/course/passages.js',
  'src/course/touch.js',
  'src/course/pictures.js',
  'src/course/pictures/alberti.svg',
  'src/course/pictures/app-page-marks.svg',
  'src/course/pictures/arm-weight.svg',
  'src/course/pictures/away-from-keys.svg',
  'src/course/pictures/bench-height.svg',
  'src/course/pictures/crossed-hands.svg',
  'src/course/pictures/finger-over.svg',
  'src/course/pictures/hand-over-rest.svg',
  'src/course/pictures/hand-to-hand.svg',
  'src/course/pictures/hands-on-keys.svg',
  'src/course/pictures/hands-on-staves.svg',
  'src/course/pictures/leap.svg',
  'src/course/pictures/octave.svg',
  'src/course/pictures/pedal.svg',
  'src/course/pictures/phrase.svg',
  'src/course/pictures/right-octave.svg',
  'src/course/pictures/round-hand.svg',
  'src/course/pictures/sitting.svg',
  'src/course/pictures/thumb-on-c.svg',
  'src/course/pictures/thumb-under.svg',
  'src/course/pictures/two-hands-numbers.svg',
  'src/course/pictures/voicing.svg',
  'src/course/pictures/wrist-staccato.svg',
  'src/course/progress.js',
  'src/course/questions.js',
  'src/course/speech.js',
  'src/engine/accompany.js',
  'src/engine/again.js',
  'src/engine/beat.js',
  'src/engine/lineup.js',
  'src/engine/listen.js',
  'src/engine/loop.js',
  'src/engine/metronome.js',
  'src/engine/pace.js',
  'src/engine/pulse.js',
  'src/engine/recorder.js',
  'src/engine/sections.js',
  'src/engine/session.js',
  'src/engine/wait.js',
  'src/input/audio.js',
  'src/input/calibration.js',
  'src/input/capture-worklet.js',
  'src/input/detect.js',
  'src/input/dsp.js',
  'src/input/ear.js',
  'src/input/key-hearing.js',
  'src/input/key-naming.js',
  'src/input/listen-worker.js',
  'src/input/listening.js',
  'src/input/resample.js',
  'src/input/room.js',
  'src/input/run-hearing.js',
  'src/input/sound-file.js',
  'src/input/sound-log.js',
  'src/input/sound-view.js',
  'src/input/midi.js',
  'src/input/note-ear.js',
  'src/input/note-follower.js',
  'src/input/note-judge.js',
  'src/input/note-listening.js',
  'src/input/note-strikes.js',
  'src/input/notes.js',
  'src/input/scripted.js',
  'src/input/source.js',
  'src/input/strictness.js',
  'src/input/switch.js',
  'src/input/tuning.js',
  'src/output/click.js',
  'src/output/midi-out.js',
  'src/output/piano-samples.js',
  'src/output/piano.js',
  'src/output/sampling.js',
  'src/platform/awake.js',
  'src/platform/keep-awake.mp4',
  'src/platform/offline.js',
  'src/progress/diary.js',
  'src/progress/runs.js',
  'src/render/book.js',
  'src/render/box.js',
  'src/render/fingers.js',
  'src/render/ledgers.js',
  'src/render/marks.js',
  'src/render/notation.js',
  'src/render/pages.js',
  'src/render/verovio-worker.js',
  'src/score/bends.js',
  'src/score/fingering.js',
  'src/score/model.js',
  'src/score/musicxml.js',
  'src/score/mxl.js',
  'src/score/performance.js',
  'src/score/pitch.js',
  'src/score/tempo.js',
  'src/score/xml.js',
  'src/storage/backup.js',
  'src/storage/bundled.js',
  'src/storage/course-store.js',
  'src/storage/database.js',
  'src/storage/fingers-store.js',
  'src/storage/folds-store.js',
  'src/storage/guide-store.js',
  'src/storage/kept-value.js',
  'src/storage/library.js',
  'src/storage/notes-store.js',
  'src/storage/piece-store.js',
  'src/storage/run-store.js',
  'src/storage/settings.js',
  'src/ui/calibration-plan.js',
  'src/ui/calibration.js',
  'src/ui/clips.js',
  'src/ui/contents.js',
  'src/ui/course.js',
  'src/ui/cover.js',
  'src/ui/engraved.js',
  'src/ui/engravings.js',
  'src/ui/figures.js',
  'src/ui/glyphs.js',
  'src/ui/guide-plan.js',
  'src/ui/guide.js',
  'src/ui/icons/apple-touch-icon.png',
  'src/ui/icons/icon-192.png',
  'src/ui/icons/icon-512.png',
  'src/ui/icons/icon-maskable-512.png',
  'src/ui/keyboard.js',
  'src/ui/keys.js',
  'src/ui/launch/launch-1640x2360.png',
  'src/ui/launch/launch-1668x2388.png',
  'src/ui/launch/launch-2048x2732.png',
  'src/ui/launch/launch-2360x1640.png',
  'src/ui/launch/launch-2388x1668.png',
  'src/ui/launch/launch-2732x2048.png',
  'src/ui/layout.js',
  'src/ui/leaves.js',
  'src/ui/manual-text.js',
  'src/ui/manual.js',
  'src/ui/lesson-drills.js',
  'src/ui/lesson-parts.js',
  'src/ui/lesson.js',
  'src/ui/paper-first.js',
  'src/ui/pictures.js',
  'src/ui/reading.js',
  'src/ui/record.js',
  'src/ui/sound-page.js',
  'src/ui/spectrum-plan.js',
  'src/ui/spectrum.js',
  'src/ui/style.css',
  'src/ui/spread.js',
  'src/ui/swipe.js',
  'src/ui/text.js',
  'src/ui/touch.js',
  'src/ui/wheel.js',
  'src/ui/words.js',
  'src/version.js',
];

/* Other sites of the same account share this origin on GitHub Pages, and their caches with
   it: only caches with this prefix are this app's to delete. */
const PREFIX = 'piano-app-';
/** What does not change with the version of the app. */
const CACHE = `${PREFIX}v1`;
/** A set of the page, its style sheet and its scripts: this and a number, the newest the highest. */
const SET = `${PREFIX}set-`;
/** What the worker has to know when it is started again: the set the page was opened from. */
const NOTES = `${PREFIX}notes`;

/** How long the server may take before the copy on the device is used instead. */
const PATIENCE_MS = 3000;
/** How long the page may wait for the set of a new version; after that it opens from the one there is, and the new one is for the next time. */
const NEW_SET_MS = 8000;

const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
const ROOT = new URL('./', worker.location.href);
/** The app's own style sheet and scripts lie here. */
const OURS = new URL('src/', ROOT).href;
/** Kept in a set as its last entry: the set is whole. */
const WHOLE = new URL('whole', ROOT).href;
/** Where the app is worked on a file changes without a new version, and is to be on the page at the next reload. */
const AT_HOME = ['localhost', '127.0.0.1'].includes(ROOT.hostname);

/** @param {string} file as the list has it */
const keyFor = (file) => new URL(file, ROOT).href;
/** Whether a file belongs to a version of the app. @param {string} key */
const inSet = (key) => key === ROOT.href || key.startsWith(OURS);
/** The files that do not. */
const SHARED = new Set(FILES.map(keyFor).filter((key) => !inSet(key)));

/**
 * The address under which a request's answer is kept, or `null` when the request is not for
 * one of the app's files. The page may be asked for as the folder, as index.html, and with a
 * query (`?input=script`): all of them are the one page.
 * @param {string} url
 */
function keyOf(url) {
  const asked = new URL(url);
  asked.search = '';
  asked.hash = '';
  if (asked.href === keyFor('index.html')) return ROOT.href;
  return inSet(asked.href) || SHARED.has(asked.href) ? asked.href : null;
}

/**
 * Asks the server, past the browser's own cache (GitHub Pages lets a browser keep a file for
 * ten minutes without asking; files of two versions could meet that way).
 * @param {string} key
 */
const fromServer = (key) => fetch(key, { cache: 'no-cache', credentials: 'same-origin' });

/**
 * The same, for a file that must be there. Its answer is read to the end before it is handed
 * on: a browser has a few connections to a server, each is held until its answer is read, and
 * a hundred files that wait for one another would never all be there.
 * @param {string} key
 */
async function wanted(key) {
  const response = await fromServer(key);
  if (!response.ok) throw new Error(`${key}: ${response.status}`);
  await response.clone().arrayBuffer();
  return response;
}

/**
 * An answer for the page, read to its end and put together anew. A copy out of a cache must not
 * be handed on as it is: Chrome passes it on piece by piece out of the worker's memory, and
 * clears it away there (garbage collection) while the page still reads. The rest never comes
 * (`net::ERR_ABORTED`), and with one script missing the app does not start.
 * @param {Response} response
 */
async function whole(response) {
  const { status, statusText, headers } = response;
  return new Response(await response.arrayBuffer(), { status, statusText, headers });
}

/**
 * What a promise comes to, or null when it fails or takes too long.
 * @template T
 * @param {number} ms @param {Promise<T>} promise
 * @returns {Promise<T | null>}
 */
async function within(ms, promise) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {Promise<null>} */
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── the sets ────────────────────────────────────────────────────────────────

/** @param {string} name */
const numberOf = (name) => Number(name.slice(SET.length));

/** The names of the sets there are, whole or not, the newest first. */
const sets = async () => (await caches.keys()).filter((name) => name.startsWith(SET)).toSorted((a, b) => numberOf(b) - numberOf(a));

/** The newest set that is whole. @returns {Promise<string | null>} */
async function newest() {
  for (const name of await sets()) if (await (await caches.open(name)).match(WHOLE)) return name;
  return null;
}

/** The files of a version, read out of the text of its worker: FILES, above. @param {string} text */
function listIn(text) {
  const list = /^const FILES = \[$([^\]]*)^\];$/m.exec(text)?.[1];
  if (list === undefined) throw new Error('the list of files was not found');
  return [...list.matchAll(/^ {2}'([^']+)',$/gm)].map((line) => /** @type {string} */ (line[1]));
}

/** @param {Response} one @param {Response | undefined} other */
async function alike(one, other) {
  if (!other) return false;
  const [a, b] = (await Promise.all([one.clone().arrayBuffer(), other.arrayBuffer()])).map((buffer) => new Uint8Array(buffer));
  return a !== undefined && b !== undefined && a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** @type {Promise<string> | null} */
let gathering = null;

/** Fetches the set the server has now; the name of the newest one, if that is what it is. One at a time. @returns {Promise<string>} */
function gather() {
  gathering ??= gatherSet().finally(() => {
    gathering = null;
  });
  return gathering;
}

async function gatherSet() {
  const page = await wanted(ROOT.href);
  // The list is the server's, not this worker's own: this may still be the worker of the version before.
  const keys = listIn(await (await wanted(worker.location.href)).text()).map(keyFor).filter((key) => inSet(key) && key !== ROOT.href);
  const files = await Promise.all(keys.map(async (key) => /** @type {[string, Response]} */ ([key, await wanted(key)])));
  // A site is changed as a whole: with the page the same before and after, what came in between is its own.
  if (!(await alike(page, await wanted(ROOT.href)))) throw new Error('the app changed while it was fetched');
  files.push([ROOT.href, page]);

  const last = await newest();
  if (last !== null) {
    const cache = await caches.open(last);
    // The marker is an entry too.
    if ((await cache.keys()).length === files.length + 1 && (await Promise.all(files.map(async ([key, response]) => alike(response, await cache.match(key))))).every(Boolean)) return last;
  }
  const name = `${SET}${Math.max(Date.now(), 1 + Math.max(0, ...(await sets()).map(numberOf)))}`;
  const cache = await caches.open(name);
  await Promise.all(files.map(([key, response]) => cache.put(key, response)));
  await cache.put(WHOLE, new Response('whole'));
  return name;
}

/** The set the page was opened from, as far as this worker remembers. @type {string | null} */
let inUse = null;

/** @param {string} name */
async function use(name) {
  inUse = name;
  await (await caches.open(NOTES)).put(ROOT.href, new Response(name));
}

/** The set a script or the style sheet is taken from: the page's, though the worker was stopped meanwhile. */
async function current() {
  inUse ??= (await (await (await caches.open(NOTES)).match(ROOT.href))?.text()) ?? null;
  return inUse !== null && (await caches.keys()).includes(inUse) ? inUse : newest();
}

/** Sets that no page is opened from any more. */
async function tidy() {
  const [last, now] = [await newest(), await current()];
  if (last === null) return;
  for (const name of await sets()) if (numberOf(name) < numberOf(last) && name !== now) await caches.delete(name);
}

// ── the worker's life ───────────────────────────────────────────────────────

worker.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // All or nothing: a worker that could not fetch every file is not installed, and the
      // browser tries again at the next visit.
      await Promise.all([gather(), ...[...SHARED].map(async (key) => cache.put(key, await wanted(key)))]);
      await worker.skipWaiting();
    })(),
  );
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== CACHE && name !== NOTES && !name.startsWith(SET)) await caches.delete(name);
      }
      const cache = await caches.open(CACHE);
      for (const request of await cache.keys()) {
        if (!SHARED.has(request.url)) await cache.delete(request);
      }
      await tidy();
      await worker.clients.claim();
    })(),
  );
});

worker.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const key = keyOf(event.request.url);
  if (key === null) return;
  event.respondWith(key === ROOT.href ? openPage(event) : inSet(key) ? ofThePage(key) : shared(key, event));
});

// ── the answers ─────────────────────────────────────────────────────────────

/**
 * The page: from the newest set, or from the set of a new version that is fetched first.
 * @param {FetchEvent} event
 * @returns {Promise<Response>}
 */
async function openPage(event) {
  const kept = await newest();
  if (kept === null) return fromServer(ROOT.href);
  const copy = /** @type {Response} */ (await (await caches.open(kept)).match(ROOT.href));

  const fresh = wanted(ROOT.href);
  const told = await within(PATIENCE_MS, fresh);
  // The set is looked at behind the page also when the server's word comes late, for the next time.
  const looked = fresh.then(gather);
  event.waitUntil(looked.catch(() => undefined));
  let set = kept;
  if (told !== null && (AT_HOME || !(await alike(told, copy.clone())))) set = (await within(NEW_SET_MS, looked)) ?? kept;

  await use(set);
  // Only now is it known which set the page has.
  event.waitUntil(looked.then(tidy).catch(() => undefined));
  return whole(set === kept ? copy : /** @type {Response} */ (await (await caches.open(set)).match(ROOT.href)));
}

/**
 * The style sheet, a script, a picture: of the set the page was opened from.
 * @param {string} key
 * @returns {Promise<Response>}
 */
async function ofThePage(key) {
  const set = await current();
  const copy = set === null ? undefined : await (await caches.open(set)).match(key);
  return copy ? whole(copy) : fromServer(key);
}

/**
 * What does not change with the version: the server's answer if it is good and comes in time,
 * else the copy.
 * @param {string} key
 * @param {FetchEvent} event
 * @returns {Promise<Response>}
 */
async function shared(key, event) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(key);
  const fresh = fromServer(key).then((response) => {
    // Only a good answer replaces the copy, which is written behind the page's.
    if (response.ok) event.waitUntil(cache.put(key, response.clone()));
    // In time is what is there to its end: an answer that stops half way would hold up the page for good.
    return whole(response);
  });
  if (!kept) return fresh;
  // The request goes on behind an answer from the copy, so the copy is renewed for the next time.
  event.waitUntil(fresh.catch(() => undefined));
  const answered = await within(PATIENCE_MS, fresh);
  return answered?.ok ? answered : whole(kept);
}
