# Evidence - C2.2 Register the trace guard in the aggregate

Task `c2-2-register-the-trace-guard` · 2026-12-04 · branch
`plan/c2-2-register-the-trace-guard` · worktree
`C:\Users\kevin\fc-work\c2-2-register-the-trace-guard`.

**Result: the trace guard is registered, measured green, and measured red when it should
be.** `tools/checks.mjs` gained one `sdk-trace` entry for the existing
`spec/sdk/trace-test.mjs` (36 checks); the guard's cases were not copied or rewritten. No
other file changed.

## The change

| File | Change |
|---|---|
| `tools/checks.mjs` | one `CHECKS` entry after `sdk-scenario`: `{ name: 'sdk-trace', cwd: ROOT, run: 'node spec/sdk/trace-test.mjs', min: 36, expect: /trace: (\d+)/\1 checks pass/ }` |

Why: `spec/sdk/trace-test.mjs` landed from `c2-2-trace`, whose declared files were `sdk/`
and `spec/sdk/` only, so the guard existed but no aggregate ran it - the same dead-guard
gap C1.4 closed for `spec/sdk/cli-test.mjs` and `c2-1-register-the-scenario-guard` closed
for `spec/sdk/scenario-test.mjs`. This row adds the registration entry and writes no new
guard.

## Measured (this worktree, after the entry)

```
node spec/sdk/trace-test.mjs
trace: 36/36 checks pass - 2 envelope, 5 debugger, 4 frames, 6 limit, 5 verdict,
       8 strict, 1 determinism, 4 cli, 1 safety        # exit 0

node tools/checks.mjs --only sdk-trace
check            detail
sdk-trace      ok    0.5s

1 passed · 0 failed · 0 skipped of 1        # exit 0

node tools/checks.mjs --list | grep -i trace
sdk-trace
```

## Red proof

The acceptance names a deliberately wrong pinned trace. Temporary edit (reverted before
commit): `spec/sdk/traces/script.trace.json`, the final entry's `name` snapshot
`"fc"` -> `"fx"` (the script really ends at `"fc"`).

```
node tools/checks.mjs --only sdk-trace
--- sdk-trace · exit 1
    FAIL debugger/script: lines and snapshots equal the debugger, entry for entry:
      script: SDK [... {"name":"\"fc\"" ...}] != pinned [... {"name":"\"fx\"" ...}]
    trace: 35/36 checks pass - ...

check            detail
sdk-trace      FAIL  exit 1

0 passed · 1 failed · 0 skipped of 1        # exit 1
```

The pin was restored (`git status --short` afterwards: only `tools/checks.mjs` modified),
and `--only sdk-trace` was re-run green (exit 0).

Notes on the brief's reading list: `docs/RESUME.md`, `docs/LINEAGE-PLAN.md` and
`docs/PLAN.json` do not exist in this worktree, so there was nothing to read there; the
row at `docs/rows/c2-2-register-the-trace-guard.json` and this task's declaration
governed. The row's wording needed no correction.
