/**
 * The recordings of the app's own piano (lib/salamander/, Salamander Grand Piano V3 by
 * Alexander Holm, CC BY 3.0): where each lies, by the key that was recorded.
 *
 * Every address is written out, so that what reads the code for the files the app loads
 * (tools/site.js, tests/sw.test.js) finds them.
 */

/** @type {ReadonlyMap<number, string>} MIDI note number of the recorded key, and the address of its file */
export const SAMPLE_FILES = new Map([
  [21, new URL('../../lib/salamander/A0v8.mp3', import.meta.url).href],
  [24, new URL('../../lib/salamander/C1v8.mp3', import.meta.url).href],
  [27, new URL('../../lib/salamander/Ds1v8.mp3', import.meta.url).href],
  [30, new URL('../../lib/salamander/Fs1v8.mp3', import.meta.url).href],
  [33, new URL('../../lib/salamander/A1v8.mp3', import.meta.url).href],
  [36, new URL('../../lib/salamander/C2v8.mp3', import.meta.url).href],
  [39, new URL('../../lib/salamander/Ds2v8.mp3', import.meta.url).href],
  [42, new URL('../../lib/salamander/Fs2v8.mp3', import.meta.url).href],
  [45, new URL('../../lib/salamander/A2v8.mp3', import.meta.url).href],
  [48, new URL('../../lib/salamander/C3v8.mp3', import.meta.url).href],
  [51, new URL('../../lib/salamander/Ds3v8.mp3', import.meta.url).href],
  [54, new URL('../../lib/salamander/Fs3v8.mp3', import.meta.url).href],
  [57, new URL('../../lib/salamander/A3v8.mp3', import.meta.url).href],
  [60, new URL('../../lib/salamander/C4v8.mp3', import.meta.url).href],
  [63, new URL('../../lib/salamander/Ds4v8.mp3', import.meta.url).href],
  [66, new URL('../../lib/salamander/Fs4v8.mp3', import.meta.url).href],
  [69, new URL('../../lib/salamander/A4v8.mp3', import.meta.url).href],
  [72, new URL('../../lib/salamander/C5v8.mp3', import.meta.url).href],
  [75, new URL('../../lib/salamander/Ds5v8.mp3', import.meta.url).href],
  [78, new URL('../../lib/salamander/Fs5v8.mp3', import.meta.url).href],
  [81, new URL('../../lib/salamander/A5v8.mp3', import.meta.url).href],
  [84, new URL('../../lib/salamander/C6v8.mp3', import.meta.url).href],
  [87, new URL('../../lib/salamander/Ds6v8.mp3', import.meta.url).href],
  [90, new URL('../../lib/salamander/Fs6v8.mp3', import.meta.url).href],
  [93, new URL('../../lib/salamander/A6v8.mp3', import.meta.url).href],
  [96, new URL('../../lib/salamander/C7v8.mp3', import.meta.url).href],
  [99, new URL('../../lib/salamander/Ds7v8.mp3', import.meta.url).href],
  [102, new URL('../../lib/salamander/Fs7v8.mp3', import.meta.url).href],
  [105, new URL('../../lib/salamander/A7v8.mp3', import.meta.url).href],
  [108, new URL('../../lib/salamander/C8v8.mp3', import.meta.url).href],
]);
