# Old Standard TT

The text face of the paper UI (`docs/UI.md` §2): regular, italic and bold.

- **Design:** Alexey Kryukov. Copyright 2011 The Old Standard Project Authors. Font version 3.000.
- **Licence:** SIL Open Font License 1.1, in [`OFL.txt`](OFL.txt). No reserved font name is declared.
- **Source:** npm package `@fontsource/old-standard-tt` 5.3.0 (`files/`), which repackages the Google Fonts release as WOFF2, one file per face and character subset. The files here are copied from it unchanged.
- **What is here:** the Latin and Latin Extended subsets of the three faces, 156 028 bytes in all. Latin covers English, Swedish and Finnish (å ä ö), the dashes and the middle dot the UI uses; Latin Extended adds the letters of Central European names (ř, š). Cyrillic, Cyrillic Extended and Vietnamese are left out; a title in those scripts falls back to the device's serif face.
- **Not byte-identical to upstream:** these are subsets. The complete faces (three TTF files, 789 488 bytes) are in `ofl/oldstandardtt` of github.com/google/fonts.

The `@font-face` rules and their `unicode-range` values are in `src/ui/style.css`; the ranges are the ones the package declares.

| File | Bytes | SHA-256 |
|---|---|---|
| `old-standard-tt-latin-400-normal.woff2` | 23 676 | `52d24e5960257c67b198c2e9098fc9663dbced0e0e2fc3f305987cdfa350caaf` |
| `old-standard-tt-latin-400-italic.woff2` | 25 560 | `189ea179284724aff1d453cb7c85eb0058627200f67ef7c44dd4e2abc644c9d2` |
| `old-standard-tt-latin-700-normal.woff2` | 24 016 | `c2f2e80290b457a7e8039303255528d17e0ef58760f986070cd832b55b00b946` |
| `old-standard-tt-latin-ext-400-normal.woff2` | 26 708 | `baf819590710f3bc2d0e8549156fbff063e487c28fc7d573ba2ebedbe21b629e` |
| `old-standard-tt-latin-ext-400-italic.woff2` | 28 428 | `0ba729e1e6c176b6cba73951442f98dbf68fadcaec2fc389b3030e87b213ffc8` |
| `old-standard-tt-latin-ext-700-normal.woff2` | 27 640 | `2e656fbdfdcc80419f08d4563a445f1e5fdb7504a5d061930c7538c6a800bc7a` |
