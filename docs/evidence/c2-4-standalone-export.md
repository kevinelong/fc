# Evidence - C2.4 Standalone export

Task: `c2-4-standalone-export` · 2026-12-04 · branch `plan/c2-4-standalone-export` ·
worktree `C:\Users\kevin\fc-work\c2-4-standalone-export` · based on `09fcbc6`.

The row's acceptance, verbatim: *an exported pinned example opens headlessly, changes the
canvas, and needs no network.* The plan's unit (C2.4) adds: *wrap the shipped
runnable-JavaScript export rather than implementing a second exporter; preserve its
documented unsupported behavior*, and its own acceptance line ends *throws no error; source
and runtime versions are recorded in the result.*

## What landed

| File | What it is |
|---|---|
| `sdk/export.mjs` | the `export-html` operation: reads the page's three exporter regions out of `index.html` (transpiler, `#fc-runtime-src` shim, `buildExportHtml()`) and calls the page's own function with a document stub; returns the envelope, the document text, the source/runtime/page identities, and one artifact when a path is named |
| `sdk/index.mjs` | the seventh export: `exportHtml(request[, { outputFile }])` |
| `sdk/cli.mjs` | the `export-html` command, `--out FILE` for both artifact-writing commands, the human view |
| `sdk/runtime-adapter.mjs` | `ENGINE_FILES`, `RUNTIME_VERSION` and `checkSource` exported - the identities the result records and the one source check `export-html` shares with the other operations |
| `sdk/README.md` | the export contract, the two library tables, the CLI and guard lists |
| `spec/sdk/export-test.mjs` | the guard: 26 checks over surface, the shipped wrapper, pins, determinism, the write boundary, refusals, and two headless opens with the network dead |
| `spec/sdk/export-goldens.json` | pins for two examples: source hash, document hash and bytes, shim and transpiler ids |
| `spec/sdk/exports/unsupported.fc` | the pinned fixture built on the shim's documented no-ops (a tag, its hit handler, `broadcast`, an unknown verb) |
| `spec/sdk/{render,scenario,trace}-test.mjs` | their pinned public-surface lists gain `exportHtml`; render's `--out` refusal follows the new wording |

No schema changed: `request.schema.json` already carried `export-html` (source only) and the
envelope already allowed `result` and `artifacts`. No version was written or bumped.

## Decisions a reviewer must read with the diff

**The exporter is the page's function, not a copy of its logic.** `buildExportHtml()` lives
inside an IIFE in `index.html` and is not importable, and its only sibling artifacts are the
shim (exists nowhere else) and the transpiler's inline copy. `sdk/export.mjs` therefore reads
the three regions and calls the function the "run this"/"download" buttons call, with a stub
`document` answering exactly the two ids it reads (`editor`, `fc-runtime-src`). A second
implementation would have to restate the wrapper's HTML, the `let`/`const` -> `var` hoist and
the `</script>` escape, and would drift on the first page change. The coupling is explicit
and loud: a missing marker is `fc.export.shipped` (exit 2), and a builder that returns a
non-string is an internal error - never a quietly different document.

**Two extraction rules are named in the code because they are the fragile part.** The shim
is the text between its `text/plain` tag and the next `</script>` (what the element's
`textContent` is); the builder is the lines from `function buildExportHtml(){` to the first
line that is exactly `  }` at its two-space indentation. Both failures name the marker.

