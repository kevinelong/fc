# Evidence - Checkpoint auto-save: a game running state is saved every 5 seconds and restored on the next run

Task: `c4-7-checkpoint-autosave` - 2026-12-17 - branch
`plan/c4-7-checkpoint-autosave`.

Acceptance, verbatim: `node tools/row-autosave-check.mjs must exit 0: index.html and spec/lang/fc-core.mjs implement an automatic checkpoint under the reserved fc:checkpoint: namespace every 5 seconds while a game runs and on visibilitychange/pagehide, restore the checkpoint into the save map before the first frame when no newer explicit save exists, provide a clear-checkpoint path for a fresh start, and tools/checks.mjs registers the check`

## What changed

- `spec/lang/fc-core.mjs`: added and exported the pure key helper
  `function checkpointKey(name) { return 'fc:checkpoint:' + String(name); }`.
- `index.html`:
  - Declared the identical `checkpointKey` helper (verified by `core-copy-check`).
  - `STORE` gained `snapshot()` (the game save map: `fc:save:*` entries minus
    host keys `class` and `a11y:*`, merged with `_mem`) and `_noteExplicit(k)`
    which records an explicit `save` timestamp under `fc:checkpoint:explicit`.
  - New checkpoint path under the reserved `fc:checkpoint:` namespace:
    - `fcCheckpointSave()` writes `{ at, values }` to `fc:checkpoint:state`.
    - `fcCheckpointStart()` / `fcCheckpointStop()` run/stop a 5000 ms interval;
      `run()` starts it for a non-empty program and `showHome()` stops it.
    - `visibilitychange` (when hidden) and `pagehide` call `fcCheckpointSave()`.
    - `fcCheckpointRestore()` runs in `run()` before either engine's first frame
      (`WASMCORE.run` / `runJSCore`), writes checkpoint-owned keys into
      `STORE._mem` and `fc:save:*`, skips keys whose explicit timestamp is newer
      than the checkpoint, and runs once per page load.
    - `fcCheckpointClear()` removes `fc:checkpoint:state` and
      `fc:checkpoint:explicit`; `newGame()` calls it before loading the starter
      so a fresh game starts without the previous checkpoint.
    - `window.FC_CHECKPOINT` exposes `key`, `save`, `restore`, `clear`, `start`,
      `stop`.
- `tools/row-autosave-check.mjs`: imports `checkpointKey` from the core and
  asserts the reserved namespace, 5 s timer, visibilitychange/pagehide hooks,
  restore-before-first-frame ordering, newer-explicit-save guard, clear path on
  New Game, and registration in `tools/checks.mjs`.
- `tools/checks.mjs`: registered the `autosave` check
  (`node tools/row-autosave-check.mjs`, summary `row-autosave-check: OK`).
- `LANGUAGE.md`: added "Saving and loading" documenting `save`/`load`, the
  automatic 5-second checkpoint, the `fc:checkpoint:` namespace, restore order,
  and New Game clearing the checkpoint.
- `README.md`: "What it has" mentions the automatic 5-second checkpoint restored
  on the next run.
- No version was written: this repository states none.

## Row check and related gates

```
$ node tools/row-autosave-check.mjs
row-autosave-check: OK - automatic checkpoint saves every 5 s and on hide, restores before the first frame, clears on New Game
# exit 0

$ node tools/core-copy-check.mjs
  fc-core.mjs: 15 shared declarations compared (3 known presentation differences skipped)
  fc-core-record.mjs: 14 shared declarations compared (3 known presentation differences skipped)
core-copy-check: OK - every shared declaration is identical code
# exit 0

$ node tools/checks.mjs --only autosave
check            detail
autosave       ok    0.1s

1 passed - 0 failed - 0 skipped of 1
# exit 0

$ node tools/checks.mjs --only core-copy
check            detail
core-copy      ok    0.1s

1 passed - 0 failed - 0 skipped of 1
# exit 0

$ node spec/lang/run-node.mjs
85/85 match, 0 diff
# exit 0

$ node -e "parse every inline <script> with new Function"
parsed 6 scripts, bad=0
# exit 0
```

## Browser measurement (headless Chrome, playwright-core, local HTTP server)

Four fresh browser contexts with `?core=js`, plus one default (wasm) context;
`pageErrors` was empty in all runs.

```
A. timer after 5.4 s of a running program (`save 42 as "score"`):
   {"key":"fc:checkpoint:state",
    "api":["clear","key","restore","save","start","stop"],
    "rec":{"at":1797533833975,"values":{"score":42}}}
   pagehide after `save 99 as "score"`:
     {"at":1797533834385,"values":{"score":99}}
   visibilitychange with document.hidden=true after `save 123 as "score"`:
     {"at":1797533834387,"values":{"score":123}}

B. seeded checkpoint {score:77}, reload, run `save load "score" as "copied"`:
   {"score":77,"lsScore":"77","copied":"77"}
   (restore happened before the first frame)

C. seeded checkpoint {at:1000, values:{score:5, level:3}},
   explicit timestamp {score:5000}, existing save score=9:
   {"score":"9","level":"3","seenScore":"9","seenLevel":"3"}
   (newer explicit score wins; checkpoint-owned level restores)

D. seeded checkpoint + explicit metadata, click #lr-new (New Game):
   before {"state":true,"explicit":true}
   after  {"state":null,"explicit":null,"editor":"set"}

E. default wasm engine, seeded checkpoint {score:55}, run
   `save load "score" as "copied"`:
   {"active":true,"copied":"55","score":55}
```

Checks marked with "# exit" were run after the last edit; all exited 0.
