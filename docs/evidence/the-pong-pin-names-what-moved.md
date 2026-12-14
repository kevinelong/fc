# Evidence - The pong export pin names the change that moved it

Task: `the-pong-pin-names-what-moved` · 2026-12-14 · branch
`plan/the-pong-pin-names-what-moved`.

The row's acceptance, verbatim: *`node spec/sdk/export-test.mjs` exits 0 and
prints `export: 26/26 checks pass` (it prints `FAIL pin/both pinned examples
still export to their pinned bytes: examples/pong.fc: html hash moved (10391
bytes, pinned 10292)` at c653806); `node tools/checks.mjs --only sdk-export`
reports that entry ok; `spec/sdk/export-goldens.json` pins the new `htmlSha256`
for `examples/pong.fc` and the row's evidence file states which commit moved it
(`95d36a6`, 'Demos: half speed + make Pong gamepad-playable') with the
emitted-HTML difference attributed to that demo change rather than to the
transpiler.*

## What is pinned, and it is the current exporter's output

`spec/sdk/export-goldens.json` for `examples/pong.fc`:

| field | value |
|---|---|
| `sourceSha256` | `72eb533b756490cabd140e00f24cf9d61a9d7f5792690fa4c4a2520730a2fefd` |
| `htmlSha256` | `1392552a8ae90b2be1b57e47af018019e16d2c90f2e78a1573c38a27c283c3c8` |
| `htmlBytes` | `10292` |
| `shimSha256` | `a33ca5153c8ccf49a1192dd052af08684fb80ea9ba7976b255a8582eef072476` |
| `transpilerSha256` | `e1d76fb14b0c0ae41a25b5bc3588d4d8f07f99915ec305be43fc7cf1a061748e` |

This worktree is a fresh checkout and is LF on disk (`git ls-files --eol`
reports `index.html` and `examples/pong.fc` as `w/lf`):

```
$ node spec/sdk/export-test.mjs
  examples/pong.fc: frames 8->61, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
  spec/sdk/exports/unsupported.fc: frames 8->61, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
export: 26/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; 2 documents opened in headless Chrome offline, 2 browser warning(s)
# exit 0
```

`--update` is idempotent against the committed file - it rewrote the same bytes
(`git diff -- spec/sdk/export-goldens.json` was empty), so no pin edit was
needed by this row:

```
$ node spec/sdk/export-test.mjs --update
wrote 2 export pins -> spec\sdk\export-goldens.json
$ git diff -- spec/sdk/export-goldens.json
(no output)
```

## Which commit moved the emitted HTML: `95d36a6`

```
$ git show --stat 95d36a6
95d36a6 Demos: half speed + make Pong gamepad-playable (single-player vs AI)
 examples/breakout.fc       |  6 +++---
 examples/flappy.fc         | 12 ++++++------
 examples/pitfall.fc        | 12 ++++++------
 examples/pong.fc           | 24 ++++++++++++++----------
 examples/snake.fc          |  4 ++--
 examples/space-invaders.fc |  6 +++---
 6 files changed, 34 insertions(+), 30 deletions(-)
```

Only `examples/*.fc` changed: no `index.html`, `sdk/`, `spec/` or transpiler
path. In `examples/pong.fc` the ball speed halves (`dx 1.4 -> 0.7`,
`dy 1 -> 0.5`), the right paddle becomes a ball-tracking AI, and both paddles
become single-player (`up`/`down`, `w`/`s`) at speed 2 instead of 3.

Holding the current exporter fixed and feeding it the committed source at the
two commits:

| source commit | source bytes | `sourceSha256` | emitted html | html bytes | shim | transpiler |
|---|---|---|---|---|---|---|
| `95d36a6^` | 1564 | `ce1c61c6…` | `2acfc43a…` | 10204 | `a33ca515…` | `e1d76fb1…` |
| `95d36a6` | 1774 | `72eb533b…` | `1392552a…` | 10292 | `a33ca515…` | `e1d76fb1…` |

The emitted-HTML change is the demo program change: +88 html bytes as the
compiled program body grows, while `shimSha256` and `transpilerSha256` are
identical on both sides. The pinned `1392552a…` / `10292` is `95d36a6`'s
output.

## The 10391-byte failure at c653806 is a CRLF checkout, not the demo change

Running the guard in the main checkout at c653806 reproduces the manager's
measurement:

```
$ cd C:/Users/kevin/fc && node spec/sdk/export-test.mjs
FAIL pin/both pinned examples still export to their pinned bytes: examples/pong.fc: html hash moved (10391 bytes, pinned 10292)
export: 25/26 checks pass - ...
# exit 1
```

That checkout is stale relative to `.gitattributes` (the merge that added it
did not rewrite unchanged worktree files):

```
$ git -C C:/Users/kevin/fc config --get core.autocrlf
true
$ git -C C:/Users/kevin/fc ls-files --eol index.html
i/lf    w/crlf  attr/text=auto eol=lf 	index.html
```

`sdk/export.mjs` reads `index.html` from the worktree and inlines its shim and
transpiler regions. Simulating a CRLF page (the same bytes with each newline
doubled to CRLF) with the current exporter gives exactly the old pin's values:

| page bytes | html | html bytes | shim | transpiler |
|---|---|---|---|---|
| LF (this worktree, committed bytes) | `1392552a…` (pinned) | 10292 | `a33ca515…` | `e1d76fb1…` |
| CRLF (main worktree) | `a19c0c65…` (old pin at `ea2a2f8`) | 10391 | `17fbb6da…` (old pin) | `35e52d13…` |

So `10391` / `a19c0c65…` is the CRLF rendering of the page, not the output of
`95d36a6`. The pin was already regenerated from the committed LF bytes by
`be3e5ba` (`plan: the tree is LF, so a tool's rewrite is not a whole-file
change`, an ancestor of this branch). This row's row note is corrected to say
so.

## `--only sdk-export`

The `sdk-export` registry entry is not on this branch - it lives on
`plan/c2-4-register-the-export-guard` (commit `60f8637`), which is still
unmerged, so in this worktree `node tools/checks.mjs --only sdk-export` finds
zero entries (`0 passed · 0 failed · 0 skipped of 0`). Run where that entry is
present and the checkout is LF, it reports:

```
$ cd C:/Users/kevin/fc-work/c2-4-register-the-export-guard
$ git ls-files --eol index.html
i/lf    w/lf    attr/text=auto eol=lf 	index.html
$ node tools/checks.mjs --only sdk-export
check            detail
sdk-export     ok    4.1s
1 passed · 0 failed · 0 skipped of 1
```

Limits a reviewer should know:

- The main checkout's stale `w/crlf` `index.html` will still fail the
  `sdk-export` entry when c2-4's merge gate runs there, because the driver's
  post-merge gate runs in the main tree. Fixing that checkout is a re-checkout
  (`git ls-files -z | xargs -0 rm -f` then `git checkout -- .`) or the
  follow-up row `the-export-normalizes-page-line-endings`, which normalizes
  the page bytes in `sdk/export.mjs` so output is the same on both checkouts.
  Neither is in this row's declared files (`spec/sdk/export-goldens.json` and
  this evidence file).
- No version was written: this repository states none.
