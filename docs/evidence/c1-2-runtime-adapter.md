# Evidence — C1.2 runtime adapter

Task: `c1-2-runtime-adapter` · 2026-12-03 · branch `plan/c1-2-runtime-adapter`
· worktree `C:\Users\kevin\fc-work\c1-2-runtime-adapter`.

The row's acceptance, verbatim: *The plan's own acceptance, verbatim: three identical
runs produce byte-identical canonical JSON. Reuses the existing engine; creates no
second interpreter.* The plan's own unit (C1.2) adds: `sdk/runtime-adapter.mjs`,
`sdk/index.mjs`, focused fixtures under `spec/sdk/`; import the existing cores, do not
copy; exports `validate`, `repair`, `run` only; `validate` and `run` perform no network
or persistent writes; valid and invalid program fixtures match current engine behavior;
operation-budget exhaustion is an explicit diagnostic.

## What landed

| File | Lines | What it is |
|---|---|---|
| `sdk/runtime-adapter.mjs` | 343 | the three operations, the canonical envelope writer, the frame/event driver, the diagnostic mapping |
| `sdk/index.mjs` | 7 | the public surface: `validate`, `repair`, `run` - three exports and no others |
| `spec/sdk/runtime-adapter-test.mjs` | 330 | the focused test: envelope shape, determinism, whole-corpus engine parity, healer-case parity, pinned frame semantics, refusal paths, and the no-write/no-network measurement |

No second interpreter: `runtime-adapter.mjs` imports
`spec/port/spike/fc-core-record.mjs` (the recordable oracle the heal validator and the
frame harness already drive) and `spec/heal/healer.mjs` (`lint`, `heal`). It parses and
executes only through those imports. `sdk/index.mjs` re-exports three functions.

## Three identical runs, byte-identical canonical JSON

The envelope is built with **every object's keys sorted recursively** (arrays keep their
order); the adapter returns that value, so `JSON.stringify(envelope)` *is* the canonical
form and two equal runs are equal byte strings. Measured: seven subjects - the `run`
request fixture, a no-loop program, the `f_input.fc` frame program with scripted keys, a
`say` program, a refused request, `validate`, and `repair` - each called three times in
one process; all three canonical strings identical for all seven.

Pinned example (the held-key fixture, `frames: 6`, `keyDown right` at frame 0,
`keyUp right` at frame 3), quoted from the run:

```json
{"artifacts":[],"diagnostics":[{"code":"fc.warning.budget","message":"stopped at the frame budget (6 frames)","severity":"warning"}],"metrics":{"framesCompleted":6,"framesRequested":6,"operations":0},"ok":true,"operation":"run","result":{"eventsApplied":2,"exitReason":"frames-exhausted","say":[],"vars":{"connected":false,"peers":[],"player":{"x":53,"y":64}}},"runtimeVersion":"sha256:bb954ce4ef91","schemaVersion":"1"}
```

`x` is 53 by construction: 50 + one held frame inside `exec` + two held steps (frames 1
and 2), released at frame 3.

## Acceptance, measured

```
node spec/sdk/runtime-adapter-test.mjs
runtime-adapter: 251/251 checks pass - 7 determinism, 226 engine parity, 10 pinned, 3 safety, 5 envelope
# exit 0
```

- **Valid and invalid program fixtures match current engine behavior.** All 79
  `spec/corpus/*.fc` programs are validated and run. Two independent expectations:
  (a) the corpus's committed goldens (`spec/corpus/_goldens.json`, produced by the plain
  core) - the adapter's engine-error messages equal them 79/79, including the three
  programs that log errors (`divide_by_zero`, `plus_op_nonnumeric`, `screen_missing`);
  (b) `run` with `frames: 1` must produce the same variables and say buffer as the plain
  core `spec/lang/fc-core.mjs` driven the way `spec/lang/run-node.mjs` drives it -
  79/79 identical. The healer's 34 cases from `spec/heal/cases.mjs` validate exactly as
  the existing gate does (34/34) and repair exactly as their `want`/`clean` fields
  promise (34/34).
- **No network, no persistent writes.** `fs` write functions (14 names) and `fetch` are
  replaced by recording throwers; `validate`, `run` (with a source that calls `save`,
  `play sound`, and `join`) and `repair` complete with zero attempted writes and zero
  fetch calls. The execution core's `NET` and `STORE` are the repository's existing
  stubs; no code path opens a socket or a file.
- **Operation-budget (frame-budget) exhaustion is explicit.** A game-loop program at
  `frames: 6` reports `exitReason: "frames-exhausted"`, a `fc.warning.budget` diagnostic,
  and `metrics.framesCompleted = framesRequested = 6` - `ok` stays true because it is a
  warning, not a failure. A `stop` program reports `exitReason: "stopped"`,
  `framesCompleted: 0`, and no budget diagnostic. Events scheduled at or beyond the
  budget are announced (`fc.warning.events`) and counted in `result.eventsApplied`, never
  silently dropped.
- **Exports are exactly three**: `import('./sdk/index.mjs')` exposes `validate`, `repair`,
  `run`.

## Probes: the checks bite

Each probe was applied to a copy, measured, and reverted; the final tree is the one
measured above.

