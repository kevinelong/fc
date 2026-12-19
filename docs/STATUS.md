# Status — working through the plans

Running log, newest first. Each entry: what changed, the evidence that it works,
and the commit. Plans are marked in place (`✅ SHIPPED` / `⬜ remaining`) as they
complete; this file tracks the cross-plan view. Blocking decisions live in
[OPEN-QUESTIONS.md](./OPEN-QUESTIONS.md).

## 2026-12-19 — Rattle study note (rattle-compiler-ideas)

Wrote `docs/RATTLE-IDEAS-2026-12-19.md` from https://github.com/anthropics/rattle
(README, compiler README, GUIDE, THREAT_MODEL, AnTT README, x86-model README, both
`skills/*/SKILL.md`). Records seven concrete Rattle ideas and six fc-actionable
ideas ranked by cost: adopt a message -> fix error catalogue and a trusted-base /
assumptions note; borrow lightly an agent skill card and contract-annotated
conformance fixtures; do not copy proof checking, verified backends, the formal
x86/Linux model, Bazel, or incremental/watch machinery (measured parse+transpile:
median 0.049 ms, slowest 0.75 ms across 108 programs). Gate
`node tools/row-rattle-ideas-check.mjs` exits 0 (`7 ideas, 19 ranked items`).
Evidence: `docs/evidence/rattle-compiler-ideas.md`.

## 2026-12-14 — five AA rows recorded done, from the commits the trunk already carried

The store said `blocked` on aa-1..aa-5 with the note "committed on master 2026-12-10 but never recorded in the store".
That note was exact: the work was on `main`, the record was missing. Measured before recording: `git status` clean on
`main` at `a5e147f`, and `node tools/checks.mjs --strict` printed **38 passed, 0 failed, 0 skipped of 38** (148 s).

| row | commit | what it shipped |
|---|---|---|
| aa-1-screen-size-declaration | `4c310d3` | screen size: a program declares 320x240 and gets that logical screen |
| aa-2-image-assets-and-frames | `9de740b` (+ `56e4ccc`, `8a93a4d`) | PNG import and drawing at any size |
| aa-3-music-and-sound-files | `de1499f` | bundled Ogg, loop, switch |
| aa-4-save-load-and-name-entry | `10b7e78` | typed text and a small named save |
| aa-5-key-edges-timestep-and-seeded-rng | `5cbaa76` | seed, delta and key edges |

Each is `done` with its commit as `verified_commit` and the measurement above in its note. Still open: `aa-6` (pending,
its acceptance is a sentence rather than a command) and `c2-4-register-the-export-guard` (blocked - the merge broke
`node tools/checks.mjs --strict`, so it needs work, not a record).

## 2026-12-03 — the SDK CLI guard joins the aggregate (32 checks)

**(a) `spec/sdk/cli-test.mjs` was a guard no aggregate ran.** It proved stdin/file input, one JSON
document on stdout, and every exit-code path (21/21, exit 0), but nothing except a person typing
its path executed it, so a regression in `sdk/` could pass unnoticed. `tools/checks.mjs` now carries
one entry — `{ name: 'sdk-cli', cwd: ROOT, run: 'node spec/sdk/cli-test.mjs', min: 21 }` — with the
guard's own summary as the assertion; the guard's cases are not copied or reimplemented.

**(b) Measured, with the probes that make the entry bite.** `node tools/checks.mjs --only sdk-cli`
→ `sdk-cli ok`, `1 passed · 0 failed · 0 skipped of 1`, exit 0. A silent `cli: 0/0 checks pass`
summary fails with `0 cases (min 21)`; disabling the adapter (`sdk/index.mjs`) makes the guard fail
and the aggregate report `sdk-cli FAIL`, so the entry is not a rubber stamp. `--list` is 32 entries.
Evidence: `docs/evidence/c1-4-register-the-guard.md`. (this commit)

**(c) Count claims updated where this row declares them** — `CONTRIBUTING.md` and the
pick-up view in `docs/HANDOFF.md` now say 32. README's `31/31` is outside this row's declaration and
is left to the driver rather than written into a path the scope gate would block.

## 2026-12-01 — the checks gate is green on this machine again: two harnesses fixed, nothing relaxed

**(a) `spike-golden` never saw the page, because this Chrome writes nothing for `--dump-dom`.** The
harness scraped `<pre id="result">` out of `--dump-dom` output; Chrome 157.0.8103.79 here exits 0 with
an empty stream for every URL, including `about:blank`, with or without a fresh profile (the page
itself renders: driven over CDP it produces its 22 hashes). `spec/port/spike/visual-golden.mjs` now
drives the page over CDP — `--remote-debugging-port=0`, the port read from the fresh profile's
`DevToolsActivePort`, `#result` read through `Runtime.evaluate` until it stops saying `pending`. The
assertion is unchanged: a page that never writes `#result` still fails, as does `HARNESS_ERROR`.

**(b) `class-e2e` was driving a browser an earlier run had left behind.** `chrome.kill()` reaches the
launcher process on Windows, not the browser: every run left a live headless Chrome on the fixed port
9334, and the next run's own Chrome exited while `/json/list` answered from the stale one — whose
`localStorage` still held the class it had joined. The app then booted into the class view instead of
the join form, so the typed code/name went nowhere and the first UI check failed 3 runs of 3. A
temporary CDP request log showed a `GET /api/class/TEST01` 106 ms after navigation and no
`POST /api/class/join` at all. The harness now asks Chrome for a free port in its own fresh profile,
so it cannot attach to a foreign browser, and closes that browser with `Browser.close` (the launcher
handle is not the browser). Its assertions are unchanged; 3 consecutive runs are 14/14 and leave no
`fc-cls-` process behind.

**(c) `node tools/checks.mjs --strict` → 31 passed, 0 failed, 0 skipped.** `tools/checks.mjs` is not
in the diff: the check list, every `expect` regex, every `needs` entry and every `min` are identical
to the base commit, and 0 skipped under `--strict` means no guard stopped guarding. `spike-golden` on
its own prints `22/22 examples pixel-identical` and exits 0. Evidence, including the root-cause
measurements: `docs/evidence/the-checks-gate-is-green-on-this-machine.md`.

**Known, not fixed here:** `tools/ui-check.mjs` has the same `chrome.kill()`-only lifecycle and leaks
a headless Chrome on port 9370 per run. It is outside this change's declared files and does not affect
the gate; it is reported rather than silently carried.

## 2026-10-15 — the gaps this log still called open were already closed; a flaky classroom case fixed

**(a) Both "known gaps found (not yet fixed)" from the 2026-09-29 audit had been fixed already, and
this log was the only place still saying otherwise.** The two bullets are struck through in place,
with the date each one closed and the evidence behind it; the conclusions did not change, the record
did.

* **Dynamic colours (`draw … in shade`) resolve.** Q7 was answered on 2026-09-30 (🟢 in
  OPEN-QUESTIONS.md) and the implementation is in all four runtimes: a colour *variable* wins over the
  palette at every choke-point (`Runtime.colorOf` in `index.html`, `color_of` in the Rust core), and
  an unrecognised string falls back to white. Re-checked this turn **by value, not by parity** —
  `shade is dark green` + `draw rect … in shade` → `#008751` on *both* engines, `lit is "#ffec27"` →
  `#ffec27`, and the non-palette literal `dark orange` → the documented white fallback. No engine
  behaviour changed, because none needed to.
* **The pixel goldens cover all 22 examples, toys included.** `spec/golden-shots/` holds 22 pins and
  `tools/visual-golden.cjs` enumerates `examples/*.fc` — there is no hand-kept list that can fall
  behind — with `spec/golden-shots/cvd/` holding the matching 22 for the colourblind palette.

**(b) `class-e2e`'s first case was guessing when the launcher entry appears, and the full suite is
what caught it.** The case sampled `#lr-class`'s computed display 500 ms after a 1600 ms
post-navigation wait and required it to be visible; the app boots a 660 KB single file and only then
answers the flag-on probe, so under load the sample landed too early. It was the only red in a
`--strict` run (class-e2e 13/14, exit 1) while the same harness run on its own was 14/14 — a
load-flaky gate, the kind this repo refuses to keep. It now polls for the reveal with a 10 s budget
and still fails if the entry never appears, so the assertion keeps its teeth, and it is named for
what it asserts. Nothing else was red, so nothing else changed. (a182096)

**(c) `node tools/checks.mjs --strict` → 31 passed, 0 failed, 0 skipped.** Every prerequisite this
machine needs is present — built wasm, Chrome, `apid` and `huntd` `node_modules`, `playwright-core`,
`axe-core`, `python3` — so the local run says what CI's run says: no guard has quietly stopped
guarding. `.github/workflows/checks.yml` still installs exactly the set the checks declare in
`needs:`, which is what makes `--strict` mean something on the runner.

**(d) `fc-app`: the Play build's branch now carries `main` — it had been about to ship an old web
app.** The store build comes from `target-sdk-36` (STATUS (h): `main` plus the `targetSdk` 36 bump,
kept off `main` because Android 15+ edge-to-edge is a device-pass question), and that branch trailed
`main` by **13 commits**, so a build from it would have carried the 2026-10-12 bundle through the
device pass and on to Play. `main` is merged into the branch; `fc-app`'s README now says where the
store build comes from and how to keep the branch current (`git merge main`, then
`scripts/verify.sh`, with `scripts/bundle-check.sh` for freshness), and `DISTRIBUTION.md` says the
same in one paragraph. `fc-app`'s bundle was refreshed against this checkout in the same turn and its
APK/AAB rebuilt, because a refreshed tree makes the old artifacts stale by that repo's own rule —
`scripts/verify.sh`'s `diff -rq` over the artifact's asset tree is the check that says so.

**(e) The queues were re-read; nothing local is left both unblocked and undone.** Local work queue
items 1, 2, 4 and 7 were already closed, 3 closed here, 5 is a decision (keep the eight
non-verbs, with the reason pinned in `NON_VERBS`), and 6 is a decision rather than the prepared
build the item once claimed. Publishing the v4 build (Next actions 5) waits on access, not on a
decision — checked 2026-10-15: the served clone is `/home/kevin/codeonline` **on the codeonline.io
box** and no host on this workstation reaches it, so that command runs there; and the published v4
asset still embeds the 2026-10-12 bundle, so the artifact wants a rebuild rather than only a
`git pull` of the tree.

