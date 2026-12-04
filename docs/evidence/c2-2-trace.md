# Evidence - C2.2 Trace

Task: `c2-2-trace` · 2026-12-04 · branch `plan/c2-2-trace` · worktree
`C:\Users\kevin\fc-work\c2-2-trace` · based on `7905ead`.

The row's acceptance, verbatim: *source lines and snapshots match the current debugger on
pinned inputs.* The plan's unit (C2.2) adds: *expose the existing statement trace through
`trace` without changing language semantics; require an explicit trace-event limit and
mark truncation in the result; reaching the limit is explicit and deterministic.*

## What landed

| File | Lines | What it is |
|---|---|---|
| `sdk/runtime-adapter.mjs` | +190/-5 | `traceProgram` (the engine's own recorder over the debugger's span) and the `trace` operation; `outcome` gains the trace-limit branch and an exact `eventsApplied` |
| `sdk/index.mjs` | 9 | the public surface is now `validate, repair, run, trace, test` |
| `sdk/cli.mjs` | +10/-4 | the `trace` command and its human view (`trace: ok - frames-exhausted, 12/12 frames, 7 events`) |
| `sdk/README.md` | +52/-7 | the trace contract, the limit rule, and the guard list |
| `spec/sdk/trace-test.mjs` | 490 | the guard: 36 checks over envelope, debugger parity, frames, limit, verdict, strict, determinism, CLI, safety |
| `spec/sdk/traces/` | 3 + 3 | three fixture sources and their pinned traces, taken from the debugger |
| `spec/sdk/scenario-test.mjs` | 2/-2 | its public-surface assertion names the fifth export |

No version number is written or bumped: this repository states none.

## The one decision a reviewer must read with the diff: what `trace` steps

The plan calls `trace` "same as `run` plus trace limit", and the row's acceptance demands
the result match **the current debugger**. Those are not the same execution, and the
difference is measurable:

- The page's step debugger (`index.html` `runDebugTrace`, `:5942-5979`) turns the runtime's
  `_trace` on, runs the program's setup, and then executes the game loop's own function
  bodies **directly** (`runtime.exec(f.body)` for each name the `run game` statement
  captured). It never starts the live RAF loop, so a live frame never runs.
