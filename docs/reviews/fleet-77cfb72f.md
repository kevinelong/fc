# Comment on the fleet

- when: 2026-12-14T07:32:58+00:00
- who: desk/kevin
- verb: comment
- row: (none)

fc's trunk is red for a reason that is not c2-4: measured tonight 23:31-23:34, 'node tools/checks.mjs --strict' on main at 7d0f18f = 37 passed, 1 failed, 0 skipped of 38, and main registers no sdk-export entry, so the failing check is a different one than the branch's sdk-export pin (pong html hash 10292 -> 10391 in the merged tree's log). Do not re-queue c2-4 until the trunk check is green and named; the five aa-* blocks stay a person's acceptance runs.
