You are working in C:\Users\kevin\fc-work\c4-1-csharp-target on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\c4-1-csharp-target is your own git worktree of C:\Users\kevin\fc, on branch 'plan/c4-1-csharp-target'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: c4-1-csharp-target
TITLE: C#/Unity compiler target: the real-code panel mirrors a program in C#, and transpile-diff pins it
ACCEPTANCE: node tools/row-csharp-target-check.mjs must exit 0: transpile(parse(coin-quest), 'csharp') emits C# with a using System header and class/method shape rather than falling back to Python, the panel offers C#, and the existing transpile-diff/embed checks still pass after the golden is re-pinned

You are already on branch 'plan/c4-1-csharp-target'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/c4-1-csharp-target.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (spec/port/spike/transpile.mjs, spec/port/spike/dump-transpile.mjs, spec/port/spike/transpile-diff.mjs, spec/port/spike/transpile-golden.json, spec/port/spike/transpile-embed-check.mjs, spec/sdk/export-goldens.json, index.html, tools/row-csharp-target-check.mjs, tools/checks.mjs, README.md). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/c4-1-csharp-target.md are bookkeeping and never count. Do not edit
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
  powershell -NoProfile -File scripts/plan-status.ps1 -Repo "C:\Users\kevin\fc" -Set c4-1-csharp-target -Note '<one line>'
  - no -Status, so the status is left alone. That file is git-ignored, so row status is not a tracked write any more and
  no merge can carry it.
- If you cannot finish, record that instead: the same command with -Status blocked -Note '<why, one line>', then stop -
  do not attempt a second approach.
- This row's spec is docs/rows/c4-1-csharp-target.json. Edit that file and commit it if the row's own wording needs
  correcting; docs/PLAN.json is a generated index the driver regenerates on the trunk, so do not edit it.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md, docs/PLAN.json (the generated index) and this row at docs/rows/c4-1-csharp-target.json first. End your reply with a one-line summary.