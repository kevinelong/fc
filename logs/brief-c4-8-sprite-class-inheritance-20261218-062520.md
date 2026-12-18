You are working in C:\Users\kevin\fc-work\c4-8-sprite-class-inheritance on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\c4-8-sprite-class-inheritance is your own git worktree of C:\Users\kevin\fc, on branch 'plan/c4-8-sprite-class-inheritance'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: c4-8-sprite-class-inheritance
TITLE: Sprites can be extended as classes: class enemy extends sprite {hp: 3}
ACCEPTANCE: node tools/row-sprite-class-check.mjs must exit 0: the parser and spec/lang/fc-core.mjs accept `class enemy extends sprite { hp: 3, behavior: chase }` and a further `class boss extends enemy { hp: 30 }`, sprites created from those classes carry the inherited fields, an explicit field in the instance wins over the class default, the transpiler and code panel mirror the class shape, and tools/checks.mjs registers the check

You are already on branch 'plan/c4-8-sprite-class-inheritance'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/c4-8-sprite-class-inheritance.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (index.html, spec/lang/fc-core.mjs, spec/port/spike/fc-core-record.mjs, spec/port/spike/transpile.mjs, spec/port/spike/shape-golden.json, spec/sdk/export-goldens.json, tools/row-sprite-class-check.mjs, tools/checks.mjs, language.md, readme.md). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/c4-8-sprite-class-inheritance.md are bookkeeping and never count. Do not edit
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
  powershell -NoProfile -File scripts/plan-status.ps1 -Repo "C:\Users\kevin\fc" -Set c4-8-sprite-class-inheritance -Note '<one line>'
  - no -Status, so the status is left alone. That file is git-ignored, so row status is not a tracked write any more and
  no merge can carry it.
- If you cannot finish, record that instead: the same command with -Status blocked -Note '<why, one line>', then stop -
  do not attempt a second approach.
- This row's spec is docs/rows/c4-8-sprite-class-inheritance.json. Edit that file and commit it if the row's own wording needs
  correcting; docs/PLAN.json is a generated index the driver regenerates on the trunk, so do not edit it.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md, docs/PLAN.json (the generated index) and this row at docs/rows/c4-8-sprite-class-inheritance.json first. End your reply with a one-line summary.