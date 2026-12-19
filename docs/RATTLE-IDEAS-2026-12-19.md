# Rattle ideas for fc — 2026-12-19

Source studied: **https://github.com/anthropics/rattle** (Anthropic's research
preview, Apache-2.0, accessed 2026-12-19). Files read there: top-level `README.md`,
`rattle/README.md`, `rattle/docs/GUIDE.md`, `rattle/docs/THREAT_MODEL.md`,
`antt/README.md`, `x86-model/README.md`, `skills/rattle/SKILL.md` and
`skills/antt/SKILL.md`.

Rattle is a Rust-like, dependently-typed systems language that aims to verify
programs end to end: source -> MIR -> executable -> bytes running on the target
processor. It is the opposite end of the scale from fc (a single plain-English
HTML fantasy console with three JS/Rust-WASM cores). The useful exchange is not
the type theory; it is how Rattle communicates obligations to a writer, what it
declares it trusts, and how it keeps the dev loop and the full check apart.

## What Rattle actually is (seven concrete ideas)

1. **Contracts: `requires` / `ensures`.** Functions carry AnTT propositions as
   pre- and postconditions (`requires { index < length self.now }`,
   `ensures { result ≡ specs.larger x y }`). Operators such as `+`, `a[i]` and
   `n as u8` generate proof obligations instead of runtime checks. Invariants and
   measures live beside the code (`proofs/Invariants.antt`).
2. **AnTT and dependent proofs.** Proofs are written in AnTT, a Cartesian cubical
   dependent type theory with a small rechecking kernel; the compiler turns
   contracts into goals and an elaborator/tactic layer (`omega`, `grind`,
   `simp`) discharges routine ones. Proofs cannot add axioms or weaken specs.
3. **Verified compiler and backends.** Proofs are about MIR, and each backend
   carries them to the executable bytes (`compiler/backend/refinement`). The
   compiler is self-hosted and bootstrapped from AnTT with byte-identical rebuild
   checks. The front end (source to MIR) is trusted, not verified.
4. **Fast compilation and incremental builds.** Goal: 10x faster debug builds
   than Rust, under 100 ms edit-to-binary in incremental mode. Practically:
   `bazel run //PKG:NAME.dev` rechecks only what changed and accepts
   `-- --only PREFIX`; `rattle build --unproved` skips proofs and supports
   `--incremental` and `--watch`; `proved = False` marks a rule unverified.
5. **A formal x86/Linux model.** `x86-model/` is an executable model of x86-64
   processors and Linux user processes in Lean and AnTT (x86-TSO memory, paging,
   interrupts, virtual machines); it boots Linux, runs GCC/Python/Doom, and the
   match with real hardware is tested, not proved.
6. **Threat model and trusted base.** `rattle/docs/THREAT_MODEL.md` states what
   a verified build guarantees, names every trusted component (AnTT kernel and
   cache, front end, definitions and library contracts, machine model, driver,
   bootstrap executable, Bazel/caches), and lists known holes (stale caches,
   custom axioms, editing during a build, misleading contracts, unlinked
   libraries). It also records that the front end has silently miscompiled
   programs.
