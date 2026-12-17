# Evidence - Optional CRT phosphor bleed, off by default

Task: `c4-6-phosphor-bleed` · 2026-12-17 · branch
`plan/c4-6-phosphor-bleed`.

Acceptance, verbatim: `node tools/row-phosphor-check.mjs` must exit 0:
index.html carries a 'Phosphor bleed' display setting (`phosphorBleed`, default
false, a11y key `a11y:phosphor-bleed`), composites the CRT screen through an
offscreen canvas with a pixel blur pass (getImageData/putImageData) and the
scanline mask drawn after the blur, reduced motion turns the pass off, and the
check is registered in tools/checks.mjs.

## What changed

- `index.html`
  - New `<canvas id="phosphor-bleed">` inside `#screen-frame`, placed BEFORE
    `#subpixels`, `#scanlines` and `#crt-noise`, so the scanline mask (a later
    sibling, `mix-blend-mode: multiply`) is applied AFTER the blur. Hidden by
    default (`display: none`); shown by `body.phosphor-bleed`; forced off by
    `body.reduce-motion #phosphor-bleed { display: none !important; }`.
  - JS pass `fcPhosphorSetup` / `fcPhosphorFrame` / `fcPhosphorLoop` /
    `fcPhosphorApply`, exposed as `window.FC_PHOSPHOR`:
    - draws the logical `#screen` onto an offscreen canvas created with
      `document.createElement('canvas')` at display resolution (display width /
      height set by `resizeCanvas`),
    - reads pixels with `getImageData`, runs a separable box-blur kernel
      (horizontal pass into a temp buffer, vertical pass back) with radius 2 at
      display resolution, so lit pixels bleed into the neighbouring scanline gap,
    - writes the blurred pixels with `putImageData` onto `#phosphor-bleed`,
    - runs a requestAnimationFrame loop only while the body has
      `phosphor-bleed` and lacks `reduce-motion`.
  - `DISPLAY_DEFAULTS = { barrelDistortion: false, crtNoise: false, phosphorBleed: false }`,
    read by `a11yState()` from `a11y:phosphor-bleed` (persisted via the same
    `fc:save:*` keys STORE uses), applied by `a11yApply()` as
    `body.phosphor-bleed` (only when not reduced-motion), and `a11yApply()`
    calls `window.FC_PHOSPHOR.apply()`.
  - A `Phosphor bleed` switch in the ⚙ settings panel `TOGGLES` list beside
    barrel distortion and animated noise; toggling persists through `STORE.set`.
  - Footer note in the settings overlay mentions the off-by-default setting.
- `tools/row-phosphor-check.mjs`: added a DOM-order assertion that the
  `#scanlines` layer follows `#phosphor-bleed` (the scanline mask is drawn
  after the blur), alongside the existing default-off / label / offscreen canvas
  / getImageData+putImageData / reduced-motion assertions.
- `tools/checks.mjs`: registered `crt-phosphor`
  (`node tools/row-phosphor-check.mjs`, summary `row-phosphor-check: OK`) so the
  aggregate runs the guard.
- `README.md`: accessibility settings line mentions optional phosphor bleed,
  off by default.

## Row check and related gates

```
$ node tools/row-phosphor-check.mjs
row-phosphor-check: OK - optional offscreen phosphor bleed pass with default off
# exit 0

$ node tools/checks.mjs --only crt-phosphor
check            detail
crt-phosphor   ok    0.1s
1 passed · 0 failed · 0 skipped of 1

$ node tools/checks.mjs --only core-copy   -> 1 passed
$ node tools/checks.mjs --only embed       -> 1 passed
```

Script syntax: all 7 inline `<script>` blocks parse (`new Function` over each).

## Existing visual goldens unchanged when off

Ran both pinned golden sets after the edit (default and CVD palette):

```
$ node tools/visual-golden.cjs
...
23/23 visual goldens match

$ node tools/visual-golden.cjs --cvd
...
23/23 visual goldens match (CVD palette)
```

## Browser check of default, on, persistence, bleed, and reduced motion

Headless Chrome (playwright-core, `examples/pong.fc` loaded through `?code=`):

```
default:            {"cls":"","display":"none","w":300,"h":150,"nonBlack":0,"raf":false}
switches:           [..., "Animated noise:false", "Phosphor bleed:false"]
toggled on:         {"cls":"phosphor-bleed","display":"block","w":640,"h":640,"nonBlack":6130,"raf":true} stored: true
dom order:          ["screen","display","phosphor-bleed","subpixels","scanlines","crt-noise"]
reloaded persisted: {"cls":"phosphor-bleed","display":"block","w":640,"h":640,"nonBlack":6048,"raf":true}
bleed spread:       {scale: 5, size: [640, 640], edgePixel: [102, 0, 0, 255]}
reduced motion:     {"cls":"reduce-motion","display":"none","w":300,"h":150,"nonBlack":0,"raf":false}
```

- Default: no `phosphor-bleed` body class, canvas `display: none`, no rAF loop,
  so no pixels change and the goldens stay exact.
- Settings panel offers one `Phosphor bleed` switch, aria-checked false by
  default; clicking it adds the body class, shows the bleed canvas at display
  resolution (640x640 for the 128x128 screen at scale 5), fills it with blurred
  pixels, starts the loop, and stores `true`.
- After reload the choice persists and the loop restarts.
- Blur crosses the edge: a solid red rectangle's pixel just outside its edge is
  `[102, 0, 0, 255]` on the bleed canvas (spread into what the scanline mask
  then multiplies over), and `#scanlines` is after `#phosphor-bleed` in the
  frame's DOM order.
- Reduced motion: with `a11y:reduce-motion = true` persisted, the body is
  `reduce-motion` only, canvas `display: none`, loop stopped. Toggling Reduced
  motion live in the panel while phosphor bleed is on:

```
on:                        {"cls":"phosphor-bleed","display":"block","raf":true}
after reduce-motion on:    {"cls":"reduce-motion","display":"none","raf":false}
after reduce-motion off:   {"cls":"phosphor-bleed","display":"block","raf":true}
```

No version was written: this repository states none.