## 2026-10-14 — a test-and-infrastructure pass: the audit found the holes, the guards close them

**(a) The audit, against the repo's own documentation.** HANDOFF's guard table names fourteen
guards and the bug class each one exists for; all fourteen are wired into `tools/checks.mjs`, and
none is skipped in CI — every `needs` key (Chrome, playwright-core, apid, huntd, `python3`, the
built wasm) is installed by `.github/workflows/checks.yml`. Two real holes were found and closed,
and one documented path turned out to be exercised nowhere.

**(b) The three editor pages were audited by nothing.** `tools/a11y-check.mjs` covered six pages;
`map-editor.html`, `sound-studio.html` and `sprite-editor.html` are shipped pages too (the app's
forge buttons open them) and had no coverage at all. Adding them turned the guard red on its first
run: each editor had no `h1`, `map-editor` had two unlabelled `<select>`s, `sound-studio` an
unlabelled tempo range (axe: critical `label`), plus a title-only label and a sub-AA `#hint`. Fixed
in the pages; 42 → 63 checks, green. (a9ef990)

**(c) The `/api` literal list was one page wide.** `tools/app-api-e2e.mjs` pins the app↔server
contract by scanning for `/api/...` literals, but only in `index.html` — so a call added to any
other page was unaccounted for, and `tpos/index.html` already calls `/api/tpos/inquiry`, which the
list did not hold. The scan now covers all eleven shipped pages. Planting a literal in
`sprite-editor.html` turns it red (`unaccounted: /api/not-a-real-route`), verified and reverted.
(002a567)

**(d) `spec/WASM.md` has a guard now.** The ABI doc drifted from the core once (it specified a binary
command buffer the core never emitted, and `store`/`song`/`seed_store` appeared nowhere); the
2026-10-12 fix was a hand-reconciliation with nothing keeping it honest. `tools/wasm-doc-check.mjs`
checks both machine-readable directions — the `op` set emitted by `emit_cmd` equals the §3.2 table,
and every export the host calls is named — and it found one real omission on its first run
(`src_ptr`). Three falsifications bite (a doc-only op, a renamed export, an injected emitted op).
(d5faf0a)

**(e) A SKIP can no longer be green in CI, and `--full` is covered.** `checks.mjs` exits 0 on SKIP
by design, because a workstation legitimately lacks `playwright-core`/`apid`/`huntd`; CI installs
every prerequisite deliberately, so the workflow now runs `--strict` (a SKIP fails and names the
missing prerequisite) and adds a `--full --only fuzz` step, since the documented 2000-program path
was exercised nowhere. (9c91b6c, d462741)

**(f) README and CONTRIBUTING caught up with the suite.** Both still advertised the old size —
README said a clean checkout is "22/22", CONTRIBUTING "~90 s" — and neither mentioned
`--strict`; they now say 31 checks (~2 min), document `--strict` and that CI runs it, and
README also names the two new guards (page a11y, `spec/WASM.md`). No code changed: this is the
documentation half of the turn. (this commit)

Full suite after all of it: `node tools/checks.mjs --strict` → **31 passed, 0 failed, 0 skipped** —
the strict run is what makes that "0 skipped" mean no guard quietly stopped guarding.

Deliberately left alone: `tools/perf-check.mjs` (HANDOFF's rule — an absolute millisecond budget on
a shared runner measures the runner, so it stays out of the suite); the `tpos/` sub-project's own 20
pages (a separate product with its own docs, not covered by the page checks); and
`/.well-known/assetlinks.json` (a server-side nginx change, not a repo one).

## 2026-10-12 — relicensed to FSL, binaries moved to a public download page, and a golden that depended on the network

**(a) fc is source-available now, not MIT.** The repo, `fc-app` and the new download repo all
carry the canonical **Functional Source License 1.1** text (`FSL-1.1-MIT`, from
fsl.software): use, modify and redistribute freely for anything except a product or service
that competes with fc — internal use, non-commercial education and research, and client work
are all explicitly permitted — with each version converting irrevocably to MIT two years after
it is made available. Copies published before today were MIT and stay MIT for their recipients.
Consequences handled in the same change: `README` says it in plain language; the F-Droid plan
is now marked ruled out (FSL is not OSI-approved) rather than "there is no LICENSE file"; the
app footer links to the terms and the copy script bundles `LICENSE` into the packaged build, so
the Redistribution clause is satisfied with the binary; `apid` and `huntd` declare the license
in their manifests.

**(b) The download page is a separate public repo.** `kevinelong/fc-releases` holds the release
(APK, AAB, `SHA256SUMS.txt`), a user-facing README with the banner and install steps, and
`CHANGELOG.md`; this repository was made public alongside it, `fc-app` stays private. Before
the flip the whole history (274 commits) was scanned for secrets — clean; the only
credential-shaped file ever committed is `apid/.env.example`, all placeholders. The APK is now
fetchable with no token, so deploying it is a `curl` on the box rather than an scp from here.

**(c) One golden was pinned to a network state.** The suite failed once today with
`hunt.actual.png` written, and the pictures showed why: `hunt.fc` draws "connecting..." until
the room WebSocket handshake completes and "waiting for another hunter..." after, so the pinned
pixels depended on whether a real connection to `wss://codeonline.io/relay` beat the capture
window. Playwright does not route WebSockets, so aborting non-file requests could not fix it;
the capture now stubs `WebSocket` shut in its init script, which is what "offline" means for the
app. hunt's golden is re-pinned to that deterministic state (reviewed), the other 21 were
already network-independent, and `spec/golden-shots/*.actual.png` is gitignored so a failed
capture can never be committed. Three consecutive full golden runs: 22/22.

**(d) The v4 artifacts were rebuilt so the terms travel with the app.** `LICENSE` is now inside
the package and the app footer links to the terms; the release was republished under the same
versionCode 4 (which had not been deployed anywhere, so nothing was invalidated):
`app-release.apk` 49,526,430 bytes sha256 `088073bb…`, `app-release.aab` 49,214,659 bytes sha256
`d565ed89…`, 84 bundled web files. Verified by loading the APK's own extracted assets the way
the wrapper serves them: the launcher renders, the footer's license link is present, and every
request succeeds except `/api/...`.

