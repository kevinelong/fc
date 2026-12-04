# Evidence - Register the agent-adapter guard in the aggregate

Task: `c3-2-register-the-guard` · 2026-12-04 · branch
`plan/c3-2-register-the-guard` · worktree `C:\Users\kevin\fc-work\c3-2-register-the-guard`.

The row's acceptance, verbatim: *`node spec/sdk/mcp-test.mjs` passes alone (52/52, exit
0); one entry is added to `tools/checks.mjs` named `sdk-mcp` with `min: 52` whose
summary regex matches `mcp: N/N checks pass`, and `node tools/checks.mjs --only sdk-mcp`
reports it ok; removing the schema-refusal line from `runTool` in `sdk/adapters/mcp.mjs`
makes that entry red (measured on the C3.2 branch: 48/52, exit 1).*

## What landed

One entry in `tools/checks.mjs`, after `sdk-capability`, beside the five SDK guards that
C1.4 and C2.1-C3.1 registered:

```js
{ name: 'sdk-mcp', cwd: ROOT, run: 'node spec/sdk/mcp-test.mjs', min: 52,
  expect: same(`mcp: (\\d+)/\\1 checks pass`) },
```

Registered, not restated: the entry runs the guard and asserts the guard's own summary,
so a silent run, a 0/0 run, or a guard that stops printing its line fails here. Nothing
in the guard's 52 cases was copied into the aggregate, and no other file changed.

## Measured

| Command | Result |
|---|---|
| `node spec/sdk/mcp-test.mjs` (alone, restored tree) | `mcp: 52/52 checks pass - handshake, seven tools, byte parity, refusals, read-only, limits`, exit 0 |
| `node tools/checks.mjs --list` | `sdk-mcp` present after `sdk-cli`, `sdk-scenario`, `sdk-trace`, `sdk-render`, `sdk-capability` |
| `node tools/checks.mjs --only sdk-mcp` | `sdk-mcp ok 0.3s`, `1 passed · 0 failed · 0 skipped of 1`, exit 0 |
| schema-refusal line removed (see below), same command | `sdk-mcp FAIL exit 1`, `0 passed · 1 failed · 0 skipped of 1`, exit 1 |

### The red proof

Deleted the one line from `runTool` in `sdk/adapters/mcp.mjs` -
`if (errors.length) return refused(tool.operation, describeSchemaError(errors));` -
ran the guard and then the aggregate, and restored the file with
`git checkout -- sdk/adapters/mcp.mjs`:

```
FAIL an unknown request field is a schema refusal naming the rule and the path: [{"code":"fc.warning.budget","message":"stopped at the frame budget (60 frames)","severity":"warning"}]
FAIL a missing required field is refused by its operation rule: [{"code":"fc.request.invalid","message":"events must be an array","severity":"error"}]
FAIL a schema refusal happens before any execution (no capability verdict, zero metrics): [{"code":"fc.capability.denied","line":1,"message":"capability \"storage\" is denied in version 1: line 1 uses \"save ... as ...\"","severity":"error"}]
FAIL the adapter accepts no outputFile, so render cannot write a file: [{"code":"fc.warning.budget","message":"stopped at the frame budget (2 frames)","severity":"warning"}]
mcp: 48/52 checks pass - 4 failure(s)          (guard exit 1)

check            detail
sdk-mcp        FAIL  exit 1

0 passed · 1 failed · 0 skipped of 1           (aggregate exit 1)
```

The four failures are the shape of the guarantee, not a crash: without the refusal, an
unknown field is ignored and the request executes (`budget` warning, a real render), a
missing field reaches the library's own `fc.request.invalid` instead of the operation
rule, a refusal no longer precedes execution (the capability verdict is reached), and
`outputFile` renders instead of being refused - so the surrounding checks on an
untouched cwd and empty artifacts are what a user's bad request would actually violate.
The aggregate goes red, which is the point: the entry is a gate on a gate.

## Not done, and why

Nothing in the row was left out. `min: 52` matches the guard's total, so a run that
loses a case fails here rather than passing on 51/51.

## What is now fragile

- `min` is pinned to the guard's current 52. Adding cases to `spec/sdk/mcp-test.mjs`
  needs no change here (the floor is a floor), but deleting one does.
- The summary regex binds to `mcp: N/N checks pass`; rewording that line in the guard
  breaks the entry on purpose. The guard's failure line also reads `checks pass` but
  with `N/M` (unequal), which the `\1` back-reference refuses - no change needed there.
