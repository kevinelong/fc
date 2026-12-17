# c4-1-csharp-target — C#/Unity compiler target

Row: `docs/rows/c4-1-csharp-target.json`
Date: 2026-12-17

## What changed

- `spec/port/spike/transpile.mjs`: added the `csharp` dialect to `fcTpDialect`
  (`//` comments, brace style, `;`, `Console.WriteLine`, `.Contains`, `.Add`,
  `.Remove`, `.Count`, `new[] { ... }`, `$"..."` interpolation) and a C# wrapper
  in `fcTranspile` that emits `using System;`, `class Program { static void Main()
  { ... } }` with `void <name>()` local methods for fc `to <name>` funcdefs.
  Unknown languages still fall back to Python as before; `csharp` no longer does.
- `index.html`: the inlined `FC-TRANSPILE` region was updated byte-identically
  (embed-check passes, 691 lines), the real-code panel gains a `C#` language
  button, and `COMMENT.csharp = '//'`.
- `spec/port/spike/dump-transpile.mjs` + `transpile-diff.mjs`: golden now records
  and diffs `csharp` as a fifth language (108 programs).
- `spec/port/spike/transpile-golden.json`: re-pinned via `node dump-transpile.mjs`.
- `spec/sdk/export-goldens.json`: re-pinned via `node spec/sdk/export-test.mjs
  --update`; `transpilerSha256` moved to
  `764c27eaca1788867bc0dc2d6d54ea6b9d873b8892c9dbf754d0ede9d6cff23c` for both
  pinned exports (html bytes/hashes unchanged since the JS output did not move).
- `tools/checks.mjs`: registered the `csharp-target` aggregate entry.
- `README.md`: real-code view and transpiler coverage lines mention C# as a
  read-only mirror.

## Measurements (run after the last edit)

- `node tools/row-csharp-target-check.mjs` -> `row-csharp-target-check: OK - C#
  target transpiles coin-quest and the panel offers C#` (exit 0).
- `node tools/checks.mjs --only transpile` -> ok (1 passed); `--only embed` -> ok
  (1 passed); `--only csharp-target` -> ok (1 passed); `--only core-copy` -> ok
  (1 passed).
- `node tools/checks.mjs --only transpile` detail: transpile-diff `OK — 108
  programs, all five languages identical to golden.`
- `node tools/checks.mjs --only embed` detail: `index.html inlined copy matches
  transpile.mjs (line endings ignored) (691 lines).`
- `node spec/sdk/export-test.mjs` -> `export: 26/26 checks pass` including pin
  check on both examples and 2 headless-Chrome offline opens.
- Sample of `transpile(parse(examples/coin-quest.fc), 'csharp')`: starts with
  comment header, then `using System;`, `class Program`, `{`, `    static void
  Main()`, `    {`, indented body with `Console.WriteLine`-style statements and
  `void screen_title() { ... }` local methods.

## Not done, and why

- None. No version was written; this repository states none.