**(e) The app↔server contract has a guard — and it found a real bug on its first run.**
`tools/app-api-e2e.mjs` boots the real apid with a seeded db, serves the repo through a proxy so
the app's relative `/api` calls reach it, and pins the contract: every `/api` literal in
`index.html` must be accounted for (a new call in the app fails the check until the list is
updated), an unknown route must answer 404 (the negative control that makes "not 404" mean
implemented), `/api/state` must refuse a POST without `X-CO` and drop a value over the 4KB cap,
`/api/auth/me` must answer 200 with the seeded user and 200/`user:null` anonymously, the gallery
must return `{games:[…]}`, and — in Chrome — `STORE.set` must reach `/api/state` and a fresh load
must pull it back. 13/13, no skips to hide behind (needs `apid`'s deps and Chrome).

The first version of that last check drove the `save` **verb** instead, which failed and led to a
finding worth the whole item: on the default (wasm) engine, `save` never reaches `STORE` at all,
so saved values do not survive a reload and never reach the cloud. The host's command dispatch
handles `sound`, `flash`, `shake`, `defsfx`, `net` and draw ops — there is no `store` case — and
the wasm keeps its value in its own `BTreeMap`. On `?core=js` the same program persists and mirrors
correctly, which is why no parity harness saw it: they compare the engines with each other. Written
up with a reproduction in HANDOFF's known gaps; the guard now pins the transport (which works)
and says why in a comment, so the verb leg can be restored when the ABI is fixed.
Also added here: `visual-golden-cvd` (the colourblind palette, pinned) and `spike-golden` (the
spike's pixel harness, which had been failing silently — see below), and `ui-check` grew
high-contrast + larger-text assertions, 82 → 84 checks.

**(f) Retention and deletion are verified, not just offered.** HANDOFF gates the classroom pilot
on "verify retention/deletion", and until now the only automated coverage was that delete buttons
exist in the teacher view. `class-e2e` seeds three classes — one idle 91 days, one idle 89, and
the live test class — then proves, by reading `db.json`: the 91-day class and its student work are
purged by the next classroom request (`purgeIdleClasses`), the 89-day one survives, a DELETE
without the CSRF header is refused and changes nothing, and a teacher DELETE really removes the
row. Two details that made the first attempt lie: apid's `save()` is debounced 50 ms (tmp file +
rename), so assertions poll the file; and the browser leg's own classroom calls run the purge
before the assertions start, so the seeded snapshot is taken at seed time.

**(g) The ten forms the audit repaired are taught now — and the teaching is tested.** Ten of the
forms the 2026-09-30 audit found "documented but never parsed by the wasm" (list `has`, user sprite
art, `clear` on a list, the toward-forms of `walk`/`face`, the direction forms plus `stop walking`,
one-line `and` chaining, the probability statements, `restore`, `when key is in [...]`, `forever`)
worked for nobody before that day and nothing showed them off. They are now ten complete HOW-TO
recipes on <codeonline.io/learn>: each a whole little program, in the page's own style. Verified by
running every one of the fourteen recipes on the JS core with five stepped frames, and kept that way
by a new suite check (`learn-recipes`) — the recipes are the snippets people copy, so they are
executable content and now tested like the engine's own material.

**(h) A Play-uploadable build exists, waiting on hardware.** Play's floor for new listings has
moved past `targetSdk` 34, so `fc-app`'s `target-sdk-36` branch (commit `4500417`) raises it to 36
and is built: `aapt` reports targetSdkVersion 36, minSdk 26, versionCode 4, signed with the same
key, and a `diff -rq` over both APKs' asset trees shows the bundled web app is byte-identical to the
published v4 — `AndroidManifest.xml` is the only file that differs, which makes the behavioural
delta exactly the edge-to-edge mode Android 15+ applies at 35+. That can push the on-screen D-pad
under the navigation bar, so it stays on the branch until TEST-MATRIX's must-do four pass on a real
device.

**(i) The wasm finally hands structured data to the host, so `save` persists and `song` plays.**
Both gaps shared one missing piece of ABI, and both are fixed (the earlier note here said it was
left undone on purpose — this is the same day, done as one change rather than two):

* `save` on the default engine now reaches the host. The wasm emits `{"op":"store",…}` on the
  same command buffer `sound`/`defsfx`/`net` already used, and the host's dispatch maps it to
  `STORE.set` — so a game's saved value lands in localStorage and `/api/state`, which it never did
  before (the value only ever lived in the wasm's own memory and died with the page).
* `song "x" is 120 "###"` emits `{"op":"song",…}` and the host calls `AUDIO.defineSong`, so user
  songs carry their notes across the ABI instead of playing by name only. `AUDIO.songs` is exposed
  so the fact is observable.
* The other direction needed a new export: the durable copy lives in the host, so `seed_store`
  takes a JSON snapshot and `Rt::new` applies it to every run — that is what makes `load` see a
  value saved in an earlier session. The seed carries localStorage as well as `STORE._mem`, since
  `STORE.get` falls back to localStorage and seeding only memory would have missed the common case.

Parity note: the JS core calls `AUDIO`/`STORE` in process, the wasm emits a command — delivery
differs by design, so `shape-diff` now filters host-effect ops (`sound`, `defsfx`, `net`, `store`,
`song`) instead of demanding identical command streams, and the *effect* is pinned instead by
three new `app-api-e2e` legs that run the real app on the wasm engine: the `save` verb reaching
`/api/state`, a fresh load's `load` seeing the earlier value, and a `song` reaching the audio
engine. Evidence: `app-api-e2e` 16/16, and the whole suite 26/26 with every differential and both
pixel sets unchanged (the command buffer is not compared by them; no golden needed re-pinning).

**(j) The command reference is now a guard, and it was hiding 22 undocumented verbs.** The page
every user is sent to for "how do I…?" had nothing testing it — and the learn page got a check
precisely because its snippets are copy-paste material. `tools/reference-check.mjs` extracts the
page's `COMMANDS` array, runs every example on the JS core with stepped frames, and requires every
verb in `LINT_VERBS` to appear in an *example* (matching prose would have been too weak: "walk with
the arrows" appears in a description while the `walk` verb itself was undocumented).

It found 22 verbs with no example at all: `say`, `flash`/`shake`, `emit`, `tween`, `restore`/`block`,
`else`, `walk`/`face`, `flee`/`flees`, `shoot`/`shoots`, `join`/`broadcast`, and `hide`. Ten new
entries cover the implemented ones (in the page's own categories, with a new "Debugging", "Effects"
and "Multiplayer" section), verified as they landed: **78/78 examples run clean, 49/49 implemented
verbs documented in an example**. The remaining eight — `start`, `spawn`, `hide`, `push`, `pull`,
`set`, `put`, `get` — parse to a bare call and do nothing, so they are *pinned with that reason*
rather than documented; that vocabulary drift is recorded in HANDOFF's known gaps.

**(k) Deploy safety is pinned, because two ways to break a deploy are invisible today.** The next
deploy is the interesting one — the site is a July snapshot, and the service worker is the
difference between "users get the new build" and "the PWA pinned me to a stale version" — so
`tools/release-check.mjs` now holds the parts that fail quietly:

* the worker's strategy: navigations go through `networkFirst`, sub-assets through
  stale-while-revalidate, caches are versioned, and `/fc.apk` + `/api/*` + non-GET are never
  intercepted. Every one of those is a one-token edit away from a stale PWA, and none was tested;
* every path in its precache list still exists (17 of them). The list tolerates misses by design
  (`.catch(() => {})`), so a renamed example simply stops being precached, silently;
* `fc-version.js` matches the newest published release, read from the releases API — the tag carries
  the versionCode the file should advertise. Bumping the version file before the APK is published
  is exactly the mistake DISTRIBUTION.md hand-warns about, and it now fails a check instead
  (verified by tampering: versionCode 9 against the published 4 fails).

Deliberate choice: an unreachable API is a *failure*, not a skip — the repo's rule is that a check
which cannot run must not look like it passed.

**(l) A security pass over `apid` and `huntd`, with the findings that mattered.** Both are public
and kid-facing, and neither had been read as an attack surface. Done by trust boundary (the record
is now `docs/SECURITY.md`, which lists every control, where it lives, and the deliberate open items):

* **Verified, not assumed:** sessions (32 random bytes, `HttpOnly; Secure; SameSite=Lax`, TTL), the
  `X-CO` CSRF gate on every write, output encoding on the server-rendered `/s/<id>` page *and* the
  publish-side name whitelist, the poolroom `cid` path-traversal guard, auth limits (code TTL /
  attempt cap / resend cooldown, generate daily caps), generic error bodies with details to the log,
  no user-controlled URL fetched anywhere, and no secrets in 274 commits of history.
* **Fixed:** `npm audit` found one high-severity advisory on `nodemailer ≤ 10.0.5` (raw-option file
  read + SSRF, `resolveContent` bypass, addressparser DoS). None of those paths are reachable here
  (fixed recipient, no raw options, no attachments), but it is a runtime dependency: upgraded to
  `^10.1.0`, audit clean, and `api-e2e` + `app-api-e2e` re-run green on the new major.
* **Fixed, and it was a real hole:** the relay capped a *room* but nothing capped *connections* — a
  client could open sockets until the box ran out of memory or descriptors. `huntd` now enforces a
  total (400) and a per-address (40, generous enough for a classroom behind one NAT, tunable via
  `HUNTD_MAX_PER_IP`) cap, and `/healthz` reports clients and the caps in force.
* **New guard:** `tools/huntd-limits.mjs` spawns the real relay with tiny caps and proves each one —
  room full (4001), total cap (4002), per-address cap (4002), oversize message dropped, burst rate
  limited, closed sockets leaving no room or client behind, and healthz reporting the caps. 7/7.
  CI installs `huntd`'s deps so it runs there too.
  (Its first version had a bug of its own: it counted the relay's `join` message as payload, so the
  oversize assertion read a false failure — fixed to count only relayed `state` messages.)

**(m) The pages around the app got an accessibility audit — and needed one.** The app has shipped
accessibility work with partial guards, but the command reference, the tutorial, the teacher pages,
the projects and the privacy policy had never been looked at, and they are what a teacher prints and
a search engine indexes. `tools/a11y-check.mjs` now drives each of the six pages in Chrome with two
layers: axe-core (serious/critical only) when it is installed, plus a dependency-free structural
pass — `lang`, exactly one `h1`, no skipped heading levels, `alt` text, labelled controls,
discernible link and button text.

It found, on the first run:

* **101 unlabelled controls**: the 78 editable example `textarea`s on the reference page and 22 on
  the tutorial are generated in JS with no accessible name, so a screen reader announced "edit text,
  blank" for every example; the reference's search box was unlabelled too. Each now carries an
  `aria-label` built from the example's own title (and "Search the command reference").
* **Contrast below AA on four pages**: the shared `--muted` brown (`#8a7340`) is 4.13:1 on the page
  background and 3.92:1 on panels (needs 4.5:1), and the reference/tutorial footers used `#6a6a8a`
  at 3.79:1. Now `--muted: #a08a55` (5.6:1) and `#9aa3b2` (7.7:1) — the same warm-grey family, so
  the pages look the same and read better.

Result: **42/42** (six pages × seven checks). CI installs `axe-core` alongside `playwright-core` so
the engine half runs there too; without axe the structural half still runs and says so.

**(n) A performance baseline, measured rather than assumed.** Nothing noticed a frame-time
regression: the differentials prove the two engines *agree*, not that they are fast, and a hot path
can go quadratic without moving a single pixel. `tools/perf-check.mjs` parses each of the ten
heaviest examples once and then times every frame, on the wasm core (the default) and the JS core.

Baseline, 2026-10-12, 240 frames, wasm ms/frame: `sand` 1.67, `chaos` 0.88, `langton` 0.85,
`matrix` 0.21, `space-invaders` 0.17, `frogger` 0.11, `starfield` 0.08, `cycles` 0.04, `hunt` 0.02,
`coin-quest` 0.006 — the worst example uses a tenth of a 60 fps frame, and the wasm runs 0.8–1.3×
the JS core's cost. Recorded in HANDOFF's working notes so a future session compares against numbers
instead of a feeling.

It is deliberately **not** in `checks.mjs`: a millisecond budget on a shared CI runner measures the
runner, and a flaky perf gate is a gate people learn to ignore. The budgets are env-tunable
(`FC_PERF_BUDGET_MS`, `FC_PERF_RATIO_MAX`), and an impossible budget exits 1 — verified, so the
detector is known to bite.

**State at the end of 2026-10-12, for whoever restarts.** The suite is 30 checks and green in CI
(the last six runs, including Linux); `main` is clean and pushed; the release `v1.0.3-4` holds the
APK/AAB/sums in the public `fc-releases` repo; `fc-app` is on `main` with the `targetSdk 36`
candidate built on branch `target-sdk-36` (`4500417`) and waiting only on a device pass; WSL is shut
down (the wasm and APK toolchains are installed inside it, and `cargo` lives on the Windows side).
Locally-installed, gitignored, not committed: `fc/node_modules` (playwright-core, axe-core),
`apid/node_modules`, `huntd/node_modules`, `spec/port/spike/target/` and `rust-ast.json`. Nothing is
half-done and nothing is unpushed. What is left splits cleanly: the owner-gated list and the local
work queue, both in `docs/HANDOFF.md`.

## 2026-10-11 — the guard suite runs green, and fc ships as an APK again

**(a) The guard suite had been lying about its own prerequisites.** On a fresh clone — and
on all three CI runs since the workflow was added — `node tools/checks.mjs` failed three
checks, none of them for product reasons. `ast` diffed against `rust-ast.json`, which is
generated and gitignored, so it exited 2 wherever nobody had run `parse-ast.mjs` first.
`class-e2e` hardcoded the Windows Chrome path, so it passed locally and died on
ubuntu-latest, where Chrome is `/usr/bin/google-chrome`. `visual-golden` required
`playwright-core`, an undeclared local dependency, and its `MODULE_NOT_FOUND` was reported
as a check failure. Fixed: `ast` declares a `pre` step, every harness shares the new
`tools/chrome-path.cjs`, `visual-golden` declares `needs:['pw']` and SKIPs loudly, and
`checks.mjs` now prints a failing harness's own last lines — an exit code alone is what made
the CI failure blind. CI is green for the first time: 22/22 on Linux, pixel goldens
included, which meant installing `playwright-core` in the workflow and discovering that
Linux software-Skia pixels match the Windows-pinned goldens. (144f908)

**(b) Every root-relative link was dead inside the packaged app.** The Flutter wrapper
serves the bundle from `/assets/www/`, so `/docs/`, `/learn/`, `/teachers/`, `/projects/`,
`/privacy/`, the hero video `/learn/first-game.mp4`, `/icon-192.png`,
`/apple-touch-icon.png` and `/manifest.webmanifest` all resolved one directory too high —
six 404s measured in real Chrome serving the bundle the way the wrapper loops it back.
Every content link and asset on the root page is relative now, the five sub-pages use `../`
prefixes, and `/fc.apk` points at `https://codeonline.io/fc.apk`, which is the right target
from the site and from inside the app. Left absolute on purpose: `/api/...` (needs a server;
documented as unavailable offline) and the share links built from `location.origin` (a
hosted-origin decision, not a path rewrite). (d50e7ae)

**(c) fc ships again: versionCode 4, APK + AAB.** The published APK was a 2026-07-02
snapshot — 17 examples, `index.html` 578 KB, none of the September language work. The
bundle now carries the current app. Two packaging bugs surfaced only by building and then
inspecting the artifact: Flutter's asset directory entries are **non-recursive** and
`teachers/`, `projects/`, `privacy/` and `examples/thumbs/` were never declared, so those
pages and all 22 launcher thumbnails had been missing from **every** APK built so far; and
the copy script skipped `map-editor.html` (opened by the editor's forge button) and
`*.webmanifest`. Bundled web files: 56 → 83. Build host: WSL2 Ubuntu 24.04 with Flutter
3.47.7 natively (no Docker), which required Gradle 8.9 → 8.14.3, AGP 8.7.0 → 8.11.1, Kotlin
1.9.22 → 2.2.20 and compileSdk 34 → 36 — current Flutter enforces all four floors, so the
project's own documented `flutter:stable` Docker image would have failed too. `targetSdk`
stays 34 (raising it changes runtime behaviour and needs the device pass). `.gitattributes`
pins `*.sh`/`android/gradlew` to LF: a Windows checkout's `core.autocrlf=true` broke the
Gradle wrapper before Gradle started. Result: `app-release.apk` 49,518,572 bytes sha256
`2597d8bb…`, `app-release.aab` 49,206,706 bytes sha256 `2839e8bd…`, signed `CN=fc`, 83
bundled web files, aapt reports versionCode 4 / versionName 1.0.3. *(Both artifacts were
rebuilt on 2026-10-12 so the package carries the license — see the entry above for the current
sizes and hashes.)* Verified by extracting
the APK's own assets and loading them the way the wrapper does: the launcher renders and
every relative resource returns 200, with only `/api/...` failing. (fc-app 4039576)

Signed with a **new** key: the July keystore lived on the old Alpine build host and was
never copied back, so v4 cannot install over a v3 copy. The new key, its fingerprints and
the backup warning live in `C:/Users/kevin/fc-signing/`. **Not published** — the live
`fc.apk` is still v3, and the deploy order is: replace the APK first, then
`fc-version.js` (it advertises 4, and the in-app nudge reads the live file).

*2026-10-12:* the binaries moved out of this repository into the public download repo
**`kevinelong/fc-releases`** (release `v1.0.3-4`: APK, AAB, `SHA256SUMS.txt`), verified
downloadable with no token, and **this repository was made public** — the server can now
fetch the APK straight from that URL. `fc-app` (the Flutter wrapper) stays private. Before
the flip, the whole history was scanned for secrets (none: the only credential-shaped file
ever added is `apid/.env.example`, all placeholders) — but note that the internal working
documents are public now: `docs/STATUS.md`, `HANDOFF.md`, `OPEN-QUESTIONS.md`,
`GROWTH-PLAN.md`, `FEEDBACK-PLAN.md`, `DISTRIBUTION.md` and the plan files.

## 2026-09-30 (c) — CI, field-level coverage, semantic cases, and two bugs they found

**(a) The guards now run by themselves.** `.github/workflows/checks.yml` installs apid's
deps, builds the wasm core, and runs `node tools/checks.mjs` on every push and PR, so the
whole suite (22 checks) is one command in CI as well as on a workstation. Nothing else in
the workflow knows about individual harnesses — that is the point of the runner.

**(b) Coverage went one level deeper: fields, not just node types.** `shape-diff` now
reads the keys each parser literal can emit and compares them with the keys any test
program produces (`if` always with a body? `every` always in frames? `tween` never with an
ease? `else` ever inline?). 234/245 fields are exercised; the 11 leftovers are pinned and
most are the heuristic window capturing a local name next to the literal (labelled as
such). Its first real find: **an inline `else <statement>` was parsed in the wasm into an
empty else** — the statement silently did nothing on the default engine. Case first, then
ported (the JS has two shapes: inline → `thenStmt`, bare → `body`).

**(c) The shape cases now assert values, not just agreement.** Agreement between two
engines is necessary but not sufficient — a shared mistake passes. Each of the 16 cases
carries the result the docs promise. That immediately produced three findings:

- **`if score is between 0 and 50` never fired** (LANGUAGE.md line 91). `parseCondition`
  ran its and/or splitting *before* looking for `between`, so the documented range became
  `x is 1` AND `5` — false. The wasm mirrored the same bug and, as it turned out, had no
  `between` condition at all. Fixed in all three JS copies and ported as a real
  `Cond::Between` in the wasm; **node-type coverage is now 103/103** (the last uncovered
  node, `between`, was unreachable until this).
- Two of *my own* cases used the wrong spelling: a bare `face up` (the docs write
  `face <mover> <direction>`) and an unquoted `draw sprite ball` (the docs quote the name —
  a bare word is a variable). Corrected in the cases; the engine was right.
- The wasm's "no sprite called X" check counted only built-in art, so a **user-defined
  sprite drew correctly and then got a false warning** about itself — a bug in the R1 port
  from the previous entry, caught within minutes of the semantic case existing.

Suite: tokenize 2348/2348 · ast 101/101 · exec 79/79 · draw 13/13 · examples 22/22 ·
dump-vars 22/22 · frames 13/13 · shape-diff 16 semantic cases · 103/103 node types ·
smoke 16/16 · mp-smoke 5/5 · fuzz 2000/2000 · err-diff 15 + 127 sweep ·
transpile 101/101 ×4 · core-copy OK · mirror OK · visual goldens 22/22 ·
heal 99/99 corpus · class-e2e 10/10 · share-e2e 6/6 · api-e2e 10/10 · ui-check 82/82 —
and all of it runs as `node tools/checks.mjs` (22 checks) in CI.

**Resuming?** Read [HANDOFF.md](./HANDOFF.md) — the pick-up view (how to run the
suite, the known gaps, and the next actions in order).

## 2026-09-30 (b) — the guards around the guards, and the classroom launch

The audit in (a) found gaps because nothing ran the whole suite in one place. This entry
is the rest of that list: make the claims checkable, then do the product moves the answers
unblocked.

**`tools/checks.mjs` — one command, and a liveness guard.** It runs every harness and
requires each one's *summary line*, with a minimum case count: exit 0 is not enough, so a
harness that dies silently or runs 0/0 fails. That matters because `frames-run.mjs` had
been throwing before its first frame (an unbound `mouse` map) while its "12/12" kept being
repeated, and it also caught `frames-run` printing nothing to stdout — fixed. Checks whose
prerequisites are missing (the built wasm, Chrome, apid's `node_modules`) SKIP loudly.
`--full` widens the fuzzer, `--only <name>` runs one, `--list` shows them.

**`tools/core-copy-check.mjs` — the "one program, three homes" invariant.** index.html's JS
core, `spec/lang/fc-core.mjs` and `fc-core-record.mjs` must have identical code for every
shared declaration (comments and line endings normalised, `\u2026`-style escapes folded to
their characters, formatting ignored). It found real drift on its first run: the browser's
debugger hooks (`_trace`/`_traceLoopFuncs`, `_fmtVal`, `_snapshotVars`) were missing from
both oracle copies — now mirrored, so the oracle really is the browser's core again. Three
declarations differ on purpose (the app's colourblind-safe colour remap, and the record
core's recorder instead of a painter) and are listed with their reasons.

**`tools/api-e2e.mjs` — the live server's other half.** apid's classroom and share pages
had guards; auth, cloud saves and the gallery were live in production with none. It seeds
a user + session, starts the real server and pins: a write without `X-CO` is 403, without a
session is 401, a signed-in save round-trips, publishing returns an id, the gallery lists
it as mine with the code intact, publishing nothing is 400, deleting removes it, and the
classroom stays 404 without the flag. 10/10.

**`spec/port/spike/transpile-mirror.mjs` — the panel must say what the engine does.** The
panel is a second implementation of the language's *rules* and can drift (it did, for
`draw title`). The one rule it is supposed to mirror is asserted in all four languages; the
four runtime-only rules (image inference, mode dispatch, the missing-screen placeholder,
the diagnostics) are recorded with their reasons rather than left as an omission.

**Doc claims about code get a check or a date.** The spike README's "byte-verified equal to
the browser" now names the check that actually does it; `spec/MODULARIZATION.md`'s
inventory said 4972 lines and the file is 8584 — re-measured with a date, since the plan is
still deferred.

**The coverage case found one more real bug.** Teaching the healer that `sprite "x" is
"<hex>"` is a verb: the safety net was "correcting" it to `write "x" is "<hex>"`, which
silently destroys a user's sprite art on the default path. `VERBS`/`LINT_VERBS` gained
`sprite` and `song`, and the drift check that compares the two lists caught the first,
partial fix immediately.

**Product moves (action 8).** `/privacy/` now describes the classroom mode as it exists
(what is stored, the 90-day purge, teacher deletion) instead of promising a planned
feature; `PLAN-classroom.md` states the launch step in one line (`ENABLE_CLASSROOM=true`
plus a restart); GROWTH-PLAN records that classroom is built and that the Q5 launch can
follow it — helped by `/s/<id>`, which finally makes a *user* game link preview for
scrapers; and TEST-MATRIX leads with the must-do four device entries.

Suite: tokenize 2348/2348 · ast 100/100 · exec 78/78 · draw 13/13 · examples 22/22 ·
dump-vars 22/22 · frames 13/13 · shape-diff 15 cases · smoke 16/16 · mp-smoke 5/5 ·
fuzz 2000/2000 · err-diff 15 + 126 sweep · transpile 100/100 ×4 · core-copy OK ·
mirror OK · visual goldens 22/22 · heal 99/99 corpus · class-e2e 10/10 ·
share-e2e 6/6 · api-e2e 10/10 · ui-check 82/82.

## 2026-09-30 (a) — the coverage audit, and the ten documented forms the wasm never parsed

Every gap found in the previous sessions was invisible because the test corpus lacked a
*shape*, not because a test failed. So the first job was to measure that: **29 of the
parser's 115 node types were exercised by zero of the test programs.**

**`spec/port/spike/shape-diff.mjs`** (new) does two things: it enumerates the node types
the parser can emit (lexer token types excluded, taken from the tokenizer itself),
reports the ones no program exercises, and pins that list (`shape-golden.json`) so a new
node type cannot appear without either a case or an acknowledgement; then it runs one
tiny cross-engine program per unexercised *statement* shape, comparing draw commands,
variables and diagnostics.

**What it found, and what got fixed.** The first run reported 5 divergences; the AST
comparison (once the new cases existed) showed ten documented forms were not parsed by
the wasm at all — they fell through to a generic call and silently did nothing on the
default engine:

| form | wasm before | now |
|---|---|---|
| `has` on a list (`if hands has "shield"`) | false (text-only test) | matches JS (list membership) |
| `sprite "x" is "<hex>"` | created a `spritex` variable, drew nothing | registers the art; the sprite renders |
| `song "x" is N …` | created a `songx` variable | registers; never a variable |
| `forever` | never ran its body | runs until `stop` |
| `X and Y` on one line | one statement | `chain` of both |
| `clear hands` | a call | empties the list |
| `walk`/`face`/`stop walking T` | a call | sets facing/dx/dy/walking |
| `walk`/`face T toward U` | a call | aims on the dominant axis |
| `maybe …` (22 probability phrases) | a call | probability statement |
| `restore mover` | a call | restores the frame's saved position |
| `when key is in [...]` | a call | registered, fires on the key's rising edge |

Also fixed: the wasm's `when … pressed` test was looser than the JS shape check, so
`when "c" or "d" is pressed` became a `when_key` instead of the (inert) generic bucket —
which means all `when` handling now matches the JS again (ast-diff 100/100).

**Cases first**, per the port discipline: 7 new corpus programs
(`shapes_conditions/loops/forever_stop/defs/motion/restore_probability/more.fc`) plus a
frame test for the mode switch. Coverage went from 84/103 to **102/103 node types**; the
one left (`between`) is unreachable behind the `and`-split and is pinned with a note.

**Harness limits recorded honestly** so they cannot look like engine bugs later: the JS
recording core calls AUDIO directly while the wasm emits a sound command the host plays
(so `shape-diff` compares draw commands, not sound ops), and the JS recording core's
`__setKey` writes key state without firing the DOM `keydown` listener that drives
`when key is in [...]` (so that path is covered in the app, not in the frame harness).

Suite: tokenize 2348/2348 · ast 100/100 · exec 78/78 · draw 13/13 · examples 22/22 ·
dump-vars 22/22 · frames 13/13 · shape-diff 15 cases + 102/103 covered · smoke 16/16 ·
mp-smoke 5/5 · fuzz 2000/2000 · err-diff 15 + 126 sweep · transpile 100/100 ×4 ·
visual goldens 22/22 · heal 34/34 · class-e2e 10/10 · share-e2e 6/6 · ui-check 82/82.

## 2026-09-29 (m) — the decided language items, /s/<id> share pages, and the touch slice

All seven design decisions from the answers round are now either shipped or a deliberate
"no change", and the two buildable items from the growth/device lists shipped too.

**Language, ported to all four runtimes with cases first:**

- **`draw <name>` (R1+R2).** It used to parse as an unknown shape and draw nothing. Now a
  function of that name is called, else a sprite of that name is drawn, else the line is
  explained. `draw sprite <name>` with an unknown name says the same.
- **`coins is list of 4 sprites` (R3)** fills in `image: "coin"` — the singular of the list
  name, when it is a built-in sprite and the sprite named no image. An explicit image
  always wins; an unrecognised plural keeps the placeholder.
- **`to update play` (R5)** defines `update_play`, dispatched instead of the bare `update`
  while `mode` is "play" — the machinery `to screen X` already used.
- **`go to win` with no `to screen win` (R6)** draws "NO SCREEN: win" + the fix hint and
  reports it once, instead of a blank frame.

R4 (built-in sounds) and R7 (implicit `clear screen`) were "no change", so nothing was
built for them.

**Sharing (`/s/<id>`).** A published game now has a server-rendered page: OG/Twitter tags
for scrapers, then a redirect into the game, with the base64 percent-encoded (a `+` would
otherwise become a space and the wrong game loads). The Share button emits that link
whenever the editor still holds a published game, and the permalink points at it too.

**The touch slice.** Q4's automatable half: under emulated touch the on-screen pad appears
for a touch device, its buttons reach the engine, multitouch (move + fire in one frame)
works, and dragging on the pad never scrolls the page. The rest of the device pass still
needs real hardware.

**Gaps found on the way, all fixed:** the wasm AST emitted `props: {}` where the JS parser
records `props: null` for a sprite list without properties; the wasm exec JSON hardcoded
empty errors and missed the multiplayer vars a game loop seeds; and
`spec/lang/run-node.mjs` seeded Math.random as `(seed>>>0)||1`, putting seed 0 on a
different stream from the wasm — invisible until a bare `list of N sprites` (random
placement) entered the corpus. Corpus goldens are reproducible now.

Suite: tokenize 2271/2271 · ast 93/93 · exec 71/71 · draw 13/13 · examples 22/22 ·
dump-vars 22/22 · frames 13/13 · smoke 16/16 · mp-smoke 5/5 · fuzz 2000/2000 ·
err-diff 15 pinned + 119 sweep · transpile 93/93 ×4 + embed-check · visual goldens 22/22 ·
heal 34/34 · class-e2e 10/10 · share-e2e 6/6 · ui-check 82/82.

## 2026-09-29 (l) — classroom mode: the frontend, verified against the real server

The four classroom decisions were approved as recommended (OPEN-QUESTIONS Q1), which
unblocked the last piece of the teacher vertical: the app now has a classroom.

**What shipped** (all dark until apid sets `ENABLE_CLASSROOM=true`):

- **Feature probe.** `GET /api/class/enabled` answers 200 only with the flag on; the app
  checks it on load and shows nothing at all otherwise — no dead buttons, no failed
  requests, no console noise.
- **Students.** A launcher button and an editor-toolbar button open the classroom
  dialog: type the class code and a display name, and you land on the class shelf —
  the assigned games as tiles, tap one and it loads into the editor and runs. The shelf
  also appears on the launcher for a returning student (stored in the app's own
  `STORE`), and reopening re-reads the class from the server.
- **Hand-in.** A student can submit the program currently in the editor, titled, into
  the class.
- **Teachers.** Signed in, "I'm a teacher — create a class" makes a code and shows the
  roster; the class view can assign the editor's program, un-assign one (new
  `DELETE /api/class/:code/assign/:id`), remove a submission, and copy the code.
- The dialog registers with the dialog-a11y sweep (role/aria/label, Escape, focus
  restore, Tab trap) like every other overlay, and the launcher's tile helpers are
  shared through one `window.FC_UI` handle instead of three globals.

**Guards.** `tools/class-e2e.mjs` (new) runs the **real** apid with the flag on, a
static+proxy server so the app's relative `/api/...` calls reach it, and a real Chrome:
it seeds one teacher and one class, joins cookieless as a student, taps the assigned
tile into the editor, hands a game in, then installs the session cookie and checks the
teacher's roster/assign/delete controls — then restarts apid with the flag off and
proves the entries and the module are absent. 10/10. `tools/ui-check.mjs` grew section
16 (74/74): same page behaviour with the endpoints stubbed, including the
returning-student re-read and the flag-off invisibility. apid's dependencies are now
installed locally to run it (`cd apid && npm install`; `apid/node_modules` and
`apid/data` are already gitignored).

**To launch:** set `ENABLE_CLASSROOM=true` in apid's environment and add the
"Classroom mode" paragraph to `/privacy/` (what is stored: class code, display name,
assigned games, submissions; 90-day idle purge). No code change needed.

Suite: tokenize 2200/2200 · ast 85/85 · exec 63/63 · draw 12/12 · examples 22/22 ·
dump-vars 22/22 · frames 12/12 · smoke 16/16 · mp-smoke 5/5 · err-diff 13 + 109 sweep ·
transpile 85/85 ×4 + embed-check · visual goldens 22/22 · heal 34/34 ·
class-e2e 10/10 · ui-check 74/74.

## 2026-09-29 (k) — the runtime explains itself: line-tagged diagnostics, both engines

fc's promise is "type English, it always runs", so a bad value never stops anything: an
item out of range becomes `nothing`, text in arithmetic becomes 0, a misspelled field
becomes nothing. That silence was the last ⚠️ item on the roadmap — the only message a
beginner ever saw was the host's generic "I got confused: …" (thrown parse errors
only), with no line and no bounds detail.

**What it says now** — same words from either engine, one message per (line, mistake),
capped at 25 so a broken loop cannot flood the panel:

| the mistake | the message |
|---|---|
| `item 5 of hands` (3 items) | `Line 4: hands only has 3 items, but you asked for item 5` |
| `item 0 of hands` | `Line 4: item numbers start at 1, but you asked for item 0` |
| `item 2 of score` | `Line 3: score isn't a list, so I can't take item 2 from it` |
| `item which of hands` (which = "first") | `Line 4: can't use "first" as an item number` |
| `count of score` | `Line 3: score is a number, so I can't count it` |
| `player.speeed` | `Line 3: player has no speeed — did you mean speed?` |
| `lives.count` (lives = 3) | `Line 3: lives is a number, so it has no count` |
| `score + "abc"` | `Line 3: "abc" is text, so I used 0` |
| `10 / score` (score = 0) | `Line 3: can't divide by zero — I used 0` |

**Where it shows.** The app's existing error panel: its rows already become clickable
`Line N:` links that select that line in the editor, so the UI only needed feeding. The
panel is pumped once per frame (rAF, the watchdog fallback, and a single paused step),
so a mistake inside `update`/`draw` surfaces while the game runs, not only at setup.

**How the engines stay identical.** The JS core tracks the executing statement's line
(statements carry `lineNum`) and reports through `Rt.error(msg, line)`. The wasm AST
deliberately carries no line numbers (the JSON contract strips them), so a line is
carried by a new `Expr::At(line, inner)` stamp instead: the parser wraps every
expression, evaluating one records that line, and the JSON emitter unwraps it — the
emitted AST is unchanged (ast-diff 85/85, same as before). `errors_json()` exports the
wasm's list over the same result buffer `dump_vars` uses. No *value* changed anywhere:
every differential, golden and pixel test is untouched.

**Guards.** `spec/port/spike/err-tests/*.fc` (13 cases: one per class plus a loop-dedupe
case, a 26-mistake cap case and a clean control), `dump-err.mjs` pins them, and
`err-diff.mjs` asserts JS == wasm == golden for the cases and JS == wasm across a
109-program sweep (corpus, examples, draw-tests, frame-tests; 2 of those report
diagnostics on purpose — they exist to exercise the forgiving path). `tools/ui-check.mjs`
grew six browser checks (64/64): the default wasm engine explains a bad item, guesses
the misspelled field, the rows are clickable and clicking selects line 4, the JS core
says exactly the same thing, and a correct program stays silent.

Two bugs surfaced while wiring it, both fixed:

- the wasm's new `fc_is_numeric` used the *forgiving* `js_parse_float` (garbage → 0), so
  "abc" looked numeric and the text-in-maths message never fired. err-diff caught the
  divergence on the first run; it now scans a parseFloat-style numeric prefix.
- the app cleared the error panel on every run with raw `innerHTML`, leaving the host's
  "already shown" watermark stale, so a second run's messages were swallowed. Clears now
  go through `fcDiagClear()`.

`transpile-embed-check` also compares content now, ignoring line endings: git stores LF
and Windows checkouts get CRLF, and the injected region must not depend on which tool
last wrote the file.

Suite: tokenize 2200/2200 · ast 85/85 · exec 63/63 · draw 12/12 · examples 22/22 ·
dump-vars 22/22 · frames 12/12 · smoke 16/16 · mp-smoke 5/5 · fuzz 2000/2000 ·
err-diff 13 pinned + 109 sweep · transpile 85/85 ×4 languages + embed-check ·
visual goldens 22/22 · heal 34/34 · ui-check 64/64.

## 2026-09-29 (j) — real-code panel: Lua + GDScript, and a colour bug the panel exposed

The "see it in real code" view — and `transpile.mjs`, its source of truth — now emits
**four** languages: Python, JavaScript, **Lua** and **GDScript**, the two a kid meets
next (LÖVE2D / PICO-8 / Roblox, and Godot). Four tabs, each with its own accent;
`▶ run this` / `⬇ download` stay JavaScript-only, the one a browser can actually run.

**Refactor.** The second language used to be an `if (lang === …)` inside every fifth
line. A dialect is now a table of formatters + helpers (`fcTpDialect`), so a language
difference lives in one place and a new target is a table, not a fork. Python and JS
output stayed byte-identical to the pinned golden through the whole refactor (0
mismatches over 85 programs × 2 languages, re-checked after every batch).

**Two real bugs fell out of writing the Lua/GDScript tables — both present in *all*
four languages:**

- a **colour word** was emitted as a bare identifier: `shade is dark green` became
  `shade = dark green` (invalid everywhere). A multi-word name is never an identifier,
  and a bare word the program never declares is an fc colour name (fc's own ref
  semantics: variable first, then the palette), so both now emit a string literal.
- the reverse: a colour **variable** was emitted as a quoted name — `in shade` became
  `in "shade"`. A word naming a declared variable now passes the variable, so dynamic
  colours survive the translation.

**Guards.** `transpile-diff` diffs all four languages over corpus + examples (85/85);
`transpile-embed-check` still holds the inlined copy byte-identical;
`tools/ui-check.mjs` grew a final section (58/58) that clicks every tab and asserts the
output really has that language's shape (`def …:` / `function … {` / `… then … end` /
`func …:`) and that the four are distinct; `spec/heal/eval.mjs` now drift-checks the
transpiler's palette copy against the app's `COLORS`.

**Two harness repairs came out of running the battery:**

- `frames-run.mjs` never bound the `mouse` map added last session — the harness threw
  before its first frame, so every "frames" claim since then was unverified. It also
  never forwarded clicks to the wasm (only the JS side got them), which is why
  `f_talk`'s choice pick looked broken. Both fixed: **frames 12/12**, and the wasm's
  `set_mouse` now receives the same one-shot clicks the JS side does. The choice-pick
  parity bug was a harness gap, not an engine bug.
- the wasm core substituted an **unknown** `{var}` with an empty string, while the JS
  reference — and `spec/SEMANTICS.md` (interpolate, [QUIRK]) — leaves the literal
  `{name}` in place. Rust `interpolate` now matches the documented behaviour; wasm
  rebuilt and re-inlined (285 KB → base64 in `index.html`).

**Suite after:** tokenize 2200/2200 · ast 85/85 · exec 63/63 · draw 12/12 · examples
22/22 · dump-vars 22/22 · transpile 85/85 ×4 languages + embed-check · smoke 16/16 ·
frames 12/12 · mp-smoke 5/5 · fuzz 2000/2000 (seed 1) · visual goldens 22/22 ·
heal 34/34 · ui-check 58/58.

Roadmap status: **multi-target compilation** moves to ✅ for the panel's part (Python,
JS, Lua, GDScript); a Unity/C# target is the remaining one.

## 2026-09-29 (i) — true subpixel rendering (opt-in), measured verdict

The roadmap's last unbuilt feature. **Opt-in** via ⚙ → "True subpixel (RGB stripes)"
(default off, so the classic look and every pinned pixel golden are unchanged).

**What it does:** reads the 128×128 frame and writes a 384×384 display canvas where
each logical pixel becomes three vertical R/G/B sub-stripes whose intensities follow
that pixel's own channels (leak 0.28, gain 1.9 — the three-stripe average matches the
original luminance), then the browser scales it up (`image-rendering: pixelated`).
The scanline mask still layers on top; the display is `pointer-events: none` so taps
land on the source canvas; a single rAF loop drives the copy, so BOTH engines are
covered with no engine hook, and it keeps working while the live inspector is paused
or stepping. Reduced motion suppresses it, consistent with how the CRT overlays are
already hidden then.