**The result records content ids, because this repository states no version.**
`result.source` is the source's SHA-256 and byte count; `result.runtime.version` is the
engine content id (equal to the envelope's `runtimeVersion`, asserted) with
`result.runtime.files`; `result.shipped` names `index.html` and the SHA-256 of the page, the
shim and the transpiler region; `result.html` is `{ bytes, sha256, text }`.

**There is no "untranslatable program" verdict path, and that is deliberate.** The first
draft mapped the page's `null` return to `fc.export.build`. Measured: the fc parser accepts
every malformed input tried, and the transpiler's `default:` case emits a labelled fallback
rather than throwing, so `buildExportHtml` cannot return `null` for any source the parser
takes. A branch that cannot be reached is a claim nobody can test, so it was removed; a
non-string from the page is `fc.internal` (exit 3), which is what it is - the page's
exporter changed. The guard instead pins the reachable documented behaviour: an unknown verb
reaches the document as the transpiler's `-- <verb>` comment.

**`--out` now names two operations.** `render` and `export-html` are the only commands that
write, so `WRITES_OUTPUT` is one list in `sdk/cli.mjs`; the refusal message changed from
"only applies to render" to "applies to render and export-html only", and
`spec/sdk/render-test.mjs` asserts the new wording. The document is still returned inline in
`result.html.text` when no path is named, so the operation is usable without touching a file.

**Chrome is required by this guard.** Half the acceptance is a browser fact; the guard exits
2 naming `CHROME=/path/to/chrome` when no browser is found, the way `visual-golden.cjs`
does. The aggregate entry is therefore a row, not an edit: `tools/checks.mjs` is outside this
row's declared files - see `docs/rows/c2-4-register-the-export-guard.json`.

## Acceptance: an exported pinned example opens headlessly, changes the canvas, needs no network

```
node spec/sdk/export-test.mjs
  examples/pong.fc: frames 8->61, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
  spec/sdk/exports/unsupported.fc: frames 8->61, 8/8 distinct canvas signatures, 1 request(s) (0 remote), 0 error(s)
export: 26/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; 2 documents opened in headless Chrome offline, 2 browser warning(s)
# exit 0, about 4.1 s
```

How each half is measured:

- **Opens headlessly.** Each document is written by `exportHtml(..., { outputFile })` and
  navigated as a `file://` URL in headless Chrome (`--headless=new`,
  `--remote-debugging-port=0`, a private profile, so no fixed port collides with another
  gate). Errors counted: `Runtime.exceptionThrown`, `Runtime.consoleAPICalled` of type
  `error`/`assert`, and `Log.entryAdded` at level `error` - zero for both documents. The two
  warnings recorded are Chrome's own: the `getImageData` advice provoked by this sampler.
- **Changes the canvas.** The page samples its own `#fcx` canvas eight times, 120 ms apart,
  and reports a 32-bit hash of the 128x128 RGBA plus the non-zero byte count and
  `window.frame`. Both documents show 8/8 distinct signatures, a non-blank first frame, and a
  loop counter that advances (both 8 -> 61 in the quoted run; the counts move by a frame or
  two between runs because the samples are wall-clock, and the check requires an advance,
  not a number).
- **Needs no network.** The browser is launched with `--host-resolver-rules=MAP * ~NOTFOUND`
  and the CDP network emulated offline before the first navigation. Each document made exactly
  one request - its own `file://` URL - and zero non-`file://` requests, and there were no
  `Network.loadingFailed` events. The document itself carries exactly two inline `<script>`
  blocks and no `http`, `//`-prefixed or `<link>` reference (asserted separately).

The pins the same guard compares (`spec/sdk/export-goldens.json`):

| example | source SHA-256 | document bytes | document SHA-256 |
|---|---|---|---|
| `examples/pong.fc` | `df8e78c0c327…c6f1c817` | 10391 | `a19c0c6532de…d89c2b3f` |
| `spec/sdk/exports/unsupported.fc` | `1ba22391609c…f7e54ecf65` | 9390 | `cbdc601bc66d…b13d031f51` |

and both pins are `shimSha256 17fbb6da08ca…683ff3778`, `transpilerSha256
0484b4814f17…d58bc6f78`.

## Acceptance: source and runtime versions are recorded in the result

Measured through the CLI, one document in and one envelope out:

```
node sdk/cli.mjs export-html _pong-req.json --json --out _evidence-pong.html
{"ok":true,"artifacts":[{"path":"_evidence-pong.html","sha256":"a19c0c6532de…d89c2b3f"}],
 "html":{"bytes":10391,"sha256":"a19c0c6532de…d89c2b3f"},"src":"df8e78c0c327"}
# exit 0; the file on disk hashes a19c0c65… too (sha256sum), 0 occurrences of http
```

The envelope also states `runtimeVersion sha256:bb954ce4ef91`, `result.runtime.files
["spec/port/spike/fc-core-record.mjs","spec/heal/healer.mjs"]` and
`result.shipped.pageSha256` for `index.html`; the guard asserts the result and the envelope
name the same runtime, and that each `shipped` hash is the hash of the region it names.

## Acceptance: the wrapper is the shipped exporter

- The page's inline transpiler region is byte-identical to `spec/port/spike/transpile.mjs`
  (the cited source of truth, whose own `transpile-embed-check.mjs` owns that rule).
- The document inlines the page's shim byte for byte, and the embedded program equals
  `spec/port/spike/transpile.mjs`'s output for the same source after the page's top-level
  `let`/`const` -> `var` hoist (`var mode = "play";` present; no top-level `let`/`const` for
  `mode`, `ball`, `score1`).
- The shim's documented no-ops are the inlined ones: `set_tag`, `set_behavior`,
  `player_hits`, `broadcast`, `join_room` all appear in the document, and the per-frame
  `safe()` wrapper is present. The no-op fixture opens, animates and logs no error, so a
  standalone game built on tags, behaviours, a hit handler and the multiplayer socket still
  runs - which is the preserved behaviour, not an implementation of it.

## Regressions measured

```
node spec/sdk/cli-test.mjs        cli: 21/21 checks pass - 8 input, 2 human, 11 exit
node spec/sdk/render-test.mjs     render: 34/34 checks pass
node spec/sdk/scenario-test.mjs   scenario: 59/59 checks pass
node spec/sdk/trace-test.mjs      trace: 36/36 checks pass
node spec/sdk/schema-check.mjs    129/129 cases pass - 10 valid fixtures, 119 invalid cases over 89 rules; 16 contract checks OK
```

## Not done, and why

- **No registration in `tools/checks.mjs`**: outside this row's declared files (`sdk/`,
  `spec/sdk/`), so it is filed as the pending row
  `docs/rows/c2-4-register-the-export-guard.json` (minimum 26, summary
  `export: N/N checks pass`, `needs: ['chrome']`).
