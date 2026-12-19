/**
 * The service worker: keeps a copy of the app's files on the device, so that the app opens
 * without a network once it has been opened with one.
 *
 * The network comes first. Every file of the app is asked for from the server, and the copy on
 * the device is renewed with each answer; the copy is used when the server does not answer,
 * or not within PATIENCE_MS. With a network the app is therefore always the newest one, as it
 * would be without a service worker, and nothing has to be reloaded twice after a change. The
 * price is a round of small requests at every start. The app has no build step that could
 * stamp a version into this file, which is what the other common design (serve the copy first,
 * replace all of it when the version changes) would need. See docs/TECHNICAL.md §5.
 *
 * It answers for the files in FILES only. Everything else under the same address (the spikes'
 * pages) goes to the network as if this file were not there.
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
   finds differ: add a new file here when the test asks for it. './' is index.html. */
const FILES = [
  './',
  'manifest.webmanifest',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-400-italic.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-400-normal.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-700-normal.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-ext-400-italic.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-ext-400-normal.woff2',
  'lib/fonts/old-standard-tt/old-standard-tt-latin-ext-700-normal.woff2',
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
  'lib/verovio/verovio-module.mjs',
  'lib/verovio/verovio.mjs',
  'scores/amazing-grace.musicxml',
  'scores/au-clair-de-la-lune.musicxml',
  'scores/bach-invention-8.musicxml',
  'scores/bach-prelude-in-c.musicxml',
  'scores/bella-ciao-in-a-minor.musicxml',
  'scores/brahms-lullaby.musicxml',
  'scores/brahms-waltz-op39-15.musicxml',
  'scores/burgmuller-arabesque.musicxml',
  'scores/burgmuller-ballade.musicxml',
  'scores/burgmuller-la-candeur.musicxml',
  'scores/chopin-prelude-op28-20.musicxml',
  'scores/chopin-prelude-op28-4.musicxml',
  'scores/chopin-prelude-op28-7.musicxml',
  'scores/clementi-sonatina-op36-1.musicxml',
  'scores/fur-elise.musicxml',
  'scores/happy-birthday-to-you.musicxml',
  'scores/hot-cross-buns.musicxml',
  'scores/jingle-bells.musicxml',
  'scores/kuckuck.musicxml',
  'scores/lightly-row.musicxml',
  'scores/mary-had-a-little-lamb.musicxml',
  'scores/menuet-in-g-minor.musicxml',
  'scores/menuet-in-g.musicxml',
  'scores/mozart-rondo-alla-turca.mxl',
  'scores/musette-in-d.musicxml',
  'scores/ode-to-joy-five-finger.musicxml',
  'scores/ode-to-joy-in-g.musicxml',
  'scores/oh-susanna.musicxml',
  'scores/satie-gymnopedie-1.musicxml',
  'scores/scarborough-fair.musicxml',
  'scores/study-in-d.musicxml',
  'scores/study-in-f.musicxml',
  'scores/swan-lake-theme.musicxml',
  'scores/danny-boy.musicxml',
  'scores/tchaikovsky-old-french-song.musicxml',
  'scores/twinkle-twinkle.musicxml',
  'scores/ukko-nooa.musicxml',
  'scores/when-the-saints.musicxml',
  'src/app.js',
  'src/engine/accompany.js',
  'src/engine/calibrate.js',
  'src/engine/lineup.js',
  'src/engine/listen.js',
  'src/engine/loop.js',
  'src/engine/metronome.js',
  'src/engine/pace.js',
  'src/engine/recorder.js',
  'src/engine/session.js',
  'src/engine/time.js',
  'src/engine/wait.js',
  'src/input/audio.js',
  'src/input/capture-worklet.js',
  'src/input/detect.js',
  'src/input/dsp.js',
  'src/input/ear.js',
  'src/input/key-hearing.js',
  'src/input/listen-worker.js',
  'src/input/listening.js',
  'src/input/resample.js',
  'src/input/run-hearing.js',
  'src/input/sound-file.js',
  'src/input/sound-log.js',
  'src/input/midi.js',
  'src/input/note-ear.js',
  'src/input/note-follower.js',
  'src/input/note-judge.js',
  'src/input/note-listening.js',
  'src/input/note-strikes.js',
  'src/input/notes.js',
  'src/input/scripted.js',
  'src/input/source.js',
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
  'src/progress/runs.js',
  'src/render/book.js',
  'src/render/box.js',
  'src/render/marks.js',
  'src/render/notation.js',
  'src/render/verovio-worker.js',
  'src/score/fingering.js',
  'src/score/model.js',
  'src/score/musicxml.js',
  'src/score/mxl.js',
  'src/score/performance.js',
  'src/score/pitch.js',
  'src/score/xml.js',
  'src/storage/backup.js',
  'src/storage/bundled.js',
  'src/storage/database.js',
  'src/storage/fingers-store.js',
  'src/storage/library.js',
  'src/storage/notes-store.js',
  'src/storage/piece-store.js',
  'src/storage/run-store.js',
  'src/storage/settings.js',
  'src/ui/contents.js',
  'src/ui/cover.js',
  'src/ui/icons/apple-touch-icon.png',
  'src/ui/icons/icon-192.png',
  'src/ui/icons/icon-512.png',
  'src/ui/icons/icon-maskable-512.png',
  'src/ui/key-picture.js',
  'src/ui/keyboard.js',
  'src/ui/keys.js',
  'src/ui/launch/launch-1640x2360.png',
  'src/ui/launch/launch-1668x2388.png',
  'src/ui/launch/launch-2048x2732.png',
  'src/ui/launch/launch-2360x1640.png',
  'src/ui/launch/launch-2388x1668.png',
  'src/ui/launch/launch-2732x2048.png',
  'src/ui/layout.js',
  'src/ui/progress.js',
  'src/ui/style.css',
  'src/ui/text.js',
  'src/ui/touch.js',
  'src/ui/wheel.js',
  'src/version.js',
];

