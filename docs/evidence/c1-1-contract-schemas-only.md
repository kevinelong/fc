# Evidence — C1.1 contract schemas only

Task: `c1-1-contract-schemas-only` · 2026-12-03 · branch `plan/c1-1-contract-schemas-only`
· worktree `C:\Users\kevin\fc-work\c1-1-contract-schemas-only`.

The row's acceptance, verbatim: *valid fixtures pass, one invalid fixture per rule fails,
schema errors name the rule and the path. Schemas and goldens only - `sdk/` and `spec/sdk/` -
with no runtime or browser change.* The plan's own unit adds: schema version is exactly `1`,
and the focused test prints an exact nonzero case count.

## What landed

| File | Lines | What it is |
|---|---|---|
| `sdk/protocol.mjs` | 69 | `schemaVersion`, operations, exit codes, severities, event types/keys, screen size, seed range, trace limit, capabilities, assertion kinds - named once, as literals |
| `sdk/schemas/capabilities.schema.json` | 16 | deny-by-default declarations; 7 rules |
| `sdk/schemas/request.schema.json` | 157 | the request document and the one `event` definition; 28 rules |
| `sdk/schemas/scenario.schema.json` | 119 | scenario + the eight assertion kinds; 22 rules |
| `sdk/schemas/response.schema.json` | 76 | the envelope, diagnostics, fixes, artifacts, metrics; 32 rules |
| `spec/sdk/schema-check.mjs` | 434 | the validator, the schema linter, the rule coverage check, the contract checks |
| `spec/sdk/valid/*.json` | 10 files | one golden per operation (7 requests), the envelope, a scenario, a capability set |
| `spec/sdk/invalid-cases.json` | 119 cases | one case per rule (more where one rule governs several fields), each pinning rule + path |

Draft 2020-12 JSON Schema documents, and a dependency-free checker: this repository has no
`package.json` and every existing guard (`tools/core-copy-check.mjs` onward) runs on Node
built-ins alone. An SDK gate that SKIPs when npm is absent would be no gate, so the checker
implements exactly the keywords the schemas use - and **fails on any keyword it does not
implement**, so a constraint can never be silent decoration.

## How an error names its rule and its path

Each constraint node in a schema carries `x-rule`: a rule id, or a map from keyword to rule
id where one node carries several (`type`, `required`, `additionalProperties`,
`propertyNames`). The validator reports `{ code, path, keyword, detail }`, where `code` is the
nearest `x-rule` and `path` is an RFC 6901 pointer into the instance. Example, measured:

```
case capabilities.storage (capabilities.json /storage) -> code "capabilities.storage", path "/storage"
```

Missing properties report the missing property's pointer (`/metrics/operations`, not the
enclosing object), because that is the path a person edits.

## Acceptance, measured

`node spec/sdk/schema-check.mjs` (from the worktree root, or anywhere - paths are resolved
from the script):

```
schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
```

- **Valid fixtures pass**: all 10 validate with zero errors. They cover every operation
  (`validate`, `repair`, `run`, `trace`, `render`, `test`, `export-html`), a full envelope
  with diagnostics/positions/fixes/artifacts/metrics, a scenario carrying all eight assertion
  kinds and all four event types, and a capability set.
- **One invalid fixture per rule fails**: the checker collects every `x-rule` id from the
  four schemas (89 rules: 7 + 28 + 22 + 32) and fails if a rule has no case
  (`rule X has no invalid case - a declared rule nothing proves is a comment`), and fails if
  a case names a rule no schema declares. Each case must produce **exactly one** error, and
  that error's code and path must equal the case's `rule` and `at`.
- **Schema errors name the rule and the path**: that equality is the assertion above, case by
  case, not a spot check.
- **Schema version is exactly `1`**: the checker asserts `protocol.SCHEMA_VERSION === '1'`
  and that the three versioned documents (`request`, `scenario`, `response`) pin
  `schemaVersion` `const "1"`, plus every enum the schemas share with `protocol.mjs`
  (operations, event types/keys, severities, capabilities, assertion kinds, seed maximum,
  trace maximum, coordinate maximum, frames minimum, the four exit codes).
- **Exact nonzero case count**: `129/129`, printed from computed counts.

## Independent cross-check

The hand-written validator agreeing with itself proves little; the same 129 documents were
replayed through an independent implementation, `jsonschema` 4.26.0 on Python 3 (throwaway
script, deleted after the run):

```
independent jsonschema cross-check: 10 valid docs accepted, 119 patched cases rejected; disagreements=0
```

Every valid document is accepted and every invalid case is rejected by draft-2020-12
`jsonschema` too, so the schemas are not overfitted to the checker. (The reverse is not
identical by design: `jsonschema` reports `additionalProperties` and `propertyNames` as two
errors for one unknown name; the checker suppresses the second for a name no object schema
declares - one defect, one diagnostic - and states so in the code.)

## Probes: the check bites

Each probe was applied to a copy, run, and reverted; the final tree is the one measured above.

1. `additionalProperties: true` in `capabilities.schema.json` →
   `FAIL case capabilities.unknownField (capabilities.json /teleport): expected exactly 1 error, got 0`
   plus `rule capabilities.unknownField has no invalid case`.
2. One case line deleted from `invalid-cases.json` →
   `FAIL rule capabilities.network has no invalid case - a declared rule nothing proves is a comment`.
3. A case's expected rule changed to another rule id →
   `FAIL case capabilities.storage (capabilities.json /network): rule reported capabilities.network`.

