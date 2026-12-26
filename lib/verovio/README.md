# Verovio

Music engraving: reads MusicXML or MEI and draws it as SVG. The notation renderer of the app (decision D1, `docs/decisions/D1-renderer.md`), loaded by `src/render/` only; spike S1 (`spikes/s1-renderer/`) times it.

- **Version:** 6.4.1 (the stable release), by RISM Digital Center and the Verovio contributors.
- **Licence:** GNU Lesser General Public License 3.0 only (`LGPL-3.0-only`, as the package declares), in [`COPYING.LESSER`](COPYING.LESSER), which builds on the GPL 3.0 in [`COPYING`](COPYING). Both are copied from the project's repository at the tag `version-6.4.1`, because the npm package carries no licence text. The app's own code is under other terms (`LICENSE`); this library is a separate, unmodified file that a user can replace by another build of Verovio, which is what the LGPL asks for.
- **What is inside it by others:** code under the MIT and BSD licences and in the public domain, and six fonts under the SIL Open Font License, Bravura among them. Their notices and licence texts are in [`NOTICES`](NOTICES), written for this folder: neither the package nor Verovio's source has such a list. To be gone through again when the library is updated.
- **Source:** npm package `verovio` 6.4.1 (`dist/`), from <https://www.npmjs.com/package/verovio>; the code is <https://github.com/rism-digital/verovio> at the tag `version-6.4.1`. The two files here are copied from `dist/` unchanged.
- **What is here:** the two ES modules the package ships, with the WebAssembly embedded in the larger one, so nothing is fetched at run time and nothing is built. Humdrum support (`verovio-module-hum.mjs`, `verovio-toolkit-wasm.js`, `verovio.cjs`, the type files) is left out: the app reads MusicXML and MEI.

| File | Bytes | SHA-256 |
|---|---|---|
| `verovio.mjs` (the toolkit wrapper) | 25 815 | `0659cecb1f4c70ab47773f51f4bfd30a7c17273a0b8075cb4dc6407974ad1338` |
| `verovio-module.mjs` (the engine, WebAssembly inside) | 7 400 749 | `50939c8976c90992c9e20521424d9128066daa0b219ca86bad1578f2dc6eb013` |

Use:

```js
import createVerovioModule from '../lib/verovio/verovio-module.mjs';
import { VerovioToolkit } from '../lib/verovio/verovio.mjs';
const toolkit = new VerovioToolkit(await createVerovioModule());
```

The size matters: 7.4 MB is parsed and compiled on every start of a page that imports it. How long that takes on a tablet is timed by `spikes/s1-renderer/bench.html?lib=verovio`.
