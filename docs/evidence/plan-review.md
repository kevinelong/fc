# Evidence — owner review of `docs/PLAN-agent-worker-platform.md`

Task: `plan-review` · 2026-12-02 · branch `plan/plan-review` · reviewed tree `f84a517`
(`origin/main`, 2026-12-02). Line numbers are those of that tree.

## What this review is

A code-grounded review of the plan, not an approval. The row's acceptance is Kevin's read
and decision, so the row stays BLOCKED until he answers the question at the end. This file
is the evidence the decision needs: every factual claim checked against the tree, every
Phase 0 defect located in code, and the five text changes the plan needs before Gate 1
opens C1.1.

## Verdict

The plan's factual claims hold: every listed path exists, the Phase 0 defects are real and
where the plan says they are, and the read-only surface it wants (validate, repair, run)
maps onto seams that exist. Direction unchanged. Five places in the text must change
before Gate 1, none of which invalidates the plan.

## Checked, and true

| Plan claim | Evidence |
|---|---|
| Paths in the "Where the plan and code live" table | All exist: `spec/lang/fc-core.mjs`, `spec/port/spike/fc-core-record.mjs`, `spec/port/spike/src/lib.rs`, `spec/heal/validate.mjs`, `spec/heal/healer.mjs`, `tools/checks.mjs`, `tools/core-copy-check.mjs`, `tools/app-api-e2e.mjs`, `tools/api-e2e.mjs`, `tools/ui-check.mjs`, `apid/server.js`, `huntd/server.js`, `tools/huntd-limits.mjs`, `tools/release-check.mjs`, `docs/AGENT-WORKER-WORKLOG.md` |
| New paths do not collide | `sdk/`, `spec/sdk/`, `tools/sdk-e2e.mjs` are absent; the plan creates them |
| Sources of truth exist | `README.md`, `PHILOSOPHY.md`, `LANGUAGE.md`, `spec/SEMANTICS.md`, `spec/CONFORMANCE.md`, `spec/WASM.md`, `REMOTE-AGENT-GUIDANCE.md`, `docs/HANDOFF.md`, `docs/OPEN-QUESTIONS.md` |
| `tools/checks.mjs` is the aggregate and takes `--strict` / `--full` | `tools/checks.mjs:95-100` parses both; `:163-168` exits 1 on any SKIP under `--strict` |
| Baseline `cdf11fc` is real and is the 47-commit point | `git cat-file -t cdf11fc` = commit, dated 2026-11-05 13:54 -0800, ancestor of `origin/main`; `git rev-list --count 9c9873f..cdf11fc` = 47 (worklog's "47 commits behind") |
| Diagnostics are human strings, machine codes need mapping | `spec/heal/validate.mjs:16-25` returns `{ ok, runs, lintIssues, error }`; `spec/heal/healer.mjs` exports `lint`, `heal`; no stable codes today |
| A statement trace already exists, with a limit and a truncation flag | `index.html:4586` and `spec/lang/fc-core.mjs:3580` cap at 6000 events; `index.html:5975` reports `truncated` |
| A draw-op pipeline and pinned goldens already exist | `index.html:7239` `paint(cmds)` replays recorded ops; spike `draw-diff.mjs`, `frames-run.mjs`, pixel goldens |
| A standalone export already exists | `index.html:8123` `buildExportHtml`; documented limits in `docs/PLAN-runnable-export.md` |
| The C-units really are gated on this row | `docs/rows/*.json` form one chain: c1-1 → plan-review, c1-2 → c1-1, … c3-2 → c3-1 |
| Hosted mutations are out of scope and gated elsewhere | plan's Q1/Q2 match `docs/OPEN-QUESTIONS.md:9-10,16,48` |

Note: this worktree has no `docs/PLAN.json` (removed from tracking in `50e7684`) and no
`docs/RESUME.md`; the generated index is a view of `docs/rows/`, and `docs/HANDOFF.md` is
the state note. The brief's file list is one commit stale, not the plan's.

## Phase 0 defects, located in code

### R0.1 — room-cap refusal leaks a per-address slot

`huntd/server.js`: the per-address counter is incremented and `ws._ip` set at `:49-50`,
*before* the room-cap check at `:59` (`if (peers.size >= ROOM_CAP) { ws.close(4001, "room
full"); return; }`). The refusal `return`s before the `close` listener at `:85-88`, which
is the only place the counter is decremented. So every refused room join leaks one slot
permanently; repeated refusals exhaust `HUNTD_MAX_PER_IP` (default 40, `:20`), and a later
permitted join from the same address is refused 4002. `tools/huntd-limits.mjs` tests the
caps (sections 1-3) but never a refused join followed by a permitted one, so the defect is
untested — matching the plan's "likely files" and acceptance.

### R0.2 — a pre-pull local write can overwrite the cloud snapshot

`index.html`: `STORE.pull()` is called unawaited at `:1674`; `set()` queues the value
(`:1647`) and flushes the whole queue 800 ms later (`:1649`, `:1651-1657`); `pull()`
merges the cloud snapshot over `_mem` (`:1661-1669`) but never clears `_queue`. A
`save`/default write that lands before the pull resolves is therefore queued and POSTed
after it, replacing the freshly pulled cloud state with the pre-pull local value — while
the documented intent is "cloud wins at boot" (`:1639-1640`). `tools/app-api-e2e.mjs`
already covers the `/api/state` round trip (`:150-166`) and the app's `save` bridge
(`:197-205`), which is why the plan names it.

### R0.3 — a version mismatch in the deploy helper exits 0

`tools/deploy-fc-apk.sh`: a checksum mismatch already `die`s (`:92`), but the APK/sw
version comparison prints `WARNING: APK bundles versionCode $apk_ver but … advertises
$site_ver` and falls through to success (`:133-136`). The plan's requirement — a
version/artifact mismatch exits nonzero and leaves the target untouched — is therefore
true of the hash path and false of the version path.

## The five text changes Gate 1 needs

1. **Name the seed seam.** The contract's `seed` input has no documented route into the
   runtime, and hard constraint 5 makes byte-identical runs a promise. The route exists:
   the wasm core takes a seed (`spec/port/spike/src/lib.rs:1665,1771,1889` mulberry32;
   `:3308` `parse_exec_to_json(len, seed)`; `:3452` `parse_render(len, seed)`), and the JS
   harnesses install the *same* generator as `Math.random` before a run
   (`spec/port/spike/frames-run.mjs:13-19`). Measured: same source, native `Math.random`
   gave 664195 then 877891; with `Math.random = mulberry32(7)` both runs gave 11704.
   C1.2 must say: `seed` is that integer; the JS/oracle path installs `mulberry32(seed)`,
   the wasm path passes `seed` to `parse_*`; this is a seam, not a core change. Without
   the sentence, an implementer invents a second generator and the JS↔wasm differentials
   stop agreeing.
2. **Fix the adapter mapping.** C1.2 says "use the existing JS core for ordinary execution
   and the recordable oracle only where deterministic stepping requires it". Every frame
   operation requires exactly that stepping: `spec/lang/fc-core.mjs:4512` exports only
   `parse, Runtime, tokenizeLine, singularize, resolveColor`, with RAF/`performance`
   stubbed to no-ops (`:20-21`), while the oracle exports `__step, __CMDS, __setKey,
   __setMouse, __bindRT, __setNet` (`spec/port/spike/fc-core-record.mjs:4525`). Say
   plainly: validate/repair go through `spec/heal/`; run/trace/render/test go through the
   oracle's step harness. Also extend `tools/core-copy-check.mjs` (which today guards the
   three copies) to fail if `sdk/` ever grows a copy of the core.
