# fc SDK

`sdk/` is version 1 of fc's machine surface: one request document in, one response
envelope out. It is headless - `render` rasterizes in-process, nothing opens a window or
touches the network, and nothing writes a file it was not explicitly asked for.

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

`sdk/index.mjs` exports exactly seven functions:

| Export | Request needs | Result |
|---|---|---|
| `validate(request)` | `source` | `{ valid }` plus lint and engine diagnostics |
| `repair(request)` | `source` | `{ source, unchanged, changes }` - a suggestion, never applied |
| `run(request)` | `source`, `seed`, `frames`, `events` | `{ exitReason, vars, say, eventsApplied }` |
| `trace(request)` | `source`, `seed`, `frames`, `events`, `traceLimit` | `{ exitReason, vars, say, eventsApplied, trace }` - see below |
| `render(request[, { outputFile }])` | `source`, `seed`, `frames`, `events`, `targetFrame` | `{ exitReason, targetFrame, reached, drawOps, drawHash, pixelHash, png }` plus one `artifact` when a file is named - see below |
| `test(request)` | `scenario` | `{ total, passed, failed, exitReason, eventsApplied, assertions }` |
| `exportHtml(request[, { outputFile }])` | `source` | `{ source, runtime, shipped, html }` plus one `artifact` when a file is named - see below |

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

`pixelHash` hashes the raw RGBA of the last frame's draw ops rasterized by
`sdk/raster.mjs` - the same raster `render` reports as `pixelHash` and turns into a PNG.
It is a different fact from `drawHash`: a colour or coverage change can move it while the
ops stay identical. The rasterizer samples each pixel centre once (no Skia anti-aliasing),
so its hashes are stable across machines and Node versions, and are not comparable to the
page canvas's pixels; `tools/visual-golden.cjs` remains the oracle for the page's own
pixels.

## Trace

`trace` exposes the step debugger's own statement trace - the one behind the page's 🐞
step button (`index.html`, `runDebugTrace`) - as one canonical envelope. The recording is
the engine's: one entry per top-level statement, `{ frame, line, vars }`, with `vars`
formatted exactly as the debugger's variable panel formats it (`_snapshotVars`), plus one
end-state entry flagged `final` - every entry snapshots state *before* its line runs, so
without that last snapshot the final line's effect would be invisible.

- **What is stepped is what the debugger steps**: the program's setup, then the game
  loop's own function bodies directly - not a live frame. A live frame also runs event
  handlers, gravity, behaviours, animations and collisions, and injects `peers` and
  `connected`; its snapshots are not the debugger's. The task's acceptance is that source
  lines and snapshots match the current debugger, so that is the execution traced, and
  `spec/sdk/trace-test.mjs` compares the result entry for entry with the debugger's code.
- **`frames`** is the frame budget, mapped as in `run`: frame 0 is the setup, then
  `frames - 1` loop passes. `frames: 2` is exactly the page debugger's setup + one frame;
  every entry carries the frame it ran in, which the page's one-frame scrubber cannot.
- **`events`** apply before the frame they name, as in `run`. The debugger's span does not
  execute `when key` handlers (they belong to a live frame), so an event changes a trace
  only through statements that read the key state directly.
- **`traceLimit` is required** (`1..protocol.TRACE_LIMIT_MAX`); it is never defaulted.
  Reaching it records exactly that many statement events, appends the end-state entry,
  stops stepping the remaining frames, sets `trace.truncated: true`, and reports one
  `fc.warning.trace` diagnostic. Reaching the limit counts as truncation - the page
  debugger's rule (`trace.length >= 6000`) - so a program with exactly `limit` statements
  also reports `truncated`: the recorder cannot know it had no more.
- **The verdict** uses the same vocabulary and rule as `run` (`completed`,
  `frames-exhausted`, `stopped`, `error`). A truncated trace whose loop was still live
  reports `frames-exhausted` and replaces the budget warning with `fc.warning.trace`.
  `metrics.operations` counts the statement events recorded;
  `metrics.framesCompleted` is the setup frame plus the loop passes traced.
- `result.vars` is the final state, captured raw like `run`'s (not the formatted panel
  strings); `result.trace.events` is the debugger's view.

## Render

`render` runs the same frame budget as `run` and answers for one frame - the plan's
"same as `run` plus target frame". The draw operations come first because they are the
machine contract; a PNG is an optional artifact for people.