- **No pixel comparison with the page.** The exported document's pixels are Chrome's,
  sampled only for "did it change"; `tools/visual-golden.cjs` remains the oracle for the
  page's own canvas. Comparing them would pin Skia, which is not this acceptance.
- **No run-before-export.** The shipped button only transpiles; a program that transpiles and
  then fails at runtime stays a page-level fact (`safe()` logs it). Adding an execution gate
  would be a new operation, not a wrap.
- **No second exporter and no page edit.** `index.html` is outside the declared files; the
  shim's coverage of every helper the transpiler can emit was spot-checked (`flash_screen`,
  `shake_camera`, `has_inventory`, `add_item`, `remove_item`, the `define_*` trio are all
  defined), which is why no row was filed for it.
- No schema change, no version, no merge or push.

## What is now fragile

- **The pins pin the page.** Any edit to the shim, the transpiler region or the wrapper text
  moves `htmlSha256` and must be re-pinned deliberately with
  `node spec/sdk/export-test.mjs --update`, reviewing the diff - that is the pin's job.
- **Two marker heuristics carry the wrap.** `  }` at two-space indentation closes
  `buildExportHtml`, and the shim is the slice before the next `</script>`. A reformat of
  either raises a message naming the marker; it cannot silently produce half a document.
- **The document mixes line endings**, because the page's shim is CRLF and the wrapper is
  LF - the same bytes the button produces. Pins are over bytes, so this is stable; a
  normalising editor would move them.
- **`new Function` is V8's parser.** Compiling the page's transpiler region assumes nothing
  but standard function declarations in it. That is true today and the region is pinned.
- **"Changes the canvas" is a sampling fact.** Eight samples over ~1 s, on a machine whose
  headless rAF is not throttled. A machine that throttles background rAF would fail the
  frame-advance check rather than pass on a static frame - the loud direction.
