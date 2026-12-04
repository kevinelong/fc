# Evidence - C3.2 Agent adapter

Task: `c3-2-agent-adapter` · 2026-12-04 · branch `plan/c3-2-agent-adapter` · worktree
`C:\Users\kevin\fc-work\c3-2-agent-adapter` · based on `797edf9` (the claim).

The row takes its acceptance from the plan at review time. The plan's unit
(`docs/PLAN-agent-worker-platform.md`, C3.2 Agent adapter) says, verbatim:

> **Create:** `sdk/adapters/mcp.mjs` only after Gate 3 approves the underlying SDK.
>
> Expose `fc_validate`, `fc_repair`, `fc_run`, `fc_trace`, `fc_render`, `fc_test`, and
> `fc_export_html`. The adapter validates every request against the same schemas and
> returns the same response envelope. It contains no runtime logic.
>
> There is no publish, deploy, delete, payment, credential, or feature-flag tool.

Five claims: the file exists in the named place; the seven tools with those names; every
request validated against the same schemas; the same envelope; no runtime logic; and no
dangerous tool. Each is a measured check below.

## Gate 3, and what this tree records about it

Gate 3 is the Phase-2 review gate (`docs/PLAN-agent-worker-platform.md:358`): "review
deterministic replay, trace limits, renderer isolation, and all output-file boundaries."
Those are exactly the C2.2/C2.3/C2.4 guards, and all of them are green on this branch
(`trace-test` 36/36, `render-test` 34/34, `export-test` 26/26 with the fixture at its
stored bytes - see the CRLF note below). No separate signed Gate-3 record exists in this
tree: `docs/AGENT-WORKER-WORKLOG.md` still says "No implementation entries yet", and the
plan-state ledger has no gate row. The basis for proceeding is therefore the guards the
gate names plus the fact that C3.1 - the row after Gate 3 in the plan's order - was
completed and merged. This is stated rather than dressed up: if the driver's process
expects a recorded Gate-3 decision, that record is not in the repository, and this row did
not create it.

## What landed

| File | What it is |
|---|---|
| `sdk/adapters/mcp.mjs` | the adapter: seven tools, one dispatch table, the MCP stdio transport |
| `sdk/schema-validate.mjs` | the JSON-Schema validator, extracted from `spec/sdk/schema-check.mjs` so the guard and the adapter run one implementation |
| `spec/sdk/schema-check.mjs` | now imports that validator; its linter and its 129 cases are unchanged |
| `spec/sdk/mcp-test.mjs` | the guard: 52 checks over a real MCP child process |
| `sdk/README.md` | an "Agent adapter (MCP)" section, the guard in the command list, and a stale "six functions" corrected to seven |

No schema changed, no operation changed, no version was written or bumped.
`serverInfo.version` and every envelope's `runtimeVersion` are the existing content id
`sha256:bb954ce4ef91` (measured from `initialize`), not a semantic version.

## The adapter, as implemented

- **One tool per operation**, in `protocol.OPERATIONS` order: `fc_validate`, `fc_repair`,
  `fc_run`, `fc_trace`, `fc_render`, `fc_test`, `fc_export_html`. The table holds the
  exact library export; the tool receives the request and nothing else, so no tool can be
  handed an `outputFile`.
- **Schema first.** Tool arguments *are* one request document. `runTool` validates it with
  `validateSchema(schemas, 'request.schema.json', args)` and returns the SDK's `refused`
  envelope naming the first error's rule id and JSON pointer on failure. This is stricter
  than the operations alone, which ignore unknown top-level fields: `{...run, teleport:
  true}` used to run and now is `fc.request.invalid ... request.unknownField at /teleport`.
- **Same envelope.** After validation the library function is called untouched and its
  value is JSON-stringified into one MCP text content item. `ok: false` is a verdict, so
  it is a normal tool result, not an MCP error.
- **Advertised schemas are self-contained.** `request.schema.json` references
  `scenario.schema.json` and `capabilities.schema.json`, which a client cannot resolve
  over the wire. `bundleRequestSchema` hoists each external file once under `$defs`,
  rewrites every `$ref` to a local pointer, and pins `operation` per tool. Measured:
  `tools/list` is 81,492 bytes; one tool's `inputSchema` is 11,364 bytes (`render`).
- **No runtime logic.** The adapter imports `../index.mjs`, `../runtime-adapter.mjs`
  (`refused`, `RUNTIME_VERSION`), `../protocol.mjs`, `../schema-validate.mjs` and
  `node:path`/`node:url`; a check reads the file and refuses any other specifier. It
  contains no `fs.`, `fetch(`, `spawn(` or `writeFile`.
- **Read-only by construction.** With no `outputFile` option, `render` and `export-html`
  return empty `artifacts`; a request carrying `outputFile` is refused by the closed
  schema. The guard runs the child with its cwd set to a fresh temp directory and asserts
  the directory is still empty afterwards.
- **Transport limits.** One JSON-RPC message per line; a line over
  `MAX_REQUEST_BYTES = 4 MiB` gets `-32600` before it is buffered and the remainder of the
  line is discarded; batches are `-32600`; malformed JSON is `-32700` with a null id;
  unknown tool `-32602`; unknown method `-32601`; notifications get no reply.
  `serverInfo.version` is `RUNTIME_VERSION`; `protocolVersion` echoes `2025-06-18` or
  `2024-11-05` and answers `2025-06-18` otherwise.

## Acceptance: each claim, and the check that proves it

Measured by `node spec/sdk/mcp-test.mjs` (52/52, exit 0). Grouped as the guard prints:

