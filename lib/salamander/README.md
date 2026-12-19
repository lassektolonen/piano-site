# Salamander Grand Piano

The sound of the app's own piano: recordings of a Yamaha C5 grand, one note in every minor third (A, C, D sharp, F sharp) from A0 to C8, at one strength. The app plays the notes between by playing the nearest recording a little faster or slower (`src/output/piano.js`). It is the sound where there is no cable to an instrument (the iPad), for listening to a piece and for the hand the app plays (decision D3, `docs/decisions/D3-audio-output.md`).

- **Work:** Salamander Grand Piano V3, by **Alexander Holm**.
- **Licence:** Creative Commons Attribution 3.0 Unported (`CC-BY-3.0`), in [`LICENSE-CC-BY-3.0.txt`](LICENSE-CC-BY-3.0.txt) (the text as the SPDX licence list gives it, npm package `spdx-license-list` 6.12.0). The licence asks that the author be named: he is named here, in the app's Settings and in the manual.
- **Source:** npm package `@audio-samples/piano-mp3-velocity8` 1.0.5 (`audio/`), from <https://www.npmjs.com/package/@audio-samples/piano-mp3-velocity8>, which is MP3 encodings (128 kbit/s, 44.1 kHz, stereo) of the eighth of the sixteen strengths of the original recordings, <https://archive.org/details/SalamanderGrandPianoV3>. The package's own code is MIT (Jan Forst); none of it is here.
- **What is here:** the 30 files of the package's `audio/` folder, byte for byte. **Their names are changed in one way:** `#` is written `s` (`D#1v8.mp3` is `Ds1v8.mp3`), because `#` in an address means something else and a service worker's list cannot hold it. Nothing else of the package is taken.
- **Size:** 5 621 632 bytes in all.

| File | In the package | Bytes | SHA-256 |
|---|---|---|---|
| `A0v8.mp3` | `A0v8.mp3` | 317 747 | `0e7869511bd3342a63fcb7df2fa1e9c4ab656d93a32d6dc472adbf98e10364d3` |
| `C1v8.mp3` | `C1v8.mp3` | 288 101 | `eca440cecae64d3665235abc0001a1d2ec9e2717ef772268755115ba80acb785` |
| `Ds1v8.mp3` | `D#1v8.mp3` | 345 891 | `2675110d0f94adfafdd66a0c6d273c6897ccfc0f7419762e9c61590e01a9a690` |
| `Fs1v8.mp3` | `F#1v8.mp3` | 304 678 | `9e908e308a21501ca3cd936d22922a83041674a1076528a137a31135d1b0d1a1` |
| `A1v8.mp3` | `A1v8.mp3` | 307 723 | `ed415a636cd1ac0f461f55ab3997be6fa1f9877728077a91b89b1114e4339ae2` |
| `C2v8.mp3` | `C2v8.mp3` | 314 035 | `41664af78045c416e98c990d0bab0b6c26c61da63e2a7d62d6dd4dafc5a82167` |
| `Ds2v8.mp3` | `D#2v8.mp3` | 317 075 | `acd6c32d9a88675c1ae326f14727aae0a3667cc70f9ef7a39b6bc5c1a3a0342c` |
| `Fs2v8.mp3` | `F#2v8.mp3` | 292 012 | `710685dd1a82b0dfa849c0056b50f4e6836c818c393e582b3c07ff17ddcacd04` |
| `A2v8.mp3` | `A2v8.mp3` | 239 448 | `ea3b12700be31a2d7fa1db672ced04802368f75f08162ce3afd20ee2c56b6b1e` |
| `C3v8.mp3` | `C3v8.mp3` | 212 578 | `790bf54430365989ae14fad704264a46bce4baedced5298d6d700a1d3c7600c6` |
| `Ds3v8.mp3` | `D#3v8.mp3` | 225 299 | `dcca048dc25de903f86efddfac6b4320597deb4f300cea70f215dd1d900cdca6` |
| `Fs3v8.mp3` | `F#3v8.mp3` | 227 534 | `e632f2dc532a3158693c026b93698c8ed6c6fc03c9854bb75c887542cef118da` |
| `A3v8.mp3` | `A3v8.mp3` | 231 394 | `298d319fca1ca6934ea5b07d7100002f8dfdbf8cf36fa068c8df8b5a9eb49c13` |
| `C4v8.mp3` | `C4v8.mp3` | 219 187 | `497464f6d8e0455c6b72b35bf7fed1bbd14a382b90bb389c3c88ebf9ffc8a566` |
| `Ds4v8.mp3` | `D#4v8.mp3` | 197 277 | `423aeb40f9719f32892eb313236b56e39a363e13616fccc7f721ab0427eb9150` |
| `Fs4v8.mp3` | `F#4v8.mp3` | 176 999 | `eefc4e8bc71867c06dbb5c926bff50ccde942d19ee885e958ec110186cf631b1` |
| `A4v8.mp3` | `A4v8.mp3` | 173 442 | `c5270f435ab7100e6fa4a363d985b7a41ab1c20ea0d12dd8fc1106e7e753cd7c` |
| `C5v8.mp3` | `C5v8.mp3` | 172 477 | `9748a6d4668a571291983c3dbe3907cb3597a17f33cdb63672f25043c685b028` |
| `Ds5v8.mp3` | `D#5v8.mp3` | 142 556 | `88ed771278770d796255976303d3645252f2b4299cf865df51d8e9ad44df84d1` |
| `Fs5v8.mp3` | `F#5v8.mp3` | 130 413 | `7a0830da67ed80a322f9bd3718ef0050c8ba8a4588f7f33599b1719ad0fbdb67` |
| `A5v8.mp3` | `A5v8.mp3` | 135 673 | `4d8c5386a638ec0fd1f70081bf4b51cae2b8f6acf7ffc849052c37bb49da142c` |
| `C6v8.mp3` | `C6v8.mp3` | 95 919 | `583f570482c22e94fe37df0e31cadb005ba9f9ce742cc465311ba06c235d994d` |
| `Ds6v8.mp3` | `D#6v8.mp3` | 104 470 | `fecea39137ab19a7a45a5fe97e9b338eddbab7bd9bb15746cf185f49ddcfa4e9` |
| `Fs6v8.mp3` | `F#6v8.mp3` | 83 193 | `f6dd2f92614e9e07f10e0928f31ec887f6f5540952a2991b478d824ad3ffb087` |
| `A6v8.mp3` | `A6v8.mp3` | 73 955 | `1b9106440f720f7120c7ef723e4b8c95bb887e4b3d3d57d6f84bf56d34ec9535` |
| `C7v8.mp3` | `C7v8.mp3` | 48 513 | `86faf0061f6aa4e47c8b50a656650bc3a274dbd3281668fcdd7bdebec9eaf9ec` |
| `Ds7v8.mp3` | `D#7v8.mp3` | 57 956 | `93af8aeafe102ac69c7ccfc447589a118392b4eb37d3a03cecc222cab8842d44` |
| `Fs7v8.mp3` | `F#7v8.mp3` | 84 955 | `47ded87b96753c7f763b2f70ee777fd406fb369e0e29d957375a07e8c91bbcc6` |
| `A7v8.mp3` | `A7v8.mp3` | 44 296 | `08d8de462746153691f3ce4b3d822633713a324960f8861a172d46ffbe1bb02a` |
| `C8v8.mp3` | `C8v8.mp3` | 56 836 | `e1ecc25a213df0fe9493de7ffb101678a5d974fbbee84f0cf21e05fa9e7e40fc` |
