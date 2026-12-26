/**
 * Verovio behind the spike's renderer contract (see ../README.md, "The contract").
 *
 * Loaded as the two ES modules the package ships: the toolkit wrapper and the module that
 * carries the WebAssembly inside it, both vendored unchanged in /lib/verovio (so that the page
 * also runs from a host that has no node_modules, on a tablet). Nothing is built or bundled.
 */

import createVerovioModule from '../../../lib/verovio/verovio-module.mjs';
import { VerovioToolkit } from '../../../lib/verovio/verovio.mjs';

export const info = {
  name: 'verovio',
  label: 'Verovio',
  licence: 'LGPL-3.0-only',
  ships: ['lib/verovio/verovio-module.mjs', 'lib/verovio/verovio.mjs'],
  format: 'ES modules, WebAssembly embedded',
};

/** Verovio's default unit: half a staff space, in page units at scale 100. */
const UNIT = 9;

/** The brace stands left of the staves; the shell's title block is indented by as much (style.css). */
export const BRACE_MARGIN = 22;

/** A bar number stands over the first staff of a page; with no margin its top is cut off. */
const NUMBER_MARGIN = 14;

/**
 * What the shell wants of every page, whatever its size. The two spacings are the widest at
 * which three systems of the study still fit the landscape box.
 */
const FIXED = {
  header: 'none', // the shell sets title and composer itself
  footer: 'none',
  pageMarginRight: 0,
  pageMarginBottom: 0,
  adjustPageHeight: false,
  breaks: 'auto', // systems and pages are broken for the box, not as encoded
  breaksNoWidow: true, // no single bar alone on the last system
  spacingStaff: 7, // least distance between the two staves, in half staff spaces (default 12)
  spacingSystem: 3, // and between systems (default 4)
  justifyVertically: true, // spread the systems over the height of the page ...
  justificationBraceGroup: 0, // ... without pulling the two hands apart
  svgViewBox: true, // the SVG scales with its container
  xmlIdSeed: 1, // the same file gets the same ids every time it is loaded
};

/** Colours come from the shell's tokens: everything Verovio draws inherits fill and colour. */
export const css = `
  .s1-notation svg.definition-scale { color: var(--ink); fill: var(--ink); font-family: var(--serif); }
  .s1-notation g.tempo { display: none; }
  .s1-notation g.mNum { fill: var(--graphite); }
  .s1-notation .s1-played { color: var(--played); fill: var(--played); }
  .s1-notation g.note.s1-wrong { color: var(--red); fill: var(--red); }
`;

/** @type {Record<string, number>} */
const SEMITONES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** @type {Record<string, number>} */
const ALTER = { s: 1, f: -1, n: 0, ss: 2, x: 2, ff: -2 };

/**
 * The sounding pitch of an MEI note: its name and octave, raised or lowered by what sounds
 * (accid.ges, from the key or an earlier accidental in the bar) or by what is written on it.
 * @param {Element} note
 */
function midiOf(note) {
  const accid = note.querySelector('accid');
  const code = note.getAttribute('accid.ges') ?? accid?.getAttribute('accid.ges') ?? note.getAttribute('accid') ?? accid?.getAttribute('accid') ?? 'n';
  return (Number(note.getAttribute('oct')) + 1) * 12 + /** @type {number} */ (SEMITONES[note.getAttribute('pname') ?? 'c']) + (ALTER[code] ?? 0);
}

/**
 * MuseScore writes the instrument name into every file; the page has no use for it.
 * @param {string} xml
 */
const withoutPartName = (xml) => xml.replace(/<part-name>[^<]*<\/part-name>/g, '<part-name/>');

/**
 * @param {HTMLElement} container
 * @param {{ font?: string, tune?: Record<string, unknown> }} [options]   tune: Verovio options to try
 */