| Claim | Check(s) |
|---|---|
| the file exists and runs | 5 handshake checks (initialize result, `fc-sdk`, content id, tools capability, `initialized` unanswered) |
| the seven names, no others | exact ordered name list, no forbidden name, title+description, read-only annotations |
| every request validated against the same schema | unknown field, missing required field, `outputFile`, and a refusal-before-execution check (`save` source + bad field yields `fc.request.invalid` and zero metrics, never `fc.capability.denied`) |
| the same response envelope | seven byte-for-byte comparisons with the library function on the schema's valid fixtures; envelope key/shape check; two identical runs byte-identical |
| self-contained tool schemas | each tool's `inputSchema` validates its valid fixture with an **empty** schema map (a missing inline `$ref` would throw) |
| no runtime logic | import allowlist; no filesystem/network/child-process call in the source |
| no dangerous tool | forbidden-name scan over `tools/list` |
| no write path | `outputFile` refused; a successful render (5 draw ops) has empty artifacts; temp cwd stays empty after every call |
| limits | cap = documented 4 MiB; 5 MiB line refused then ping answered; batch, parse error, unknown tool, unknown method |

The parity check is the strong one: for each of the seven operations the adapter's text
equals `JSON.stringify(<library export>(fixture))`, so a difference in ordering, a dropped
key, or an added wrapper fails.

## Probes: the guard fails when a guarantee is removed

Each probe applied to `sdk/adapters/mcp.mjs`, run, reverted; final state re-run at 52/52.

| Probe | Edit | Measured |
|---|---|---|
| A | drop the schema-refusal line in `runTool` | `mcp: 48/52` (4 failures); first `FAIL an unknown request field is a schema refusal naming the rule and the path` - and `save` then produces `fc.capability.denied`, proving the ordering test bites |
| B | add an `fc_publish` tool to `TOOLS` | `mcp: 48/52` (4 failures); first `FAIL tools/list is exactly the plan's seven, in plan order`; the forbidden-name and one-tool-per-operation checks also fail |
| C | pass `{ outputFile: <cwd>/probe.png }` to `sdk.render` | `mcp: 49/52` (3 failures); the parity check shows `"artifacts":[{"path":"...probe.png"...}]`, the artifacts check fails, and `FAIL the adapter process wrote nothing to its working directory: probe.png` |
| D | raise `MAX_REQUEST_BYTES` to 64 MiB | `mcp: 50/52` (2 failures); first `FAIL the adapter's request cap is the documented 4 MiB: 67108864` |

## Cost

| Fact | Measured |
|---|---|
| schema validation of `spec/sdk/valid/request.run.json` | 0.0229 ms per call (1000 calls) |
| one tool's advertised `inputSchema` | 11,364 bytes |
| `tools/list` payload | 81,492 bytes |

The 81 KB is each tool carrying the inlined request schema; a client pays it once per
list and a pinned operation means one of the seven `allOf` branches can match.

## What did not change, measured on this branch

| Guard | Result |
|---|---|
| `node spec/sdk/schema-check.mjs` | `129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK` |
| `node spec/sdk/cli-test.mjs` | `21/21` |
| `node spec/sdk/scenario-test.mjs` | `59/59` |
| `node spec/sdk/trace-test.mjs` | `36/36` |
| `node spec/sdk/render-test.mjs` | `34/34` |
| `node spec/sdk/capability-test.mjs` | `50/50` |
| `node spec/sdk/export-test.mjs` | `25/26` here; `26/26` with the fixture at its stored bytes |
| `node spec/sdk/mcp-test.mjs` | `52/52` |

**The one red is pre-existing and is not this row.** `export-test` pins the sha256 of
`spec/sdk/exports/unsupported.fc`; `core.autocrlf=true` writes CRLF into the working file
while the pin hashes the LF blob git stores:

```
git show HEAD:spec/sdk/exports/unsupported.fc | sha256sum
  1ba22391609ccd12735a4e638a0c5d497518236284b01521670eb1f7e54ecf65   (the pin)
sha256 of the working file
  bc30abe07e223b4bce6f81d5ce6a742443e8bb78f415209cf38f683ceea789f5   (CRLF)
```

C3.1's evidence recorded the same red and the same cause; `c2-4-register-the-export-guard`
already carries the fix and was blocked for writing outside its declaration. Untouched here.

## Limits a reviewer should know

- **The adapter has no concurrency model.** All SDK operations are synchronous and the
  transport processes lines in order, so one long `fc_run` blocks the next request. That
  is deliberate (the SDK is CPU-bound and single-threaded) and is the place Gate 4's
  "adapter request limits" would put a wall-clock budget if it wants one; the 4 MiB line
  cap bounds input, not compute.
- **`tools/list` is 81 KB** because every tool advertises the full request schema. A
  shared, unreferenced schema is not possible in MCP's `inputSchema`; a client that cares
  can cache it.
- **The pinned `operation` in each tool's `inputSchema` is advertisement, not enforcement.**
  The adapter validates against the canonical `request.schema.json` and the library refuses
  a mismatched `operation` ("operation must be \"run\"", measured). The two agree; the
  check that would catch them drifting is the wrong-operation test.
- **`fc_test` takes a scenario in the request**, not a scenario path; there is no project
  or file input in version 1, so the adapter has no filesystem surface to confine.
- **Startup loads and validates nothing beyond the schemas**; `initialize` does not gate
  later calls on a completed handshake (the spec's SHOULD, not MUST). A stricter state
  machine would be a separate change.

## Reproduce

```
node spec/sdk/mcp-test.mjs
node spec/sdk/schema-check.mjs
node spec/sdk/cli-test.mjs
node spec/sdk/scenario-test.mjs
node spec/sdk/trace-test.mjs
node spec/sdk/render-test.mjs
node spec/sdk/capability-test.mjs
node spec/sdk/export-test.mjs
```
