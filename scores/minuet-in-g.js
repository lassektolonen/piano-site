/**
 * Menuet in G, BWV Anh. 114, bars 1–16 (the first section).
 * Christian Petzold, from the Notebook for Anna Magdalena Bach (1725). Public domain.
 *
 * Set by hand for this project in the shorthand of `src/score/shorthand.js`. The bass is
 * simplified and the ornaments are left out; it is a test piece, not an edition.
 */

/** @typedef {import('../src/score/shorthand.js').ShorthandPiece} ShorthandPiece */

const m1 = { rh: 'D5:q@5 [G4:e@1 A4:e] [B4:e C5:e]', lh: 'G3:h@5 A3:q' };
const m2 = { rh: 'D5:q G4:q G4:q', lh: 'B3:h.' };
const m3 = { rh: 'E5:q@5 [C5:e@1 D5:e] [E5:e F#5:e]', lh: 'C4:h.' };
const m4 = { rh: 'G5:q G4:q G4:q', lh: 'B3:h.' };
const m5 = { rh: 'C5:q@4 [D5:e C5:e] [B4:e A4:e]', lh: 'A3:h.' };
const m6 = { rh: 'B4:q [C5:e B4:e] [A4:e G4:e]', lh: 'G3:h.' };

/** @type {ShorthandPiece} */
export default {
  meta: {
    title: 'Menuet',
    subtitle: 'from the Notebook for Anna Magdalena Bach',
    composer: 'Christian Petzold',
    catalogue: 'BWV Anh. 114',
    source: 'Hand-set for this project; bass simplified, ornaments left out',
    tempoBpm: 100,
    timeSig: [3, 4],
    keySig: 1,
  },
  bars: [
    m1, m2, m3, m4, m5, m6,
    { rh: 'F#4:q@2 [G4:e@1 A4:e] [B4:e G4:e]', lh: 'D4:q@1 B3:q G3:q' },
    { rh: 'A4:h.', lh: 'D4:q [C4:e B3:e] [A3:e F#3:e]' },
    m1, m2, m3, m4, m5, m6,
    { rh: 'A4:q [B4:e A4:e] [G4:e F#4:e]', lh: 'C4:q D4:q D3:q' },
    { rh: 'G4:h.', lh: 'G3:h G2:q' },
  ],
};
