# Evidence - C2.1 Register the scenario guard

Task `c2-1-register-the-scenario-guard` · 2026-12-04 · branch
`plan/c2-1-register-the-scenario-guard` · worktree
`C:\Users\kevin\fc-work\c2-1-register-the-scenario-guard`.

**Result: the scenario guard is registered, measured green, and measured red when it
should be.** `tools/checks.mjs` gained one `sdk-scenario` entry for the existing
`spec/sdk/scenario-test.mjs` (59 checks); the guard's cases were not copied or rewritten.
No other file changed.

## The change

| File | Change |
|---|---|
| `tools/checks.mjs` | one `CHECKS` entry after `sdk-cli`: `{ name: 'sdk-scenario', cwd: ROOT, run: 'node spec/sdk/scenario-test.mjs', min: 59, expect: /scenario: (\d+)/\1 checks pass/ }` |

Why: `spec/sdk/scenario-test.mjs` was landing from `c2-1-scripted-inputs-and-assertions`,
whose declared files were `sdk/` and `spec/sdk/` only, so the guard existed but no
aggregate ran it - the same dead-guard gap C1.4 closed for `spec/sdk/cli-test.mjs`. This
row adds the registration entry and writes no new guard.

## Measured (this worktree, after the entry)

```
node spec/sdk/scenario-test.mjs
... exit 0                        # prints: scenario: 59/59 checks pass - 3 envelope, 5 determinism,
                                  # 3 verdict, 17 assertions, 2 order, 28 strict, 1 safety

node tools/checks.mjs --only sdk-scenario
check            detail
sdk-scenario   ok    0.7s

1 passed · 0 failed · 0 skipped of 1        # exit 0
```

## Red proof

A deliberately wrong assertion in a committed scenario fixture must turn the entry red.
Temporary edit (reverted before commit): `spec/sdk/scenarios/request.test.pass.json`,
`player.x` expected value `53` -> `54` (the scenario really ends at 53).

```
node tools/checks.mjs --only sdk-scenario
--- sdk-scenario · exit 1
    FAIL envelope/a passing scenario is one canonical envelope: ok false: [... "assertions[0]
      value \"player.x\": expected 54, got 53" ...]
    FAIL determinism/three CLI processes agree byte for byte, and with the library: exit 1, stderr:
    scenario: 57/59 checks pass - ...

check            detail
sdk-scenario   FAIL  exit 1

0 passed · 1 failed · 0 skipped of 1        # exit 1
```

The fixture was restored (`git status --short` afterwards: only `tools/checks.mjs`
modified), and both commands above were re-run green.

Notes on the brief's reading list: `docs/RESUME.md` and `docs/LINEAGE-PLAN.md` do not
exist in this repository (`git ls-files` matches neither), so there was nothing to read
there; the row at `docs/rows/c2-1-register-the-scenario-guard.json` and this task's
declaration governed.
