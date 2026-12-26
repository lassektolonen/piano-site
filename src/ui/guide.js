/**
 * The guide on the screen (docs/UI.md §8, *The guide*): the pages that follow the cover, *Welcome*,
 * *Finding your way* and *Cable or microphone*, and *The loop*, which comes by itself when bars are
 * looped for the first time. *Tutorial* in Settings opens them all. Their order and when they are
 * due is src/ui/guide-plan.js; the pages are written in index.html.
 *
 * One of them is up at a time. While it is, the app under it takes no touch, no key and no
 * focus. A page is turned by a click or a tap anywhere on it but on its controls and its
 * choices, by its word *Go on*, a finger moved to the left, Enter, the space bar, the right
 * arrow or Escape. A finger moved to the right, or the left arrow, brings the page before it
 * back. Tab goes to its controls. *Do not show again* is kept as soon as it is touched; the
 * pages share it, and have it only where they came by themselves. While the cover stands over the
 * guide, a touch or a key takes the cover away and nothing more.
 *
 * To go on from the *Welcome* is to accept the terms of use, as the line at its foot says. Until
 * they are accepted nothing but its word *Go on* turns it: a touch elsewhere does nothing, and a
 * key that turns the other pages goes to that word. The two texts the line names open on a page
 * of the app; the guide stands aside meanwhile, and the Welcome is back when that is closed.
 *
 * Untested on device: run in headless Chrome only.
 */

import { COVER_TURN_MS } from './cover.js';
import { allPages, createDue } from './guide-plan.js';
import { readSwipes } from './swipe.js';

