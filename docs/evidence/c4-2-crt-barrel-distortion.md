# Evidence - Optional CRT barrel distortion, off by default

Task: `c4-2-crt-barrel-distortion` · 2026-12-16 · branch
`plan/c4-2-crt-barrel-distortion`.

Acceptance, verbatim: `node tools/row-crt-barrel-check.mjs` must exit 0:
index.html offers a 'Barrel distortion' display setting through
`barrelDistortion`, defaults it off, applies a curvature treatment to the CRT
container when on, and the existing visual-golden checks remain unchanged when
it is off.

## What changed

- `index.html`
  - New CSS rule `body.barrel-distortion #screen-frame`: rounded tube corners
    (`border-radius: 18px / 14px`), `overflow: hidden`, a slight perspective
    taper (`transform: perspective(620px) rotateX(1.1deg) scale(0.985)`) and an
    inset glass-edge shadow. The rule only applies when the body carries the
    `barrel-distortion` class, so the default look is untouched.
  - `DISPLAY_DEFAULTS = { barrelDistortion: false }`, read by `a11yState()` from
    the persisted key `a11y:barrel-distortion` (the same `fc:save:*` keys STORE
    uses), and applied by `a11yApply()` as `body.barrel-distortion`.
  - A `Barrel distortion` switch in the ⚙ settings panel `TOGGLES` list, next to
    the other CRT/display toggles; toggling persists through `STORE.set`.
  - Footer note in the settings overlay mentions the off-by-default setting.
- `tools/checks.mjs`: registered `crt-barrel` (`node tools/row-crt-barrel-check.mjs`,
  summary `row-crt-barrel-check: OK`) so the aggregate runs the guard.
- `README.md`: accessibility settings line mentions optional CRT barrel
  distortion, off by default.

## Row check and related gates

```
$ node tools/row-crt-barrel-check.mjs
row-crt-barrel-check: OK - optional CRT barrel distortion setting with default off
# exit 0

$ node tools/checks.mjs --only crt-barrel
check            detail
crt-barrel     ok    0.1s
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
default: {"cls":false,"radius":"2px","transform":"none"}
enabled: {"cls":true,"radius":"18px / 14px","transform":"matrix3d(0.985, 0, 0, 0, 0, 0.984818, 0.0189095, -3.04992e-05, 0, -0.0191974, 0.999816, -0.00161261, 0, 0, 0, 1)"}
has label: true | aria-checked: true
after toggle off: {"cls":false,"stored":"false","checked":"false"}
```

- Default: no `barrel-distortion` body class, frame stays at the base
  `border-radius: 2px` and `transform: none`.
- With `fc:save:a11y:barrel-distortion = true` persisted: class applied, frame
  has the curved corners and perspective transform.
- Settings panel shows the `Barrel distortion` switch (aria-checked true when
  persisted on); clicking it off removes the class, stores `false`, and updates
  aria-checked to false.

No version was written: this repository states none.