**Verdict — measured, not asserted:**

- **Cost 0.17–0.29 ms/frame** for the post-process (the plan sketched ~1 ms) — 1–2%
  of a 16.7 ms budget, leaving room to render at the exact display scale if wanted.
- **Quality: better.** Side by side on `time-attack`: the classic fringe is a *fixed*
  gradient blended with `mix-blend-mode: screen`, so it brightens everything
  regardless of content — the play area reads washed blue and sprites lose
  saturation. Real stripes follow the picture: clean blue background, saturated
  cyan/pink/green hero and yellow coins, crisp white HUD text with a subtle, correct
  colour fringe.
- **Worth it?** Yes as an opt-in, and the numbers say defaulting it on is affordable.
  That last step changes the shipped look, so it is left as your call (noted in
  ROADMAP). Known nit if it does become the default: the display is 384px wide and
  the browser upscales it, so an odd CSS scale (5, 7) lands stripes on non-integer
  pixels and loses a little crispness — rendering at the exact scale would fix that
  at slightly higher cost.

**Guards** (`tools/ui-check.mjs`, 47/47): off by default; the ⚙ switch turns it on;
stripes are per-channel (R/G/B dominant on a white pixel); the source canvas is
byte-identical (goldens stay valid); taps pass through the display to the engine; and
the cost is printed on every run.