/* Other sites of the same account share this origin on GitHub Pages, and their caches with
   it: only caches with this prefix are this app's to delete. */
const PREFIX = 'piano-app-';
const CACHE = `${PREFIX}v1`;

/** How long the server may take before the copy on the device is used instead. */
const PATIENCE_MS = 3000;

const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
const ROOT = new URL('./', worker.location.href);
const KEPT = new Set(FILES.map((file) => new URL(file, ROOT).href));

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
  if (asked.href === new URL('index.html', ROOT).href) return ROOT.href;
  return KEPT.has(asked.href) ? asked.href : null;
}

/**
 * Asks the server, past the browser's own cache (GitHub Pages lets a browser keep a file for
 * ten minutes without asking; files of two versions could meet that way).
 * @param {string} key
 */
const fromServer = (key) => fetch(key, { cache: 'no-cache', credentials: 'same-origin' });

worker.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // All or nothing: a worker that could not fetch every file is not installed, and the
      // browser tries again at the next visit.
      await Promise.all(
        [...KEPT].map(async (key) => {
          const response = await fromServer(key);
          if (!response.ok) throw new Error(`${key}: ${response.status}`);
          await cache.put(key, response);
        }),
      );
      await worker.skipWaiting();
    })(),
  );
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
      }
      const cache = await caches.open(CACHE);
      for (const request of await cache.keys()) {
        if (!KEPT.has(request.url)) await cache.delete(request);
      }
      await worker.clients.claim();
    })(),
  );
});

worker.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const key = keyOf(event.request.url);
  if (key) event.respondWith(answer(key, event));
});

/**
 * @param {string} key
 * @param {FetchEvent} event
 * @returns {Promise<Response>}
 */
async function answer(key, event) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(key);

  const fresh = fromServer(key).then((response) => {
    // Only a good answer replaces the copy; the page gets it at once, the copy is written behind it.
    if (response.ok) event.waitUntil(cache.put(key, response.clone()));
    return response;
  });
  if (!kept) return fresh;

  // With a copy at hand: the server's answer if it is good and comes in time, else the copy.
  // The request goes on behind a late answer, so the copy is renewed for the next time.
  event.waitUntil(fresh.catch(() => undefined));
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {Promise<Response>} */
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(kept), PATIENCE_MS);
  });
  try {
    return await Promise.race([fresh.then((response) => (response.ok ? response : kept)), late]);
  } catch {
    return kept;
  } finally {
    clearTimeout(timer);
  }
}
