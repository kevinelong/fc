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

`sdk/index.mjs` exports exactly three functions:

| Export | Request needs | Result |
|---|---|---|
| `validate(request)` | `source` | `{ valid }` plus lint and engine diagnostics |
| `repair(request)` | `source` | `{ source, unchanged, changes }` - a suggestion, never applied |
| `run(request)` | `source`, `seed`, `frames`, `events` | `{ exitReason, vars, say, eventsApplied }` |

Each returns the envelope with every object's keys sorted recursively (arrays keep their
order), so `JSON.stringify(response)` is the canonical JSON and two equal runs are equal
byte strings. They import the repository's existing cores - `spec/port/spike/fc-core-record.mjs`
for frame stepping, `spec/heal/healer.mjs` for the lint and repair tiers - and parse and
execute only through them.

## CLI

```sh
node sdk/cli.mjs validate spec/sdk/valid/request.validate.json --json
node sdk/cli.mjs validate --json < spec/sdk/valid/request.validate.json
node sdk/cli.mjs run - --json < spec/sdk/valid/request.run.json
```

```text
usage: node sdk/cli.mjs <validate|repair|run> [file|-] [--json]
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
- **Default (no flag)**: a concise human view - the verdict, the frames, one line per
  diagnostic, and for `repair` the suggested source. Exit codes are the same.
- **An unknown or missing command** names no operation, and the envelope's `operation` is
  a closed enum with no "none", so that refusal goes to stderr with the usage and stdout
  stays empty. Every other refusal is an envelope.

### Exit codes

| Code | Name | When |
|---|---|---|
| 0 | `ok` | the verdict passed (`ok: true`) |
| 1 | `assertionFailed` | the program fails its verdict - lint or engine errors, a failed run |
| 2 | `invalidRequest` | the request could not be judged: not JSON, empty, `schemaVersion` mismatch, an operation that does not match the command, unknown option, unreadable file, usage |
| 3 | `internal` | the adapter itself threw; the envelope carries `fc.internal` |

0 and 1 are verdicts (the program was judged); 2 and 3 mean the judge never ran, which is
why they are distinct.

### Guard

```sh
node spec/sdk/cli-test.mjs
```

Spawns the CLI as a process for stdin and file input, the one-document stdout rule, the
human view, and every exit-code path; the exit-3 path drives the exported `runCli` with a
throwing operation, since a spawn cannot make the real adapter throw on demand.

`refused` is exported from `sdk/runtime-adapter.mjs` because the CLI needs the same
envelope for input it rejects before an operation runs; the public library surface
remains the three functions above.
