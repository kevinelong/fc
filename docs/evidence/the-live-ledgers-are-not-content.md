# Evidence - the live ledgers are not content

Task: `the-live-ledgers-are-not-content` · 2026-12-03 · branch
`plan/the-live-ledgers-are-not-content` · worktree
`C:\Users\kevin\fc-work\the-live-ledgers-are-not-content`.

The row's acceptance, verbatim: *node tools/plan-ledgers-test.mjs exits 0 with four named
cases: (1) 'no live ledger is tracked' - `git ls-files -- logs` lists none of
logs/run-plan.pid, logs/rounds.log, logs/runs.log, logs/plan-notify.txt; (2) 'every live
ledger is ignored' - .gitignore names all four under the plan-loop block that already
carries logs/plan-state.db and docs/PLAN.json; (3) 'the evidence stays tracked' - `git
ls-files -- logs` still lists at least one logs/brief-* and at least one logs/gate-* file,
so untracking the ledgers did not untrack the record; (4) 'the test fails on a repository
built to be bad' - the same four assertions run against a temporary git repository created
with those ledgers committed must report case (1) failing and name the tracked path, so a
green line means the check ran.*

## What landed

| File | Change | What it is |
|---|---|---|
| `.gitignore` | +4 lines | the plan-loop block now names `/logs/run-plan.pid`, `/logs/rounds.log`, `/logs/runs.log`, `/logs/plan-notify.txt` beside `logs/plan-state.db` and `docs/PLAN.json` |
| `logs/run-plan.pid`, `logs/rounds.log`, `logs/runs.log`, `logs/plan-notify.txt` | untracked | `git rm --cached`; the files stay on disk, so the running driver keeps its ledgers, but no merge or status read carries them |
| `tools/plan-ledgers-test.mjs` | new, 4 cases | checks the three repository facts above, then builds a temporary bad repository and proves case 1 bites |

Untracking with `--cached` is deliberate: deleting the files would remove the driver's live
state. `git check-ignore -v` confirms each file is matched by its new line
(`.gitignore:40`-`43`), and `git ls-files -- logs` went from 76 to 72 entries, losing exactly
these four.

## Acceptance, measured

```
node tools/plan-ledgers-test.mjs
PASS no live ledger is tracked - 72 tracked logs file(s), none of the four live ledgers
PASS every live ledger is ignored - plan-loop block names all four ledgers plus logs/plan-state.db and docs/PLAN.json
PASS the evidence stays tracked - 8 brief and 42 gate file(s) still tracked
PASS the test fails on a repository built to be bad - case 1 failed and named logs/run-plan.pid; cases 2 and 3 held
plan-ledgers: 4/4 cases pass - 1 untracked, 1 ignored, 1 evidence, 1 bad-repo
# exit 0
```

Case 4 builds the control in the OS temp directory: `git init`, this repository's own
`.gitignore` copied in, `logs/brief-bad.md` and `logs/gate-bad.txt` written, the four ledgers
written and committed with `git add -f`, then cases 1-3 are run against that root. Case 1 must
fail and its message must contain one of the four paths; the output shows it named
`logs/run-plan.pid`. Cases 2 and 3 must hold there, which is what shows the failure is case
1's and not a broken fixture. Case 4 is the meta-assertion, so it runs cases 1-3 in the bad
repository rather than recursing into itself; the temp tree is removed in a `finally`.

A green case 1 is only meaningful because case 4 shows the same assertion red on a repository
that tracks the ledgers: the check reads `git ls-files`, not the working tree, so an untracked
ledger on disk cannot make it pass by accident.

## The gate is unchanged

```
node tools/checks.mjs --strict
31 passed · 0 failed · 0 skipped of 31
# exit 0, 131.9 s in this worktree
```

The new test is not registered in `tools/checks.mjs`; that file is not in this row's
declaration and the acceptance does not require registration. It runs standalone and in one
second.

## What this does not do, and what is fragile

- **Only the four named ledgers were untracked.** `logs/nightly.log`,
  `logs/plan-heartbeat.json`, `logs/plan-dispatch.log` and `logs/plan-run-done.json` are also
  driver-written and still tracked. They were clean at the start of this round, so they are
  outside this row's measured defect; if they start dirtying status, the same treatment is a
  separate row.
- **Case 2 reads the plan-loop block by its comment**, `# The plan loop`. Rewording that
  comment fails the test rather than silently skipping the check. The block also has to keep
  `logs/plan-state.db` and `docs/PLAN.json`, so the four lines cannot be moved somewhere else
  and still pass.
- **A file on disk does not disappear because it is untracked.** Code that reads
  `logs/rounds.log` or `logs/runs.log` locally keeps working; only git no longer carries
  them between machines, which is the point.