## 2026-09-29 (h) — the last two language features: shooters and talking

Working the two items that were waiting on a model decision, both implemented with the
option each question recommended (switching later is localized):

- **`shoots at TARGET [every N [seconds|frames]] [speed S]`** (Q10 option 1). The
  engine fills `SUBJECT.shots` with `{x, y, dx, dy}` objects on a frame cooldown,
  aims at the target's centre at spawn time, flies them each frame and culls the ones
  that leave the world; the game owns collisions (`each sh in turret.shots`). No RNG,
  so the stream is deterministic. Guards: `spec/corpus/shoot_forms.fc`,
  `frame-tests/f_shoot.fc` (spawn/aim/flight/culling, 11/11 at the time).
- **Dialogue/NPC** (Q11 option 1 — non-pausing): `when player talks to "X"` (tag or
  sprite name, edge-triggered on space/enter while overlapping), `show dialog`
  + `show choice` set `dialog`/`choice` and are drawn by the ENGINE every frame while
  the conversation is active; clearing `dialog` ends it. Guards:
  `spec/corpus/dialogue_forms.fc`, `frame-tests/f_talk.fc` (+ `.keys`/`.mouse`), and a
  real-app case in `tools/ui-check.mjs` (on-screen A → dialog box pixels).

Three bugs fell out of the dialogue guards, all fixed in both engines: the wasm's
`set_body` didn't know `WhenTalk`, so a handler's indented body vanished; the `at x, y`
search was off by one token (every `show choice … at 4, 60` silently used the default
box, which is why the click missed); and drawing the dialog once from the handler
(rather than every frame from the engine) made it disappear a frame later.

