# Evidence - C2.1 Scripted inputs and assertions

Task: `c2-1-scripted-inputs-and-assertions` · 2026-12-04 · branch
`plan/c2-1-scripted-inputs-and-assertions` · worktree
`C:\Users\kevin\fc-work\c2-1-scripted-inputs-and-assertions` · based on `102c09c`.

The row's acceptance, verbatim: *the same scenario is byte-identical across three runs; a
deliberately wrong assertion fails with the expected line and value.* The plan's unit
(C2.1) adds: *implement the version 1 event and assertion set exactly; reject unknown
fields so a misspelling cannot silently weaken a test; same scenario byte-identical across
three runs; wrong assertions exit 1; malformed scenarios exit 2; input order at the same
frame is deterministic and documented.*

## What landed

| File | Lines | What it is |
|---|---|---|
| `sdk/scenario.mjs` | 296 | the `test` operation: strict scenario/request validation, the eight assertion kinds, one verdict |
| `sdk/index.mjs` | 9 | the public surface is now `validate, repair, run, test` |
| `sdk/cli.mjs` | +11 | the `test` command and its human view (`test: failed - 0/2 assertions, frames-exhausted`) |
| `sdk/runtime-adapter.mjs` | +78/-13 | the shared seam: `runProgram` now returns the last frame's draw ops, the run verdict is one `outcome()` used by both `run` and `test`, the event checker enforces each event type's closed field set, and six internals are exported for `scenario.mjs` |
| `sdk/README.md` | +81/-11 | the scenario contract, the assertion table, the `test` CLI, the guards |
| `spec/sdk/scenario-test.mjs` | 384 | the guard: 59 checks over envelope, determinism, verdict, assertions, order, strict refusal, and read-only |
| `spec/sdk/scenarios/` | 3 files | `request.test.pass.json` (7 assertions pass), `request.test.wrong.json` (two wrong assertions), `request.test.malformed.json` (an unknown assertion field) |

No version number is written or bumped: this repository states none.

## Acceptance, measured

```
node spec/sdk/scenario-test.mjs
scenario: 59/59 checks pass - 3 envelope, 5 determinism, 3 verdict, 17 assertions, 2 order, 28 strict, 1 safety
# exit 0

node spec/sdk/runtime-adapter-test.mjs
runtime-adapter: 251/251 checks pass          # unchanged by the shared-seam refactor
node spec/sdk/cli-test.mjs
cli: 21/21 checks pass                        # unchanged by the new command
node spec/sdk/schema-check.mjs
schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
node tools/core-copy-check.mjs
core-copy-check: OK - every shared declaration is identical code
```

**Byte-identical across three runs.** The guard runs the passing, the wrong-assertion and
the malformed documents three times each in one process and compares
`JSON.stringify(envelope)` byte for byte; three real CLI processes
(`node sdk/cli.mjs test spec/sdk/scenarios/request.test.pass.json --json`) are also
byte-identical to each other and to `JSON.stringify(test(request)) + "\n"`, and stdin,
`-` and file input agree to the byte. Determinism comes from the same three sources as
C1.2: the mulberry32 stream installed for the seed, the runtime stopped after every call so
the oracle's shared `__FRAME` cannot run a later call's frame, and canonical key sorting at
every depth of the envelope.

**A deliberately wrong assertion fails with the expected line and value.** Measured
(`spec/sdk/scenarios/request.test.wrong.json`, source moves the player to x=53):

```
node sdk/cli.mjs test spec/sdk/scenarios/request.test.wrong.json --json
# exit 1
{"code":"fc.assertion.failed","severity":"error",
 "message":"assertions[0] value \"player.x\": expected 54, got 53"}
{"code":"fc.assertion.failed","severity":"error",
 "message":"assertions[1] exitReason: expected \"completed\", got \"frames-exhausted\""}
```

The message names the assertion's position in the scenario document (`assertions[0]`, the
scenario's own line order) and both values; the same fact is structured in
`result.assertions[0]` as `{expected: 54, actual: 53, ok: false, index: 0, kind: "value",
path: "player.x"}`, so a caller need not parse prose. The guard asserts both messages
exactly, not a substring.

**Malformed scenarios exit 2.** 28 refusal checks: unknown field in the scenario, in an
assertion (`scenario.assertions[0]: unknown field "code" for a value assertion`), in an
event, and in a capability; missing `kind`, missing `value`; empty `assertions`; `frames`
0 and 1.5; `seed` above `2^32-1`; an event key outside the seven-name namespace; a
coordinate at 128; a non-boolean capability; both `schemaVersion`s; an operation that does
not match the command; a non-object request or scenario; a `sha256` that is not 64
lowercase hex; an empty `path`/`reason`. Every refusal is one envelope with
`fc.request.invalid` and the CLI exits 2; the guard compares the exact message for the
load-bearing ones and the named substring for the matrix.

**Same-frame order is deterministic and documented.** An event is applied before the frame
it names, and events naming one frame apply in `events` order. Measured on one program,
four frames: `keyDown right` then `keyUp right` at frame 0 leaves `player.x` at 50 (the key
is not held when the frame runs); the reverse order leaves it at 54 (held through all four
updates). Both are pinned in the guard, and the same ordered document is byte-identical
across three runs. The rule is stated in `sdk/scenario.mjs`'s header and in `sdk/README.md`.

