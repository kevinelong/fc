# Comment on the row `c2-4-register-the-export-guard`

- when: 2026-12-13T19:00:41+00:00
- who: desk/kevin
- verb: comment
- row: c2-4-register-the-export-guard

c2-4's block is a declaration gap, measured on the kept branch: it changes exactly two undeclared files and both are the row's own subject. spec/sdk/export-test.mjs normalizes CRLF before hashing (a CRLF worktree hashes different bytes, so the pin was platform-dependent; render-test.mjs already normalizes for the same reason), and spec/sdk/export-goldens.json moves examples/pong.fc sourceSha256 df8e78c0 -> 72eb533b, the pin re-derived from the normalized text. With only tools/checks.mjs declared, a platform-stability fix read as scope creep. Decision left to a person: widen the declaration by those 2 paths and re-flag the row, or split the platform fix into its own row; this cycle did not edit the declaration.
