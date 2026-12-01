# Evidence — the checks gate is green on this machine, without loosening anything

Task: `the-checks-gate-is-green-on-this-machine` · 2026-12-01 · branch
`plan/the-checks-gate-is-green-on-this-machine`.

## What was broken

Measured on this machine, before the change, in the way the task names them:

| Check | Observation |
|---|---|
| `spike-golden` | `cd spec/port/spike && node visual-golden.mjs` → `Error: no #result in DOM; chromium stderr: ` (empty) |
| `class-e2e` | `node tools/class-e2e.mjs` → 13/14, `FAIL student joins with code + display name — {"code":"TEST01","note":"Teacher: Teach · 0 students", …}` — 3 runs of 3 |

`node tools/checks.mjs` in this worktree reported `8 passed · 1 failed · 22 skipped of 31` because a
git worktree carries none of the gitignored prerequisites. They were supplied for the measurement the
same way a developer checkout has them: the wasm built from this worktree's source
(`cargo build --release --target wasm32-unknown-unknown`, 9.6 s), and `node_modules/` for the root,
`apid/` and `huntd/` copied from the main tree (identical lockfile content, 2.2 MB + 149 KB + 17 MB).
Nothing in that is a tracked change.

## Root cause 1 — chrome 157 on Windows writes nothing for `--dump-dom`

The page is fine; the capture mechanism is not.

```
$ "C:/Program Files/Google/Chrome/Application/chrome.exe" --version
Google Chrome 157.0.8103.79

$ chrome --headless=new --no-sandbox --disable-gpu --dump-dom about:blank
(exit 0, zero bytes on stdout, zero bytes on stderr)
```

Repeated with a fresh `--user-data-dir`, with the versioned 157 directory, and on the page itself:
always exit 0 and an empty stream, so the old scraper never saw `<pre id="result">`. The same browser
driven over CDP works (`/json/version` → `Chrome/157.0.8103.79`) and returns the page's 22 hashes.

**Fix** (`spec/port/spike/visual-golden.mjs`): launch chrome with `--remote-debugging-port=0`, read
the chosen port from the fresh profile's `DevToolsActivePort`, navigate, and read `#result` through
`Runtime.evaluate` until it stops saying `pending`. That keeps the assertion identical — the page
must produce the hash object — and only stops trusting a stream this browser does not write. A page
that never produces `#result` still throws (`the page never wrote #result`), so the guard is not muted.

## Root cause 2 — the harness drove a browser an earlier run had left behind

`chrome.kill()` on Windows reaches the launcher process, not the browser. Every `class-e2e` and
`ui-check` run left a live headless chrome behind, and the next `class-e2e` bound nothing on its
fixed port 9334: its own chrome exited, `/json/list` answered from the stale browser, and that
browser still held the previous run's `localStorage` — `class = {code:"TEST01"}` — so the app booted
straight into the class instead of the join form.

Observed directly for the leftover of a prior run:

```
ProcessId 1168232
"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new … --remote-debugging-port=9334
  --user-data-dir="C:\Users\kevin\AppData\Local\Temp\fc-cls-8j50S0" …
```

and in a temporary CDP request log of a failing run (`tools/_dbg-class-e2e.mjs`, deleted afterwards):

```
REQ+33   GET /index.html
REQ+70   GET /api/class/enabled
REQ+106  GET /api/class/TEST01        <- before any click: the app resumed the remembered class
...
(no POST /api/class/join at any point)
```

The join form was never rendered, so the typed code/name went nowhere and the first UI check reported
a student who never joined.

**Fix** (`tools/class-e2e.mjs`): `--remote-debugging-port=0` plus the port the browser reports in its
own fresh profile, so a foreign browser can never be attached to; and `Browser.close` over CDP in the
cleanup, because the launcher handle is not the browser. The check that failed keeps its exact
assertion (the joined view must name the student); only the browser it talks to is now certainly its own.

## The gate, after the change

```
$ node tools/checks.mjs --strict
tokenize ok · ast ok · exec ok · draw ok · examples ok · dump-vars ok · frames ok · smoke ok
mp-smoke ok · shape ok · err ok · transpile ok · embed ok · core-copy ok · mirror ok · fuzz ok
heal ok · wasm-doc ok · learn-recipes ok · reference-docs ok · release-check ok · a11y ok (9.5s)
visual-golden ok (15.8s) · visual-golden-cvd ok (15.8s) · spike-golden ok (2.7s)
huntd-limits ok (2.4s) · ui-check ok (49.6s) · class-e2e ok (12.7s) · share-e2e ok (1.2s)
api-e2e ok (1.2s) · app-api-e2e ok (13.7s)

31 passed · 0 failed · 0 skipped of 31        exit 0
```

Nothing was relaxed to get there:

```
$ git diff --name-only
spec/port/spike/visual-golden.mjs
tools/class-e2e.mjs

$ git diff tools/checks.mjs
(empty)
```

The check list, every `expect` regex, every `needs` entry and every `min` are byte-identical to the
base commit; no check is skipped (0 skipped under `--strict`, which fails on a skip).

## The two harnesses on their own

```
$ cd spec/port/spike && node visual-golden.mjs
…
22/22 examples pixel-identical (real 128x128 canvas · SHA-256 RGBA · 30 frames · seed 0 · idle)
$ echo $?
0

$ node tools/class-e2e.mjs        (3 consecutive runs)
14/14 classroom end-to-end checks pass      (each run; 0 chrome processes left with an fc-cls- profile)
```

`spike-golden` inside the gate takes 2.7 s (the python static server plus one headless chrome);
`class-e2e` 12.7 s. Neither leaves a browser behind — checked after each run with
`Get-CimInstance Win32_Process -Filter "Name='chrome.exe'"` filtered on `fc-cls-` / `fc-vg-`: count 0.

## Limit worth knowing

`tools/ui-check.mjs` has the same lifecycle defect (`chrome.kill()` only, no `Browser.close`) and leaves
a headless chrome on port 9370 after every run. It is outside this task's declared files, so it is not
changed here; it does not affect the gate (it passed in both runs above), but the leak is real and
reported for whoever next touches that harness.
