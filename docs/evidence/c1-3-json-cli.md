# Evidence - C1.3 JSON CLI

Task: `c1-3-json-cli` · 2026-12-03 · branch `plan/c1-3-json-cli`
· worktree `C:\Users\kevin\fc-work\c1-3-json-cli`.

The row's acceptance, verbatim: *The plan's own acceptance, verbatim: stdin and file input
both work; stdout contains exactly one JSON document.* The plan's own unit (C1.3) adds:
`sdk/cli.mjs`, `sdk/README.md`, `tools/sdk-e2e.mjs`; commands `validate`, `repair`, `run`
only; `--json` required for the machine contract with a concise human view as the
default; *stdout contains exactly one JSON object in machine mode; stderr never corrupts
JSON; exit codes match the contract; the guard proves each exit-code path.*

## What landed

| File | Lines | What it is |
|---|---|---|
| `sdk/cli.mjs` | 173 | the CLI: argument parsing, file/stdin input, envelope writer, human view, exit mapping, and `runCli(argv, io)` so the guard can drive the exit-3 path |
| `sdk/README.md` | 90 | the request/response shapes, the CLI contract, the exit-code table, the guard |
| `spec/sdk/cli-test.mjs` | 275 | the guard: 21 checks over both input channels, one-document stdout, stderr silence, the human view, and every exit-code path |
| `sdk/runtime-adapter.mjs` | +6/-2 | exports the existing refusal builder (`refused(operation, message, code = 'fc.request.invalid')`), so the CLI's pre-operation refusals are the same envelope; `sdk/index.mjs` still exports exactly `validate`, `repair`, `run` |

## Acceptance, measured

```
node spec/sdk/cli-test.mjs
cli: 21/21 checks pass - 8 input, 2 human, 11 exit
# exit 0
```

**stdin and file input both work.** The guard runs `validate` on
`spec/sdk/valid/request.validate.json` three ways - as a file argument, piped on stdin
with no file argument, and piped with an explicit `-` - and asserts all three stdout
strings are byte-identical. It then asserts that string equals
`JSON.stringify(validate(request)) + "\n"` from `sdk/index.mjs`, so the CLI document is the
library envelope and not a re-render. `run` from stdin applies the fixture's 60 frames and
4 events (`exitReason: frames-exhausted`, `framesCompleted 60/60`, `eventsApplied 4`);
`repair` returns a suggestion for `clear screen to gren` and reports the frozen
`request.repair.json` fixture as `unchanged: true`, which is what the deterministic tier
actually does with it. A leading UTF-8 BOM - what Windows editors write by default and
what `JSON.parse` refuses - is dropped before parsing, and the guard asserts the result is
byte-identical to the same document without one.

**stdout contains exactly one JSON document** is checked as four properties on every
machine-mode case: the output ends with exactly one newline, the body holds no second
line, the body parses as one JSON object, and the body starts with no leading whitespace.
Because `JSON.parse` must consume the whole line, a concatenated second document fails
the parse as well as the line count. `stderr never corrupts JSON` is checked from the
other side: every machine-mode case asserts stderr contains no `{`.

**Exit codes match the contract** (`sdk/protocol.mjs`, `EXIT_CODES`):

| Path | Case in the guard | Observed |
|---|---|---|
| 0 | clean `validate`, `run`, `repair` | 0, `ok: true` |
| 1 | `validate` of `clear screen to gren` | 1, `ok: false`, `fc.lint.color` error |
| 2 | malformed JSON; empty stdin; `schemaVersion: "2"`; `run` document under `validate`; unreadable file; unknown option | 2, `ok: false`, `fc.request.invalid`, stdout still one envelope |
| 2 | unknown command; no command | 2, stdout empty, usage on stderr |
| 3 | `runCli` with a throwing operation | 3, `ok: false`, `fc.internal`, the throw text in the message |

The exit-3 path is driven through the exported `runCli(argv, io)` with an injected
throwing operation because a spawned process cannot be made to throw on demand through a
real request; the other 20 checks spawn `node sdk/cli.mjs` and read the real status,
stdout and stderr.

**The refusals name the rule.** `schemaVersion: "2"` reports
`schemaVersion must be "1"`; a `run` document under the `validate` command reports
`operation must be "validate"`. Those two are C1.4's "each deliberately mismatched version
is refused by name" arriving early; the guard asserts the message text, not just the code.

## Probes: the checks bite

Each probe was applied to `sdk/cli.mjs`, the guard run, and the file restored from the
commit; the final tree is the one measured above.

| Probe | Edit | First line reported |
|---|---|---|
| A | append a second `# done` line to machine output | `FAIL input/file input: validate from a file exits 0 with one envelope: stdout carries 2 lines, not one document` |
| B | map a refused request to exit 0 | `FAIL exit/2: schemaVersion is refused by name: exit 0, stderr:` |
| C | drop the `-`/absent default (no stdin path) | `FAIL input/stdin input: no file argument reads the request from stdin: exit 2, stderr:` |
| D | remove the internal try/catch | `FAIL exit/3: an internal throw is a judged-never-ran path with an envelope: engine exploded` |
| E | drop the BOM strip | `FAIL input/a UTF-8 BOM is tolerated, as Windows editors write one: exit 2, stderr:` |

