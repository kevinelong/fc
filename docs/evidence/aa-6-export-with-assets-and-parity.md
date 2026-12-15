# Evidence - AA6 export with assets and parity

Task: `aa-6-export-with-assets-and-parity` · 2026-12-14 · `fc` main.

The row's acceptance, verbatim: *The standalone export embeds the program's imported assets,
opens with no server, and the exported page renders the same first frame as the in-editor run
(compared by drawing hash). Acceptance for the track: an fc Alien Alley slice screenshot is
compared with rust/shots and fidelity/original captures at 320x200 and the differences are
listed, not waved at.*

## What landed

| File | What it is |
|---|---|
| `index.html` | `buildExportHtml()` now reads the parsed program for `screen size`, `image`, `music`/`sample` and `seed` declarations. Programs without any of these still export byte-for-byte as before (the C2.4 pins do not move). Asset exports embed the real data URIs in the document, wait for the images/audio to decode before evaluating the shipped transpiled program, honor the declared 320x200 canvas, draw imported images through the same frame/part/tint rules, and play embedded audio (one-shot + looping, idempotent track switching) through WebAudio, logging to `fcAudioLog` like the editor. |
| `tools/aa-parity/alien-alley-slice.fc` | the fc Alien Alley slice: 320x200 title screen using the imported `title.png` (34,812 bytes), the `explode.wav` one-shot (10,712 bytes) and the looping `alienend.ogg` track (691,098 bytes), all carried as data URIs in the program |
| `tools/aa-parity/alien-alley-slice.png` | the 320x200 fc slice screenshot written by the check (50,518 bytes) |
| `tools/aa6-parity.mjs` | the guard: exports the slice through `exportHtml`, checks the embedded bytes / single inline page / offline headless open, compares the exported first frame with the editor's first frame by raw RGBA SHA-256, and compares the 320x200 screenshot against the Alien Alley captures with measured differences |

## Measured: standalone export and first-frame parity

`node tools/aa6-parity.mjs` (exit 0, 3.3 s, headless Chrome via playwright-core, non-file
requests aborted, sibling `C:/Users/kevin/aa` references):

```
exported document: 996821 bytes  sha256 7ad2fac822fb749172384c7e8d57251a6c216a60cef977b3cb7c42731acb5e8a
embedded assets: image title (34812 bytes), sample explode (10712 bytes), music alienend (691098 bytes)

fc Alien Alley slice: 320x200  RGBA sha256 437cc947c3dae42b5f929024554f57c3c7c04bc009c508435491420f9b79e298
in-editor first frame: 320x200  RGBA sha256 437cc947c3dae42b5f929024554f57c3c7c04bc009c508435491420f9b79e298

aa6-parity: 14/14 checks pass - 1 export, 1 assets, 1 browser, 2 parity, 1 audio, 8 capture
```

- **Embedded assets.** The exported 996,821-byte HTML contains the title PNG data URI, the
  explode WAV data URI and the alienend OGG data URI byte for byte; it has exactly two inline
  `<script>` blocks and no `<link>`, `http(s)://` or protocol-relative reference.
- **No server / no network.** Opened as a `file://` URL in headless Chrome with all non-file
  requests aborted and DNS dead: zero console errors, zero failed loads, exactly one request
  (the document itself).
- **Same first frame.** The exported `#fcx` canvas and the editor's `#screen` canvas are both
  320x200 and their RGBA SHA-256 hashes are identical (`437cc947...79e298`). The exported
  pixels also equal the decoded embedded `title.png` exactly (64,000/64,000 RGB pixels).
- **Audio.** Both pages log the same audio state: `sound:explode` (one-shot) and
  `music:alienend` (looping track, idempotent per frame) from the embedded files.

## Measured: the fc slice against the 1994 / port captures at 320x200

The fc slice screenshot is `tools/aa-parity/alien-alley-slice.png`. Each reference capture is
downscaled to 320x200 with nearest-neighbour, the same rule `aa/docs/FIDELITY.md` records.
`exact` counts pixels whose three RGB channels all match; `max`/`mean` are over RGB channel
deltas; `>23px` counts pixels beyond the DOSBox 6-bit palette rounding floor; `bbox` is
`[x0,y0,x1,y1]` of differing pixels.

| capture | source | exact px | max | mean | >23 px | bbox |
|---|---:|---:|---:|---:|---:|---|
| `rust/shots/title.png` | 960x600 | 63,533/64,000 (99.27%) | 255 | 0.33 | 208 | `[3,189,316,197]` |
| `fidelity/original/html-title.png` | 320x200 | 63,040/64,000 (98.50%) | 157 | 0.44 | 438 | `[1,178,318,197]` |
| `fidelity/original/dos-now.png` | 640x400 | 31,525/64,000 (49.26%) | 23 | 3.57 | 0 | `[0,1,318,198]` |
| `rust/shots/play.png` | 960x600 | 24,058/64,000 (37.59%) | 255 | 51.03 | 36,080 | `[0,1,319,199]` (different screen) |
| `fidelity/original/rust-play-320.png` | 320x200 | 24,051/64,000 (37.58%) | 255 | 51.00 | 36,067 | `[0,1,319,199]` (different screen) |
| `fidelity/original/html-play.png` | 320x200 | 23,233/64,000 (36.30%) | 255 | 52.56 | 36,910 | `[0,1,319,199]` (different screen) |
| `fidelity/original/dos-playA.png` | 640x400 | 23,828/64,000 (37.23%) | 255 | 52.24 | 35,886 | `[0,1,319,199]` (different screen) |
| `fidelity/original/dos-playB.png` | 640x400 | 23,837/64,000 (37.25%) | 255 | 51.98 | 35,924 | `[0,1,319,199]` (different screen) |

How the differences read:

- **1994 title (`dos-now.png`).** Every one of the 64,000 pixels is within 23 levels of the fc
  slice (zero pixels beyond 23; max delta 23, mean 3.57). That is the 6-bit DOSBox palette
  rounding recorded in `FIDELITY.md` for the 1994 title capture, not a layout or art difference.
- **Modern title captures (`html-title.png`, `rust/shots/title.png`).** The slice matches 98.50%
  and 99.27% exactly. All differing pixels sit in the bottom band `y=178..197` (HTML) and
  `y=189..197` (Rust), which is the "PRESS SPACE TO PLAY" start hint those pages add and the
  fc slice does not.
- **Play captures.** They are gameplay screens, not the title screen, so the comparison is
  listed for completeness and labelled as a different screen (mean channel delta > 51).

## Existing checks

- `node spec/sdk/export-test.mjs`: 25/26 checks pass. The one failure is pre-existing on this
  CRLF worktree and unchanged by this row: `shipped/the page transpiler is the cited mirror
  byte for byte: index.html and spec/port/spike/transpile.mjs have drifted` — the test compares
  the page's LF-normalized transpiler slice to the mirror's raw CRLF bytes on disk. Baseline
  before this change was also 25/26 with the same single failure.
- `node spec/port/spike/transpile-embed-check.mjs`: OK (line endings ignored, 639 lines).
- `node tools/core-copy-check.mjs`: OK.
- `node spec/port/spike/transpile-diff.mjs`: OK — 108 programs, all four languages identical to
  golden.
