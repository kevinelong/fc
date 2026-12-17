# Evidence - `set scene to "..."` picks one of three built-in procedural backgrounds

Task: `c4-5-scene-backgrounds` · 2026-12-17 · branch
`plan/c4-5-scene-backgrounds`.

Acceptance, verbatim: ``node tools/row-scene-check.mjs must exit 0: `set scene
to "forest at night"`, `"space"` and `"dungeon"` run without errors and record
the name on the runtime (rt.scene), an unknown scene raises a runtime error
naming it and leaves the current scene unchanged, reset clears the scene, and
index.html defines the three built-in scenes and draws the selected one behind
the game``

## What changed

- `spec/lang/fc-core.mjs`, `spec/port/spike/fc-core-record.mjs`, `index.html`
  (identical code, verified by `core-copy-check`):
  - Parser: `set scene to <value>` parses into a call node named `set_scene`
    (kept as an existing AST shape so `shape-diff` stays green and the wasm
    differential tables need no new node type).
  - Runtime: `this.scene` defaults to `''` and `reset()` clears it. Known names
    (`forest at night`, `space`, `dungeon`) are recorded on `rt.scene`; an
    unknown name raises a runtime error naming it ("no scene called \"…\"") and
    leaves the previous scene unchanged.
  - Frame hook: when `rt.scene` is set, the core calls
    `fcDrawSceneBackground(scene, w, h)` before the program's own draw runs
    each frame, and `screen size` re-paints it after resizing.
- `index.html`:
  - Defines the three deterministic procedural backgrounds
    (`fcDrawSceneBackground` + seeded `fcSceneRandom`, no images, no wall
    clock, no `Math.random`); each draws a fixed op sequence.
  - Routes programs containing `set scene to` to the JS core, since the wasm
    core (not declared by this row) does not know the statement yet.
- `tools/checks.mjs`: registered `scene` running
  `node tools/row-scene-check.mjs` (summary `row-scene-check: OK`).
- `LANGUAGE.md`: documented the three scenes, the unknown-name error, reset
  clearing, and that `clear screen` paints over the backdrop.
- `README.md`: listed built-in scene backgrounds under "What it has".
- No version was written: this repository states none.

## Checks run

```
$ node tools/row-scene-check.mjs
row-scene-check: OK - set scene names three built-in scenes, unknown scene named, reset clears, index.html hosts them
# exit 0

$ node tools/core-copy-check.mjs
  fc-core.mjs: 14 shared declarations compared (3 known presentation differences skipped)
  fc-core-record.mjs: 14 shared declarations compared (3 known presentation differences skipped)
core-copy-check: OK — every shared declaration is identical code
# exit 0

$ node tools/checks.mjs --only scene
check            detail
scene          ok    0.1s
1 passed · 0 failed · 0 skipped of 1
# exit 0

$ cd spec/port/spike && for t in exec-diff.mjs dump-vars-diff.mjs shape-diff.mjs err-diff.mjs examples-diff.mjs transpile-diff.mjs; do node "$t"; done
Runtime exec: 85/85 match
23/23 examples: dump_vars (wasm) == runtime.vars (JS) after 20 frames
shape-diff: 151 programs · 108/109 node types exercised · 244/255 fields exercised · 17 shape cases (agreement + expected values) · OK
err-diff: 15 cases pinned · sweep 136 programs (4 report diagnostics) · OK
23/23 examples render bit-identical (JS vs wasm · draw ops · 30 frames · seed 0 · idle)
transpile-diff: OK — 108 programs, all five languages identical to golden.
# exit 0

$ node -e '<extract and new Function every inline <script> in index.html>'
index.html inline scripts parsed: 6
# exit 0

$ node -e '<run fcDrawSceneBackground twice per scene on a recording ctx>'
forest at night drew 148 ops deterministic
space drew 140 ops deterministic
dungeon drew 342 ops deterministic
```

## Scope note

The WASM engine's Rust parser (`spec/port/spike/src/lib.rs`) and binary are not
declared by this row, so they were not changed; `index.html` routes `set scene
to` programs to the JS core (the page's documented fallback engine), and the
row's acceptance and implementation target the JS core copies.