/** @param {string} id */
function el(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with the id "${id}"`);
  return element;
}

/** @typedef {import('./guide-plan.js').GuidePage} GuidePage */

/**
 * @typedef {Object} GuideHooks
 * @property {{ get: () => import('./guide-plan.js').Ticks, change: (how: (kept: import('./guide-plan.js').Ticks) => import('./guide-plan.js').Ticks) => unknown }} kept   whether *Do not show again* is ticked (src/storage/guide-store.js)
 * @property {{ get: () => string, change: (how: () => string) => unknown }} terms   the day of the terms of use that were accepted (the same file)
 * @property {(up: boolean) => void} [shown]      a page came up, or the last one went
 * @property {() => void} [explained]             the last page is going, within the touch or the key that turned it
 * @property {(name: string) => boolean} [read]   one of the texts named on the Welcome was asked for: whether the app shows it
 * @property {(then: () => void) => void} [uncovered]   calls back once the cover that stands over the guide is out of sight (src/ui/cover.js, `whenGone`); left out, nothing covers it
 * @property {() => boolean} [stillWanted]        whether the system asks for less motion
 */

/**
 * @param {GuideHooks} on
 */
export function createGuide(on) {
  const root = el('guide');
  const app = el('app');
  /** The pages, by name. */
  const pages = new Map(allPages().map((page) => [page, el(`guide-${page}`)]));
  const stillWanted = on.stillWanted ?? (() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const plan = createDue(on.kept, on.terms);

  /**
   * The page that is up, those that were before it and those that follow it (`asked`: opened by a word of the app).
   * @type {{ kind: GuidePage, before: GuidePage[], then: GuidePage[], asked: boolean } | null}
   */
  let up = null;
  /** The words touched for a text of the app, for which the guide stands aside. @type {HTMLElement | null} */
  let aside = null;
  /** What had the focus before the guide came up. @type {Element | null} */
  let focused = null;
  /**
   * Whether the cover still stands over the guide. Until it is out of sight the keys are the
   * cover's and do nothing here; nor does the rest of the key press that took it away.
   */
  let covered = on.uncovered !== undefined;
  on.uncovered?.(() => setTimeout(() => void (covered = false), 0));

  /** @param {GuidePage} page */
  const elementOf = (page) => /** @type {HTMLElement} */ (pages.get(page));
  /** @param {HTMLElement} of */
  const tickOf = (of) => /** @type {HTMLButtonElement} */ (of.querySelector('.guide-tick'));
  /** @param {HTMLElement} of */
  const wordOf = (of) => /** @type {HTMLButtonElement} */ (of.querySelector('.guide-on'));
  /** Whether the page that is up has the tick: one opened by a word has none. */
  const hasTick = () => up !== null && !up.asked;
  /** The element that is up. */
  const elementUp = () => (up === null ? null : elementOf(up.kind));

  /** Whether the page that is up is turned by its word alone: the Welcome, until the terms of use are accepted. */
  const byWordOnly = () => up?.kind === 'welcome' && !plan.accepted();

  /** The app under the guide takes no touch, no key and no focus while something is up. */
  function hold() {
    const held = up !== null && aside === null;
    if (held && root.hidden) focused = document.activeElement;
    root.hidden = !held;
    app.inert = held;
    on.shown?.(up !== null);
    if (!held && focused instanceof HTMLElement && focused.isConnected) focused.focus({ preventScroll: true });
    if (!held) focused = null;
  }

  /** @param {HTMLElement} element what comes up */
  function raise(element) {
    element.classList.remove('leaving');
    element.hidden = false;
    // The page on the loop says that the bars repeat now, and leads to the music, only where it came by itself.
    if (up?.kind === 'loop') element.toggleAttribute('data-alone', up.then.length === 0);
    const tick = tickOf(element);
    tick.hidden = !hasTick();
    tick.setAttribute('aria-pressed', String(plan.ticked()));
    hold();
  }

  /**
   * Turns away what is up, as the cover turns, or at once where the system asks for less motion.
   * @param {HTMLElement} element @param {() => void} then   once it is out of sight
   */
  function turn(element, then) {
    let gone = false;
    const hide = () => {
      if (gone) return;
      gone = true;
      element.hidden = true;
      element.classList.remove('leaving');
      then();
    };
    if (stillWanted()) return hide();
    element.style.setProperty('--cover-turn-ms', `${COVER_TURN_MS}ms`);
    element.classList.add('leaving');
    element.addEventListener('transitionend', hide, { once: true });
    // The timer stands in for a transition that never ends (a tab in the background).
    setTimeout(hide, COVER_TURN_MS + 100);
  }

  /**
   * Brings a page back from the left, over the one that is up.
   * @param {HTMLElement} element @param {() => void} then   once it is there
   */
  function turnBack(element, then) {
    let there = false;
    const end = () => {
      if (there) return;
      there = true;
      element.classList.remove('returning');
      then();
    };
    if (stillWanted()) return end();
    element.style.setProperty('--cover-turn-ms', `${COVER_TURN_MS}ms`);
    // It begins where the turn of the page has left it, out of sight, and that at once.
    element.classList.add('away');
    void element.offsetWidth;
    element.classList.replace('away', 'returning');
    element.addEventListener('transitionend', end, { once: true });
    setTimeout(end, COVER_TURN_MS + 100);
  }

  /** Whether something is on its way out or in: a second touch does nothing more. */
  let turning = false;
  /** Whether the last page is on its way out: nothing is explained any more. */
  let ending = false;

  /** Brings up the first of these pages; the others follow it. @param {GuidePage[]} these @param {boolean} [asked] @param {GuidePage[]} [before] */
  function open([kind, ...then], asked = false, before = []) {
    if (!kind) return;
    up = { kind, before, then, asked };
    raise(elementOf(kind));
  }

  /**
   * What is up goes on: to the page that follows it, and the last one to the app.
   * @param {boolean} [byWord]   by its word *Go on*, which on the Welcome accepts the terms of use
   */
  function goOn(byWord = false) {
    if (!up || turning) return;
    if (byWordOnly()) {
      if (!byWord) return;
      plan.accept();
    }
    const was = up;
    const element = /** @type {HTMLElement} */ (elementUp());
    turning = true;
    if (was.then.length > 0) {
      // The next page lies under this one before it turns.
      open(was.then, was.asked, [...was.before, was.kind]);
      turn(element, () => {
        turning = false;
      });
      return;
    }
    ending = true;
    // Within the touch or the key that turns it: a browser starts a microphone in no other moment.
    on.explained?.();
    turn(element, () => {
      turning = false;
      ending = false;
      up = null;
      hold();
    });
  }

  /** The page before the one that is up comes back, if there is one. */
  function goBack() {
    if (!up || turning) return;
    const was = up;
    const before = was.before.at(-1);
    if (!before) return;
    const element = /** @type {HTMLElement} */ (elementUp());
    turning = true;
    // Of the pages the one written later lies on top (index.html), and that is the one before.
    open([before, was.kind, ...was.then], was.asked, was.before.slice(0, -1));
    turnBack(elementOf(before), () => {
      element.hidden = true;
      turning = false;
    });
  }

  /** A text that the Welcome names opens on a page of the app, and the guide stands aside for it. @param {string} name */
  function read(name) {
    const words = /** @type {HTMLElement | null} */ (elementUp()?.querySelector(`[data-text="${name}"]`));
    if (!words || turning || aside) return;
    aside = words;
    // The app takes the focus again before the text does.
    hold();
    if (!on.read?.(name)) comeBack();
  }

  /** The guide is back from standing aside, the focus on the words that were touched. */
  function comeBack() {
    const words = aside;
    aside = null;
    hold();
    words?.focus({ preventScroll: true });
  }

  // ── Touches and keys ───────────────────────────────────────────────────────

  for (const element of pages.values()) {
    const tick = tickOf(element);
    tick.addEventListener('click', () => {
      if (!hasTick()) return;
      plan.tick(!plan.ticked());
      tick.setAttribute('aria-pressed', String(plan.ticked()));
    });
    wordOf(element).addEventListener('click', () => goOn(true));
    // A finger moved to the left turns it, as it turns a page of the menu; one moved to the right brings the page before it back.
    readSwipes(element, '.guide-tick, .choices', (by) => {
      if (by === 1) goOn();
      else goBack();
    });
  }
  for (const link of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-text]'))) {
    link.addEventListener('click', () => read(link.dataset.text ?? ''));
  }
  // A click or a tap anywhere on a page turns it, as its word does: the word is small. One on a
  // control is the control's, and one on the line with the choice does nothing more, so
  // that a finger beside a choice does not turn the page. A click, not the end of a touch: a
  // finger that moved the page up or down leaves none. Asked of the click's path, not of its
  // target: a control that has just written its word anew no longer holds what was touched.
  for (const page of pages.values()) {
    page.addEventListener('click', (event) => {
      if (event.composedPath().some((one) => one instanceof Element && one.matches('button, .guide-by'))) return;
      goOn();
    });
  }

  // While something is up no key reaches the app. A control of the guide that has the focus
  // still gets its Enter and its space bar, and Tab moves between the controls. A key held down
  // turns one page, not all of them.
  /** @param {KeyboardEvent} event */
  const key = (event) => {
    if (!up || aside) return;
    event.stopPropagation();
    if (covered || event.type !== 'keydown' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const onControl = event.target instanceof Element && event.target.closest('button') !== null && root.contains(event.target);
    if (event.key === 'Escape' || event.key === 'ArrowRight' || ((event.key === 'Enter' || event.key === ' ') && !onControl)) {
      event.preventDefault();
      if (byWordOnly()) wordOf(/** @type {HTMLElement} */ (elementUp())).focus({ preventScroll: true });
      else goOn();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goBack();
    } else if (event.key === 'Tab' && !(event.target instanceof Element && root.contains(event.target))) {
      // The focus was left outside the guide: it comes to the word that goes on.
      event.preventDefault();
      const element = elementUp();
      if (element) wordOf(element).focus({ preventScroll: true });
    }
  };
  // On the document, where the cover hears its key (src/ui/cover.js): the cover, made first, hears it first.
  document.addEventListener('keydown', key, { capture: true });
  document.addEventListener('keyup', key, { capture: true });

  return {
    /**
     * The pages that follow the cover, where they are due: the first comes up, under the cover
     * while that is still there.
     * @returns {boolean} whether they came up
     */
    start() {
      const due = plan.due();
      if (up || due.length === 0) return false;
      plan.seen();
      open(due);
      return true;
    },
    /** The page on the cable and the microphone, asked for by a word: it has no tick, and goes back to where it was opened. */
    piano() {
      if (!up) open(['piano'], true);
    },
    /** *Tutorial*: all the pages, from the welcome on, asked for by a word: they have no tick, and whether they come at the next start stays as it was. */
    again() {
      if (!up) open(allPages(), true);
    },
    /** The page on the loop, by itself: it has no tick, and goes back to the music. */
    loop() {
      if (!up) open(['loop'], true);
    },
    /** Nothing of the guide is due until the next start. */
    rest: plan.seen,
    /** One of the texts that the Welcome names, where that is up. */
    read,
    /** The text of the app that the guide stood aside for is closed: the page that named it is back. */
    back() {
      if (aside) comeBack();
    },
    /** Whether a page of it is up, or stands aside for a text. */
    up: () => up !== null,
    /** Whether one of its pages is up and not the last on its way out: the microphone is not asked for by itself over them. */
    explaining: () => up !== null && !ending,
  };
}
