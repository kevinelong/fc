# Plan — agent and worker platform

**Status:** proposed implementation plan; ready for owner review, not authorization to
publish, deploy, enable hosted features, or make external-account changes.

**Planning baseline:** `origin/main` at `cdf11fc` on 2026-11-12. The local `main`
checkout was 47 commits behind that baseline when this plan was written. An
implementation agent must work from a clean checkout or worktree at the reviewed
baseline (or a later owner-approved commit); it must not merge, rebase, reset, or
discard work merely to reach it.

**Progress record:** `docs/AGENT-WORKER-WORKLOG.md`. Do not use `docs/STATUS.md` for
this plan's progress; that file is agent-owned by the existing project workflow.

## Outcome

Keep fc's beginner experience and plain-English language intact while adding two
professional surfaces around the same deterministic runtime:

1. **Automate** — a versioned, headless SDK and JSON CLI that agents can validate,
   run, replay, inspect, render, test, and export without operating the browser UI.
2. **Studio** — an optional worker workspace with durable projects, revisions,
   scenarios, review, batch actions, and auditability.

The browser's current beginner experience remains the default. The new layers must
reuse the existing engines and guards rather than creating another interpreter.

The narrow product claim is: fc is an auditable runtime for agent-generated
microgames, simulations, quizzes, interactive explanations, and playable
specifications. This plan does not turn fc into a general business-automation
language.

## Where the plan and code live

| Purpose | Path | Rule |
|---|---|---|
| This plan | `docs/PLAN-agent-worker-platform.md` | Product and implementation contract |
| Progress and decision record | `docs/AGENT-WORKER-WORKLOG.md` | Append one entry per work unit |
| New programmatic surface | `sdk/` | All new public SDK, CLI, schemas, and adapters |
| SDK contract tests | `spec/sdk/` | Golden requests, responses, scenarios, and focused checks |
| SDK end-to-end guard | `tools/sdk-e2e.mjs` | CLI and package behavior; later registered in `tools/checks.mjs` |
| Existing JavaScript core | `spec/lang/fc-core.mjs` | Import it; do not copy it into `sdk/` |
| Existing recordable JS oracle | `spec/port/spike/fc-core-record.mjs` | Use only through a narrow adapter; do not fork it |
| Existing Rust/WASM core | `spec/port/spike/src/lib.rs` | No ABI change without a separate reviewed work unit |
| Existing validation and repair | `spec/heal/validate.mjs`, `spec/heal/healer.mjs` | Wrap current behavior before extending it |
| Shipped browser and worker UI | `index.html` | Studio changes wait until the headless contract is accepted |
| Hosted API | `apid/server.js` | No mutation work before the hosted-mutation review gate |

Planned `sdk/` layout:

```text
sdk/
  README.md
  index.mjs                 public library exports
  cli.mjs                   JSON CLI entry point
  protocol.mjs              response envelope, versions, error mapping
  runtime-adapter.mjs       narrow adapter over existing runtime seams
  scenario.mjs              scripted-input and assertion runner
  project.mjs               local project/revision format, added later
  schemas/
    request.schema.json
    response.schema.json
    scenario.schema.json
    capabilities.schema.json
    project.schema.json      added with the worker-project phase
  adapters/
    mcp.mjs                  added only after the read-only contract is approved
```

Do not create alternate locations. If a listed path is no longer suitable, stop
and record the conflict in the work log instead of inventing a replacement.

## Existing sources of truth

Read these before implementing any work unit:

- `README.md`, `PHILOSOPHY.md`, and `LANGUAGE.md` — user promise and language design.
- `spec/SEMANTICS.md`, `spec/CONFORMANCE.md`, and `spec/WASM.md` — runtime contract.
- `docs/HANDOFF.md` and `docs/OPEN-QUESTIONS.md` — current guards and owner gates.
- `REMOTE-AGENT-GUIDANCE.md` — historical coordination context; current handoff and
  open questions win when they disagree with it.
- `tools/checks.mjs` — authoritative aggregate verification.
- `tools/core-copy-check.mjs` — the existing copied-core invariant.
- `tools/app-api-e2e.mjs`, `tools/api-e2e.mjs`, and `tools/ui-check.mjs` — app,
  server, and browser contracts.

The implementing agent must inspect the real exports and current tests instead of
trusting line numbers or old counts in prose.

