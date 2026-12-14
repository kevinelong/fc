# Comment on the fleet

- when: 2026-12-14T00:15:04+00:00
- who: desk/kevin
- verb: comment
- row: (none)

The five aa rows (aa-1..aa-5) are blocked on a prose acceptance, and this cycle read all five: none names a command, so 'a person must run this row's own acceptance' currently means 'a person must first write the harness'. Three of the five are cheapest to settle together, in one browser session: aa-5's two claims ('a corpus program reports the same first three random numbers for a fixed seed on two runs' and 'an edge-press counter reports exactly the number of synthetic presses the test sends') are pure runtime facts provable by one Playwright script that runs doctest/corpus programs and reads fc's own reported values; aa-1's is the same script with canvas.width/height read after Run; aa-3's is the same script reading the runtime's track name. aa-2 and aa-4 need a screenshot golden and a localStorage round trip and are the two that want a person at the keyboard. Record what was run, not what was decided: plan-status.ps1 -Finish needs the trunk commit, and these five exit only when the acceptance's own numbers are quoted back in the note. (manager cycle 16:14, 2026-12-13)
