/**
 * The course's pictures: line drawings, a file each in `pictures/`, by the names the steps call
 * them by (`Picture.drawing`, src/course/course.js).
 *
 * Every one is an SVG of 720 by 480 without a frame or a ground, in the classes of the figures
 * (`.fig` in src/ui/style.css), so that put into the page it takes the paper's colours. How they
 * are drawn, and from what: docs/TECHNICAL.md §4, *The course*.
 *
 * Each file is addressed beside this module, which is how the service worker's list and the
 * published site find it (tests/sw.test.js, tools/site.js).
 *
 * Pure module: data only.
 */

/** Where each drawing is, by its name; in the order the course first needs them. @type {Readonly<Record<string, string>>} */
export const PICTURES = Object.freeze({
  'app-page-marks': new URL('./pictures/app-page-marks.svg', import.meta.url).href,
  sitting: new URL('./pictures/sitting.svg', import.meta.url).href,
  'bench-height': new URL('./pictures/bench-height.svg', import.meta.url).href,
  'round-hand': new URL('./pictures/round-hand.svg', import.meta.url).href,
  'hands-on-keys': new URL('./pictures/hands-on-keys.svg', import.meta.url).href,
  'thumb-on-c': new URL('./pictures/thumb-on-c.svg', import.meta.url).href,
  'two-hands-numbers': new URL('./pictures/two-hands-numbers.svg', import.meta.url).href,
  'arm-weight': new URL('./pictures/arm-weight.svg', import.meta.url).href,
  'thumb-under': new URL('./pictures/thumb-under.svg', import.meta.url).href,
  'hands-on-staves': new URL('./pictures/hands-on-staves.svg', import.meta.url).href,
  'hand-over-rest': new URL('./pictures/hand-over-rest.svg', import.meta.url).href,
  pedal: new URL('./pictures/pedal.svg', import.meta.url).href,
  voicing: new URL('./pictures/voicing.svg', import.meta.url).href,
  alberti: new URL('./pictures/alberti.svg', import.meta.url).href,
  octave: new URL('./pictures/octave.svg', import.meta.url).href,
  'right-octave': new URL('./pictures/right-octave.svg', import.meta.url).href,
  leap: new URL('./pictures/leap.svg', import.meta.url).href,
  'wrist-staccato': new URL('./pictures/wrist-staccato.svg', import.meta.url).href,
  'finger-over': new URL('./pictures/finger-over.svg', import.meta.url).href,
  phrase: new URL('./pictures/phrase.svg', import.meta.url).href,
  'crossed-hands': new URL('./pictures/crossed-hands.svg', import.meta.url).href,
  'hand-to-hand': new URL('./pictures/hand-to-hand.svg', import.meta.url).href,
  'away-from-keys': new URL('./pictures/away-from-keys.svg', import.meta.url).href,
});
