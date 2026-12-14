# Comment on the row `the-export-normalizes-page-line-endings`

- when: 2026-12-14T17:01:09+00:00
- who: desk/kevin
- verb: comment
- row: the-export-normalizes-page-line-endings

Manager cycle 09:00: row 29 was blocked at 08:53 only because its files declaration named sdk\export.mjs alone. Its work (commit b70ad51: sdk/export.mjs + spec/sdk/export-test.mjs, 26/26 LF and CRLF, checks 38/38) is sound; the guard test reads raw index.html in pageRegions() and pageSha256, so the CRLF acceptance requires editing it. files now includes spec\sdk\export-test.mjs and the row is pending again. When it lands and main's export-test is 26/26, fc c2-4 needs a hand reset to pending (Q35/Q43).
