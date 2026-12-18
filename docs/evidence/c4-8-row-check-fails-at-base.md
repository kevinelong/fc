# Evidence: c4-8-row-check-fails-at-base

Date: 2026-12-17. Branch: plan/c4-8-row-check-fails-at-base (worktree of C:\Users\kevin\fc).

## What was added

`tools/row-sprite-class-check.mjs`, the acceptance command named by
`docs/rows/c4-8-sprite-class-inheritance.json`. It parses and runs
`class enemy extends sprite { hp: 3, behavior: chase }`,
`class boss extends enemy { hp: 30 }`, and instances (`e is enemy`,
`b is boss`, `e2 is enemy { hp: 9 }`, `b2 is boss { hp: 50 }`), checking
inherited fields, instance overrides, the Python/JS transpiler output, the
inlined code-panel transpiler in `index.html`, and registration in
`tools/checks.mjs`.

## Measured at base

```
$ node tools/row-sprite-class-check.mjs
row-sprite-class-check: FAIL - rt.vars.e is not an object (got undefined)
exit=1

$ node tools/gate-c4-8-row-check.mjs
gate-c4-8-row-check: OK - tools/row-sprite-class-check.mjs exists and exits 1 at base
gate exit=0
```

The check fails at base because spec/lang/fc-core.mjs has no class system yet
(`class` is not parsed as a declaration and instances are undefined).

## Scope

Only `tools/row-sprite-class-check.mjs` is added under the row's declared
files. No feature code changed.
