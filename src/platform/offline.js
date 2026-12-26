/**
 * The copy of the app on the device: registers the service worker (`/sw.js`) and reports
 * whether the app can open without a network.
 *
 * A browser offers service workers only to a page from `https://` or `localhost`. Opened from
 * a laptop's network address the app works, and needs that network every time.
 *
 * Untested on device.
 */

import { createEmitter } from '../input/source.js';

/**
 * `ready`: every file of the app is kept on the device. `starting`: they are being fetched.
 * `unsupported`: this browser, or this address, has no service workers. `failed`: the worker
 * could not be installed (most often: a file could not be fetched).
 * @typedef {'idle' | 'starting' | 'ready' | 'unsupported' | 'failed'} OfflineState
 */

/**
 * @typedef {Object} OfflineStatus
 * @property {OfflineState} state
 * @property {string} [detail]   error text, for `failed`
 */

/**
 * @typedef {Object} Offline
 * @property {() => Promise<void>} start
 * @property {() => OfflineStatus} status
 * @property {(callback: (status: OfflineStatus) => void) => () => void} onStatus
 */

/** @returns {Pick<ServiceWorkerContainer, 'register' | 'ready'> | null} `null` where there are no service workers */
function browserContainer() {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
}

/**
 * @param {Object} [options]
 * @param {Pick<ServiceWorkerContainer, 'register' | 'ready'> | null} [options.container]   defaults to the browser's; `null` means "no service workers here"
 * @param {string} [options.script]   the worker's address; it answers for everything at or below its own folder
 * @returns {Offline}
 */
export function createOffline(options = {}) {
  const container = options.container === undefined ? browserContainer() : options.container;
  const script = options.script ?? new URL('../../sw.js', import.meta.url).href;

  /** @type {import('../input/source.js').Emitter<OfflineStatus>} */
  const statuses = createEmitter();
  /** @type {OfflineStatus} */
  let status = { state: 'idle' };
  /** @type {Promise<void> | null} */
  let started = null;

  /** @param {OfflineStatus} next */
  function setStatus(next) {
    status = next;
    statuses.emit(status);
  }

  async function register() {
    if (!container) {
      setStatus({ state: 'unsupported' });
      return;
    }
    setStatus({ state: 'starting' });
    try {
      const registration = await container.register(script);
      // `ready` resolves once a worker is active, and a worker becomes active only after it
      // has fetched every file on its list. It never rejects: a first worker that fails to
      // install is thrown away ("redundant"), and that is the only sign of it.
      const installing = registration.installing;
      /** @type {Promise<never>} */
      const thrownAway = new Promise((_, reject) => {
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'redundant') reject(new Error('a file of the app could not be fetched'));
        });
      });
      await Promise.race([container.ready, thrownAway]);
      setStatus({ state: 'ready' });
    } catch (error) {
      setStatus({ state: 'failed', detail: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    start() {
      started ??= register();
      return started;
    },
    status: () => status,
    onStatus: statuses.on,
  };
}