## Replayed on this branch (2026-12-03, base `5994c24`)

The work first landed on an earlier branch of this same worktree; the driver set that
branch aside and this branch was claimed the same day. The files were taken across
unchanged and every claim above was re-measured here, not quoted:

```
node spec/sdk/schema-check.mjs
schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
# exit 0

python (throwaway script; jsonschema 4.26.0, the four schema documents re-based onto
       https://fc.local/schemas/ so the cross-file $refs resolve)
independent jsonschema cross-check: 10/10 valid accepted, 119/119 cases rejected; disagreements=0
```

Five probes, each on a copy of `sdk/` + `spec/sdk/`, each exiting 1:

| Probe | What it edits | First line reported |
|---|---|---|
| A | adds `maxItems` to `capabilities.schema.json` | `FAIL capabilities.schema.json: keyword "maxItems" is not enforced by this checker` |
| B | deletes the `artifact.sha256` case | `FAIL rule artifact.sha256 has no invalid case - a declared rule nothing proves is a comment` |
| C | renames one case's expected rule | `FAIL case metrics.counts (response.run.json /metrics/operations): rule reported metrics.count` |
| D | drops `minLength` from `artifact.path` | `FAIL case artifact.path (response.run.json /artifacts/0/path): expected exactly 1 error, got 0` |
| E | sets `network: "yes"` in a valid fixture | `FAIL valid/capabilities.json: expected 0 errors, got 1: capabilities.network at "/network"` |

`git status --short --branch` before the commit: only `sdk/`, `spec/sdk/`, this file and the turn note.

## Closeout gate (measured on this branch, same turn)

The aggregate gate needed the gitignored prerequisites a worktree does not carry; they were
supplied the documented way (docs/evidence/the-checks-gate-is-green-on-this-machine.md):
`cargo build --release --target wasm32-unknown-unknown` in `spec/port/spike` (10.2 s) and
`node_modules/` copied for `apid/` and `huntd/` from the main tree. Nothing tracked changed.

```
node tools/checks.mjs --strict
31 passed · 0 failed · 0 skipped of 31       (exit 0)
```

The first attempt in this worktree, before those prerequisites, reported
`12 passed · 0 failed · 19 skipped` - the skip, not the sdk change, is what a bare tree shows.

## Decisions the owner reads at Gate 1

The plan freezes shapes, not values; where it named a concept without a shape, this is the
shape chosen and why. Each is a schema edit + work-log entry if changed.

1. **`mouseMove` stays in the event set**, as the plan's contract states it. The review
   (`docs/evidence/plan-review.md`, finding 3) records that the JS oracle cannot express a
   move without a press; the schema `$comment` says so and says what dropping it means (two
   edits). It is the one open question in the shapes.
2. **Events are defined once**, in `request.schema.json#/$defs/event`; `scenario.schema.json`
   references it (`request.schema.json#/$defs/event`). Cross-file `$ref`s are plain relative
   filenames - no invented `$id` URI - and the checker resolves them by filename; an
   `ajv`-based consumer can register the four documents under their filenames.
3. **Coordinates are integers `0..127`**, from the 128×128 screen both engines draw
   (`index.html:424`, `fc-core-record.mjs` canvas). One past the edge is out of range.
4. **`seed` is an unsigned 32-bit integer** (`0..4294967295`): the range mulberry32 and the
   wasm `parse_*(len, seed)` take. One generator, one range.
5. **`traceLimit` is required for `trace` and capped at `6000`**: the existing engines cap a
   trace there (`index.html:4586`, `spec/lang/fc-core.mjs:3580`), and the plan says the limit
   must be explicit.
6. **Each operation has a closed field set.** An inapplicable field (`traceLimit` on `run`)
   is an error, not an ignored key; `capabilities` is accepted everywhere. `propertyNames`
   expresses the allow-list; a name no object schema declares is reported once, by
   `additionalProperties`.
7. **`fixes` are `{ title, replacement }`** (both required). The plan names "fixes" without a
   shape; `title` is the label the existing repair reporting uses, `replacement` is the text
   for the diagnosed span. Nothing auto-applies.
8. **`artifacts` are `{ path, sha256? }`**, `path` required - "writes only an explicitly named
   output file" is the boundary the plan draws.
9. **`metrics`** is exactly the plan's three counters, integers ≥ 0.
10. **`assertion.reason` is a free non-empty string**: the exit-reason vocabulary belongs to
    the runtime and is not frozen here, and inventing one would be a language decision no
    source supports. `sha256` pins are lowercase hex, 64 characters.
11. **`capabilities.schema.json` carries no `schemaVersion`**: it is an embedded document; the
    version belongs to the request/scenario/response that carry it. The version contract
    check covers those three.

## What this does not do

- No runtime, adapter, CLI, or browser change; `index.html`, `spec/lang/`, `spec/port/`,
  `apid/`, `huntd/`, and `tools/` are untouched.
- No registration in `tools/checks.mjs` and no `tools/sdk-e2e.mjs`: that is C1.4/C1.3, and
  the summary line above is the one it will match.
- No commits merged, pushed, or rebased; the driver owns merging.

## Reproduce

```sh
cd C:/Users/kevin/fc-work/c1-1-contract-schemas-only
node spec/sdk/schema-check.mjs
# schema-check: 129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK

# a rule with no case, or a case that names the wrong rule, exits 1 (probes above)
```
