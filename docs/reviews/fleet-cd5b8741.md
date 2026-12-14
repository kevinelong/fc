# Comment on the fleet

- when: 2026-12-14T05:45:31+00:00
- who: desk/kevin
- verb: comment
- row: (none)

Manager cycle 2026-12-13: the five aa-* row blocks are store drift, not unfinished work - each says main carries the commits (aa-1..aa-5 at f11e05f) and the strict gate is 38/38, but a person must still run each row own acceptance before it is recorded. They hold aa-6-export-with-assets-and-parity through depends_on, so fc newest work cannot be claimed until they are either recorded or repointed. This cycle did not record them: naming a done requires the row own acceptance, and the strict gate is not that acceptance. c2-4-register-the-export-guard was re-queued instead (its block was stale against a 9-day-old branch).