- A live frame (`startGameLoop`'s `frame()`) additionally runs `when key` handlers,
  gravity, walking, behaviours, animations, collisions and screen functions, and injects
  `vars.peers` and `vars.connected` every frame.

Measured on `spec/port/spike/frame-tests/f_frames.fc` at its first loop statement:

```
debugger path : {"hero":"{…}","thing":"{…}"}
live frame   : {"hero":"{…\"image\":\"coin\"}","thing":"{…}","peers":"[0 items]","connected":"no","tick":"1"}
```

The animations were applied and two engine variables injected. So a run-driven trace can
never equal the debugger's snapshots on a game. `trace` therefore steps **what the
debugger steps** - setup, then the loop's function bodies - because that is the execution
the acceptance names, and because "expose the existing statement trace" means exactly this
trace. The recording itself is still the engine's: `_trace` records one entry per top-level
statement with `_snapshotVars`' formatted values; no statement or snapshot is
re-implemented in `sdk/`. Two facts the page's one-frame scrubber cannot carry are added:
each entry is stamped with the frame it ran in (0 is setup), and the span is the request's
`frames` budget, mapped as `run` maps it (`frames: 2` is exactly the debugger's setup + one
frame).

Consequence, stated in the README: a `when key` handler is not stepped, because the
debugger does not step it. On `handlers.fc` the guard pins that - the trace with a
scripted `space` down/up is byte-identical to the debugger's, and the handler body's line
never appears. This is the debugger's documented behaviour, not a silent omission.

## Acceptance, measured

```
node spec/sdk/trace-test.mjs
trace: 36/36 checks pass - 2 envelope, 5 debugger, 4 frames, 6 limit, 5 verdict, 8 strict, 1 determinism, 4 cli, 1 safety
# exit 0
```

**Source lines and snapshots match the current debugger, entry for entry.** The guard
carries `pageDebuggerTrace` - a transcription of `index.html:5942-5979`, kept in the same
order - as its oracle, and for each of the three pinned fixtures asserts three equalities:
SDK trace == debugger code == committed `*.trace.json`. The pinned files are the
debugger's own output, so the pin is not the SDK's opinion of itself. Measured on
`game.fc` (the source is 8 lines; setup is lines 1 and 8, the loop bodies are 3, 4, 6, 7):

```
pinned game.trace.json (7 entries)
line 1  {}                                              setup: player is …
line 8  {player:"{…x:50…}"}                             setup: run game with update and draw
line 3  {player:"{…x:50…}"}                             frame 1: tick is 1
line 4  {player:"{…x:50…}", tick:"1"}                    frame 1: increase player.x by 1
line 6  {player:"{…x:51…}", tick:"1"}                    frame 1: clear screen to black
line 7  {player:"{…x:51…}", tick:"1"}                    frame 1: draw rect …
line 7  {player:"{…x:51…}", tick:"1", final:true}        end state, as the debugger appends
```

`script.fc` (a `repeat` loop and a literal) pins 6 statements: lines `1, 2, 3, 3, 4, 5`, the
body line twice, and the `end` line recorded after it - the engine's own line numbering,
which is why the pin is worth having. `handlers.fc` pins 5 entries, none of them the
handler body.

**The frame stamp and the budget.** `frames: 2` traces frame 0 (lines 1, 8) and frame 1
(lines 3, 4, 6, 7); `frames: 3` traces a second identical frame-2 pass; `frames: 1` is the
setup alone. A scripted `keyDown right` at frame 1 with `keyUp` at frame 2 executes the
body at frame 1 only and leaves `player.x` at 52 - the same `before the frame it names`
rule the scenario runner documents.

**Reaching the limit is explicit and deterministic.** On `game.fc` with `frames: 2` and
`traceLimit: 4`:

```
result.trace.truncated  true
result.trace.limit      4
events (non-final)      4          # lines 1, 8, 3, 4
events                  5          # + the end-state entry, flagged final
result.trace.framesTraced 1
metrics.operations      4
diagnostics             [{"code":"fc.warning.trace","severity":"warning",
                          "message":"trace truncated at 4 events (limit 4); 1 of 1 frame(s) after setup were traced"}]
ok                      true       # a warning is not a failure
```

- The same three runs are byte-identical; a larger limit (`5`) records exactly one more
  event and its non-final entries are a prefix of the full trace.
- A limit exactly at the event count counts as **reached** (`script.fc`: 6 statements;
  `traceLimit: 6` → truncated, `7` → not), the rule the page debugger uses
  (`trace.length >= 6000`) - a recorder cannot know a program had no more statements.
- A limit reached during **setup** steps no frame: `game.fc` with `traceLimit: 1` records
  line 1 only, `framesTraced: 0`, `framesCompleted: 1`, and the warning reads
  `0 of 1 frame(s) after setup were traced`.
- The ceiling is reachable and bounded: `traceLimit: 6000` on a 6,010-statement program
  records exactly 6,000 events in 32 ms, reports truncated, and stops; `6001` is refused.

**The limit is required.** `undefined`, `0`, `-1`, `1.5`, `6001` and the string `"10"` are
each one `fc.request.invalid` refusal (exit 2 through the CLI), with no default applied.

**The verdict is `run`'s.** No-loop script → `completed`; live loop at the budget →
`frames-exhausted` with the budget warning; `stop` → `stopped` and tracing does not step
past it; an engine error → `fc.runtime.error` and `ok: false`; an event at or beyond the
budget → `fc.warning.events` and `eventsApplied: 0`. A truncated trace whose loop was still
live reports `frames-exhausted` and swaps the budget warning for `fc.warning.trace`, so the
warning names the thing that actually stopped it.

**The surrounding guards still pass, unchanged where the change did not reach them:**

```
node spec/sdk/scenario-test.mjs        59/59 checks pass   # only its export list assertion changed
node spec/sdk/runtime-adapter-test.mjs 251/251 checks pass # run's envelopes and verdict unchanged
node spec/sdk/cli-test.mjs             21/21 checks pass
node spec/sdk/schema-check.mjs         129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
node tools/core-copy-check.mjs         OK - every shared declaration is identical code
```

**CLI, both channels, one document:**

```
node sdk/cli.mjs trace spec/sdk/valid/request.trace.json --json   # exit 0, one envelope
node sdk/cli.mjs trace spec/sdk/valid/request.trace.json          # trace: ok - frames-exhausted, 12/12 frames, 7 events
node sdk/cli.mjs trace spec/sdk/valid/request.trace.json          # three processes byte-identical
```

`--json` stdout from file and stdin agree byte for byte, and both equal
`JSON.stringify(trace(request)) + "\n"`. A request without `traceLimit` exits 2 with one
`fc.request.invalid` envelope.

## What this does not do

- **No live-frame trace.** Event handlers, gravity, behaviours, animations, collisions and
  screen functions are not stepped, because the current debugger does not step them. A
  trace of a live frame is a different feature with a different acceptance; it would fail
  this row's.
- **No draw operations in the trace result.** The plan gives `trace` statement events and
  state snapshots; `render` (C2.3) owns draw ops and PNGs.
- **No aggregate registration.** `tools/checks.mjs` is outside this row's declared files
  (`sdk/`, `spec/sdk/`), so `spec/sdk/trace-test.mjs` is not in `node tools/checks.mjs`. A
  row is appended: `docs/rows/c2-2-register-the-trace-guard.json`.
- No schemas changed (the trace request and result shapes were frozen at C1.1), no
  `docs/RESUME.md`/`README.md` edit, no version, no merge or push.

## What is fragile

- **`index.html`'s `runDebugTrace` is the oracle, and it lives in the page.** The guard
  carries its transcription; if the page's debugger changes, the transcription and the
  pinned files must be re-taken deliberately in one commit, or the guard will keep
  comparing against an older debugger. The citation (`index.html:5942-5979`, at `7905ead`)
  is the pointer for that review.
- **The pinned snapshots pin the engine's display formatting.** `_snapshotVars` truncates
  objects past 64 characters and renders arrays as `[N items]`; a formatting change is a
  deliberate re-pin, exactly like a golden.
- **A fetched frame's module state is shared.** `keyState` is not reset between calls (the
  same caveat C1.2 records for `run`); the guard's fixtures use `keyDown`/`keyUp` pairs or
  no keys, and the CLI checks run in their own processes.
- **A throwing program ends its trace at the throw** (exit `error`), while the page's
  debugger catches per body and may still draw its single frame. No fixture throws, and no
  engine source tried in this work threw; the divergence is named in the README's span
  wording and is not exercised by a pin.

## Reproduce

```sh
cd C:/Users/kevin/fc-work/c2-2-trace

node spec/sdk/trace-test.mjs                  # 36/36, exit 0
node sdk/cli.mjs trace spec/sdk/valid/request.trace.json --json
node sdk/cli.mjs trace spec/sdk/valid/request.trace.json

node spec/sdk/scenario-test.mjs               # 59/59
node spec/sdk/runtime-adapter-test.mjs        # 251/251
node spec/sdk/cli-test.mjs                    # 21/21
node spec/sdk/schema-check.mjs                # 129/129
```