| Probe | Edit | First line reported |
|---|---|---|
| A | add `noise: Date.now()` to `run`'s result | `FAIL determinism/run request fixture: run 3 differs from run 1` |
| B | apply step events one frame early | `FAIL pinned/held key moves on the frames it is held: x 54 != 53` |
| C | delete the frame-budget diagnostic | `FAIL pinned/held key moves on the frames it is held: budget diagnostic missing` |
| D | `fs.writeFileSync` inside `validate` | `FAIL safety/validate performs no writes and no network: write attempted: writeFileSync` |

## Engines unchanged, and the surrounding gates

`node spec/sdk/schema-check.mjs` → `129/129 cases pass ... 16 contract checks OK` (the
frozen shapes are untouched; the adapter only produces envelopes that satisfy them).

`node spec/lang/run-node.mjs` → `79/79 match, 0 diff`.
`node spec/heal/eval.mjs` → `Healer Phase 0: 34/34 cases pass (100%)`.

Closeout gate, run in this worktree after supplying the gitignored prerequisites the
documented way (docs/evidence/the-checks-gate-is-green-on-this-machine.md): `cargo build
--release --target wasm32-unknown-unknown` in `spec/port/spike` (7.4 s), and
`node_modules/` copied for `apid/` and `huntd/` from the main tree. Nothing tracked
changed.

```
node tools/checks.mjs --strict
31 passed · 0 failed · 0 skipped of 31       (exit 0)

node tools/checks.mjs --full
31 passed · 0 failed · 0 skipped of 31       (exit 0; fuzz at 2000)
```

## Decisions a reviewer reads with the diff

1. **`runtimeVersion` is a content id, not an invented version.** This repository states
   no version number and the driver bumps none, so `runtimeVersion` is
   `sha256:<first 12 hex>` over the bytes of the two modules that execute
   (`fc-core-record.mjs` and `healer.mjs`), in fixed order. It is stable for identical
   bytes and changes exactly when the engine or healer does; a commit id would go stale
   the moment the driver merges.
2. **Exit reasons are `completed`, `stopped`, `frames-exhausted`, `error`.** The plan
   leaves the vocabulary to the runtime. `frames-exhausted` carries the budget warning;
   `stopped` (a program `stop`) and `completed` (no game loop, or the loop ended) do not.
3. **Engine errors are diagnostics, and they fail `validate`.** The existing heal gate
   treats "runs 8 frames without throwing and is lint-clean" as valid and ignores the
   engine's own error list. The adapter reports those errors (`fc.runtime.error`, with
   the line parsed out of the engine's `Line N:` prefix) and `ok` is false when one is
   present, because that list is what a person sees in the app. It is a deliberate
   superset of the old verdict; the test states and enforces the only divergence (the
   three corpus programs that log errors).
4. **`metrics.operations` is 0.** The existing engine keeps its statement counter in a
   local variable of `exec()` and exposes no total, so any number here would be invented.
   `framesRequested`/`framesCompleted` are the budget counters the adapter can report
   truthfully; C2.2's trace is where per-statement work becomes observable.
5. **`validate` runs the heal gate's 8-frame smoke pass, seeded 0.** The existing
   validator leaves `Math.random` as the host had it; determinism requires a fixed
   stream, and 0 is a real seed (the engines' own convention).
6. **`mouseMove` sets `mouseState.x/y` directly, with no press.** The schema keeps the
   event (docs/evidence/plan-review.md, finding 3); the oracle has no exported helper for
   a move without a press, so setting the state the input layer would set is the
   two-line seam the finding names, not a new event model.
7. **Every runtime the adapter creates is stopped when its result is collected.** The
   oracle stores the pending frame in module-global `__FRAME`; stopping the runtime makes
   that closure return immediately, so a later call (including a later `validate`) can
   never execute another run's frame. This is what makes three in-process runs
   byte-identical instead of merely three processes.

## What this does not do, and what is fragile

- **C1.3/C1.4 are untouched**: no CLI, no `sdk/README.md`, no `tools/sdk-e2e.mjs`, no
  registration in `tools/checks.mjs`.
- **The engine's in-process `STORE` cannot be reset from outside the core.** It is the
  browser's localStorage stub and is module-global; a program that reads what an earlier
  call `save`d is not deterministic by the language's design. The test's determinism
  subjects do not read prior-run store state, and three separate processes are always
  identical. Clearing it would mean editing the core, which this row does not.
- **`operations` and per-call op caps** remain the engine's own: `exec` stops a statement
  list at 100000 iterations silently, as it always has. That pre-existing cap is not
  observable from outside the core; the SDK's own budget (frames) is the one made
  explicit here. If C2.2's trace exposes a statement counter, `operations` should be
  filled from it.
- The adapter reads its two engine files at import time to compute `runtimeVersion`; a
  packaged/bundled build would need that identity supplied instead.

## Reproduce

```sh
cd C:/Users/kevin/fc-work/c1-2-runtime-adapter

node spec/sdk/runtime-adapter-test.mjs
# runtime-adapter: 251/251 checks pass - 7 determinism, 226 engine parity, 10 pinned, 3 safety, 5 envelope

node spec/sdk/schema-check.mjs
# schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
```