Also: the frame harness can now script clicks — `fc-core-record.mjs` exposes
`__setMouse` and `frames-run.mjs` reads `<game>.mouse` (`frame:x:y`), the symmetric
counterpart of `<game>.keys` — and the healer vocabulary learned `shoot`/`shoots`.

Suite at the end of both: tokenize 2200/2200 · ast 85/85 · exec 63/63 · draw 12/12 ·
examples 22/22 · dump-vars 22/22 · transpile 85/85 + embed-check · smoke 16/16 ·
frames 12/12 · mp-smoke 5/5 · fuzz 3000/3000 · conformance 63/63 · heal 34/34 (84
programs accepted) · ui-check 41/41.

Roadmap status: of the "still planned" list only **true subpixel rendering** (now safe
to attempt — the pixel goldens are regenerable) and **compiler targets beyond
Python/JS** remain, plus the media/dependency items already cleared.

## 2026-09-29 (g) — demo media regenerated + two visual-harness bugs

Cleared the "needs a dependency" items with a local playwright-core (installed in the
repo root, which `.gitignore` already covers — `/node_modules`, `/package.json`,
`/package-lock.json`):

- **Regenerated the 3 stale demo assets** — `examples/thumbs/{matrix,starfield,sand}.png`
  (the in-app launcher reads these) and their `share/*.png` OG cards. Starfield now
  shows the parallax brightness, matrix the green tail, sand the grain tones.