## Hard constraints

1. Do not change fc grammar or semantics as part of the SDK work.
2. Do not copy interpreter logic into `sdk/`; adapters import existing sources.
3. Do not make the SDK depend on the browser DOM for validation or ordinary runs.
4. `validate`, `run`, `trace`, and scenario execution are read-only: no network,
   account, persistent storage, publishing, or deployment effects.
5. The same source, runtime version, seed, frame count, capabilities, and input
   events must produce byte-identical canonical JSON on repeated runs.
6. Machine-readable diagnostics supplement the existing human messages; they do
   not replace or weaken them.
7. Capabilities are deny-by-default. Network, storage, multiplayer, audio, and
   hosted mutations must be requested explicitly and may still be refused.
8. The beginner UI remains unchanged until the read-only SDK, CLI, and scenario
   runner have passed their review gates.
9. No secrets, credential changes, external-account actions, payments, moderation
   changes, privacy decisions, deployment, or real-hardware claims.
10. Preserve unrelated work. Never force-push, reset, discard, or overwrite it.

## Explicit non-goals

- No general-purpose office or business workflow language.
- No modules, imports, types, or new syntax for the sake of agents.
- No mandatory project format for a novice opening `index.html`.
- No agent tool that publishes, deploys, deletes, purchases, or changes accounts.
- No server telemetry. Existing local-only telemetry remains local.
- No full modularization of `index.html` in this plan.
- No LLM key or hosted generation enablement. Deterministic repair may be exposed;
  the dark LLM endpoint stays dark unless the owner separately authorizes it.

## Public contract version 1

Freeze this contract in schemas before writing runtime code. A schema change after
Gate 1 requires a new work-log decision and owner review.

### Operations

| Operation | Required input | Result | Side effects |
|---|---|---|---|
| `validate` | source | diagnostics and validity | none |
| `repair` | source | deterministic suggested source, diff summary, diagnostics | none; never auto-apply |
| `run` | source, seed, frames, input events | final state, say buffer, diagnostics, exit reason | none |
| `trace` | same as `run` plus trace limit | statement events and state snapshots | none |
| `render` | same as `run` plus target frame | draw operations and optional PNG artifact | writes only an explicitly named output file |
| `test` | scenario document | assertion results and referenced artifacts | writes only explicit artifacts |
| `export-html` | source | standalone HTML artifact | writes only an explicitly named output file |

There is intentionally no `publish`, `deploy`, `save-cloud`, `delete`, or
`enable-feature` operation in version 1.

### Canonical response envelope

Every command writes one JSON object to stdout in `--json` mode:

```json
{
  "schemaVersion": "1",
  "runtimeVersion": "repository commit or released runtime id",
  "operation": "run",
  "ok": true,
  "diagnostics": [],
  "result": {},
  "artifacts": [],
  "metrics": {
    "framesRequested": 60,
    "framesCompleted": 60,
    "operations": 0
  }
}
```

Rules:

- JSON keys are emitted in one canonical order; nested state objects are sorted
  recursively for comparison.
- Expected program or assertion failures still produce a valid envelope.
- Infrastructure or protocol failures also produce an envelope when possible and
  write concise human context to stderr.
- A budget or trace limit produces a stable diagnostic and explicit exit reason,
  never silent partial success.
- Diagnostics contain `code`, `severity`, `message`, and, when known, `line`,
  `column`, `endLine`, `endColumn`, and `fixes`.
- Stable codes are machine contracts. Existing friendly messages remain the human
  display strings and may be mapped behind those codes.

### CLI exit codes

- `0` — operation completed and its requested assertions passed.
- `1` — fc validation failed or a scenario assertion failed.
- `2` — invalid CLI usage or request/schema input.
- `3` — internal adapter, runtime, or infrastructure failure.

### Scripted input

Version 1 supports deterministic frame-addressed events only:

```json
[
  {"frame": 0, "type": "keyDown", "key": "right"},
  {"frame": 30, "type": "keyUp", "key": "right"},
  {"frame": 31, "type": "mouseMove", "x": 64, "y": 64},
  {"frame": 32, "type": "mouseClick", "x": 64, "y": 64}
]
```

Unknown event types, non-integer frames, out-of-range coordinates, or ambiguous
keys are schema errors. Multiplayer input is not part of version 1.

