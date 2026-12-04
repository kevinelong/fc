# Evidence - C3.1 Capability enforcement

Task: `c3-1-capability-enforcement` · 2026-12-04 · branch
`plan/c3-1-capability-enforcement` · worktree `C:\Users\kevin\fc-work\c3-1-capability-enforcement`
· based on `5a90bc4`.

The row's acceptance, verbatim: *tests prove network, storage, multiplayer, audio and
hosted features are refused with a named capability.* The plan's unit (C3.1) adds: *add
capability declarations to requests and results; version 1 defaults every external effect
to denied; a denied effect returns a stable diagnostic; it does not fall through to a live
host.*

## What landed

| File | What it is |
|---|---|
| `sdk/capability.mjs` | the one enforcement point: `checkCapabilities` (the closed declaration set, in code), `scanSource` (the program's own AST → the capability each construct needs, with its line), `capabilityGate` (what one operation refuses, plus the record every result carries), `CONSTRUCTS` (the parser node type → capability table) |
| `sdk/runtime-adapter.mjs` | `checkSource` also validates the request's `capabilities` object; every operation calls the gate before it executes; a refusal is `ok: false` with zero metrics; every result carries `capabilities` |
| `sdk/scenario.mjs` | `test` gates on the request's *and* the scenario's declarations; the local `checkCapabilities` copy is gone (one implementation) |
| `sdk/cli.mjs` | the human view of a refusal no longer prints `?` / `undefined` for facts a refusal does not have (the diagnostic is the answer) |
| `sdk/export.mjs` | `export-html` reports `used` and refuses declarations; it executes nothing, so it performs no source effect |
| `sdk/README.md` | a Capabilities section: the five names, what asks for each, the refusal shape, the record, the operation split and why |
| `spec/sdk/capability-test.mjs` | the guard: 50 checks |
| `spec/sdk/scenario-test.mjs`, `spec/sdk/trace-test.mjs`, `spec/sdk/export-test.mjs` | the three result-key assertions now include `capabilities` - the key set genuinely changed |

No schema changed: `capabilities.schema.json` and `request.schema.json` already carried the
five names and every operation's `capabilities` field; `response.result` is an open object.
No version was written or bumped.

## The rule, as implemented

Version 1 grants none of `protocol.CAPABILITIES`, so a capability is denied when either
side asks for it:

- **A declaration**: `capabilities: { name: true }` in the request (and, for `test`, in the
  scenario). Refused in all seven operations, because `true` is a request and version 1
  refuses every request.
- **A source use**: a construct the parser gives a node type in `CONSTRUCTS`. Refused in
  `validate`, `run`, `trace` and `test`; refused for `storage` in `render`; reported as
  `used` but not refused in `render` (audio, network, multiplayer) and `export-html`, which
  perform no such effect.

| Capability | What asks for it (parser node) | Where the effect would go |
|---|---|---|
| `network` | `join game` (`net_join`) | the relay socket, `wss://<host>/relay` (`index.html:1630`, `1702`) |
| `storage` | `save ... as ...` (`save`), `load` in an expression (`load`) | `localStorage` plus the signed-in `/api/state` mirror (`index.html:1637-1668`) |
| `multiplayer` | `join game` (`net_join`), `broadcast` (`broadcast`) | the relay's peer state (`index.html` NET) |
| `audio` | `play sound`, `play music`, `stop sound`, `stop music` (`play_sound`, `stop_music`), `define sound` (`def_sfx`), `song` (`def_song`) | the page's WebAudio graph (`index.html:1506`) |
| `hostedMutations` | no construct: a declaration only | version 1 has no operation that would perform one (`sdk/protocol.mjs`) |

The engine the SDK executes is the recordable oracle, and every one of those paths is a
stub there: `AUDIO` is a `mkProxy` no-op (`spec/port/spike/fc-core-record.mjs:21`), `NET`
is the same apart from `peers`/`connected` (`:24`), `STORE` is an in-process Map (`:26`).
That is exactly the "falls through to a live host" hazard the plan names: a run that
returns `ok: true` with `peers: []` tells a caller multiplayer worked and found nobody.

The refusal envelope:

```json
{ "ok": false,
  "diagnostics": [{ "code": "fc.capability.denied", "severity": "error",
                    "message": "capability \"multiplayer\" is denied in version 1: line 1 uses \"broadcast\"",
                    "line": 1 }],
  "result": { "capabilities": { "requested": [], "used": ["multiplayer"],
                                "denied": ["multiplayer"], "granted": [] } },
  "metrics": { "framesCompleted": 0, "framesRequested": 0, "operations": 0 } }
```

`fc.capability.denied` is a verdict, so the CLI exits 1 (`assertionFailed`), not 2: the
document parsed and was judged; the judge refused it. The zero metrics and the absent
`vars`/`exitReason` are the proof nothing executed.

## Acceptance: each of the five, refused and named

Measured by `node spec/sdk/capability-test.mjs` (50/50). One row per capability, with the
check that proves it:

| Capability | Request | Diagnostic (measured) |
|---|---|---|
| `network` | `run` of `join game "x" room "y"` | `capability "network" is denied in version 1: line 1 uses "join game"` |
| `multiplayer` | `run` of `broadcast {x: 1}` | `capability "multiplayer" is denied in version 1: line 1 uses "broadcast"` |
| `storage` | `run` of `save 1 as "k"`; `run` of `score is load "k"`; `render` of a `save` program | `capability "storage" is denied in version 1: line 1 uses "save ... as ..."` |
| `audio` | `run`, `validate`, `trace` of `play sound "ding"`; `define sound`; `song` | `capability "audio" is denied in version 1: line 1 uses "play sound"` |
| `hostedMutations` | `run` with `capabilities: { hostedMutations: true }` | `capability "hostedMutations" is denied in version 1: the request asks for it` |

`join game` is one statement with two effects, so it returns one diagnostic per capability,
in protocol order: `denied: ["network", "multiplayer"]`.

The rest of the guard, grouped as it prints:

```
capability: 50/50 checks pass - 16 names, 15 refused, 12 declarations, 5 determinism, 2 safety
```

- **names (16)**: every source-reachable capability has a construct and all four are
  covered; each of the ten spellings scans to the right capability; the reported line is
  the line a person wrote (including `load` inside an expression, which the parser gives no
  line of its own); a construct inside a function, a handler and a loop block is found; a
  comment, a string and a variable named `save` are not uses; a program the parser rejects
  asks for nothing.
- **refused (15)**: the five capabilities above, refusal-before-execution, and the one
  `validate` verdict (`valid: false`) - plus the two artifact-operation facts below.
- **declarations (12)**: `true` for `network` is refused in all seven operations; all five
  at once produce five diagnostics in protocol order; `false`/absent is not a request; a
  scenario declaration is refused at the scenario; asked-and-used is one diagnostic naming
  both; an unknown name, a non-boolean and an array are `fc.request.invalid`.
- **determinism (5)**: three library calls and three CLI processes are byte-identical; the
  CLI writes one terminated JSON document, exits 1, and keeps stderr free of JSON; the
  human view names the capability and prints no `?`/`undefined` placeholder; the gate is
  exercised directly so the published function and the operations cannot disagree.
- **safety (2)**: a refused run with `save` + `join game` + `play sound` performs no write
  and no fetch with `fs` and `globalThis.fetch` stubbed to throw (the same technique
  `spec/sdk/scenario-test.mjs` uses); a clean program still runs with the empty record.

## The operation split, and why it is not narrower than the acceptance

`render` returns one frame's pixels and draw ops; `export-html` returns a document. Neither
performs audio, network or multiplayer - the oracle has no device and no socket - so a
denial there would prevent no effect. `render` *does* refuse `storage`, because a program
that writes the engine's process-wide `STORE` would make two identical requests return
different pixels, which the determinism contract forbids.

Two checks pin the other half of that:

- render of `play sound "ding"` + a draw → `ok: true`, `used: ["audio"]`, `denied: []`,
  one draw op;
- export of `broadcast {x: 0}` → `ok: true`, `used: ["multiplayer"]`, `denied: []`.

The reason this is the split, rather than "gate every operation on every capability", is
recorded in `sdk/capability.mjs`'s header and was checked against the frozen rows, not
assumed: C2.3 pins `examples/pong.fc`, `flappy.fc` and `breakout.fc` - all audio - and C2.4
pins pong (audio) and `spec/sdk/exports/unsupported.fc` (`broadcast`), whose unsupported
behaviour is preserved on purpose. Gating those operations would invalidate two accepted
rows' evidence to prevent an effect neither operation performs.

## Before and after, measured on the same requests

At `HEAD` (`5a90bc4`, the main tree, read-only):

```
HEAD run join ok=true diags=0 vars={"peers":[],"score":7} caps=null
HEAD declared ok=true diags=[] vars={"score":7}
```

The first is the hazard in one line: a multiplayer program "ran" and reported an empty peer
list. The second is the closed-field hole this row closed for free: `capabilities:
{ network: true, teleport: true }` was silently accepted, unknown name and all.

On this branch the same two requests are `fc.capability.denied` (exit 1) and
`fc.request.invalid` (unknown capability `"teleport"`).

## Probes: the guard fails when the gate is removed or weakened

Each probe applied to a copy, run, reverted.

| Probe | Edit | Measured |
|---|---|---|
| A | delete the gate call from `run` | `capability: 35/50 checks pass` (15 failures); first line `FAIL refused/network: join game: a refused capability must be ok:false` |
| B | `deniesSourceUse` returns `false` for `audio` | `capability: 44/50 checks pass` (6 failures); first line `FAIL refused/audio: play sound: a refused capability must be ok:false`; safety reports `denied ["network","storage","multiplayer"] != [...,"audio"]` |
| C | drop the capability name from the diagnostic message | `capability: 26/50 checks pass` (24 failures); first line `FAIL refused/network: join game: no diagnostic names "network"` |

## Cost

The gate parses the source once more than the operation does (the AST is what makes it
precise, and the walk reads it only). Measured on this machine, 200 scans each:

| Source | Lines | `scanSource` |
|---|---|---|
| `spec/sdk/renders/shapes.fc` | 7 | 0.037 ms |
| `examples/pong.fc` | 72 | 0.178 ms |
| `examples/cycles.fc` | 155 | 0.310 ms |

## What did not change, measured on this branch

| Guard | Result |
|---|---|
| `node spec/sdk/schema-check.mjs` | `129/129 cases pass ... 16 contract checks OK` |
| `node spec/sdk/cli-test.mjs` | `21/21` |
| `node spec/sdk/scenario-test.mjs` | `59/59` |
| `node spec/sdk/trace-test.mjs` | `36/36` |
| `node spec/sdk/render-test.mjs` | `34/34` |
| `node spec/sdk/export-test.mjs` | `25/26` here - see the note below; `26/26` with the fixture at its stored bytes |
| `node spec/sdk/capability-test.mjs` | `50/50` |

Three guards pin their result's exact key set; those assertions now name `capabilities`
(`spec/sdk/scenario-test.mjs:85`, `spec/sdk/trace-test.mjs:144`,
`spec/sdk/export-test.mjs:283`). They were updated because the contract gained a key - not
loosened: each still compares the full sorted list.

**The one red is pre-existing and is not this row.** `export-test.mjs` pins
`sourceSha256` for `spec/sdk/exports/unsupported.fc`; `core.autocrlf=true` in this checkout
writes CRLF into the working file while the pin hashes the LF blob git stores:

```
git show HEAD:spec/sdk/exports/unsupported.fc | sha256sum
  1ba22391609ccd12735a4e638a0c5d497518236284b01521670eb1f7e54ecf65   (the pin)
sha256 of the working file
  bc30abe07e223b4bce6f81d5ce6a742443e8bb78f415209cf38f683ceea789f5   (CRLF)
```

With that one fixture temporarily restored to its stored bytes, the guard is `26/26` and
both documents still open headlessly offline; `git checkout --` restores the CRLF file and
the tree is unchanged. Not fixed here: the correct fix is a `.gitattributes` decision or
line-ending-free pinning, which is the C2.4 row's contract and a different row's file.
Note for the driver: `c2-4-register-the-export-guard` (branch commit `f39728d`) already
made exactly that fix - normalize CRLF to LF in `sourceOf`, repin pong's committed blob
hash - and was blocked for writing `spec/sdk/export-goldens.json` and
`spec/sdk/export-test.mjs` outside its declared `tools/checks.mjs`. The fix is real; the
row's declaration was the problem.

## Limits a reviewer should know

- **`granted` is always empty in version 1.** There is no code path that can enable a
  capability. When a later version grants one, `capabilityGate` is the single place to
  change, and the schema's `true` already means "asked", not "granted".
- **`hostedMutations` is a declaration-only capability** because version 1's language has
  no construct that would mutate hosted state (`sdk/protocol.mjs` says so). The page's
  `save` mirrors to `/api/state` when signed in (`index.html:1658`); the SDK never performs
  that mirror, and the capability is refused at the declaration rather than inferred from
  `save`, so the record does not claim a hosted surface the language does not have.
- **`define sound`/`song` count as audio.** They register a recipe with the host audio
  engine, so a program that only defines one would still touch the audio surface.
- **The scan is on the AST, not the text**, so a program's wording in comments and strings
  is never a use - but the scan also sees only what parses. A program the parser rejects
  asks for nothing here and is refused by the operation's own error path.

## Reproduce

```
node spec/sdk/capability-test.mjs
node spec/sdk/schema-check.mjs
node spec/sdk/cli-test.mjs
node spec/sdk/scenario-test.mjs
node spec/sdk/trace-test.mjs
node spec/sdk/render-test.mjs
node spec/sdk/export-test.mjs
```
