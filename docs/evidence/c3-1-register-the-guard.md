# Evidence - Register the capability guard in the aggregate

Task: `c3-1-register-the-guard` · 2026-12-04 · branch
`plan/c3-1-register-the-guard` · worktree `C:\Users\kevin\fc-work\c3-1-register-the-guard`.

The row's acceptance, verbatim: *`node spec/sdk/capability-test.mjs` passes alone (50/50,
exit 0); one entry is added to `tools/checks.mjs` named `sdk-capability` with `min: 50`
whose summary regex matches `capability: N/N checks pass`, and
`node tools/checks.mjs --only sdk-capability` reports it ok; disabling the gate (one
`capabilityGate` call removed from `sdk/runtime-adapter.mjs`'s `run`) makes that entry
red.*

## What landed

One entry in `tools/checks.mjs`, after `sdk-render`, beside the four SDK guards that C1.4
and C2.1-C2.3 registered:

```js
{ name: 'sdk-capability', cwd: ROOT, run: 'node spec/sdk/capability-test.mjs', min: 50,
  expect: same(`capability: (\\d+)/\\1 checks pass`) },
```

Registered, not restated: the entry runs the guard and asserts the guard's own summary,
so a silent run, a 0/0 run, or a guard that stops printing its line fails here. Nothing in
the guard's 50 cases was copied into the aggregate, and no other file changed.

## Measured

| Command | Result |
|---|---|
| `node spec/sdk/capability-test.mjs` (alone, restored tree) | `capability: 50/50 checks pass - 16 names, 15 refused, 12 declarations, 5 determinism, 2 safety`, exit 0 |
| `node tools/checks.mjs --list` | `sdk-capability` present (with `sdk-cli`, `sdk-scenario`, `sdk-trace`, `sdk-render`) |
| `node tools/checks.mjs --only sdk-capability` | `sdk-capability ok  0.4s`, `1 passed · 0 failed · 0 skipped of 1`, exit 0 |
| gate disabled (see below), same command | `sdk-capability FAIL  exit 1`, `0 passed · 1 failed`, exit 1 |

### The red proof

Removed the two lines from `run()` in `sdk/runtime-adapter.mjs` - the `capabilityGate('run',
…)` call and its `if (gate.diagnostics.length) return capabilityRefusal(...)` - ran
`node tools/checks.mjs --only sdk-capability`, then restored the file with
`git checkout -- sdk/runtime-adapter.mjs`:

```
--- sdk-capability · exit 1
    FAIL refused/the program never ran: a refused envelope has no program state: gate is not defined
    FAIL declarations/run refuses a declared network capability: gate is not defined
    FAIL declarations/all five declared at once are refused in protocol order, each named: gate is not defined
    FAIL declarations/false is not a request: absent and false are the same fact: gate is not defined
    FAIL declarations/asked and used is one diagnostic naming both: gate is not defined
    FAIL determinism/one refusal is byte-identical across three calls: gate is not defined
    FAIL determinism/one refusal is byte-identical across three CLI processes: exit 3
    FAIL determinism/the CLI prints one JSON document and exits 1 for a denied capability: exit 3:
    FAIL determinism/the human view names the denied capability and prints no placeholder: exit 3
    FAIL safety/a refused run writes nothing and touches no network: gate is not defined
    FAIL safety/a clean program still runs with an empty capability record: gate is not defined
    capability: 31/50 checks pass - 16 names, 15 refused, 12 declarations, 5 determinism, 2 safety

check            detail
sdk-capability FAIL  exit 1
```

Name the shape of that red: the call is load-bearing twice, so removing it fails the guard
in two ways. `gate.record` is the `capabilities` field every result carries, so `run()`
throws `ReferenceError: gate is not defined` (11 checks die on it, including two
`determinism` cases that exit 3 through the CLI) before a semantic diff is even reached;
and if the call were replaced by a stub record instead of removed, the refusal cases would
differ in the diagnostics. Either way the aggregate goes red, which is the point: the
entry is a gate on a gate, not a restatement of it.

## Not done, and why

Nothing in the row was left out. `min: 50` matches the guard's total, so a run that loses
a case fails here rather than passing on 49/49.

## What is now fragile

- `min` is pinned to the guard's current 50. Adding cases to
  `spec/sdk/capability-test.mjs` needs no change here (the floor is a floor), but deleting
  one does.
- The summary regex binds to `capability: N/N checks pass`; rewording that line in the
  guard breaks the entry on purpose.
