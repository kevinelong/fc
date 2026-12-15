You are working in C:\Users\kevin\fc-work\the-export-guard-row-names-a-base-failing-gate on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\the-export-guard-row-names-a-base-failing-gate is your own git worktree of C:\Users\kevin\fc, on branch 'plan/the-export-guard-row-names-a-base-failing-gate'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: the-export-guard-row-names-a-base-failing-gate
TITLE: The c2-4 export-guard row names a gate that fails at base, not the green export-test
ACCEPTANCE: `node tools/gate-sdk-export-row.mjs` exits 0 (it exits 1 at base: the c2-4 row still names node spec/sdk/export-test.mjs, which exits 0 at base); docs/rows/c2-4-register-the-export-guard.json acceptance starts with `node tools/gate-sdk-export.mjs` and keeps its tools/checks.mjs and sdk-export prose; no other field changes.

You are already on branch 'plan/the-export-guard-row-names-a-base-failing-gate'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/the-export-guard-row-names-a-base-failing-gate.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (docs\rows\c2-4-register-the-export-guard.json). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/the-export-guard-row-names-a-base-failing-gate.md are bookkeeping and never count. Do not edit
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
- Never open a window on the person's screen: a check that needs a GUI runs on a private desktop, and the repository's own gate says how.
- Never touch C:/Users/kevin/Pictures/zimage-ui.
- Do NOT record this row done: the driver does, after your branch is on the trunk, with the commit that carries it -
  and C:\Users\kevin\fc\logs\plan-state.db's writer refuses 'done' from anyone whose row names no commit the trunk holds. What a
  session records is its one-line result, and commit NOTHING for it: run
  powershell -NoProfile -File scripts/plan-status.ps1 -Repo "C:\Users\kevin\fc" -Set the-export-guard-row-names-a-base-failing-gate -Note '<one line>'
  - no -Status, so the status is left alone. That file is git-ignored, so row status is not a tracked write any more and
  no merge can carry it.
- If you cannot finish, record that instead: the same command with -Status blocked -Note '<why, one line>', then stop -
  do not attempt a second approach.
- This row's spec is docs/rows/the-export-guard-row-names-a-base-failing-gate.json. Edit that file and commit it if the row's own wording needs
  correcting; docs/PLAN.json is a generated index the driver regenerates on the trunk, so do not edit it.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md, docs/PLAN.json (the generated index) and this row at docs/rows/the-export-guard-row-names-a-base-failing-gate.json first. End your reply with a one-line summary.