/**
 * The sound files of the course's recorded voices on the device (docs/TECHNICAL.md §4, *The
 * voice*). They are not in the service worker's list, so that the app's first opening does not
 * wait for them: a stage's clips are fetched when one of its Learn pages is opened, that page's
 * first, and kept in a cache of their own. A page whose clips are all here is read without a
 * network.
 *
 * A clip's address has the mark of its sound in it (src/course/narration.js), so what is kept
 * under an address never changes: it is asked of the server once. A clip that no page asks for
 * any more is cleared away.
 */

/** Not a name of the service worker's, which clears away its own old ones (`PREFIX` in sw.js). */
const KEPT = 'piano-voice';

/** The app's folder: the page lies in it. */
const ROOT = new URL('./', document.baseURI);

/**
 * @param {() => readonly string[]} all   the addresses of all the clips there are
 */
export function createClips(all) {
  /** The clips of the page shown, ready to be played: a clip's address to one in the page's memory. @type {Map<string, string>} */
  const ready = new Map();
  /** Counts the pages shown: the fetching for one left goes no further. */
  let shown = 0;
  let tidied = false;

  /** @returns {Promise<Cache | null>} null where the browser keeps none (a page not served securely) */
  const kept = async () => ('caches' in window ? window.caches.open(KEPT).catch(() => null) : null);

  /**
   * A clip from the device, else from the server, which is then kept.
   * @param {Cache | null} cache @param {string} address
   * @returns {Promise<Response>}
   */
  async function got(cache, address) {
    const url = new URL(address, ROOT).href;
    const here = await cache?.match(url);
    if (here) return here;
    const answer = await window.fetch(url);
    if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
    // Without room the clip is played all the same, and asked for again the next time.
    await cache?.put(url, answer.clone()).catch(() => undefined);
    return answer;
  }

  /** @param {Cache | null} cache */
  async function tidy(cache) {
    if (tidied || !cache) return;
    tidied = true;
    const asked = new Set(all().map((address) => new URL(address, ROOT).href));
    for (const request of await cache.keys()) if (!asked.has(request.url)) await cache.delete(request);
  }

  function leave() {
    shown += 1;
    for (const url of ready.values()) URL.revokeObjectURL(url);
    ready.clear();
  }

  return {
    /**
     * A page is shown: its clips are made ready, then those of its neighbours put by, one after
     * another. What cannot be had now is asked for at the next page.
     * @param {readonly string[]} page @param {readonly string[]} stage
     */
    async show(page, stage) {
      leave();
      const own = shown;
      try {
        const cache = await kept();
        for (const address of page) {
          const sound = await (await got(cache, address)).blob();
          if (own !== shown) return;
          ready.set(address, URL.createObjectURL(sound));
        }
        if (!cache) return;
        for (const address of stage) {
          if (own !== shown) return;
          if (!(await cache.match(new URL(address, ROOT).href))) await got(cache, address);
        }
        await tidy(cache);
      } catch {
        // No network, or no room.
      }
    },
    /** The page is left: what was made ready for it is let go. */
    leave,
    /** Whether a page can be read now: its clips are all here, or there is a network to fetch them by. @param {readonly string[]} page */
    can: (page) => navigator.onLine || page.every((address) => ready.has(address)),
    /** Where a clip is played from. @param {string} address */
    source: (address) => ready.get(address) ?? new URL(address, ROOT).href,
  };
}
