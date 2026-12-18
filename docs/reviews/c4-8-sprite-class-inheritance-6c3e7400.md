# Comment on the row `c4-8-sprite-class-inheritance`

- when: 2026-12-18T14:19:02+00:00
- who: desk/kevin
- verb: comment
- row: c4-8-sprite-class-inheritance

Manager cycle 06:20 (measured): the 01:07 gate failed at check sdk-export - 'examples/pong.fc: the transpiler moved' (25/26). spec/port/spike/transpile.mjs is embedded in exported HTML and its sha256 is pinned in spec/sdk/export-goldens.json; after changing it run 'node spec/sdk/export-test.mjs --update' (documented in that file's header) to refresh the pins. spec/sdk/export-goldens.json is now in the row's files list (row-spec fix 62894d2 on main). Then run the full gate 'node tools/checks.mjs --strict' before finishing.
