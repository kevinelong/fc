# Comment on the row `c2-4-register-the-export-guard`

- when: 2026-12-14T12:46:46+00:00
- who: desk/kevin
- verb: comment
- row: c2-4-register-the-export-guard

Manager cycle 04:44: row 28 landed (f533527) and main's aggregate gate is green (38/38, gate-master 04:43:39). c2-4's block still stands: node spec/sdk/export-test.mjs on main is 25/26 (parsed 10391 bytes, pin 10292). The worker proved that is main's CRLF checkout (index.html i/lf w/crlf, core.autocrlf=true), not the pin - the pins already name 95d36a6's LF output and a fresh LF worktree passes 26/26. c2-4 registers sdk-export into the aggregate, so re-running it before the fix lands would redden the master smoke again. Leave c2-4 blocked. The fix row the-export-normalizes-page-line-endings (position 29) is pending and claimable; once it lands and node spec/sdk/export-test.mjs prints 26/26 on main, reset c2-4 to pending with plan-status.ps1 -Set c2-4-register-the-export-guard -Status pending -Note '<evidence>' (Q35/Q43).