### Scenarios

A scenario names source, seed, frame count, events, capabilities, and assertions.
Version 1 assertions are deliberately small:

- a variable path equals a JSON value;
- a variable path exists or does not exist;
- diagnostics include or exclude a stable code;
- the exit reason equals an expected value;
- a draw-operation hash or rendered-pixel hash equals a pinned value.

Do not add a general expression language for assertions in version 1.

## Work-unit rules

Each unit must:

- implement one public behavior or one internal seam;
- preferably touch 1–3 files and never more than 5 without review;
- stay near 50–200 changed lines, excluding generated fixtures;
- add or update its own focused test and documentation;
- avoid mixing core behavior, server mutations, UI, and broad documentation;
- end in one reviewable local commit when commits are authorized;
- never push unless the current task explicitly authorizes a push;
- append one work-log entry in the same change.

Before editing, record the current commit, `git status --short --branch`, target
file hashes, and baseline test result. Recheck the target files immediately before
applying the patch. If they changed, stop.

## Phase 0 — reliability prerequisites

These defects were found in review of the current remote body of work. Handle each
as a separate, test-first work unit before treating the platform as safe for agent
retries or automation.

### R0.1 Multiplayer refusal accounting

**Goal:** a room-cap refusal must not consume a per-address connection slot.

**Likely files:** `huntd/server.js`, `tools/huntd-limits.mjs`.

**Acceptance:** a focused test repeatedly attempts refused room joins and proves a
later permitted join is not rejected because of leaked accounting; all disconnect
paths leave counters unchanged or correctly decremented.

### R0.2 Cloud-state initialization ordering

**Goal:** local/default initialization must not overwrite or race ahead of a cloud
state pull.

**Likely files:** `index.html`, `tools/app-api-e2e.mjs` or a new focused case in an
existing app/server guard.

**Acceptance:** a delayed cloud response deterministically wins before the runtime
seeds or saves initial state; the test has no timing sleep used as correctness.

### R0.3 Deploy mismatch failure semantics

**Goal:** a release/version/APK mismatch must exit nonzero.

**Likely files:** the existing deploy helper and `tools/release-check.mjs` or its
focused shell test.

**Acceptance:** the normal dry run exits 0; each deliberately mismatched version,
hash, or artifact exits nonzero and leaves the target untouched.

**Gate R:** independent review of all three fixes and focused regressions. Do not
combine them into one commit.

## Phase 1 — schemas and read-only SDK

### C1.1 Contract schemas only

**Create:** `sdk/protocol.mjs`, `sdk/schemas/request.schema.json`,
`sdk/schemas/response.schema.json`, `sdk/schemas/scenario.schema.json`,
`sdk/schemas/capabilities.schema.json`, `spec/sdk/schema-check.mjs`.

**Do not modify:** any runtime, `index.html`, `apid/server.js`, or existing schema.

**Acceptance:** valid fixtures pass, one invalid fixture per rule fails, schema
version is exactly `1`, and the focused test prints an exact nonzero case count.

**Gate 1:** owner approves the JSON shapes, exit codes, deterministic inputs, and
compatibility rule before runtime implementation.

### C1.2 Runtime adapter

**Create:** `sdk/runtime-adapter.mjs`, `sdk/index.mjs`, focused fixtures under
`spec/sdk/`.

**Use:** the existing JS core for ordinary execution and the existing recordable
oracle only where deterministic stepping requires it. Import; do not copy.

**Exports:** `validate`, `repair`, and `run` only.

**Acceptance:** three identical runs produce byte-identical canonical JSON;
`validate` and `run` perform no network or persistent writes; valid and invalid
program fixtures match current engine behavior; operation-budget exhaustion is an
explicit diagnostic.

### C1.3 JSON CLI

**Create:** `sdk/cli.mjs`, `sdk/README.md`, `tools/sdk-e2e.mjs`.

**Commands:** `validate`, `repair`, and `run` only. Require `--json` for the machine
contract; a concise human view may be the default.

**Acceptance:** stdin and file input both work; stdout contains exactly one JSON
object in machine mode; stderr never corrupts JSON; exit codes match the contract;
the guard proves each exit-code path.

### C1.4 Register the guard

Only after `tools/sdk-e2e.mjs` passes alone, register its summary and minimum case
count in `tools/checks.mjs`. Update the current check-count claim only in documents
that already publish that count.

