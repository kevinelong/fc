You are working in C:\Users\kevin\fc-work\the-pong-pin-names-what-moved on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\the-pong-pin-names-what-moved is your own git worktree of C:\Users\kevin\fc, on branch 'plan/the-pong-pin-names-what-moved'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: the-pong-pin-names-what-moved
TITLE: The pong export pin names the change that moved it
ACCEPTANCE: `node spec/sdk/export-test.mjs` exits 0 and prints `export: 26/26 checks pass` (it prints `FAIL pin/both pinned examples still export to their pinned bytes: examples/pong.fc: html hash moved (10391 bytes, pinned 10292)` at c653806); `node tools/checks.mjs --only sdk-export` reports that entry ok; `spec/sdk/export-goldens.json` pins the new `htmlSha256` for `examples/pong.fc` and the row's evidence file states which commit moved it (`95d36a6`, 'Demos: half speed + make Pong gamepad-playable') with the emitted-HTML difference attributed to that demo change rather than to the transpiler.

You are already on branch 'plan/the-pong-pin-names-what-moved'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/the-pong-pin-names-what-moved.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (spec\sdk\export-goldens.json, docs\evidence\the-pong-pin-names-what-moved.md). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/the-pong-pin-names-what-moved.md are bookkeeping and never count. Do not edit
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
  powershell -NoProfile -File scripts/plan-status.ps1 -Repo "C:\Users\kevin\fc" -Set the-pong-pin-names-what-moved -Note '<one line>'
  - no -Status, so the status is left alone. That file is git-ignored, so row status is not a tracked write any more and
  no merge can carry it.
- If you cannot finish, record that instead: the same command with -Status blocked -Note '<why, one line>', then stop -
  do not attempt a second approach.
- This row's spec is docs/rows/the-pong-pin-names-what-moved.json. Edit that file and commit it if the row's own wording needs
  correcting; docs/PLAN.json is a generated index the driver regenerates on the trunk, so do not edit it.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md, docs/PLAN.json (the generated index) and this row at docs/rows/the-pong-pin-names-what-moved.json first. End your reply with a one-line summary.