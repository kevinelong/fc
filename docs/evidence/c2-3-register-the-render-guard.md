# Evidence - Register the render guard in the aggregate

Task: `c2-3-register-the-render-guard` · 2026-12-04 · branch
`plan/c2-3-register-the-render-guard` · worktree
`C:\Users\kevin\fc-work\c2-3-register-the-render-guard`.

The row's acceptance, verbatim: *`node spec/sdk/render-test.mjs` passes alone (34/34,
exit 0); one entry is added to `tools/checks.mjs` whose summary regex matches
`render: N/N checks pass` with a minimum of 34, and `node tools/checks.mjs --only
sdk-render` reports it ok; a deliberately wrong pinned draw hash in
`spec/sdk/render-goldens.json` makes that entry red.*

## What landed

One entry in `tools/checks.mjs`, registered the same way as the three SDK guards before
it (`sdk-cli`, `sdk-scenario`, `sdk-trace`) - the guard's own summary re-used rather than
its cases restated, plus a floor so a silent or `0/0` run fails here too:

```js
{ name: 'sdk-render', cwd: ROOT, run: 'node spec/sdk/render-test.mjs', min: 34,
  expect: same(`render: (\\d+)/\\1 checks pass`) },
```

No new guard was written, no other file changed, no version was written.

## Acceptance 1: the guard passes alone

```
node spec/sdk/render-test.mjs
render: 34/34 checks pass - 1 surface, 2 envelope, 6 goldens, 3 frames, 6 strict,
5 png, 2 scenario, 6 cli, 1 determinism, 2 safety
# exit 0
```

## Acceptance 2: the aggregate reports it ok

```
node tools/checks.mjs --only sdk-render
check            detail
sdk-render     ok    0.8s

1 passed · 0 failed · 0 skipped of 1
# exit 0
```

`node tools/checks.mjs --list` now names `sdk-render`, so `--only sdk-render` selects it by
exact name as the runner's matching requires.

## Acceptance 3: the entry is red when the pin is wrong

`spec/sdk/render-goldens.json` was mutated in place (first pinned draw hash's body zeroed,
leaving the `2de7570b` prefix), the check run, then the file restored byte-for-byte:

```
node tools/checks.mjs --only sdk-render
--- sdk-render · exit 1
    FAIL goldens/shapes: engine == pinned == render at frame 0: the engine drifted from
    the pinned hash: 2de7570b656d70768b9b0254cc09ca2f7940548157d956407fb7ae38db1809a4
    != 2de7570b00000000000000000000000000000000000000000000000000000000
    render: 33/34 checks pass - ...

check            detail
sdk-render     FAIL  exit 1

0 passed · 1 failed · 0 skipped of 1
# exit 1
```

`git status --short` after the restore shows only `M tools/checks.mjs`, so the bite test
left the goldens untouched.

## Not done, and why

- No bare `node tools/checks.mjs` run was needed for this acceptance: the entry's
  selection and summary are proven above, and the rest of the aggregate is unchanged by one
  appended array element.
- No merge, no push, no version bump (the repository states none).

## What is now fragile

- **The floor is 34.** If `spec/sdk/render-test.mjs` legitimately grows a check, the entry
  keeps passing (floor, not equality); if it loses one by accident, the entry goes red only
  once the count drops below 34. That is the same trade the other three SDK entries make.
- **The regex is anchored on the guard's exact summary prefix** (`render: `). Renaming the
  harness's summary line without updating this entry turns the check into a "no summary
  line" failure rather than a silent pass - the intended direction.
