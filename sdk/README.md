# fc SDK

`sdk/` is version 1 of fc's machine surface: one request document in, one response
envelope out. It is headless - nothing here renders, opens a window, touches the network,
or writes a file it was not asked for.

## Shapes

- `sdk/schemas/request.schema.json` - one request per invocation. `operation` selects the
  required inputs; each operation has a closed set of field names, so a field that does
  not apply is an error rather than an ignored key.
- `sdk/schemas/response.schema.json` - the envelope every command writes: `schemaVersion`,
  `runtimeVersion`, `operation`, `ok`, `diagnostics`, `result`, `artifacts`, `metrics`.
  `ok` reports the verdict; `diagnostics` is where a refused request and a failed program
  both appear, so a caller never has to parse prose.
- `sdk/protocol.mjs` names the values the shapes agree with: the operations, the exit
  codes, severities, event types and keys, the 128x128 screen, the seed range, the trace
  cap, the capabilities and the assertion kinds.

`runtimeVersion` is a content id - `sha256:` over the engine and healer bytes that
execute - not a semantic version. This repository states no version number, so none is
invented here.

## Library

`sdk/index.mjs` exports exactly four functions:

| Export | Request needs | Result |
|---|---|---|
| `validate(request)` | `source` | `{ valid }` plus lint and engine diagnostics |
| `repair(request)` | `source` | `{ source, unchanged, changes }` - a suggestion, never applied |
| `run(request)` | `source`, `seed`, `frames`, `events` | `{ exitReason, vars, say, eventsApplied }` |
| `test(request)` | `scenario` | `{ total, passed, failed, exitReason, eventsApplied, assertions }` |

Each returns the envelope with every object's keys sorted recursively (arrays keep their
order), so `JSON.stringify(response)` is the canonical JSON and two equal runs are equal
byte strings. They import the repository's existing cores - `spec/port/spike/fc-core-record.mjs`
for frame stepping, `spec/heal/healer.mjs` for the lint and repair tiers - and parse and
execute only through them.

## Scenarios

`sdk/scenario.mjs` is the `test` operation: a scenario is source, seed, frames, events and
assertions (`sdk/schemas/scenario.schema.json`), and each assertion is checked against the
program's outcome. The rules are the operation's contract:

- **Fields are closed.** An unknown field anywhere - the request, the scenario, an
  assertion, an event, a capability - is a refusal (`fc.request.invalid`), never an
  ignored key, so a misspelling cannot silently weaken a test.
- **Events are frame-addressed and applied in document order.** An event is applied
  before the frame it names; several events naming one frame apply in the order the
  `events` array lists them. A `keyDown` then `keyUp` at one frame is a tap that ends
  before the frame runs; the reverse holds the key through it. The same document always
  produces the same frames.
- **The assertions are the verdict.** `ok` is true when every assertion passed. The
  program's own diagnostics (engine errors, the budget and events warnings) are reported
  in `diagnostics` and are what `diagnosticsInclude`/`diagnosticsExclude` judge; a
  scenario that does not assert anything about a failing program therefore passes, which
  is why a scenario pins what it cares about.

Each assertion kind is one fact, with no expression language
(`sdk/protocol.mjs`, `ASSERTION_KINDS`):

| Kind | Fields | Passes when |
|---|---|---|
| `value` | `path`, `value` | the variable path equals the JSON value (deep) |
| `exists` | `path` | the variable path exists |
| `missing` | `path` | the variable path does not exist |
| `diagnosticsInclude` | `code` | a program diagnostic has that code |
| `diagnosticsExclude` | `code` | no program diagnostic has that code |
| `exitReason` | `reason` | the run's exit reason equals it |
| `drawHash` | `sha256` | the last frame's draw ops hash to it (canonical JSON of the ops) |
| `pixelHash` | `sha256` | *not available in this version* - see below |