3. **State the input vocabulary, and cut or seam `mouseMove`.** `__setKey(code, on)`
   indexes exactly `['up','down','left','right','space','a','b']` (`fc-core-record.mjs:35-
   36`); a name-based call proves it — `__setKey('right', true)` sets key
   `"undefined"`. And `__setMouse(x, y)` always sets `down = true` and `clicked = true`
   (`:40`), so a move cannot be expressed without a press on the JS side, while the wasm
   `set_mouse(x, y, down)` can (`frames-run.mjs` calls it with `1` then `0` around a
   click). Version 1 must either drop `mouseMove` (keep `mouseClick`) or authorize a
   narrow oracle seam; and the seven-name list is the key namespace, with anything else a
   schema error.
4. **Make the closeout runnable in a worktree.** The minimum closeout requires
   `node tools/checks.mjs --strict`, and the plan says a unit is not complete if
   prerequisites prevent it. Measured in this worktree: `{"chrome":true,"apid":false,
   "huntd":false,"wasm":false,"pw":false,"python":true}` — 22 of the 31 checks SKIP
   (14 need the built wasm, 3 need `playwright-core`, 1 needs huntd deps, 4 need apid
   deps), so `--strict` exits 1 before any SDK work starts. `docs/HANDOFF.md:56-63` and
   `docs/evidence/the-checks-gate-is-green-on-this-machine.md` already show the
   provisioning (build wasm; `cd apid && npm install`; `cd huntd && npm install`;
   `npm i playwright-core`), and the tolerant default plus `--only` for the touched
   guards is the workstation practice. Put that in the closeout, or every unit in a
   worktree is born incomplete.
