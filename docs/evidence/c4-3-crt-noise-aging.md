# Evidence - Optional animated CRT noise / aging, off by default

Task: `c4-3-crt-noise-aging` · 2026-12-17 · branch
`plan/c4-3-crt-noise-aging`.

Acceptance, verbatim: `node tools/row-noise-check.mjs` must exit 0:
index.html offers an 'Animated noise' display setting through `crtNoise`,
defaults it off, applies a low-opacity noise overlay to the CRT container when
on, and the existing visual-golden checks remain unchanged when it is off.

## What changed

- `index.html`
  - New `#crt-noise` element inside `#screen-frame` (the CRT container) plus
    CSS: an SVG `feTurbulence` grain layer at `opacity: 0.08`,
    `pointer-events: none`, `mix-blend-mode: screen`, a fast stepped grain
    shift (`crt-noise-shift`, 0.24 s) and an occasional dim flicker
    (`crt-noise-flicker`, 5 s). Hidden by default (`display: none`); shown by
    `body.crt-noise #crt-noise`, and hidden again under `body.reduce-motion`.
  - `DISPLAY_DEFAULTS = { barrelDistortion: false, crtNoise: false }`, read by
    `a11yState()` from the persisted key `a11y:crt-noise` (the same `fc:save:*`
    keys STORE uses), and applied by `a11yApply()` as `body.crt-noise`.
  - An `Animated noise` switch in the ⚙ settings panel `TOGGLES` list next to
    the other CRT/display toggles; toggling persists through `STORE.set`.
  - Footer note in the settings overlay mentions the off-by-default setting.
- `tools/checks.mjs`: registered `crt-noise` (`node tools/row-noise-check.mjs`,
  summary `row-noise-check: OK`) so the aggregate runs the guard.
- `README.md`: accessibility settings line mentions optional animated noise,
  off by default.

## Row check and related gates

```
$ node tools/row-noise-check.mjs
row-noise-check: OK - optional CRT animated noise setting with default off
# exit 0

$ node tools/checks.mjs --only crt-noise
check            detail
crt-noise      ok    0.1s
1 passed · 0 failed · 0 skipped of 1

$ node tools/checks.mjs --only core-copy
core-copy      ok    0.1s
1 passed · 0 failed · 0 skipped of 1

$ node tools/checks.mjs --only embed
embed          ok    0.1s
1 passed · 0 failed · 0 skipped of 1
```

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

## Browser check of default, on, and toggle persistence

Headless Chrome (playwright-core, `examples/pong.fc` loaded through `?code=`):

```
default:  {"cls":false,"display":"none","opacity":"0.08","animation":"crt-noise-shift, crt-noise-flicker","hasBg":true}
switch:   1 found, aria-checked "false"
on:       {"cls":true,"display":"block","opacity":"0.08","animation":"crt-noise-shift, crt-noise-flicker","hasBg":true}
storedOn: "true"
reloaded: {"cls":true,"display":"block","opacity":"0.08","animation":"crt-noise-shift, crt-noise-flicker","hasBg":true}
onChecked:"true"
off:      {"cls":false,"display":"none","opacity":"0.08","animation":"crt-noise-shift, crt-noise-flicker","hasBg":true}
storedOff:"false"
```

- Default: no `crt-noise` body class, overlay `display: none`, so no pixels
  change.
- Settings panel offers one `Animated noise` switch, aria-checked false by
  default; clicking it adds the body class, shows the overlay at opacity 0.08
  with the grain/flicker animations, and stores `true`.
- After reload the choice persists (class and display restored). Clicking the
  switch off removes the class, hides the overlay again, and stores `false`.

No version was written: this repository states none.
