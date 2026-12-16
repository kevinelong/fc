# Evidence - Register the AA6 parity guard in the aggregate checks

Task: `aa-7-register-aa6-parity` · 2026-12-16 · branch
`plan/aa-7-register-aa6-parity` · worktree
`C:\Users\kevin\fc-work\aa-7-register-aa6-parity`.

The row's acceptance, verbatim: *`node tools/gate-aa6-register.mjs` must exit 0: one entry
is added to `tools/checks.mjs` with name 'aa6-parity', run 'node tools/aa6-parity.mjs',
min 14, and needs ['chrome']; `node tools/checks.mjs --only aa6-parity` reports it ok on a
machine with Chrome and SKIP naming chrome on one without; `tools/aa6-parity.mjs` reports
14/14 checks pass.*

## What landed

One entry in `tools/checks.mjs`, after `sdk-export`, registered like the SDK guards before
it - the guard's own summary re-used rather than its cases restated, plus a floor so a
silent or `0/0` run fails here too:

```js
{ name: 'aa6-parity', cwd: ROOT, run: 'node tools/aa6-parity.mjs', min: 14,
  needs: ['chrome'], expect: same(`aa6-parity: (\\d+)/\\1 checks pass`) },
```

No new guard was written, no other declared file changed, no version was written
(the repository states none).

## Acceptance 1: the gate fails at base and passes here

At base (`tools/checks.mjs` without the entry):

```
node tools/gate-aa6-register.mjs
gate-aa6-register: tools/checks.mjs has no aa6-parity entry for node tools/aa6-parity.mjs with min 14 and needs chrome
# exit 1
```

After the edit:

```
node tools/gate-aa6-register.mjs
exported document: 996821 bytes  sha256 7ad2fac822fb749172384c7e8d57251a6c216a60cef977b3cb7c42731acb5e8a
embedded assets: image title (34812 bytes), sample explode (10712 bytes), music alienend (691098 bytes)

fc Alien Alley slice: 320x200  RGBA sha256 437cc947c3dae42b5f929024554f57c3c7c04bc009c508435491420f9b79e298
in-editor first frame: 320x200  RGBA sha256 437cc947c3dae42b5f929024554f57c3c7c04bc009c508435491420f9b79e298

reference captures at 320x200 (nearest-neighbour downscale), compared with the fc slice:
  capture                                   src        exact px              max  mean   >23px   bbox
  rust/shots/title.png                      960x600    63533/64000 99.27%    255  0.33   208     [3,189,316,197]
  fidelity/original/html-title.png          320x200    63040/64000 98.50%    157  0.44   438     [1,178,318,197]
  fidelity/original/dos-now.png             640x400    31525/64000 49.26%    23   3.57   0       [0,1,318,198]
  rust/shots/play.png                       960x600    24058/64000 37.59%    255  51.03  36080   [0,1,319,199]  (different screen)
  fidelity/original/rust-play-320.png       320x200    24051/64000 37.58%    255  51.00  36067   [0,1,319,199]  (different screen)
  fidelity/original/html-play.png           320x200    23233/64000 36.30%    255  52.56  36910   [0,1,319,199]  (different screen)
  fidelity/original/dos-playA.png           640x400    23828/64000 37.23%    255  52.24  35886   [0,1,319,199]  (different screen)
  fidelity/original/dos-playB.png           640x400    23837/64000 37.25%    255  51.98  35924   [0,1,319,199]  (different screen)

aa6-parity: 14/14 checks pass - 1 export, 1 assets, 1 browser, 2 parity, 1 audio, 8 capture
gate-aa6-register: OK
# exit 0
```

## Acceptance 2: the aggregate reports it ok

`node tools/checks.mjs --list` lists `aa6-parity` with `chrome`. Running the entry:

```
node tools/checks.mjs --only aa6-parity
check            detail
aa6-parity     ok    3.2s

1 passed · 0 failed · 0 skipped of 1
# exit 0
```

## Acceptance 3: SKIP naming chrome without a browser

`findChrome()` in `tools/chrome-path.cjs` was made to see no Chrome by a throwaway
preload (kept outside the repo) that clears `CHROME` and makes `fs.existsSync` report the
browser paths absent:

```
node --require <tmp preload> tools/checks.mjs --only aa6-parity
check            detail
aa6-parity     skip  needs chrome

0 passed · 0 failed · 1 skipped of 1
# exit 0
```

## Acceptance 4: tools/aa6-parity.mjs reports 14/14 checks pass

Shown in the gate output above (`aa6-parity: 14/14 checks pass - 1 export, 1 assets,
1 browser, 2 parity, 1 audio, 8 capture`), exit 0.

## Not done, and why

- No bare `node tools/checks.mjs` run: the entry's selection and summary are proven
  above, and the rest of the aggregate is unchanged by one appended array element.
- No merge, no push, no version bump (the repository states none).

## What is now fragile

- **The floor is 14.** A legitimate new check passes (floor, not equality); an accidental
  loss turns the entry red only below 14, the same trade the other registered guards make.
- **The regex is anchored on the guard's exact summary prefix** (`aa6-parity: `). Renaming
  the summary line without updating this entry fails as "no summary line", never a silent pass.
- **The entry declares `needs: ['chrome']` on purpose**: without a browser the aggregate
  SKIPs rather than running a guard that exits 2 on half an acceptance. It also needs
  `playwright-core` (present here; not declared as `pw` because the acceptance names
  `['chrome']`; without it the guard exits 2 and the entry reports FAIL).
