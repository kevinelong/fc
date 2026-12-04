You are working in C:\Users\kevin\fc-work\the-live-ledgers-are-not-content on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\the-live-ledgers-are-not-content is your own git worktree of C:\Users\kevin\fc, on branch 'plan/the-live-ledgers-are-not-content'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: the-live-ledgers-are-not-content
TITLE: The driver's live ledgers are runtime state in .gitignore, not tracked files that make every status read dirty
ACCEPTANCE: node tools/plan-ledgers-test.mjs exits 0 with four named cases: (1) 'no live ledger is tracked' - `git ls-files -- logs` lists none of logs/run-plan.pid, logs/rounds.log, logs/runs.log, logs/plan-notify.txt; (2) 'every live ledger is ignored' - .gitignore names all four under the plan-loop block that already carries logs/plan-state.db and docs/PLAN.json; (3) 'the evidence stays tracked' - `git ls-files -- logs` still lists at least one logs/brief-* and at least one logs/gate-* file, so untracking the ledgers did not untrack the record; (4) 'the test fails on a repository built to be bad' - the same four assertions run against a temporary git repository created with those ledgers committed must report case (1) failing and name the tracked path, so a green line means the check ran. The gate `node tools/checks.mjs --strict` must stay exit 0 (31 of 31) after the change; it is not part of this acceptance because the driver runs it as the round's gate.

You are already on branch 'plan/the-live-ledgers-are-not-content'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/the-live-ledgers-are-not-content.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (tools\plan-ledgers-test.mjs, .gitignore, logs). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/the-live-ledgers-are-not-content.md are bookkeeping and never count. Do not edit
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
  powershell -NoProfile -File scripts/plan-status.ps1 -Repo "C:\Users\kevin\fc" -Set the-live-ledgers-are-not-content -Note '<one line>'
  - no -Status, so the status is left alone. That file is git-ignored, so row status is not a tracked write any more and
  no merge can carry it.
- If you cannot finish, record that instead: the same command with -Status blocked -Note '<why, one line>', then stop -
  do not attempt a second approach.
- This row's spec is docs/rows/the-live-ledgers-are-not-content.json. Edit that file and commit it if the row's own wording needs
  correcting; docs/PLAN.json is a generated index the driver regenerates on the trunk, so do not edit it.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md, docs/PLAN.json (the generated index) and this row at docs/rows/the-live-ledgers-are-not-content.json first. End your reply with a one-line summary.