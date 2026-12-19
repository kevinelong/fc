# Evidence — rattle-compiler-ideas

Task: `rattle-compiler-ideas` · 2026-12-19 · branch `plan/rattle-compiler-ideas`
· worktree `C:\Users\kevin\fc-work\rattle-compiler-ideas`.

Row acceptance: `node tools/row-rattle-ideas-check.mjs` must exit 0:
`docs/RATTLE-IDEAS-2026-12-19.md` exists, cites
https://github.com/anthropics/rattle, summarises at least four concrete Rattle
ideas (contracts/requires/ensures, AnTT/dependent proofs, verified
compiler/backends, fast incremental compilation, formal x86/Linux model, threat
model/trusted base, agent skills), and gives at least three fc-actionable ideas
ranked by cost with a clear recommendation of what to adopt, what to borrow
lightly, and what not to copy.

## What changed

| File | Change |
|---|---|
| `docs/RATTLE-IDEAS-2026-12-19.md` | New dated study note: seven concrete Rattle ideas, what is mismatched for fc, six fc-actionable ideas ranked by cost with adopt / borrow lightly / not copy verdicts, references |
| `docs/STATUS.md` | Top entry recording the note and its gate |
| `docs/evidence/rattle-compiler-ideas.md` | This evidence file (bookkeeping) |
| `notes/2026-12-19-rattle-compiler-ideas-worker.txt` | Turn notes |

`tools/row-rattle-ideas-check.mjs` was already present and base-failing; it was
not changed. No language, runtime, compiler or product code was touched.

## Sources read

Fetched 2026-12-19 from https://github.com/anthropics/rattle (main):
top-level `README.md`, `rattle/README.md`, `rattle/docs/GUIDE.md`,
`rattle/docs/THREAT_MODEL.md`, `antt/README.md`, `x86-model/README.md`,
`skills/rattle/SKILL.md`, `skills/antt/SKILL.md`.

## Measured

- Base failure before writing the note:
  `node tools/row-rattle-ideas-check.mjs` -> exit 1,
  `FAIL - docs/RATTLE-IDEAS-2026-12-19.md does not exist`.
- After writing the note:
  `node tools/row-rattle-ideas-check.mjs` -> exit 0,
  `row-rattle-ideas-check: OK (7 ideas, 19 ranked items)`.
- Compile-speed measurement backing the "do not copy incremental compilation"
  recommendation (Node, this worktree, parse + transpile to Python via
  `spec/lang/fc-core.mjs` + `spec/port/spike/transpile.mjs`, 50 warm iterations
  per file over 108 `.fc` files in `spec/corpus` + `examples`):
  median **0.049 ms** per program; slowest **0.75 ms** (`examples/cycles.fc`,
  4522 bytes). Whole-program recompilation is already far below any cache
  overhead, so `.dev`/`--watch` machinery has no payoff.