**Gate 2:** review the read-only library and CLI, deterministic output, error
mapping, and evidence that the new guard fails when the adapter is disabled.

## Phase 2 — scenarios, trace, render, and export

### C2.1 Scripted inputs and assertions

**Create/modify:** `sdk/scenario.mjs`, `sdk/index.mjs`, scenario fixtures and focused
tests under `spec/sdk/`.

Implement the version 1 event and assertion set exactly. Reject unknown fields so a
misspelling cannot silently weaken a test.

**Acceptance:** same scenario is byte-identical across three runs; deliberately
wrong assertions exit 1; malformed scenarios exit 2; input order at the same frame
is deterministic and documented.

### C2.2 Trace

Expose the existing statement trace through `trace` without changing language
semantics. Require an explicit trace-event limit and mark truncation in the result.

**Acceptance:** source lines and snapshots match the current debugger on pinned
fixtures; reaching the limit is explicit and deterministic.

### C2.3 Render

Return canonical draw operations first. PNG generation is an optional artifact
path built on the repository's existing renderer; it must not introduce network
dependence.

**Acceptance:** pinned draw hashes match current engine goldens; repeated PNG
artifacts are byte-identical in the supported rendering environment.

### C2.4 Standalone export

Wrap the shipped runnable-JavaScript export rather than implementing a second
exporter. Preserve its documented unsupported behavior.

**Acceptance:** an exported pinned example opens headlessly, changes the canvas,
and throws no error; source and runtime versions are recorded in the result.

**Gate 3:** review deterministic replay, trace limits, renderer isolation, and all
output-file boundaries.

## Phase 3 — capability safety and agent adapter

### C3.1 Capability enforcement

Add capability declarations to requests and results. Version 1 defaults every
external effect to denied. A denied effect returns a stable diagnostic; it does not
fall through to a live host.

**Acceptance:** tests prove network, storage, multiplayer, audio, and hosted
mutations are denied by default and cannot be enabled by source text alone.

### C3.2 Agent adapter

**Create:** `sdk/adapters/mcp.mjs` only after Gate 3 approves the underlying SDK.

Expose `fc_validate`, `fc_repair`, `fc_run`, `fc_trace`, `fc_render`, `fc_test`, and
`fc_export_html`. The adapter validates every request against the same schemas and
returns the same response envelope. It contains no runtime logic.

There is no publish, deploy, delete, payment, credential, or feature-flag tool.

**Gate 4:** security review of untrusted-code budgets, capability enforcement,
artifact paths, and adapter request limits.

## Phase 4 — local worker projects

This phase remains local-only so it does not decide account, storage, retention,
or privacy policy.

### W4.1 Project format

**Create:** `sdk/project.mjs`, `sdk/schemas/project.schema.json`, project fixtures
under `spec/sdk/`.

A project contains source, assets by content hash, scenarios, metadata, and revision
lineage. It does not contain credentials or absolute machine paths.

### W4.2 Revisions and recovery

Implement named immutable revisions, diff, revert-as-new-revision, soft delete, and
restore. A revision has a content hash and parent id. Never overwrite a named
revision.

**Acceptance:** round-trip, diff, revert, delete, and restore are deterministic;
an interrupted write cannot destroy the last valid revision.

### W4.3 Batch operations

Support validate/test/render over an explicit list of projects or scenarios.
Cache only by source hash, runtime version, seed, frames, events, capabilities, and
operation. A cache hit must be behaviorally identical to a fresh run.

**Gate 5:** review project portability, recovery, cache keys, and absence of hidden
storage or network effects.

## Phase 5 — optional Studio UI

Only begin after the headless and local-project contracts are stable.

Add an optional Studio mode to `index.html`; the novice view remains the default.
Use the SDK contracts conceptually, but do not duplicate their runtime logic into
new UI code.

In order:

1. project/revision browser and recovery;
2. command palette and keyboard shortcuts;
3. saved scenarios and pass/fail panel;
4. deterministic input recording and replay;
5. breakpoints, watches, conditional stops, and rerun-from-frame;
6. private review and handoff affordances that remain local until a hosted design
   is separately approved;
7. saved templates, assets, and workspace layouts;
8. batch actions and reports.

Each item is a separate work unit with browser coverage in `tools/ui-check.mjs`.

