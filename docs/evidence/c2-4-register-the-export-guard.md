# Evidence - Register the export guard in the aggregate

Task: `c2-4-register-the-export-guard` · 2026-12-15 · branch
`plan/c2-4-register-the-export-guard` · worktree
`C:\Users\kevin\fc-work\c2-4-register-the-export-guard`.

The row's acceptance, verbatim: *`node tools/gate-sdk-export.mjs` exits 0 (it exits 1 at
base: no sdk-export entry in `tools/checks.mjs`); one entry is added to `tools/checks.mjs`
with `needs: ['chrome']` whose summary regex matches `export: N/N checks pass` with a
minimum of 26; `node tools/checks.mjs --only sdk-export` reports it ok on a machine with
Chrome and SKIP naming chrome on one without; a deliberately wrong pinned `htmlSha256` in
`spec/sdk/export-goldens.json` makes that entry red.*

## What landed

One entry in `tools/checks.mjs`, after `sdk-mcp`, registered like the five SDK guards
before it - the guard's own summary re-used rather than its cases restated, plus a floor
so a silent or `0/0` run fails here too:

```js
{ name: 'sdk-export', cwd: ROOT, run: 'node spec/sdk/export-test.mjs', min: 26,
  needs: ['chrome'], expect: same(`export: (\\d+)/\\1 checks pass`) },
```

No new guard was written, no other declared file changed, no version was written.

## Acceptance 1: the gate fails at base and passes here

At base (`tools/checks.mjs` without the entry):

```
node tools/gate-sdk-export.mjs
gate-sdk-export: tools/checks.mjs has no sdk-export entry for node spec/sdk/export-test.mjs with min 26 and needs chrome
# exit 1
```

After the edit:

```
node tools/gate-sdk-export.mjs
...
export: 26/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; 2 documents opened in headless Chrome offline, 2 browser warning(s)
gate-sdk-export: OK
# exit 0
```

## Acceptance 2: the aggregate reports it ok

```
node tools/checks.mjs --only sdk-export
check            detail
sdk-export     ok    4.0s

1 passed · 0 failed · 0 skipped of 1
# exit 0
```

## Acceptance 3: SKIP naming chrome without a browser

`findChrome()` in `tools/chrome-path.cjs` was made to see no Chrome by a throwaway
preload that clears `CHROME` and reports the browser paths absent (no repository file
touched):

```
node --require <tmp preload> tools/checks.mjs --only sdk-export
check            detail
sdk-export     skip  needs chrome

0 passed · 0 failed · 1 skipped of 1
# exit 0
```

## Acceptance 4: a wrong pinned htmlSha256 makes the entry red

`spec/sdk/export-goldens.json` had its first pinned `htmlSha256` zeroed in place, the
entry run, then the file restored byte-for-byte:

```
node tools/checks.mjs --only sdk-export
--- sdk-export · exit 1
    FAIL pin/both pinned examples still export to their pinned bytes: examples/pong.fc: html hash moved (10292 bytes, pinned 10292)
    ...
    export: 25/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; ...

check            detail
sdk-export     FAIL  exit 1

0 passed · 1 failed · 0 skipped of 1
# exit 1
```

`git status --short` after the restore shows only `M tools/checks.mjs`, and a re-run
`node tools/checks.mjs --only sdk-export` is green again (exit 0).

## Not done, and why

- No bare `node tools/checks.mjs` run: the entry's selection and summary are proven
  above, and the rest of the aggregate is unchanged by one appended array element.
- No merge, no push, no version bump (the repository states none).

## What is now fragile

- **The floor is 26.** A legitimate new check passes (floor, not equality); an accidental
  loss turns the entry red only below 26, the same trade the other SDK entries make.
- **The regex is anchored on the guard's exact summary prefix** (`export: `). Renaming the
  summary line without updating this entry fails as "no summary line", never a silent pass.
- **The entry declares `needs: ['chrome']` on purpose**: without a browser the aggregate
  SKIPs rather than running a guard that exits 2 on half an acceptance.
