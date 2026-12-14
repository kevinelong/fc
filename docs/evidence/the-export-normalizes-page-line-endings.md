# The export normalizes the page's line endings before inlining

Row: `the-export-normalizes-page-line-endings`, branch
`plan/the-export-normalizes-page-line-endings`, base `c925c47`.

## What changed

| path | change |
|---|---|
| `sdk/export.mjs` | `shipped()` reads `index.html` and converts `\r\n` to `\n` before slicing the shim, transpiler and builder regions, so `pageSha256`, the inlined shim and the emitted document are the committed LF bytes on any checkout |
| `spec/sdk/export-test.mjs` | `pageRegions()` applies the same LF normalization to the page, and the `shipped.pageSha256` check compares against the normalized `REGIONS.page` instead of the raw worktree bytes |

Nothing else changed. The pins in `spec/sdk/export-goldens.json` were not touched.

## Measured after (this branch)

LF worktree (`grep -c $'\r' index.html` = 0):

```
$ node spec/sdk/export-test.mjs
  examples/pong.fc: frames 6->58, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
  spec/sdk/exports/unsupported.fc: frames 6->59, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
export: 26/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; 2 documents opened in headless Chrome offline, 2 browser warning(s)
```

CRLF worktree (`index.html` temporarily rewritten LF -> CRLF, 8958 CR lines; restored afterwards,
`git diff --stat -- index.html` empty):

```
$ node spec/sdk/export-test.mjs
  examples/pong.fc: frames 8->60, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
  spec/sdk/exports/unsupported.fc: frames 8->60, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
export: 26/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; 2 documents opened in headless Chrome offline, 2 browser warning(s)
```

The `pin` check passed in both runs, which is the acceptance's content: `examples/pong.fc`
stays `1392552a8ae90b2be1b57e47af018019e16d2c90f2e78a1573c38a27c283c3c8` / 10292 with shim
`a33ca5153c8ccf49a1192dd052af08684fb80ea9ba7976b255a8582eef072476` and transpiler
`e1d76fb14b0c0ae41a25b5bc3588d4d8f07f99915ec305be43fc7cf1a061748e`, and
`spec/sdk/exports/unsupported.fc` stays
`c8a89921814fa2f41d2af9dfbfdf046e4284a1b871005ae230f5dd6557e0ffa9` / 9291.

## Why

`the-pong-pin-names-what-moved` measured the main checkout at `c653806` with `index.html` i/lf
w/crlf: `sdk/export.mjs` inlined the CRLF bytes and emitted 10391 bytes instead of 10292. The
exporter's output must name the committed source, not the checkout's transfer encoding.