**Every assertion kind is exercised.** 17 checks: `value` (including deep JSON equality
for an object and an array path `list.1`), `exists`, `missing`, `diagnosticsInclude`
(including a real engine error from `spec/corpus/divide_by_zero.fc`, which proves an
error-severity code is assertable), `diagnosticsExclude`, `exitReason`, `drawHash` (pinned
`e8facf8b...` for the pass fixture), each right and wrong, plus `pixelHash`.

## Decisions a reviewer reads with the diff

1. **`pixelHash` is an announced failure, not a silent pass.** Version 1 has no renderer in
   this process: the only per-pixel renderer is the page's (`index.html`: canvas plus the
   3x5 bitmap font), and the recording core emits a semantic `text` op rather than
   glyph pixels. Hashing the draw ops would report a different fact under the name
   "rendered pixels", and a second rasterizer in `sdk/` could never be validated against
   the page's pixels - it would pin a nonstandard renderer forever. So a `pixelHash`
   assertion is one `fc.assertion.unsupported` error naming the position (`exit 1`), the
   guard pins that behaviour, and C2.3 render (whose acceptance is PNG bytes) supplies the
   pixel path. This is the one place the eight kinds are not all computable in C2.1, and
   it is named in the README rather than hidden.
2. **The assertions are the verdict.** `ok` is true when every assertion passed
   (`docs/PLAN-agent-worker-platform.md`: exit 1 is "a scenario assertion failed"); the
   program's own diagnostics are reported and are what `diagnosticsInclude`/`Exclude`
   judge. The alternative - any engine error fails the test regardless - would make
   `diagnosticsInclude` on an error code impossible to satisfy, i.e. a dead assertion kind.
   The trade is documented in the README: a scenario that asserts nothing about a failing
   program passes, so a scenario pins what it cares about.
3. **One event checker and one run verdict, not two.** `runtime-adapter.mjs` now exports
   `response`, `diagnostic`, `canonical`, `checkEvents`, `runProgram` and `outcome`;
   `scenario.mjs` imports them. `run`'s envelope is unchanged (the adapter guard's 251
   checks still pass), and the exit-reason vocabulary cannot drift between `run` and
   `test`.
4. **The event field sets are now enforced in `run` too.** `checkEvents` rejects a field the
   event type does not have (`keyDown` with `x`, or `keyDown` with a misspelled extra). This
   tightens `run`'s input handling to the frozen schema's closed sets - the same rule the
   README already published - and is pinned by a guard case in both operations. It changes
   no passing input.
5. **`drawHash` is the last stepped frame's ops.** The program driver now captures a copy of
   the recording core's command buffer after every frame it steps, so a script without a
   game loop hashes frame 0 and a game hashes its final frame - the frame a caller would
   render. The hash is sha256 over the canonical JSON of the ops array (keys sorted, order
   kept). C2.3 can align its pinned draw hashes to this without a second definition.
6. **`request.test.json` (C1.1's schema fixture) is not a passing scenario.** Its
   `exitReason: "completed"` assertion is wrong for a source with a game loop; it exists to
   exercise the schema shape. The runnable fixtures live in `spec/sdk/scenarios/`, and the
   schema-check fixture set is untouched.

## What this does not do

- **No aggregate registration.** `tools/checks.mjs` is outside this row's declared files
  (`sdk/`, `spec/sdk/`), so `spec/sdk/scenario-test.mjs` is not in `node tools/checks.mjs`.
  A row is appended for it: `docs/rows/c2-1-register-the-scenario-guard.json`.
- **No renderer, no trace, no export:** `pixelHash` waits for C2.3, as above.
- **No capability enforcement:** `capabilities` is validated as a shape (closed names,
  booleans) and not yet enforced; C3.1 owns that.
- No `docs/RESUME.md` or `README.md` edit, no version number, no merge or push.

## Reproduce

```sh
cd C:/Users/kevin/fc-work/c2-1-scripted-inputs-and-assertions

node spec/sdk/scenario-test.mjs
# scenario: 59/59 checks pass - 3 envelope, 5 determinism, 3 verdict, 17 assertions, 2 order, 28 strict, 1 safety

node sdk/cli.mjs test spec/sdk/scenarios/request.test.pass.json --json   # exit 0, ok:true
node sdk/cli.mjs test spec/sdk/scenarios/request.test.wrong.json --json   # exit 1, assertions[0] expected 54, got 53
node sdk/cli.mjs test spec/sdk/scenarios/request.test.malformed.json --json  # exit 2, unknown field "code"

node spec/sdk/runtime-adapter-test.mjs   # 251/251
node spec/sdk/cli-test.mjs               # 21/21
node spec/sdk/schema-check.mjs           # 129/129
```

## What is fragile

- **The in-process `STORE` is still module-global** (the engine's stub): a scenario whose
  program reads what an earlier call `save`d is not deterministic by design. Three
  processes are always identical; the guard's subjects do not read prior store state. Same
  caveat as C1.2.
- **`drawHash` pins the recording core's op shape.** A presentation-layer change that keeps
  semantics but alters an op's fields changes the hash; that is what a pinned hash is for,
  but it means the pin must be re-taken with the fixture, deliberately.
- **`request.test.json` asserts a wrong exit reason** for its own source. If someone later
  runs the schema fixtures as scenarios, that fixture fails by construction; the README and
  this file say why.