export async function create(container, { font = 'Bravura', tune = {} } = {}) {
  const toolkit = new VerovioToolkit(await createVerovioModule());
  /** @type {import('../checks.js').RenderedNote[]} */
  let notes = [];
  /** @type {Document | null} */
  let mei = null;
  let pages = 0;

  /** @param {import('../checks.js').Box} box */
  function boxOptions({ width, height, staffSpace }) {
    const scale = Math.round((staffSpace / (2 * UNIT)) * 100);
    const units = (/** @type {number} */ px) => Math.round((px * 100) / scale);
    return { scale, pageWidth: units(width), pageHeight: units(height), pageMarginLeft: units(BRACE_MARGIN), pageMarginTop: units(NUMBER_MARGIN) };
  }

  /**
   * Every note of the file: where it is in the music and which element draws it. Read from the
   * MEI that Verovio made of the file, in one pass and with one call per bar; asking the
   * toolkit about each note in turn took 1.4 s for 1 152 notes.
   */
  function readNotes() {
    mei = new DOMParser().parseFromString(toolkit.getMEI(), 'application/xml');
    const tiedIn = new Set([...mei.querySelectorAll('tie')].map((tie) => (tie.getAttribute('endid') ?? '').slice(1)));
    const perQuarter = Number(mei.querySelector('staffDef[ppq]')?.getAttribute('ppq')) || 1;
    /** @type {import('../checks.js').RenderedNote[]} */
    const found = [];
    for (const measure of mei.querySelectorAll('measure')) {
      const number = Number(measure.getAttribute('n'));
      const page = toolkit.getPageWithElement(/** @type {string} */ (measure.getAttribute('xml:id')));
      for (const layer of measure.querySelectorAll('layer')) {
        const staff = Number(layer.closest('staff')?.getAttribute('n'));
        const chordStart = new Map();
        let at = 0; // quarter notes from the start of the bar
        for (const item of layer.querySelectorAll('note, chord, rest, space')) {
          const chord = item.localName === 'note' ? item.closest('chord') : null;
          const pos = chord ? chordStart.get(chord) : at;
          if (!chord) at += Number(item.getAttribute('dur.ppq') ?? 0) / perQuarter;
          if (item.localName === 'chord') chordStart.set(item, pos);
          if (item.localName !== 'note') continue;
          const key = /** @type {string} */ (item.getAttribute('xml:id'));
          found.push({ key, measure: number, staff, midi: midiOf(item), pos, tiedFrom: tiedIn.has(key), page });
        }
      }
    }
    return found;
  }

  return {
    info: { ...info, version: toolkit.getVersion(), font },

    /** @param {string} xml @param {import('../checks.js').Box} box */
    async open(xml, box) {
      toolkit.setOptions({ ...FIXED, font, ...tune, ...boxOptions(box) });
      if (!toolkit.loadData(withoutPartName(xml))) throw new Error(`Verovio could not load the file: ${toolkit.getLog()}`);
      pages = toolkit.getPageCount();
      notes = [];
      return { pages };
    },

    /** @param {import('../checks.js').Box} box */
    reflow(box) {
      toolkit.setOptions(boxOptions(box));
      toolkit.redoLayout();
      pages = toolkit.getPageCount();
      notes = [];
      return { pages };
    },

    /** @param {number} page   counted from 1 */
    show(page) {
      container.innerHTML = toolkit.renderToSVG(page);
    },

    notes() {
      if (notes.length === 0) notes = readNotes();
      return notes;
    },

    /** The element of one notehead on the page shown, or null when it is on another page. */
    element: (/** @type {string} */ key) => container.querySelector(`g.note[id="${key}"]`),
    /** The notehead itself, for its box. */
    head: (/** @type {string} */ key) => container.querySelector(`g.note[id="${key}"] > g.notehead`),
    /** Does the library give every notehead an id of its own? */
    nativeIds: true,
    /** The stem of a chord belongs to the chord, not to one of its notes. */
    chordElement: (/** @type {string} */ key) => container.querySelector(`g.note[id="${key}"]`)?.closest('g.chord') ?? container.querySelector(`g.note[id="${key}"]`),
    systems: () => [...container.querySelectorAll('g.system')].map((system) => [...system.querySelectorAll('g.staff')]),
    /** The five lines of the staff an element stands on. */
    staffLines: (/** @type {Element} */ element) => [...(element.closest('g.staff')?.querySelectorAll(':scope > path') ?? [])].slice(0, 5),

    /** What the library itself says about the order of performance. */
    performance() {
      if (!mei) readNotes();
      const document_ = /** @type {Document} */ (mei);
      const numberOf = new Map([...document_.querySelectorAll('measure')].map((measure) => [measure.getAttribute('xml:id'), Number(measure.getAttribute('n'))]));
      const tiedIn = new Set([...document_.querySelectorAll('tie')].map((tie) => (tie.getAttribute('endid') ?? '').slice(1)));
      const bars = [];
      let struck = 0;
      let onsets = 0;
      for (const entry of toolkit.renderToTimemap({ includeMeasures: true })) {
        if (entry.measureOn) bars.push(numberOf.get(entry.measureOn.replace(/-rend\d+$/, '')));
        const here = (entry.on ?? []).filter((/** @type {string} */ id) => !tiedIn.has(id.replace(/-rend\d+$/, ''))).length;
        struck += here;
        if (here > 0) onsets += 1;
      }
      return { bars, struck, onsets };
    },

    destroy() {
      toolkit.destroy();
      container.replaceChildren();
    },
  };
}
