# The c2-4 export-guard row names a base-failing gate

Row: `the-export-guard-row-names-a-base-failing-gate`, branch
`plan/the-export-guard-row-names-a-base-failing-gate`.

## What changed

`docs/rows/c2-4-register-the-export-guard.json`, `acceptance` field only:
its opening clause now names `node tools/gate-sdk-export.mjs` instead of
`node spec/sdk/export-test.mjs`. The `tools/checks.mjs` and `sdk-export`
prose, and every other field, are unchanged.

## Measured

At base (before the edit):

```
$ node tools/gate-sdk-export-row.mjs
gate-sdk-export-row: c2-4 acceptance does not start with node tools/gate-sdk-export.mjs
exit=1
```

After the edit:

```
$ node tools/gate-sdk-export-row.mjs
gate-sdk-export-row: OK
exit=0
```

`git diff -- docs/rows/c2-4-register-the-export-guard.json` shows only the
`acceptance` line changed; the JSON parses (`json ok`).