## The declared files, and the plan's `tools/sdk-e2e.mjs`

The plan's C1.3 names `tools/sdk-e2e.mjs`. This row declares `sdk/` and `spec/sdk/` only,
and the brief's rule is that a path the row never declared blocks the task as outside the
declaration. So the guard is `spec/sdk/cli-test.mjs` - the same role, a declared path -
and nothing under `tools/` changed. **C1.4 declares the same two directories** while its
whole acceptance is *"the guard is registered rather than reimplemented"*; registration
lives in `tools/checks.mjs`, which neither row declares. That conflict is recorded here
and in the row's note for whoever owns C1.4; C1.3 does not touch `tools/checks.mjs`, so
the new guard is not yet in the project's check set.

## Decisions a reviewer reads with the diff

1. **Input is a request document, not a bare program.** The CLI is a thin wrapper over the
   library contract: the file/stdin body is `sdk/schemas/request.schema.json`, and the
   command must agree with its `operation`. That is what makes `run` expressible (seed,
   frames, events) without a second flag language, and it makes the refusal paths
   meaningful - a `schemaVersion` or `operation` mismatch is refused by name.
2. **`--json` selects the machine contract; the default is a human view.** The plan says
   "require `--json` for the machine contract; a concise human view may be the default".
   The row's acceptance sentence states the machine-mode property without repeating
   "in machine mode"; the guarantee proved above is exactly that property, on every path
   that has a command. Human mode writes no JSON (asserted), so a caller never sees two
   formats at once.
3. **An unknown or missing command writes usage to stderr and nothing to stdout.** The
   envelope's `operation` is a closed enum of the seven operations, with no value for
   "none", and naming one would be a lie about what was asked. Every refusal that has a
   command is an envelope; this is the single path that is not, and the guard asserts the
   empty stdout beside it.
4. **`refused` is exported from `runtime-adapter.mjs`, not added to the public surface.**
   The CLI needs the adapter's own envelope for input the adapter never sees (unparseable
   JSON, an unreadable file) and for a caught throw. Reusing its writer keeps one
   canonical-JSON implementation; `sdk/index.mjs` still has three exports, and the
   runtime-adapter test still measures 251/251.
5. **No schema validation is reimplemented in the CLI.** The adapter is the judge it
   already was; the CLI maps its refusal code to exit 2 rather than second-guessing
   fields. A field the schema forbids but the adapter does not check (e.g. an unknown key
   on a `validate` request) therefore passes through as the adapter judges it - the
   authority is `sdk/runtime-adapter.mjs`, and duplicating the schema here would create the
   second validator the plan forbids.
6. **`process.exitCode`, not `process.exit()`.** A piped stdout on Windows can be cut off
   by an immediate exit; setting the code lets Node flush first.
7. **A leading UTF-8 BOM is stripped once, at the input boundary.** Windows editors write
   one, `JSON.parse` refuses it, and a CLI whose first failure on this machine's own
   editor is "not valid JSON" is a trap rather than a contract. The strip is a byte, not a
   normalisation: line endings and everything after the BOM reach `JSON.parse` unchanged.

## Engines unchanged

```
node spec/sdk/runtime-adapter-test.mjs
runtime-adapter: 251/251 checks pass - 7 determinism, 226 engine parity, 10 pinned, 3 safety, 5 envelope

node spec/sdk/schema-check.mjs
schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
```

The surrounding gate is unchanged by this row (the CLI adds no check to it yet - that is
C1.4): `node tools/checks.mjs --strict` -> `31 passed · 0 failed · 0 skipped of 31`
(134 s in this worktree; no prerequisites were missing, so nothing skipped).

## What this does not do, and what is fragile

- **Not registered in `tools/checks.mjs`** - see the conflict above; that is C1.4's row,
  and C1.4 must first resolve the declared-path question with the driver.
- **Human mode is not the machine contract.** It is deliberately not stable text; only
  `--json` output is contractual (one document, canonical key order).
- **The adapter is the field authority.** Anything the adapter accepts is accepted by the
  CLI, including a key the schema's `additionalProperties: false` would reject. Tightening
  that belongs in the adapter, in one place, not in the CLI.
- **Exit 3 is only reachable through `runCli`.** The guard injects the throw; there is no
  request that makes the current adapter throw, so no spawn-level case exists for it. If a
  later operation can throw on real input, add the spawn case beside it.

## Reproduce

```sh
cd C:/Users/kevin/fc-work/c1-3-json-cli

node spec/sdk/cli-test.mjs
# cli: 21/21 checks pass - 8 input, 2 human, 11 exit

node spec/sdk/runtime-adapter-test.mjs
# runtime-adapter: 251/251 checks pass - 7 determinism, 226 engine parity, 10 pinned, 3 safety, 5 envelope

node spec/sdk/schema-check.mjs
# schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
```
