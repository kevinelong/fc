You are working in C:\Users\kevin\fc-work\the-gate-runs-beside-a-gate on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\the-gate-runs-beside-a-gate is your own git worktree of C:\Users\kevin\fc, on branch 'plan/the-gate-runs-beside-a-gate'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: the-gate-runs-beside-a-gate
TITLE: Two gate runs in one repository no longer collide on a fixed port or on apid/data
ACCEPTANCE: node tools/gate-parallel-test.mjs exits 0 with three named cases, each of which fails at base on 2026-12-03: (1) 'two concurrent gates do not share a listening port' spawns `node tools/checks.mjs --only app-api` and `node tools/checks.mjs --only share` at the same time, both exit 0, and neither run's output contains EADDRINUSE; (2) 'a concurrent gate gets its own apid data directory' shows the two runs' apid data paths differ and neither is apid/data; (3) 'no harness binds a fixed port' shows the literals 8095, 8096, 8097 and 9336 appear only in the allocator that hands ports out. Measured at base: the 16:19 run of `node tools/checks.mjs --strict` reported `27 passed - 4 failed`, the failures being `EADDRINUSE ... 8095`, `EADDRINUSE ... 8097` and `401 not signed in` from a second run sharing apid/data; tools/app-api-e2e.mjs:24 declares API_PORT = 8096, WEB_PORT = 8095, CDP_PORT = 9336, and tools/share-e2e.mjs:20 and tools/a11y-check.mjs:28 each declare PORT = 8097.

You are already on branch 'plan/the-gate-runs-beside-a-gate'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/the-gate-runs-beside-a-gate.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (tools/, apid/). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/the-gate-runs-beside-a-gate.md are bookkeeping and never count. Do not edit
  docs/RESUME.md unless this entry declares it: it is a shared document, not a scratch file.
- Do NOT invent a version. This repository states none, the driver bumps none on merge, so the change lands with the
  number it already had - there is no version line to write anywhere.
- Write the ledger entry's "title" as the change and its "note" as the reasoning: a person reads the note before the
  diff, so it should say what changed and why.
- Do NOT merge, rebase or push master. The driver merges and pushes; you push nothing.
- Commit on this branch as you go: the work is what the branch holds, not what its tree holds at the end.
- Leave the tree clean when you finish: the driver removes it, and it will not remove one with uncommitted work.
- Write this turn's notes in the note file the driver created for you under notes\ - one file per turn, named
  <date>-<task-id>-<worker>.txt. README.md is reserved for long-lived product information: do NOT append a changelog entry to it,
  because every turn doing that is exactly what makes two rounds conflict on prose. Never edit notes\README.md, notes\INDEX.md or
  another turn's note.
- You MAY append a task you discovered, as status "pending", origin "worker", with an acceptance line - in a split repository that is a new file docs/rows/<new-id>.json, committed like any other - but you
  may never mark another task done, reopen a blocked one, or edit an acceptance.
- Dialogs only via scripts/isolated.ps1 on its private desktop; never open a window on the person's screen.
- Never touch C:/Users/kevin/Pictures/zimage-ui.
- Do NOT record this row done: the driver does, after your branch is on the trunk, with the commit that carries it -
  and C:\Users\kevin\fc\logs\plan-state.db's writer refuses 'done' from anyone whose row names no commit the trunk holds. What a
  session records is its one-line result, and commit NOTHING for it: run
  powershell -NoProfile -File scripts/plan-status.ps1 -Repo "C:\Users\kevin\fc" -Set the-gate-runs-beside-a-gate -Note '<one line>'
  - no -Status, so the status is left alone. That file is git-ignored, so row status is not a tracked write any more and
  no merge can carry it.
- If you cannot finish, record that instead: the same command with -Status blocked -Note '<why, one line>', then stop -
  do not attempt a second approach.
- This row's spec is docs/rows/the-gate-runs-beside-a-gate.json. Edit that file and commit it if the row's own wording needs
  correcting; docs/PLAN.json is a generated index the driver regenerates on the trunk, so do not edit it.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md, docs/PLAN.json (the generated index) and this row at docs/rows/the-gate-runs-beside-a-gate.json first. End your reply with a one-line summary.