- **`targetFrame` is required** and must be inside the budget (`0..frames - 1`). Frame 0
  is the setup frame (a script with no game loop draws there); later frames are loop
  passes. The result names `targetFrame` and `reached`.
- **A target the program never reached is an error** (`fc.render.unreached`, `ok: false`,
  exit 1), not an empty frame: a stopped program may have run fewer frames than the
  budget, and a blank PNG would look like a successful render.
- **`drawOps`** is that frame's canonical draw-command list - the engine's own ops, including
  effects such as `sound`/`flash` that are not paint. **`drawHash`** is SHA-256 over their
  canonical JSON, the same rule `drawHash` assertions use. **`pixelHash`** is SHA-256 of
  the rasterized RGBA (see the assertion note above). **`png`** carries the artifact's
  width, height and SHA-256 even when nothing is written.
- **The PNG is written only when the caller names the file.** The frozen request schema
  has no output field, so `node sdk/cli.mjs render … --out frame.png` names it on the
  command line and `render(request, { outputFile })` names it in the library. Without it,
  `artifacts` is empty and no file is opened - the operation's only side effect is the one
  explicit path, and it is reported as `{ path, sha256 }`.
- **The rasterizer is deterministic, not Skia.** `sdk/raster.mjs` paints pixel centres
  once (rects, circles, 1px lines, and the page's own 3x5 glyph table), then encodes an
  8-bit RGBA PNG with filter 0 and one fixed zlib stream. Identical pixels therefore give
  identical bytes on a given Node, which is the repeated-PNG acceptance; the page's
  anti-aliased pixels remain `tools/visual-golden.cjs`'s business.

## Export

`export-html` is the plan's "standalone HTML artifact" row, and it is the page's own
exporter rather than a second one. `sdk/export.mjs` reads the three regions that make up
the exporter out of `index.html` - the fc -> JavaScript transpiler between its
`FC-TRANSPILE` sentinels, the `fc-runtime` shim in the `text/plain` block
`#fc-runtime-src`, and `buildExportHtml()` itself - then calls that function with a
document stub answering the two element ids it reads (`editor`, `fc-runtime-src`). The
document a caller receives is the document the page's "run this" and "download" buttons
produce, so a change to the page's exporter reaches the SDK without a second copy to
drift.

- **The result records the identities the acceptance asks for.** `result.source` is the
  source's `sha256` and byte count; `result.runtime` is the engine content id (the same
  value as the envelope's `runtimeVersion`) and the files it hashes; `result.shipped`
  names `index.html` and the `sha256` of the page, the shim and the transpiler region
  that produced the document. `result.html` is `{ bytes, sha256, text }`.
- **Nothing is written unless the caller names a file.** The frozen request schema has no
  output field, so `node sdk/cli.mjs export-html … --out game.html` names it on the
  command line and `exportHtml(request, { outputFile })` names it in the library; the file
  is written byte for byte and reported as `{ path, sha256 }`. Without either, the
  document still comes back in `result.html.text` and no file is opened. A failed write is
  `fc.export.write` with `ok: false` and the document still returned.
- **The documented unsupported behaviour is preserved, not fixed.** The shim is inlined
  verbatim, so tag collision, behaviours, the hit/pickup handlers and the multiplayer
  socket stay the same safe no-ops they are on the page, and the shim's own `safe()`
  wrapper still turns a bad generated line into one `console.error` instead of a blank
  screen. The exported game is an approachable JavaScript port, not bit-identical to fc:
  `sdk/raster.mjs` and `tools/visual-golden.cjs` remain the pixel oracles, and neither
  describes this document.
- **No network, ever.** The document is one file with exactly two inline scripts - the
  shim and the program - and no external reference; `spec/sdk/export-test.mjs` opens it
  from `file://` in headless Chrome with the network emulated offline and every DNS
  lookup refused, and asserts zero non-`file://` requests while the canvas changes.

## Capabilities

Version 1 grants no external effect, and the plan's rule is deny-by-default: network,
storage, multiplayer, audio and hosted mutations are refused unless a request asks for one,
and version 1 refuses it even then. `sdk/capability.mjs` is the one enforcement point and
`sdk/protocol.mjs` names the five.

| Capability | What asks for it |
|---|---|
| `network` | `join game "x" room "y"` - the relay socket |
| `storage` | `save ... as ...`, and `load` in an expression - the device store |
| `multiplayer` | `join game`, `broadcast` |
| `audio` | `play sound`, `play music`, `stop sound`, `stop music`, `define sound`, `song` |
| `hostedMutations` | a request or scenario declaration; version 1's language has no construct that would mutate hosted state |

A denial is a verdict, not a malformed request: the envelope is `ok: false` with one
`fc.capability.denied` error per refused capability - the name quoted in the message, and
the source line when the source is what asked - and the CLI exits 1. A refused envelope's
metrics are all zero and it carries no program state, so nothing ran and no effect can have
fallen through to a live host. Declaring `true` for any of the five is refused the same way
in every operation, so neither source text nor a declaration can enable one.

Every result carries `capabilities`: `requested` (declared `true`), `used` (a construct the
source contains), `denied` (refused for this request) and `granted` (always empty in
version 1). `validate`, `run`, `trace` and `test` refuse a source use, because their verdict
is the program's own behaviour. The artifact operations say so in the record instead:
`render` refuses `storage` - a program that writes the engine's process store would make two
identical requests return different pixels - and reports `audio`, `network` and
`multiplayer` as used, because it never performs them; `export-html` transpiles and writes a
document and executes nothing, so it reports `used` and refuses only declarations; `repair`
only suggests text. `sdk/capability.mjs`'s header records why that split is the one the
frozen C2.3 and C2.4 pins allow.

## Agent adapter (MCP)

`sdk/adapters/mcp.mjs` is the SDK as an agent sees it: a Model Context Protocol server
over stdio, one JSON-RPC 2.0 message per line.

```sh
node sdk/adapters/mcp.mjs
```

It exposes exactly the seven operations, one tool each:

| Tool | Operation | Returns |
|---|---|---|
| `fc_validate` | `validate` | `result.valid` plus lint and engine diagnostics |
| `fc_repair` | `repair` | the suggested source; nothing is applied |
| `fc_run` | `run` | exit reason, variables, say buffer, applied events |
| `fc_trace` | `trace` | the debugger's statement trace (explicit `traceLimit`) |
| `fc_render` | `render` | draw ops, draw hash, pixel hash and PNG identity |
| `fc_test` | `test` | assertion counts and per-assertion facts |
| `fc_export_html` | `export-html` | the standalone document in `result.html.text` |

There is no publish, deploy, delete, payment, credential or feature-flag tool; the names
are pinned by `spec/sdk/mcp-test.mjs`, not by convention.

- **One request in, the same envelope out.** A tool's arguments *are* one request
  document (`sdk/schemas/request.schema.json`). The adapter validates it with
  `sdk/schema-validate.mjs` - the same validator `spec/sdk/schema-check.mjs` uses - before
  dispatching, so an unknown field is `fc.request.invalid` naming the rule and the JSON
  pointer, even where the operation itself would have ignored it. A valid request is
  passed to the library function unchanged, so the text content is byte-identical to
  `JSON.stringify(<operation>(request))`; `ok: false` is a verdict in the envelope, not an
  MCP error.
- **No runtime logic.** The file dispatches and speaks the transport. It imports
  `sdk/index.mjs`, the envelope helper, `protocol.mjs` and the validator - no engine,
  parser, healer or rasterizer.
- **Read-only by construction.** No tool takes an `outputFile`, so `render` and
  `export-html` run exactly as the library runs them without one: artifacts stay empty and
  nothing is written. The child process needs no cwd of its own.
- **Request limit.** A line over 4 MiB (`MAX_REQUEST_BYTES`) is refused with a JSON-RPC
  error before it is buffered, and the rest of that line is discarded so the session
  survives. JSON-RPC batches are refused (`-32600`); malformed JSON is `-32700`; an
  unknown tool is `-32602`; an unknown method is `-32601`.
- **Identity, not a version.** `initialize` reports `serverInfo.version` as the runtime
  content id (`RUNTIME_VERSION`) and echoes a supported `protocolVersion`. The repository
  states no version number, and the adapter does not invent one.

The tool `inputSchema`s are `request.schema.json` with its cross-file `$ref`s inlined into
`$defs` and the operation pinned, because a client cannot resolve `scenario.schema.json`
over the wire. The guard validates every fixture against each tool's advertised schema
with an empty schema map, which is what makes "self-contained" a checked fact.

## CLI

```sh
node sdk/cli.mjs validate spec/sdk/valid/request.validate.json --json
node sdk/cli.mjs validate --json < spec/sdk/valid/request.validate.json
node sdk/cli.mjs run - --json < spec/sdk/valid/request.run.json
node sdk/cli.mjs trace spec/sdk/valid/request.trace.json --json
node sdk/cli.mjs render spec/sdk/valid/request.render.json --json
node sdk/cli.mjs render spec/sdk/valid/request.render.json --json --out frame.png
node sdk/cli.mjs export-html spec/sdk/valid/request.export-html.json --json --out game.html
node sdk/cli.mjs test spec/sdk/scenarios/request.test.pass.json --json
```

```text
usage: node sdk/cli.mjs <validate|repair|run|trace|render|test|export-html> [file|-] [--json] [--out FILE]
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
- **`--out FILE`** names `render`'s PNG or `export-html`'s document and applies to no
  other command. A missing value is a usage refusal; the file is written only on this
  flag.
- **Default (no flag)**: a concise human view - the verdict, the frames (for `render` the
  target frame, op count and written path; for `export-html` the document's byte count,
  the source id and any written path; for `trace` the recorded event count and whether it
  was truncated; the assertion counts for `test`), one line per diagnostic, and for
  `repair` the suggested source. Exit codes are the same.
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
node spec/sdk/trace-test.mjs   # the trace operation: debugger parity, the limit, determinism
node spec/sdk/render-test.mjs  # the render operation: engine goldens, frame choice, PNG bytes
node spec/sdk/export-test.mjs  # the export operation: the page's exporter, pins, headless open, no network
node spec/sdk/capability-test.mjs  # capabilities: the five names, source uses, declarations, exit codes
node spec/sdk/mcp-test.mjs     # the agent adapter: seven tools, schema refusals, byte parity, limits
```

`cli-test.mjs` spawns the CLI as a process for stdin and file input, the one-document
stdout rule, the human view, and every exit-code path; the exit-3 path drives the exported
`runCli` with a throwing operation, since a spawn cannot make the real adapter throw on
demand. `scenario-test.mjs` proves the scenario acceptance - three runs byte-identical in
one process and in three processes, a wrong assertion naming its position and both values,
same-frame event order, every assertion kind (including `pixelHash` against render's own
hash), and the closed-field refusals - and that `test` performs no writes and no network.

`render-test.mjs` proves the render acceptance. Its oracle is the repository's engine
stepped directly (`spec/port/spike/fc-core-record.mjs`), never the SDK: on the pinned cases
in `spec/sdk/render-goldens.json` (two fixtures and four examples) the engine's ops, the
pinned `drawHash`, and render's `drawOps`/`drawHash` must all agree. It also pins frame
selection and reachability, the PNG's signature and 128x128 RGBA header, byte-identical
PNGs across repeated library calls and across separate CLI processes, the 3x5 text raster,
and the write boundary (`--out` writes exactly one named file; without it nothing is
written and no network is touched).

`trace-test.mjs` proves the trace acceptance: on `spec/sdk/traces/*.fc`, the SDK's lines
and variable snapshots equal the page debugger's `runDebugTrace`, entry for entry, and the
pinned `*.trace.json` files are that debugger's output (the guard carries the debugger's
code as its oracle and compares all three). It also pins frame stamping, the required
limit, truncation at the limit and at the 6000 ceiling, the shared verdict, three-process
determinism, both CLI channels, and read-only operation.

`export-test.mjs` proves the export acceptance. Its oracle is the page, not the SDK: the
exported document must carry the page shim byte for byte, and the embedded program must be
`spec/port/spike/transpile.mjs`'s output for the same source (which must in turn be
byte-identical to the page's inline copy - `transpile-embed-check.mjs` owns that rule). It
pins two examples (`examples/pong.fc` and `spec/sdk/exports/unsupported.fc`) in
`spec/sdk/export-goldens.json` - source hash, document hash and byte count, shim and
transpiler ids - and opens both in headless Chrome from `file://` with the network
emulated offline and DNS dead, asserting no exception, no `console.error`, a canvas whose
signature changes while the game loop advances, and zero non-`file://` requests. It needs
Chrome and exits 2 without it, the way `tools/visual-golden.cjs` does, because the browser
half of the acceptance cannot be reasoned about.

`refused` is exported from `sdk/runtime-adapter.mjs` because the CLI needs the same
envelope for input it rejects before an operation runs; `response`, `diagnostic`,
`canonical`, `checkEvents`, `runProgram` and `outcome` are exported as the internal seam
`sdk/scenario.mjs` builds on, so the operations share one event checker and one run
verdict. The public library surface remains the seven functions above.
