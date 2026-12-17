# Evidence - `list of 12 trees` names its sprites from the noun

Task: `c4-4-list-noun-auto-image` · 2026-12-17 · branch
`plan/c4-4-list-noun-auto-image`.

Acceptance, verbatim: `node tools/row-list-noun-check.mjs must exit 0:
`forest is list of 12 trees` and `party is list of 3 goblins` give their
sprites image 'tree' and 'goblin' from the singular noun after the count, an
explicit image always wins, an irregular plural (children) keeps the
placeholder, and `coins is list of 4 sprites` still infers 'coin' from the
list's own name`

## What changed

- `spec/lang/fc-core.mjs`, `spec/port/spike/fc-core-record.mjs`, `index.html`
  (identical code, verified by `core-copy-check`):
  - Parser: `list of N <noun> [{props}]` records `noun` on the
    `list_of_sprites` node (`tokens[3]` when it is a word before any `{`);
    empty string when no noun is given (`list of 4 sprites` keeps the old
    `noun: ''` only when the token is absent; `sprites` is stored as the noun).
  - Runtime assignment: the inferred image is the singular of `noun` when that
    singular is a built-in `SPRITES` entry; otherwise it falls back to the
    singular of the list's own target name (existing Q3 behaviour). Items with
    an explicit image are never overwritten (`item.image == null` guard).
- `tools/checks.mjs`: registered `list-noun` running
  `node tools/row-list-noun-check.mjs` (summary `row-list-noun-check: OK`).
- `LANGUAGE.md`: documented `list of N <noun>` auto-naming, the explicit-image
  override, the irregular-plural placeholder, and the `list of N sprites`
  list-name fallback.
- No version was written: this repository states none.

## Checks run

```
$ node tools/row-list-noun-check.mjs
row-list-noun-check: OK - noun auto-naming, explicit wins, irregular placeholder, list-name inference kept
# exit 0

$ node tools/core-copy-check.mjs
  fc-core.mjs: 14 shared declarations compared (3 known presentation differences skipped)
  fc-core-record.mjs: 14 shared declarations compared (3 known presentation differences skipped)
core-copy-check: OK — every shared declaration is identical code
# exit 0

$ node tools/checks.mjs --only list-noun
check            detail
list-noun      ok    0.1s
1 passed · 0 failed · 0 skipped of 1
# exit 0

$ cd spec/port/spike && for t in exec-diff.mjs dump-vars-diff.mjs shape-diff.mjs err-diff.mjs examples-diff.mjs transpile-diff.mjs; do node "$t"; done
Runtime exec: 85/85 match
23/23 examples: dump_vars (wasm) == runtime.vars (JS) after 20 frames
shape-diff: 151 programs · 108/109 node types exercised · 244/255 fields exercised · 17 shape cases (agreement + expected values) · OK
err-diff: 15 cases pinned · sweep 136 programs (4 report diagnostics) · OK
23/23 examples render bit-identical (JS vs wasm · draw ops · 30 frames · seed 0 · idle)
transpile-diff: OK — 108 programs, all five languages identical to golden.
```

## Scope note

The WASM engine's Rust parser (`spec/port/spike/src/lib.rs`) and its binary are
not declared by this row, so they were not changed; the row's acceptance and
the auto-naming implementation target the JS core copies (the browser fallback
and the headless oracles).