**Gate 6:** independent accessibility and regression review. The beginner flow,
offline mode, PWA artifact, and Android bundle must remain unchanged unless the
current unit explicitly targets them.

## Hosted mutations are a separate program

Cloud project sync, collaboration, classroom bulk operations, audit history,
private review links, moderation, and reporting all change server data or policy.
Do not implement them from this plan alone.

Before any hosted mutation is approved, its separate plan must specify:

- authentication and authorization;
- revision or ETag preconditions;
- idempotency keys;
- dry-run behavior;
- mutation receipts and audit fields;
- soft-delete and restore behavior;
- quotas, abuse controls, and resource limits;
- retention and privacy decisions;
- migration and rollback;
- app↔server contract tests.

Q1 classroom/privacy and Q2 moderation remain owner decisions. This plan does not
answer them.

## Verification for every implementation unit

Run the narrow test first, then the aggregate checks appropriate to the files
touched. Record exact summaries in the work log.

Minimum closeout:

```text
git diff --check
node tools/checks.mjs --strict
node tools/checks.mjs --full
```

If prerequisites prevent `--strict`, do not call the unit complete. Record the
missing prerequisite and stop for review. A language/core change also requires the
documented rebuild, re-inline, copy checks, and JS↔WASM differentials. Do not
re-pin, weaken, skip, or delete a failing test without review.

## Required work-log entry

Append one entry to `docs/AGENT-WORKER-WORKLOG.md` per unit. Record concise,
reviewable rationale and evidence, not stream-of-consciousness or hidden
chain-of-thought.

Each entry must include:

- timestamp and work-unit id;
- status: `IN PROGRESS`, `COMPLETE`, `BLOCKED`, or `REVIEW REQUIRED`;
- starting and ending commits;
- exact objective and allowed files;
- preflight repository state and target-file hashes;
- evidence inspected;
- files changed and behavior added;
- decisions, assumptions, and alternatives rejected, with concise reasons;
- commands run and exact pass/fail/skip counts;
- deviations from this plan;
- unresolved questions or risks;
- recommended next work unit;
- local commit id, when a commit was authorized;
- explicit statement that nothing was pushed, unless a push was separately
  authorized and recorded.

## Stop conditions

Stop, write a `BLOCKED` or `REVIEW REQUIRED` entry, and ask one precise question if:

- baseline tests fail before the change;
- the working tree contains unrelated changes that overlap the task;
- a target file changed after preflight;
- sources of truth disagree and existing guards do not settle the conflict;
- grammar or semantics would need to change;
- an approved JSON schema would need to change;
- a new dependency or package-manager change appears necessary;
- the unit would exceed five files or roughly 200 non-generated changed lines;
- a test must be weakened, skipped, deleted, or re-pinned;
- deterministic reproduction fails;
- a mutation cannot be made idempotent and revision-safe;
- auth, privacy, credentials, payments, deployment, moderation, real hardware, or
  external accounts enter scope;
- a requested artifact path escapes the caller-approved output directory;
- the failure cannot be explained from repository evidence.

Do not continue into an adjacent work unit while blocked.

## Review gates and allowed outcomes

At every gate, the reviewer records exactly one outcome in the work log:

1. `APPROVED TO CONTINUE`
2. `REVISE THIS UNIT`
3. `STOP`

No silence or green test suite counts as approval to cross a gate.

## Definition of done

The program is complete only when:

- an agent can validate, deterministically run, trace, render, scenario-test, and
  export an fc program through schemas and the CLI without touching the browser;
- every operation returns the same versioned response envelope;
- repeated runs are byte-identical for identical inputs;
- denied capabilities and exhausted budgets are explicit diagnostics;
- worker projects can be versioned, compared, recovered, replayed, and batch-tested
  locally;
- the optional Studio surface uses those contracts without changing the default
  novice flow;
- all new guards are registered and the strict/full suites pass;
- the work log contains reviewable evidence and a decision record for every unit;
- hosted mutations, publication, deployment, and account actions remain outside
  this completion claim unless separately planned and authorized.

## First implementation assignment after approval

Start with **C1.1 Contract schemas only**. Do not implement runtime behavior, edit
`index.html`, touch the server, or fix Phase 0 defects in the same unit. Return the
schema fixtures, focused test result, diff, and work-log entry for Gate 1 review.

