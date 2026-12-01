You are working in C:\Users\kevin\fc-work\the-checks-gate-is-green-on-this-machine on ONE task from docs/PLAN.json.

C:\Users\kevin\fc-work\the-checks-gate-is-green-on-this-machine is your own git worktree of C:\Users\kevin\fc, on branch 'plan/the-checks-gate-is-green-on-this-machine'. Everything you write goes there. C:\Users\kevin\fc is the main tree: it stays on main and the driver merges from it, so do not edit it, do not check out anything there, and do not remove a worktree.

TASK ID: the-checks-gate-is-green-on-this-machine
TITLE: The checks gate is green again on this machine, without loosening anything
ACCEPTANCE: `node tools/checks.mjs --strict` exits 0 with every check listed as ok on this machine, and the two failures are fixed rather than muted: the check list, each check's `expect` regex, its `needs` list and its `min` seconds are unchanged (a diff that deletes a check, marks it skipped, or relaxes an expectation fails this row), and `cd spec/port/spike && node visual-golden.mjs` prints the pixel-identical count and exits 0 on its own. Measured before the change on 2026-12-01: 29 passed, 2 failed of 31 - spike-golden ("no #result in DOM") and class-e2e (intermittent; its first case samples a 660 KB single file's launcher state on a fixed wait).

You are already on branch 'plan/the-checks-gate-is-green-on-this-machine'. Work only here.

Rules that are not negotiable:
- Do only this task. Do not start the next one.
- Prove it: a test, a check, or a measurement written into docs/evidence/the-checks-gate-is-green-on-this-machine.md. That path carries this task
  id, so it is yours alone and it is never a stray. Claims without evidence are failures.
- Stay inside this entry's declared files (spec/port/spike/visual-golden.mjs, tools/checks.mjs, tools/class-e2e.mjs, docs/STATUS.md). The files this branch
  changes are compared with them before the merge, and a path the entry never declared blocks the task as outside the
  declaration, naming it. docs/PLAN.json and docs/evidence/the-checks-gate-is-green-on-this-machine.md are bookkeeping and never count. Do not edit
  docs/RESUME.md unless this entry declares it: it is a shared document, not a scratch file.
- Do NOT invent a version. This repository states none, the driver bumps none on merge, so the change lands with the
  number it already had - there is no version line to write anywhere.
- Write the first sentence of your ledger 
ote as the sentence that describes what shipped: a person reads it before
  the diff, so it should say what changed and why.
- Do NOT merge, rebase or push master. The driver merges and pushes; you push nothing.
- Commit on this branch as you go: the work is what the branch holds, not what its tree holds at the end.
- Leave the tree clean when you finish: the driver removes it, and it will not remove one with uncommitted work.
- Write this turn's notes in the note file the driver created for you under notes\ - one file per turn, named
  <date>-<task-id>-<worker>.txt. README.md is reserved for long-lived product information: do NOT append a changelog entry to it,
  because every turn doing that is exactly what makes two rounds conflict on prose. Never edit notes\README.md, notes\INDEX.md or
  another turn's note.
- You MAY append a task you discovered, as status "pending", origin "worker", with an acceptance line - but you
  may never mark another task done, reopen a blocked one, or edit an acceptance.
- Dialogs only via scripts/isolated.ps1 on its private desktop; never open a window on the person's screen.
- Never touch C:/Users/kevin/Pictures/zimage-ui.
- Finish by setting this task's status to "done" in docs/PLAN.json and committing that. If you cannot finish, set it
  to "blocked" with a one-line reason and commit that, then stop - do not attempt a second approach.

Read docs/RESUME.md, docs/LINEAGE-PLAN.md and docs/PLAN.json first. End your reply with a one-line summary.