- **`examples/thumbs` + `g/` + `share/` generators normalize line endings** (a Windows
  checkout is CRLF; every published `?code=` link is LF — the base64 payload was
  being generated from CRLF source).
- **`tools/gen-share-pages.cjs` takes optional game names** so one card can be
  regenerated without rewriting all 22 (and skips the sitemap on a partial run).
- **Two real bugs in `tools/visual-golden.cjs`**, found because 16 goldens "failed"
  while the renders were identical:
  1. it compared **SHA-256 of PNG file bytes** → Chrome-build-dependent encoder output
     reported false diffs. It now hashes the **raw RGBA** the canvas holds, decoding
     the golden in-page to the same form.
  2. it launched Chrome **without `--disable-gpu`** → GPU anti-aliasing of circles
     differs from the software (Skia) path that produced the goldens, so the three
     circle-drawing games (pong, breakout, bubble-pop) reported false diffs. Both
     fixes plus a boot-settle before stepping/reading.
- **The golden set now covers all 22 examples** (the 6 generative toys were added);
  `chaos` was re-pinned because it had been captured during the GPU-rasterized run.

Evidence that the session's engine work did not alter the library: rendering
`index.html` from the pre-session commit (`7c2058d`) and from HEAD produced
**identical pixel hashes** for pong, breakout, bubble-pop and snake — matching their
goldens. Final: `tools/visual-golden.cjs` **22/22**, deterministic across runs.

## 2026-09-29 (f) — roadmap feature work: colors, effects, tween, AI, inventory

Working down ROADMAP's "Still planned" list, each item built the repo's way (both
engines, corpus/guard first, goldens regenerated by execution, suite green):

| Shipped | Form | Guards |
|---|---|---|
| Dynamic colors (Q7) | `draw … in <var>` resolves color variables everywhere a color word is accepted | `draw-tests/d_dyncolor.fc`, app pixels (starfield 4 colors) |
| `flash screen` / `shake camera` | frame-counted, host-rendered, skipped under reduced motion | `flash_shake.fc`, `frame-tests/f_effects.fc`, ui-check a11y case |
| `emit` | sustained particle emitter following a sprite, same RNG order as `burst` | `emit_forms.fc`, `frame-tests/f_emit.fc` |
| `tween … ease …` | frame-counted property interpolation, five curves | `tween_forms.fc`, `frame-tests/f_tween.fc` |
| AI: `flee from … [when within N]`, `patrols along [...]` | set-once behaviors mirroring `chase`/`patrol` | `flee_patrol.fc`, `frame-tests/f_flee.fc` |
| Inventories | `SUBJECT has inventory`, `add/remove ITEM … inventory`, `SUBJECT has ITEM in inventory` | `inventory_forms.fc` (exec-diff compares the structure) |
| Declarative animation | `{frames: [...], fps: N}` on a sprite | `frame-tests/f_frames.fc` |

Bugs the new guards exposed and fixed along the way: the wasm's `show meter` ignored
the size-less `at x, y … in color` form; `speed N` swallowed a trailing
`when within N` in both engines; `flees from player` parsed its target as the word
"from"; the rust inventory helper returned a list copy (mutations vanished); the
healer mis-read `player has inventory` as a typo of "play", and didn't know `tween`
at all.

Suite after all of it: tokenize 2176/2176 · ast 83/83 · exec 61/61 · draw 12/12 ·
examples 22/22 · dump-vars 22/22 · transpile 83/83 + embed-check · smoke 16/16 ·
frames 10/10 · mp-smoke 5/5 · fuzz 3000/3000 · conformance 61/61 · heal 34/34 +
82/82 untouched · ui-check 39/39.

Still open from the roadmap: dialogue/NPC (needs a decision about whether the engine
pauses — see Q11), `shoot at player every N seconds` (projectile model, Q10), true
subpixel rendering (would invalidate the app visual goldens, which need
playwright-core), compiler targets beyond Python/JS, and the stale demo media.

## 2026-09-29 (e) — dead verbs, roadmap/growth/spec audits

- **`stop music` / `stop sound` was dead in every engine.** The JS parser's generic
  `stop X` (sprite) form ran first and ate `music`/`sound` as a target name, so the
  `stop_music` node — and its `AUDIO.stopMusic()` handler — were unreachable; the
  wasm had no stop node at all. Music/sound is now checked first in all three JS
  copies, and the wasm gained `Stmt::StopSound` (same `stop_music` AST node, a
  `sound/kind:stopmusic` command the page routes to the audio engine). Verified in
  a browser with `setInterval`/`clearInterval` spied before page scripts: a program
  that plays music and stops it on the 1-second timer shows a created music
  interval being CLEARED, on both engines.