A variable path is dot-separated (`score`, `ball.x`, `items.0`); a missing key, an index
past the end, or a segment into a scalar means the path does not exist. A failed assertion
is one `fc.assertion.failed` diagnostic whose message names the assertion's position in
the document and both values, e.g.
`assertions[0] value "player.x": expected 54, got 53`; the same fact is structured in
`result.assertions[i]` (`expected`, `actual`, `ok`, `index`, `kind`).

`pixelHash` hashes rendered pixels, and version 1 has no renderer in this process: the
only per-pixel renderer is the page's (`index.html`). A draw-op hash would be a different
assertion under that name, and a second rasterizer here could never be validated against
the page's pixels, so a `pixelHash` assertion is a named failure
(`fc.assertion.unsupported`, exit 1) until C2.3 render supplies the pixel path.

## CLI

```sh
node sdk/cli.mjs validate spec/sdk/valid/request.validate.json --json
node sdk/cli.mjs validate --json < spec/sdk/valid/request.validate.json
node sdk/cli.mjs run - --json < spec/sdk/valid/request.run.json
node sdk/cli.mjs test spec/sdk/scenarios/request.test.pass.json --json
```

```text
usage: node sdk/cli.mjs <validate|repair|run|test> [file|-] [--json]
```

- **Input** is one request document, the same shape the library takes. Name a file as the
  second argument, or let it be `-`/absent and pipe the document on stdin. An interactive
  stdin is refused rather than waited on, and a leading UTF-8 BOM (which Windows editors
  write by default) is tolerated.
- **`--json`** (the machine contract): stdout is exactly one JSON document - the response
  envelope - terminated by a single newline, on every path that has a command: a passed
  verdict, a failed one, a refused request, and an internal error. Nothing else is ever
  written to stdout, and stderr never carries JSON, so a reader that takes stdout gets
  one document or none.
- **Default (no flag)**: a concise human view - the verdict, the frames (or the assertion
  counts for `test`), one line per diagnostic, and for `repair` the suggested source. Exit
  codes are the same.
- **An unknown or missing command** names no operation, and the envelope's `operation` is
  a closed enum with no "none", so that refusal goes to stderr with the usage and stdout
  stays empty. Every other refusal is an envelope.

### Exit codes

| Code | Name | When |
|---|---|---|
| 0 | `ok` | the verdict passed (`ok: true`) |
| 1 | `assertionFailed` | the program fails its verdict - lint or engine errors, a failed run, or a failed scenario assertion |
| 2 | `invalidRequest` | the request could not be judged: not JSON, empty, `schemaVersion` mismatch, an operation that does not match the command, unknown option, unreadable file, usage |
| 3 | `internal` | the adapter itself threw; the envelope carries `fc.internal` |

0 and 1 are verdicts (the program was judged); 2 and 3 mean the judge never ran, which is
why they are distinct.

### Guards

```sh
node spec/sdk/cli-test.mjs     # the CLI: input channels, one-document stdout, exit codes
node spec/sdk/scenario-test.mjs  # the test operation: assertions, determinism, refusals
```

`cli-test.mjs` spawns the CLI as a process for stdin and file input, the one-document
stdout rule, the human view, and every exit-code path; the exit-3 path drives the exported
`runCli` with a throwing operation, since a spawn cannot make the real adapter throw on
demand. `scenario-test.mjs` proves the scenario acceptance - three runs byte-identical in
one process and in three processes, a wrong assertion naming its position and both values,
same-frame event order, every assertion kind, the announced `pixelHash` gap, and the
closed-field refusals - and that `test` performs no writes and no network.

`refused` is exported from `sdk/runtime-adapter.mjs` because the CLI needs the same
envelope for input it rejects before an operation runs; `response`, `diagnostic`,
`canonical`, `checkEvents`, `runProgram` and `outcome` are exported as the internal seam
`sdk/scenario.mjs` builds on, so the two operations share one event checker and one run
verdict. The public library surface remains the four functions above.
