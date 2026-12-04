# Evidence — two gate runs in one repository no longer collide on a port or on apid/data

Task: `the-gate-runs-beside-a-gate` · 2026-12-04 · branch
`plan/the-gate-runs-beside-a-gate`. Declared files: `tools/`, `apid/`.

## What was broken

At the base commit every harness bound a port it had written down, and every apid-backed harness
seeded the *one* `apid/data/db.json` and restored a backup of it afterwards:

| Harness | Fixed port(s) at base |
|---|---|
| `tools/app-api-e2e.mjs:24` | `API_PORT = 8096, WEB_PORT = 8095, CDP_PORT = 9336` |
| `tools/api-e2e.mjs:23` | `PORT = 8096` |
| `tools/share-e2e.mjs:20`, `tools/a11y-check.mjs:28` | `PORT = 8097` |
| `tools/class-e2e.mjs:24` | `API_PORT = 8099, WEB_PORT = 8098` |

Two runs in one checkout therefore either failed to bind, or — worse, and silently — overwrote each
other's seeded session and reported `401 not signed in` for a session that run had just written. That
is the measured `27 passed · 4 failed` of 2026-12-03 16:19 on a tree that was green alone.

## What changed

1. **`tools/ports.mjs`** — the one place a harness asks for an address. `freePort()` binds `0`, reads
   the port the OS assigned and releases it; `freePorts(n)` holds `n` such servers open together
   (two sequential `freePort()` calls can answer the *same* number, which would put a harness's API
   and web server on one port). `LEGACY_FIXED_PORTS` keeps the four old literals and is the only
   place in the tree they still occur.
2. **`apid/server.js`** — `APID_DATA_DIR` (environment or `.env`, relative to `apid/`) moves the whole
   data directory: `db.json`, `poolroom-ballots.jsonl`, `poolroom-layouts/`. Default unchanged
   (`apid/data`). The startup line now names the directory it took.
3. **Every harness that bound a port or opened apid** takes both from the run: `api-e2e`,
   `share-e2e`, `class-e2e`, `app-api-e2e`, `a11y-check`. Each apid-backed harness creates
   `fs.mkdtempSync(...)`, seeds its own `db.json` there, passes `APID_DATA_DIR`, prints
   `apid data: <path>`, and removes the directory in `finally` — there is no shared file left to race
   over and no backup to restore. `app-api-e2e` also asks Chrome for its debugging port
   (`--remote-debugging-port=0`, port read from the profile's `DevToolsActivePort`, browser closed with
   `Browser.close` before the launcher is killed) instead of pinning CDP.
4. **`tools/checks.mjs`** echoes each run's `apid data: <path> (<check>)` line, so a gate log names the
   resources a run took, and registers the new test as check `gate-parallel` (`min: 3`, needs
   `chrome,apid`) so it is not a guard only a person typing its path runs — the failure mode C1.4
   registered `sdk-cli` for.
5. **`tools/gate-parallel-test.mjs`** — the acceptance test: three named cases.

## The acceptance test — `node tools/gate-parallel-test.mjs`

After the change (this branch):

```
PASS  two concurrent gates do not share a listening port
PASS  a concurrent gate gets its own apid data directory
PASS  no harness binds a fixed port

gate-parallel: 3/3 cases pass
exit 0                     (14.98 s; the two gate runs really are concurrent — Promise.all)
```

Case 1 spawns `node tools/checks.mjs --only app-api` and `node tools/checks.mjs --only share` at the
same time and requires both to exit 0 with no `EADDRINUSE` in either output. Case 2 requires each run
to name exactly one apid data directory, the two to differ, neither to be `<repo>/apid/data`, and
`apid/data/db.json` to be byte-identical in size and mtime before and after the pair (a run that
reported a temp directory while still writing the shared store would fail that). Case 3 scans
`tools/*.mjs`, `tools/*.cjs` and `apid/*.js` for the four literals and allows them only in
`tools/ports.mjs`.

### It fails at base — measured, not claimed

The two new files are untracked, so stashing the tracked changes gives the base harnesses with the
test in place (`git stash push -- apid/server.js apid/README.md apid/.env.example tools/*.mjs`):

```
FAIL  two concurrent gates do not share a listening port  — …--only share: exit 1 · 1/6 share-page
      checks pass · the embedded code is percent-encoded … — no code found
FAIL  a concurrent gate gets its own apid data directory  — app-api data: (none named) · share data:
      (none named) · the two runs share a directory
FAIL  no harness binds a fixed port  — fixed port in tools\a11y-check.mjs, tools\api-e2e.mjs,
      tools\app-api-e2e.mjs, tools\share-e2e.mjs

gate-parallel: 0/3 cases pass
```

The share run read the db `app-api` had seeded into the shared `apid/data`, so the page it served was
the wrong game — the collision this row exists for, reproduced in 14.5 s.

### And case 2 bites on its own

With everything else in place and only `share-e2e`'s data directory pointed back at `<repo>/apid/data`
(one line, reverted):

```
PASS  two concurrent gates do not share a listening port
FAIL  a concurrent gate gets its own apid data directory  — app-api data: C:\…\Temp\fc-app-api-e2e-bPauwC
      · share data: C:\Users\kevin\fc-work\the-gate-runs-beside-a-gate\apid\data · a run used …\apid\data
PASS  no harness binds a fixed port
```

## The changed harnesses, run one at a time

| Command | Result |
|---|---|
| `node tools/api-e2e.mjs` | 12/12, exit 0 |
| `node tools/share-e2e.mjs` | 6/6, exit 0 |
| `node tools/app-api-e2e.mjs` | 16/16, exit 0 |
| `node tools/class-e2e.mjs` | 14/14, exit 0 |
| `node tools/a11y-check.mjs` | 63/63, exit 0 |
| `node tools/checks.mjs --only gate-parallel` | `gate-parallel ok 14.9s · 1 passed · 0 failed · 0 skipped of 1` |
| `node tools/checks.mjs --list` | 38 entries (37 before; `gate-parallel` added) |

Each run prints the directory it took, e.g. `apid data: C:\…\Temp\fc-app-api-e2e-ZZBJV7`, and the
aggregate reprints it: `apid data: C:\…\Temp\fc-api-e2e-fL6e89 (api-e2e)`. After the whole set,
`apid/data` does not exist in this worktree — no harness writes it any more. Nothing was marked
skipped anywhere.

## Scope and what is deliberately not fixed

- `tools/ui-check.mjs` still derives its CDP port as `9222 + (pid % 200)`. It is not one of the four
  literals and two runs get different pids, so it was left alone; its separate defect (it leaks a
  headless Chrome per run, reported 2026-12-01) is untouched and still open.
- `class-e2e` restarts apid on the same port for its flag-off leg — the proxy it built points at that
  port, so the restart must reuse it. The port is now per-run, so the rebind risk is a run against
  itself (unchanged from base) and never against another run.