5. **Pin the starting commit at Gate 1.** The plan's baseline is `cdf11fc`
   (2026-11-05); trunk is `f84a517` (2026-12-02), 16 commits later. The plan allows "or a
   later owner-approved commit", so Gate 1 should name the commit the implementer starts
   from rather than leave "the reviewed baseline" to a 16-commit-old tree.

Also worth one line each in the plan (not blocking): `runtimeVersion` must resolve to the
commit (this repository states no version — the driver's rule — so `git rev-parse` or an
explicit env var, with a stated fallback when git is absent); and the 6000-event trace cap
should be named as version 1's default so the CLI and the browser cannot disagree.

## What was measured, and what was not

Measured:

- `git cat-file -t cdf11fc`, `git merge-base --is-ancestor cdf11fc origin/main`,
  `git rev-list --count 9c9873f..cdf11fc` (47), `cdf11fc..origin/main` (16).
- The `have` object above, by a node one-liner over the same paths `checks.mjs:103-118`
  probes.
- Seeded vs native randomness, by driving `fc-core-record.mjs` for 6 frames on
  `x is random 1000000 … run game with draw`: native 664195 / 877891; `mulberry32(7)`
  11704 / 11704.
- The input seams: `__setMouse(64,64)` → `{"down":true,"clicked":true,"x":64,"y":64}`;
  `__setKey('right',true)` → `{"undefined":true}`; `__setKey(3,true)` → `{"right":true}`.

Not run: the aggregate suite. The 22-skip count follows from the needs lists and the
measured `have`; the 2026-12-01 evidence file recorded the same worktree shape as
"8 passed · 1 failed · 22 skipped of 31". Running it would add nothing to the review and
would start a browser and servers on the owner's desktop.

## Reproduce

```sh
git cat-file -t cdf11fc
git rev-list --count 9c9873f..cdf11fc
node -e "const fs=require('fs'),p=require('path'),R=process.cwd(),S=p.join(R,'spec','port','spike');console.log(JSON.stringify({chrome:!!require('./tools/chrome-path.cjs').findChrome(),apid:fs.existsSync(p.join(R,'apid','node_modules')),huntd:fs.existsSync(p.join(R,'huntd','node_modules')),wasm:fs.existsSync(p.join(S,'target','wasm32-unknown-unknown','release','fc_spike.wasm')),pw:require('child_process').spawnSync(process.execPath,['-e',\"require.resolve('playwright-core')\"],{cwd:R}).status===0,python:require('child_process').spawnSync('python3',['--version']).status===0}))"
grep -n "ipCount.set\|room full\|ws.on(\"close\"" huntd/server.js
grep -n "STORE.pull()\|_queue\[k\]\|setTimeout(() => this.flush" index.html
grep -n "WARNING: APK bundles" tools/deploy-fc-apk.sh
```

The randomness and input probes are a 20-line node script importing
`file:///…/spec/port/spike/fc-core-record.mjs` with `parse, Runtime, __CMDS, __step,
__setKey, __setMouse, __bindRT`; it is throwaway and was deleted after use.

## What is Kevin's to decide

Either accept the plan as it stands (the five changes above are improvements the
implementer can make in C1.1/C1.2 without changing the plan's direction), or write the
changes into the plan; C1.1 stays unclaimable until then. The one question this review
cannot answer for him: does version 1 keep `mouseMove` (and authorize the two-line oracle
seam), or restrict scripted input to keys and clicks?
