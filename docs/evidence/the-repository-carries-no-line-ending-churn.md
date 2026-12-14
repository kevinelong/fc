# A file written by a tool does not become a whole-file change

Row: `the-repository-carries-no-line-ending-churn`, branch
`plan/the-repository-carries-no-line-ending-churn`, base `17bb514`.

## What changed

| path | change |
|---|---|
| `.gitattributes` (new, tracked) | `* text=auto eol=lf` and `*.fc -text`, with the reason beside each rule |
| `spec/sdk/export-test.mjs` | `sourceOf` normalizes CRLF to LF before hashing, as `render-test.mjs:68` already did |
| `spec/sdk/export-goldens.json` | regenerated from the committed bytes (`--update`), see "The pins" below |

Nothing else changed: `.gitattributes` declares the endings once, and the worktree was
rewritten to match it without a content change (`git status --short` after the rewrite
showed only `A .gitattributes`).

## Measured before (main checkout, same commit `17bb514`)

```
$ git config --get core.autocrlf
true
$ git ls-files --eol spec/sdk | awk '{print $1" "$2}' | sort | uniq -c
     35 i/lf w/crlf
$ tr -cd '\r' < spec/sdk/export-test.mjs | wc -c
553
$ git show HEAD:spec/sdk/export-test.mjs | wc -l
553
$ node spec/sdk/export-test.mjs
FAIL pin/both pinned examples still export to their pinned bytes: examples/pong.fc: the transpiler moved
export: 25/26 checks pass - ...
```

All 35 files index LF, worktree CRLF, `attr/` empty: git stores LF and `core.autocrlf=true`
checks CRLF out, so the worktree disagrees with the store by one byte per line (553 CR bytes
in `export-test.mjs`, one per line), and any tool that writes LF leaves a whole-file diff.

`docs/evidence/c3-1-capability-enforcement.md` and `c3-2-agent-adapter.md` record the other
face of the same red: `sourceSha256` for `spec/sdk/exports/unsupported.fc` was
`bc30abe0…` from the CRLF worktree against the pin `1ba22391…`, the LF blob.

## Measured after (this branch)

```
$ git ls-files --eol spec/sdk | awk '{print $1" "$2" "$3}' | sort | uniq -c
      7 i/lf w/lf attr/-text
     28 i/lf w/lf attr/text=auto
$ git ls-files --eol spec/sdk | grep -c crlf
0
$ git ls-files --eol | awk '{print $1" "$2}' | sort | uniq -c
    108 i/-text w/-text
    641 i/lf w/lf
      3 i/none w/none
```

The 108 `-text` files are the committed PNG/MP4/PDF and friends; `text=auto` already left
them alone before this row and still does (`i/-text w/-text`, no `attr/`), and the 3 `none`
files are empty. The 641 text files are LF in the index and LF in the worktree.

Mechanics, for anyone repeating the rewrite: `git checkout-index -a -f` did **not** apply
`eol=lf` here (measured: files stayed `w/crlf`); `git ls-files -z | xargs -0 rm -f` followed
by `git checkout -- .` did (files missing from the worktree are written through the
attribute stack). The rewrite changed no committed bytes: `git status --short` showed only
the new `.gitattributes`.

### A fresh checkout is LF

```
$ git -c core.autocrlf=true clone -q -b plan/the-repository-carries-no-line-ending-churn C:/Users/kevin/fc <tmp>/clone
$ git config --get core.autocrlf
true
$ git ls-files --eol spec/sdk | awk '{print $1" "$2}' | sort | uniq -c
     35 i/lf w/lf
$ file spec/sdk/export-test.mjs
ASCII text
$ printf '// probe\n' >> spec/sdk/export-test.mjs && git diff --numstat
1	0	spec/sdk/export-test.mjs
```

Same `autocrlf=true`, 35/35 LF on checkout, and a tool's one-line LF append is a one-line
diff - the change this row is named for.

## The pins

```
git show HEAD:examples/pong.fc | sha256sum                     72eb533b…   new pin (LF blob)
git show HEAD:examples/pong.fc | sed 's/$/\r/' | sha256sum     df8e78c0…   old pin (CRLF bytes)
git show HEAD:spec/sdk/exports/unsupported.fc | sha256sum      1ba22391…   pin, unchanged (LF blob)
... | sed 's/$/\r/' | sha256sum                                bc30abe0…   the old failure
```

`examples/pong.fc` was converted to CRLF in the worktree (71 CR bytes), which `-text` makes a
real 71/71 byte diff, and the guard still passes - the pin does not move when the text is
normalized:

```
$ git diff --numstat -- examples/pong.fc
71	71	examples/pong.fc
$ node spec/sdk/export-test.mjs
export: 26/26 checks pass - 3 surface, 6 shipped, 1 pin, 2 determinism, 4 write, 3 refusal, 1 build, 4 headless, 2 network; ...
```

`--update` also regenerated the page pins (`htmlSha256`, `htmlBytes`, `shimSha256`,
`transpilerSha256`), because the document inlines the shim read from `index.html` and the
pins were last written on a CRLF worktree. They were stale in content as well, and that is
pre-existing: the old `transpilerSha256` `0484b481…` is exactly the CRLF form of the region
in `ea2a2f8` (the commit that added the export operation), while the committed LF region at
that commit hashes to `d859e37f…` and the current page hashes to `e1d76fb1…`. Ten commits
after `ea2a2f8` touched `index.html` (`9de740b` first changed the transpiler region), and the
guard's pin was never regenerated - it could not fail in the checkout where the gate ran,
because the CRLF pin matched the CRLF worktree only until the page changed. Regenerating from
the committed bytes is what makes the pin name the page the branch ships. The `shimSha256`
moving `17fbb6da…` -> `a33ca515…` is the same fact from the other side: `a33ca515…` is the
shim's committed LF bytes, `17fbb6da…` its CRLF form.

## The gate

```
$ node tools/checks.mjs --strict
38 passed · 0 failed · 0 skipped of 38
EXIT=0
```

Run twice on this worktree (149.7 s and 149.7 s), once before the evidence file existed and
once after, both exit 0. `sdk-export` is one of the 38 and reports `export: 26/26`.

Pre-existing, not this row: `node spec/sdk/runtime-adapter-test.mjs` is 251/263 in both the
main checkout and this branch (`parity/run ...: vars differ from the plain core`, 12 cases).
It is not registered in `tools/checks.mjs`, so the strict gate does not see it.

## Limits a reviewer should know

- A checkout made **before** this declaration keeps its CRLF bytes until it is checked out
  again: `git pull` updates only the paths the merge changed, and 33 of the 35 `spec/sdk`
  files are not among them. On a clean pre-existing checkout, `git reset --hard` re-applies
  the declaration to every path. The main checkout still shows 35 x `i/lf w/crlf` and
  `export: 25/26` at `17bb514`; a fresh worktree or clone of the branch is LF, measured above.
- `*.fc -text` means a program's bytes are identity: a tool that writes CRLF into a `.fc`
  file makes a whole-file diff and git does not quietly normalize it away. The pin stays put
  (measured), so the guard does not re-derive a hash for a byte-representation change; the
  tree still shows it.
- Pin regeneration is a review decision, not a mechanical step. The regenerated page pins
  record the shipped page as of this branch; a reviewer comparing `0484b481…` with
  `e1d76fb1…` is looking at 10 commits of `index.html` work that the old pin could no longer
  see, not at a line-ending change.