- **First-run blip (growth polish #4)** — the sound existed but was never called.
  The first game start in a session now plays it (`sessionStorage`-gated, silent
  when audio isn't unlocked). Verified by counting `createOscillator` calls from
  before page load: exactly one on a fresh session's first run, none on a re-run.
- **Audits.** ROADMAP.md's "Planned" list is now split into what shipped (with the
  verb/file/harness evidence) and what is verifiably absent (dialogue/NPC,
  inventory, `emit`/`flash`/`shake`, tween/easing, AI extras, dynamic colors, true
  subpixel rendering, non-Python/JS targets). spec/ROADMAP.md carries an audited
  status block (Wave 1 + Wave 2 complete; WASM phase 3b done and default; only the
  iOS TestFlight $99 decision open). docs/GROWTH-PLAN.md's queue is complete except
  dynamic OG cards for user games (Q2) and the Stripe/licensing calls (B2/B3).
  spec/port/spike/README.md's stage table no longer says 3b-ii is "next".
- **Specs.** GRAMMAR.md lost reach of a doubled index.html, so whole shipped
  features were undocumented in it: a new §11 table (parse-function-cited, each row
  frozen by a corpus program) plus SEMANTICS.md §18 cover the match timer, behavior
  verbs, animation, particles, tilemaps, increase/decrease, `with`/`its`, list
  membership, `say` gating, `stop music` — and both mark the dynamic-colors
  limitation as a [QUIRK] (Q7). CONFORMANCE.md's stale paths/counts are marked
  historical in favour of the harness table below.

### Final suite (all green, wasm rebuilt + re-inlined)

| Harness | Result |
|---|---|
| `tokenize-diff` | 2118/2118 lines |
| `ast-diff` | 77/77 programs |
| `exec-diff` | 55/55 corpus |
| `draw-diff` | 10/10 cmds |
| `examples-diff` | 22/22 games · 30 frames |
| `dump-vars-diff` | 22/22 live-var snapshots |
| `transpile-diff` / `transpile-embed-check` | 77/77 · inlined copy matches |
| `smoke` / `frames-run` / `mp-smoke` | 16/16 · 5/5 · 5/5 |
| `fuzz` | 3000/3000 |
| `run-node` corpus conformance | 55/55 |
| `spec/heal/eval.mjs` | 34/34 cases · 76/76 untouched · gate 77 · floor 4 starters |
| `tools/ui-check.mjs` | 36/36 browser checks |

### Where the plans stand now

Every plan with buildable work is done: PLAN-visual-golden, PLAN-runnable-export,
PLAN-community-gallery, PLAN-accessibility, PLAN-duration, PLAN-live-inspect,
PLAN-duration, SAFETY-NET phases 0–3 (Phase 2's client UI included; the endpoint
still ships dark), the safety-net floor and its local telemetry. What is left is
not plan debt:

| Open item | Kind |
|---|---|
| Q1 classroom sign-off · Q2 gallery moderation · Q3 generate key · Q8 telemetry scope · Q9 modularization | your decisions |
| Q7 dynamic colors (`in <var>` paints white) | decision (implement vs reword 3 demos) |
| Q4 manual device pass · Q5 feedback posting · iOS TestFlight ($99) | real hardware / accounts |
| ROADMAP "Still planned" (dialogue, inventory, tween, emit/flash/shake, AI extras, true subpixel, more compiler targets) | new features, not started |

## 2026-09-29 (d) — safety net Phase 2 client + Phase 3 shipped

**Phase 3 (the floor of "it always runs") — shipped.** `spec/heal/scaffold.mjs`
holds four small starters (collect / bounce / shoot / stars) with keyword scoring.
When an explicit run leaves the canvas entirely black and the source has no
`run game`, the app offers an amber banner with two directions; picking one loads
that starter into the editor with the user's own lines kept as `--` comments.
Never auto-applied. Telemetry is **local only** (localStorage counters exposed as
`window.FC_NET_STATS()`, summary + copy button in Settings) so the common rewrites
can be absorbed into the language — server-side aggregation is Q8.

**Phase 2 client — built (the endpoint still ships dark).** A `✎ describe` toolbar
button opens a prompt row, POSTs to `/api/generate` with the `X-CO` CSRF header and
same-origin credentials, and OFFERS the gate-validated result ("here is … as a game
(2 tries) — it already runs") with `✎ use it & run` / dismiss. Failure modes each
get a plain-English line (sign in / too long / daily limit / not enabled on this
server yet / offline). Going live still needs the owner's key + `ENABLE_GENERATE`
(Q3); the larger eval set with a semantic rubric remains open.

Verification: `spec/heal/eval.mjs` asserts every starter and every `scaffold()`
output passes the gate for 8 inputs (gibberish included) and that index.html's
inlined starter data equals the module's. `tools/ui-check.mjs` drives the real app:
the floor appears for a dead end, offers two directions, loads and draws the picked
starter; the telemetry records the run and the offered heal and shows in Settings;
the describe path POSTs with the prompt + CSRF header, offers (not applies) the
code, applies it on tap, and explains a dark endpoint. **32/32 UI checks.**

## 2026-09-29 (c) — `say` works on the default engine

**Bug (user-visible):** `say` was implemented only in the JS core. The wasm core —
the app's default engine — had no `say` statement at all, so it parsed as an
unknown call and did nothing: a beginner's first program (`say "hello"`) drew
**nothing** on the default engine, while `?core=js` showed the text. Nothing caught
it because no corpus/example file used `say`, and `parse_exec_to_json` hardcoded
`"say":[]`.

**Fix:** `Stmt::Say(Expr)` (parse/exec/interpolate), a real say buffer in the live
runtime, `dump_say()` + `has_game()` exports, the exec JSON now reports the buffer,
and `WASMCORE.run` paints the lines exactly like `runJSCore` does — script mode
only, so a game never gets them overlaid. Verified: `say "hello there"` + `score is
42` paints **91 non-black pixels, identical on both engines** (was 0 on wasm);
a game with a `say` line still paints only its own 1600 pixels. New corpus guard
`spec/corpus/say_lines.fc` pins the buffer through exec-diff (54/54) and the AST
through ast-diff (76/76); the three browser assertions are in `tools/ui-check.mjs`
(19/19).

Suite after the change: tokenize 2112/2112 · ast 76/76 · exec 54/54 · draw 10/10 ·
examples 22/22 · dump-vars 22/22 · transpile 76/76 · smoke 16/16 · frames 5/5 ·
mp-smoke 5/5 · fuzz 3000/3000 · ui-check 19/19.

## 2026-09-29 (b) — plans closed out: accessibility, duration, live inspect

Three plans had shipped code with unverified or stale claims; each is now verified
and marked in its own doc, and two new tests close real coverage gaps.

- **PLAN-duration.md → ✅ SHIPPED.** Semantics measured frame-by-frame in both
  engines: `time limit is 5 frames` counts `1 1 1 1 0` and fires the handler
  **exactly once** at the crossing frame; `1 seconds` fires at frame 60; with no
  limit no `timer` exists and no handler runs (all 22 example goldens unchanged).
  `frame-tests/f_timer.fc` now draws a fired-counter (`f {fires}`) so a
  fires-twice regression changes the pixels; still 5/5 JS↔wasm.
- **PLAN-accessibility.md → complete.** The #5 ARIA/keyboard pass was already
  implemented (6 dialogs: role/aria-modal/label, MutationObserver focus in/out,
  Escape-to-close, Tab trap); it had never been exercised. Now verified in a real
  browser — see the new tool below.
- **PLAN-live-inspect.md → ✅ SHIPPED.** `dump_vars()` differential (22/22) plus
  the panel behaviour asserted in the browser.
- **New: `tools/ui-check.mjs`** — zero-dependency browser UI checks (Chrome over
  the DevTools protocol using node's built-in WebSocket/fetch, since the repo has
  no bundled playwright). Covers all six dialogs' ARIA, open→focus-in,
  Escape→close, focus restore, Tab wrap, and the live-inspect panel (step gated on
  pause, pause → "paused", ⏭ ×3 changes a value, panel stays live). **16/16 pass.**
  This closes the UI half of PLAN-live-inspect's test plan and is the repo's first
  browser-side test that needs no external npm install.

Remaining plan work: PLAN-classroom (blocked, Q1), SAFETY-NET Phase 2 go-live
(needs the API key, Q3) and Phase 3, TEST-MATRIX (hardware, Q4), FEEDBACK-PLAN
(human posting, Q5).

## 2026-09-29 (a) — engine parity batch (JS↔wasm) + harness portability

Started from a red baseline: three differential harnesses disagreed with each
other. All causes turned out to be **real bugs**, not harness noise.

### Fixed (all in `spec/port/spike/src/lib.rs` unless noted)

| # | Bug | Effect | Fix |
|---|---|---|---|
| 1 | `parse_cond` treated `not X and Y` as `not X…` via `parse_expr`, so the `and`/`or` structure was lost and the test fell through to "not undef" = **always true** | wrong branch taken in sand.fc (`if not moved and x > 0`) | `not X` now recurses into `parse_cond` (mirrors JS `parseCondition`); `no X` still negates an expression; `not` node emits the JS key `expr` |
| 2 | `Expr::Ref` eval had no color-name fallback, and `parse_expr`'s all-word branch concatenated (`dark gray` → `darkgray`) | `shade is dark gray` stored nothing (null) — bare color words never assigned | `Ref` eval falls back to a palette name string (var wins if declared); dotted refs now require a real `.` token, mirroring JS |
| 3 | `parse_write` evaluated unquoted text as an **expression** (`write random 10` → a random digit) | wasm-only semantics: the JS/browser core writes the literal words, and the expression consumed RNG in `draw`, shifting the whole seeded stream | text is a literal (quoted string, or raw words up to `at`) like the JS `parseWrite`; `examples/matrix.fc` rewritten to the documented form (`digit is random 10` + `write "{digit}"`) so the demo still shows digits |
| 4 | token→text joins used `sval()` (empty for numbers) and multi-token bare refs | `set x to 99` produced the ref `"x to "` | shared `tok_text_join` (JS `tokens.map(t => t.value).join(' ')`) |
| 5 | wasm AST omitted `argExprs` on call nodes; args were re-split at exec time | ast-diff drift on 7 programs once the JS oracle was fixed | `Stmt::Call(name, args, argExprs)`; AST emits `argExprs`; exec binds from the parsed exprs |

**Follow-up in this batch:** `X is in [list]` (documented in LANGUAGE.md §list
membership) silently evaluated as equality in the wasm, so every such test was
false — the app's default engine disagreed with the JS core and the docs. Added
`Cond::In` with strict-equality membership (JS `Array.includes`) + corpus guard
`list_membership.fc`.

### Fixed (JS reference core — `spec/lang/fc-core.mjs`)

The file is the corpus oracle ("byte-verified equal to the browser") but had
silently drifted from `index.html` / `fc-core-record.mjs`: it was missing the
**parentheses fix** (`a is (3 + 4)` → NaN for every game on the `?core=js`
fallback), the **user-function parameter** binding, and the `in` param filter.
Ported all five language hunks.

### New corpus guards (the repo's convention for a language change)

`not_and_condition.fc` · `color_word_assign.fc` · `dotted_then_math.fc` ·
`list_membership.fc`.

### Harness portability (they were Unix-only; results were silently wrong here)

- `spec/lang/run-node.mjs`: `new URL(...).pathname` → `fileURLToPath` (was `C:\C:\…`)
- `spec/port/spike/dump-transpile.mjs`: main-module guard never matched on Windows →
  the golden was **never written** (silent exit 0); fixed with `fileURLToPath`
- `smoke/frames-run/mp-smoke/soak`: `/tmp/...` hardcoded → `os.tmpdir()` (+ soak takes an argv path)
- `run-node.mjs` now compares goldens **canonically** (key-order-insensitive), so a
  serialization order change can't masquerade as a behavior diff

### Verification (whole suite green)

| Harness | Result |
|---|---|
| `tokenize-diff.mjs` | 2105/2105 lines |
| `ast-diff.mjs` | **75/75** programs |
| `exec-diff.mjs` | **53/53** corpus |
| `draw-diff.mjs` | 10/10 cmds |
| `examples-diff.mjs` | **22/22** games, 30 frames |
| `dump-vars-diff.mjs` | **22/22** live-var snapshots |
| `transpile-diff.mjs` | 75/75 programs |
| `transpile-embed-check.mjs` | index.html inlined copy matches transpile.mjs |
| `smoke.mjs` | 16/16 games |
| `frames-run.mjs` | 5/5 programs |
| `mp-smoke.mjs` | 5/5 multiplayer games |
| `fuzz.mjs` | 3000/3000 random programs |
| `run-node.mjs` (corpus conformance) | **53/53** |
| `spec/heal/eval.mjs` | 34/34 cases · 74/74 corpus untouched · gate 75 accepted |
| `tools/ui-check.mjs` | 16/16 browser UI checks |

Rebuilt wasm re-inlined into `index.html` (`inline-wasm.mjs`) after each core
change; the app was checked in headless Chrome (matrix still renders digits; the
inspect panel now reports `shade: "light gray"`, i.e. the color-word fix is live).

### Known gaps found here, and where each one went (both closed — reconciled 2026-10-15)

1. ~~**Dynamic colors (`draw … in shade`) never resolve** in *either* engine —
   `resolveColor()` only maps literal names.~~ **Closed 2026-09-30 (Q7 — answered, not
   pending; see OPEN-QUESTIONS.md).** A colour *variable* now wins over the palette at every
   choke-point (`Runtime.colorOf` in `index.html`, `color_of` in the Rust core), and an
   unrecognised string falls back to white. Re-observed 2026-10-15 **by value, not by parity**:
   `shade is dark green` + `draw rect … in shade` → `#008751` on both engines, `lit is "#ffec27"`
   → `#ffec27`, and the non-palette literal `dark orange` → the documented white fallback.
   Guard: `spec/port/spike/draw-tests/d_dyncolor.fc` (with `d_meter.fc`, `spec/corpus/meter_forms.fc`).
2. ~~The visual-golden tool's pinned set (`spec/golden-shots/`) covers the 16 classic games but
   not the 6 generative toys.~~ **Closed 2026-10-12.** `spec/golden-shots/` holds **22** goldens
   and `tools/visual-golden.cjs` enumerates `examples/*.fc`, so the six toys (chaos, langton,
   life, matrix, sand, starfield) are pinned like the classics — there is no hand-kept list to
   fall behind. `spec/golden-shots/cvd/` holds the matching 22 for the colourblind palette.

## Plan state at audit

| Plan | State |
|---|---|
| PLAN-visual-golden.md | ✅ shipped (toys not in its golden set — see gap 2) |
| PLAN-runnable-export.md | ✅ shipped |
| PLAN-community-gallery.md | ✅ shipped (Q2 = the one open product call) |
| PLAN-accessibility.md | ✅ complete (verified 2026-09-29) |
| PLAN-duration.md | ✅ shipped (verified 2026-09-29) |
| PLAN-live-inspect.md | ✅ shipped (verified 2026-09-29) |
| SAFETY-NET-PLAN.md | Phase 0/1 ✅ · Phase 2 gate+proxy ✅ (dark, needs key, Q3) · Phase 3 ⬜ |
| PLAN-classroom.md | ⬜ blocked on Q1 |
| TEST-MATRIX.md | ⬜ hardware-only (Q4) |
| FEEDBACK-PLAN.md | ⬜ human posting (Q5) |
