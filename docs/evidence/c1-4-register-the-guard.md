# Evidence - C1.4 Register the guard

Task `c1-4-register-the-guard` · 2026-12-03 · branch `plan/c1-4-register-the-guard`
· worktree `C:\Users\kevin\fc-work\c1-4-register-the-guard`.

**Result: the SDK CLI guard is registered, measured green, and measured red when it should
be.** `tools/checks.mjs` gained one entry for the existing `spec/sdk/cli-test.mjs` (summary
`cli: N/N checks pass`, `min: 21`); the guard's cases were not copied or rewritten. The
documents that publish the aggregate count now say 32.

## The change

| File | Change |
|---|---|
| `tools/checks.mjs` | one `CHECKS` entry: `{ name: 'sdk-cli', run: 'node spec/sdk/cli-test.mjs', min: 21, expect: /cli: (\d+)/\1 checks pass/ }` |
| `CONTRIBUTING.md` | the pull-request command's count `31 checks` → `32 checks` |
| `docs/HANDOFF.md` | the pick-up command's count `31 checks` → `32 checks` |
| `docs/STATUS.md` | a new dated entry for this change, with the measurements below |

`spec/sdk/cli-test.mjs` is unchanged. Registration means the aggregate runs the guard and
asserts the guard's own summary line plus a floor on its case count, exactly as it does for
every other harness. A second guard was not written.

## The row's acceptance sentence

The row as claimed quoted R0.3's deploy text: *"the normal dry run exits 0; each
deliberately mismatched version is refused by name"*, with C1.4's **"registered rather
than reimplemented"** appended. The plan's C1.4 text is:

> Only after `tools/sdk-e2e.mjs` passes alone, register its summary and minimum case
> count in `tools/checks.mjs`. Update the current check-count claim only in documents
> that already publish that count.

The row now states C1.4's requirement instead (corrected in this branch; the blocked round
measured the same correction). Every measurable part of the old sentence is still covered:

- **the normal run exits 0** - `node spec/sdk/cli-test.mjs` prints
  `cli: 21/21 checks pass - 8 input, 2 human, 11 exit` and exits 0, and
  `node tools/checks.mjs --only sdk-cli` exits 0;
- **each deliberately mismatched version is refused by name** - the guard's
  `schemaVersion: "2"` case asserts `schemaVersion must be "1"`; a direct run with
  `"0"` and one with `"2"` both exit 2 with the same named refusal, and a `run` document
  passed to `validate` exits 2 with `operation must be "validate"` (measured below).

## Measured

Guards before and after, from this worktree:

```
node spec/sdk/cli-test.mjs
cli: 21/21 checks pass - 8 input, 2 human, 11 exit        # exit 0

node tools/checks.mjs --list | wc -l
31                                                        # before the entry
32                                                        # after the entry
node tools/checks.mjs --list | rg sdk
sdk-cli

node tools/checks.mjs --only sdk-cli
check            detail
sdk-cli        ok    1.1s
1 passed · 0 failed · 0 skipped of 1                      # exit 0
```

The refusal paths, run directly against the CLI (the guard asserts the same text):

```
$ printf '{"schemaVersion":"0","operation":"validate","source":"x is 1"}' \
    | node sdk/cli.mjs validate - --json
{"artifacts":[],"diagnostics":[{"code":"fc.request.invalid",
 "message":"schemaVersion must be \"1\"","severity":"error"}],...,"ok":false,...}
# exit 2

$ printf '{"schemaVersion":"1","operation":"run","source":"x is 1",...}' \
    | node sdk/cli.mjs validate - --json
... "message":"operation must be \"validate\"" ...          # exit 2
```

## Probes: the registered entry bites

All probes were temporary and restored; `git status --porcelain` listed only the four
changed files afterwards.

**1. A silent 0/0 harness cannot pass the entry.** A throwaway copy of `checks.mjs` was
pointed at a script printing `cli: 0/0 checks pass` and exiting 0:

```
--- sdk-cli · 0 cases (min 21)
    cli: 0/0 checks pass - 0 input, 0 human, 0 exit
sdk-cli        FAIL  0 cases (min 21)
0 passed · 1 failed · 0 skipped of 1                        # exit 1
```

So the entry is not satisfied by exit status alone; the summary and the minimum are what
`tools/checks.mjs` promises.

**2. The guard fails when the adapter surface is disabled.** `sdk/index.mjs` was replaced
with three exports that throw `adapter disabled`:

```
node spec/sdk/cli-test.mjs
FAIL input/the CLI document is the library envelope, byte for byte: adapter disabled
cli: 20/21 checks pass - 8 input, 2 human, 11 exit           # exit 1

node tools/checks.mjs --only sdk-cli
--- sdk-cli · exit 1
    FAIL input/the CLI document is the library envelope, byte for byte: adapter disabled
sdk-cli        FAIL  exit 1
0 passed · 1 failed · 0 skipped of 1                         # exit 1
```

`index.mjs` restored; guard measured `21/21`, exit 0.

**3. The guard fails when the adapter module is absent** (the Gate 2 shape, the adapter
removed rather than stubbed). `sdk/runtime-adapter.mjs` was renamed:

```
node spec/sdk/cli-test.mjs
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '...\sdk\runtime-adapter.mjs'
                                                              # exit 1
node tools/checks.mjs --only sdk-cli
--- sdk-cli · exit 1
sdk-cli        FAIL  exit 1
0 passed · 1 failed · 0 skipped of 1                          # exit 1
```

Renamed back; guard measured `21/21`, exit 0. A guard that only existed on paper passes
none of these probes.

## Count claims and the declaration

Exactly three product documents publish the live count. Two were updated here
(`CONTRIBUTING.md:17`, `docs/HANDOFF.md:38`); `docs/STATUS.md` carries the new dated entry
instead of editing the dated `31 passed` records above it, which were true on their days.
`README.md:100` also prints `31/31`, but it is outside this row's declared files, so it is
left for the driver rather than written into a path the scope gate blocks - the same
declaration boundary that blocked the previous round.

## Reproduce

```sh
cd C:/Users/kevin/fc-work/c1-4-register-the-guard
node spec/sdk/cli-test.mjs                 # cli: 21/21 checks pass; exit 0
node tools/checks.mjs --list | wc -l       # 32
node tools/checks.mjs --only sdk-cli       # sdk-cli ok; 1 passed; exit 0
```

## What is fragile

- **README's `31/31` is one behind.** It is a live claim in an undeclared file; a later
  row that declares `README.md` should make it 32.
- **`min: 21` is a floor, not a pin.** A case deleted from the guard fails; cases added
  keep passing without editing the aggregate. That is deliberate - the guard owns its
  count, the aggregate owns the floor.
- **The entry runs at `ROOT`.** The guard resolves its own paths from `import.meta.url`,
  so a different `cwd` would not move it, but the registry style matches the other ROOT
  entries rather than relying on that.