7. **Agent skills.** `skills/rattle/SKILL.md` and `skills/antt/SKILL.md` follow the
   Agent Skills format: a short loop ("run after each edit; never guess a name:
   copy it"), an error-message -> fix table, "habits from Rust/Lean/Agda that
   fail", a what-to-copy table pointing at example folders, time-limit discipline,
   and an explicit anti-cheating rule: never weaken a contract, strengthen a
   `requires`, or set `proved = False` to get a pass.

## Too heavy or mismatched for fc (do not copy)

- **Proof checker and dependent types.** AnTT is a separate Rust project with its
  own kernel, Mathlib-scale libraries and a 4-6 hour bootstrap. fc is a teaching
  fantasy console whose programs are tens to hundreds of lines of English-like
  code; a proof obligation layer has no learner audience.
- **Verified compiler/backend refinement and the formal x86/Linux model.** These
  assume Rust-like semantics, x86-64 Linux only, Bazel, 32 GiB RAM and machine
  models measured in years of work. fc has three small cores and runs in a browser.
- **Bazel monorepo and package machinery.** fc deliberately has "no build step,
  no bundler" (`ARCHITECTURE.md`); adding a package registry or build graph would
  fight the product.
- **Rust-like syntax and linear/borrow rules.** fc's ownership and freshness live
  in the language's plain-English idiom; Rattle's surface rules are the wrong
  vocabulary.
- **Proving every operator.** fc's runtime checks and JS/wasm differential
  harnesses already pin behaviour without proof obligations.

## Ideas for fc (ranked by cost)

| Rank | Idea | Cost | Verdict | Concrete first step |
|---|---|---|---|---|
| 1 | **Error-message catalogue with cause and next step** (Rattle's open goals print the facts and the text to paste; its skill has a message -> fix table) | cheap | adopt | Write `docs/ERRORS.md` mapping each `Runtime.error(...)`/parser message to cause, example and fix; keep the existing "did you mean" guesses and add the offending value where cheap. Gate: an error-catalogue check that every literal error prefix in `spec/lang/fc-core.mjs` appears in the table. |
| 2 | **Trusted-base and assumptions note (threat-model shape)** | cheap | adopt | Add a short "What our goldens do and do not prove" section: `index.html` and `spec/lang/fc-core.mjs` are the oracle (byte-verified), the wasm core is a second engine, the frontend is trusted, corpus/fuzz coverage bounds parity. List known holes (e.g. the two JS cores' coverage vs wasm, canonical key-order goldens) and link `tools/core-copy-check.mjs` and `spec/port/spike/transpile-embed-check.mjs` as the enforced part. |
| 3 | **Agent skill / loop card for fc compiler work** | cheap | borrow lightly | Mirror Rattle's `SKILL.md` shape in a small in-repo card: the loop (`node tools/checks.mjs --only <name>` while iterating, `--strict` to finish), an error -> fix table, "where to copy from" (`examples/`, `spec/corpus/`), and Rattle's anti-shortcut rule restated for fc: never regenerate a golden or mute a guard to get a pass; change the golden only as a stated deliberate change with evidence. |
| 4 | **Contract-annotated conformance fixtures (`requires`/`ensures` as data)** | low-medium | borrow lightly | fc already has scenario assertions and golden outputs. Add an optional comment/fixture convention recording each construct's precondition and postcondition (e.g. `-- requires: list non-empty` / `-- ensures: add N to X raises count`) and have one harness check that annotated corpus cases exercise both sides. Scope: fixtures only, no proof checker, no language change. |
| 5 | **"Unverified fast path" vs full gate** | low-medium | not copy the machinery; keep existing | Rattle's `.dev`/`--unproved`/`--watch` exists because its full build proves a crate. Measured here on 2026-12-19: parse+transpile across 108 programs is a median **0.049 ms** per file and **0.75 ms** for the slowest (`examples/cycles.fc`, 4.5 KB), so a whole restart is already faster than a cache lookup. Do not add watch mode or compilation caches; only make sure the docs and skill card point at `tools/checks.mjs --only <name>` for the inner loop. |
| 6 | **Verified compiler / formal model / refinement** | very expensive | not copy | Mismatched scale and assumptions (x86-64 Linux, Bazel, proof assistant). The one transferable idea is already present: treat a reference interpreter/golden as the spec and diff every engine against it (`exec-diff`, `draw-diff`, `frames-run`, `fuzz`) - keep every new language construct represented in all three engines' corpus, as the sprite-class row exposed for wasm. |

## Recommendation

- **Adopt** (cheap, immediate): the error-message catalogue (1) and the
  trusted-base / assumptions note (2).
- **Borrow lightly**: the agent skill card (3) and contract-annotated conformance
  fixtures (4).
- **Do not copy**: proof checking, verified compilation, the x86/Linux model,
  Bazel monorepo layout, Rust-like linear types, and incremental/watch
  compilation machinery (5, 6) - fc's compile step is already sub-millisecond and
  its single-file, no-build design is a feature.

## References (fetched 2026-12-19)

- https://github.com/anthropics/rattle
- https://github.com/anthropics/rattle/blob/main/rattle/README.md
- https://github.com/anthropics/rattle/blob/main/rattle/docs/GUIDE.md
- https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md
- https://github.com/anthropics/rattle/blob/main/antt/README.md
- https://github.com/anthropics/rattle/blob/main/x86-model/README.md
- https://github.com/anthropics/rattle/blob/main/skills/rattle/SKILL.md
- https://github.com/anthropics/rattle/blob/main/skills/antt/SKILL.md
