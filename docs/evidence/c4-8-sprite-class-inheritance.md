# c4-8-sprite-class-inheritance - evidence

Feature: sprite classes with single inheritance.

Syntax implemented in the language core (`index.html`, `spec/lang/fc-core.mjs`,
`spec/port/spike/fc-core-record.mjs`):

```
class enemy extends sprite { hp: 3, behavior: chase }
class boss extends enemy { hp: 30 }
e is enemy
b is boss
e2 is enemy { hp: 9 }
b2 is boss { hp: 50 }
```

- Parser: `class <name> extends <base> { field: value, ... }` produces a `class_def`
  node; a bare class name or class name followed by `{ ... }` in an expression produces
  a `class_instance` node. Class names are pre-scanned so `e is enemy` is not parsed as
  a variable reference.
- Runtime: `class_def` registers the class; `classDefaults` resolves `sprite` to
  `{x: 0, y: 0}` and recursively merges base fields then subclass fields left-to-right;
  instance fields are evaluated and assigned last so they win. A bare word in a class
  default (`behavior: chase`) evaluates to its own name as text. Cyclic inheritance is
  diagnosed instead of recursing forever.
- Transpiler/code panel: `class_def` emits `class enemy(sprite):` with fields in
  Python/GDScript, `class enemy extends sprite { ... }` in JS, `class enemy : sprite` in
  C#, and a labeled comment in Lua. `class_instance` emits `enemy(...)`. The
  FC-TRANSPILE region in `index.html` is byte-identical to `spec/port/spike/transpile.mjs`.
- Documentation: `LANGUAGE.md` gains a "Sprite classes" section and drops classes from
  "What's NOT supported"; `README.md` lists sprite classes in "What it has".
- Guard: `tools/row-sprite-class-check.mjs` is registered in `tools/checks.mjs` as
  `sprite-class`.

## Measured (2026-12-18, in this worktree)

- `node tools/row-sprite-class-check.mjs` -> exit 0:
  `row-sprite-class-check: OK - sprite classes parse, inherit fields, instance overrides win, transpiler/code panel mirror class shape, checks.mjs registers the guard`
- `node tools/checks.mjs --strict` -> exit 0:
  `48 passed - 0 failed - 0 skipped of 48` (includes `sprite-class`, `shape`,
  `transpile`, `embed`, `core-copy`, `sdk-export`, `visual-golden`,
  `visual-golden-cvd`, `spike-golden`).
- `node tools/core-copy-check.mjs` -> `core-copy-check: OK` (15 shared declarations in
  fc-core.mjs, 14 in fc-core-record.mjs).
- `cd spec/port/spike && node transpile-embed-check.mjs` ->
  `transpile-embed-check: OK` (728 lines identical).
- `cd spec/port/spike && node shape-diff.mjs` -> `shape-diff: 151 programs -
  108/111 node types exercised - 248/259 fields exercised - 17 shape cases ... OK`;
  `shape-golden.json` re-pinned to acknowledge the two new uncovered node types
  (`class_def`, `class_instance`).
- `cd spec/port/spike && node transpile-diff.mjs` -> `transpile-diff: OK - 108
  programs, all five languages identical to golden` (existing corpus unaffected).
- `node spec/sdk/export-test.mjs --update` then `node spec/sdk/export-test.mjs` ->
  `export: 26/26 checks pass`; `spec/sdk/export-goldens.json` re-pinned the two
  `transpilerSha256` values after the deliberate transpiler change (html hashes and
  bytes unchanged).
- Extra edge-case run: an instance field overriding a class field (`a.hp is 7`),
  subclass adding a field (`speed: 2`), inherited `x`/`y` at 0, distinct instance
  objects, and a cyclic `class a extends b / class b extends a` producing
  `Line 3: class a inherits from itself` without throwing.
