#!/usr/bin/env node
// plan-ledgers-test.mjs - the driver's live ledgers are runtime state, not content.
//
// Why: the plan loop writes logs/run-plan.pid, logs/rounds.log, logs/runs.log and
// logs/plan-notify.txt every round. While they were tracked, every `git status`
// read dirty after the driver touched them, and a merge could carry another
// machine's pid or round counter into the trunk. The plan-loop block in
// .gitignore already says status is runtime state (logs/plan-state.db,
// docs/PLAN.json); these four were left out of that split.
//
//   node tools/plan-ledgers-test.mjs
//
// Four named cases:
//   1. no live ledger is tracked      - `git ls-files -- logs` names none of the four
//   2. every live ledger is ignored   - the plan-loop block in .gitignore names all four
//   3. the evidence stays tracked     - logs/brief-* and logs/gate-* are still tracked
//   4. the test fails on a repository built to be bad - the repository assertions run
//      against a temporary repo with the ledgers committed, and case 1 must fail
//      naming the tracked path. Case 4 is the meta-assertion, so it runs cases 1-3
//      in the bad repository rather than recursing into itself.
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEDGERS = [
  'logs/run-plan.pid',
  'logs/rounds.log',
  'logs/runs.log',
  'logs/plan-notify.txt',
];
const BLOCK_ANCHORS = ['logs/plan-state.db', 'docs/PLAN.json'];

function git(root, args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} exited ${r.status}: ${(r.stderr || '').trim()}`);
  }
  return r.stdout;
}

function trackedLogs(root) {
  return git(root, ['ls-files', '--', 'logs'])
    .split(/\r?\n/)
    .filter(Boolean);
}

// Case 1: no live ledger is tracked.
function checkNoLedgerTracked(root) {
  const tracked = trackedLogs(root);
  const live = LEDGERS.filter((p) => tracked.includes(p));
  if (live.length) {
    return { ok: false, detail: `${live.join(', ')} tracked in git (logs must hold only evidence)` };
  }
  return { ok: true, detail: `${tracked.length} tracked logs file(s), none of the four live ledgers` };
}

// Case 2: the plan-loop block names all four ledgers, and still names its anchors.
function readPlanBlock(root) {
  const lines = fs
    .readFileSync(path.join(root, '.gitignore'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim());
  const start = lines.findIndex((l) => /^#\s*The plan loop/i.test(l));
  if (start === -1) throw new Error('.gitignore has no "The plan loop" block');
  const entries = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line === '' || line.startsWith('#')) break;
    entries.push(line.replace(/^\//, ''));
  }
  return entries;
}

function checkEveryLedgerIgnored(root) {
  const entries = readPlanBlock(root);
  const missingLedger = LEDGERS.filter((p) => !entries.includes(p));
  if (missingLedger.length) {
    return {
      ok: false,
      detail: `plan-loop block does not name ${missingLedger.join(', ')} (has: ${entries.join(' ')})`,
    };
  }
  const missingAnchor = BLOCK_ANCHORS.filter((p) => !entries.includes(p));
  if (missingAnchor.length) {
    return { ok: false, detail: `plan-loop block lost ${missingAnchor.join(', ')}` };
  }
  return { ok: true, detail: `plan-loop block names all four ledgers plus ${BLOCK_ANCHORS.join(' and ')}` };
}

// Case 3: untracking the ledgers left the evidence tracked.
function checkEvidenceTracked(root) {
  const tracked = trackedLogs(root);
  const brief = tracked.filter((p) => p.startsWith('logs/brief-'));
  const gate = tracked.filter((p) => p.startsWith('logs/gate-'));
  if (!brief.length) return { ok: false, detail: 'no logs/brief-* file is tracked' };
  if (!gate.length) return { ok: false, detail: 'no logs/gate-* file is tracked' };
  return { ok: true, detail: `${brief.length} brief and ${gate.length} gate file(s) still tracked` };
}

// Case 4: the repository assertions bite. Build a temporary repo, with this
// repository's .gitignore, that commits the four ledgers and real evidence.
function checkFailsOnBadRepo() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-plan-ledgers-bad-'));
  try {
    git(tmp, ['init', '-q']);
    fs.copyFileSync(path.join(ROOT, '.gitignore'), path.join(tmp, '.gitignore'));
    fs.mkdirSync(path.join(tmp, 'logs'));
    fs.writeFileSync(path.join(tmp, 'logs', 'brief-bad.md'), 'evidence\n');
    fs.writeFileSync(path.join(tmp, 'logs', 'gate-bad.txt'), 'evidence\n');
    for (const ledger of LEDGERS) {
      fs.writeFileSync(path.join(tmp, ledger), 'runtime\n');
    }
    git(tmp, ['add', '-f', '--', '.gitignore', 'logs']);
    const commit = spawnSync(
      'git',
      ['-c', 'user.name=plan-ledgers-test', '-c', 'user.email=plan-ledgers-test@localhost',
        'commit', '-q', '-m', 'bad repository: ledgers committed'],
      { cwd: tmp, encoding: 'utf8' },
    );
    if (commit.status !== 0) {
      throw new Error(`could not commit the bad repository: ${(commit.stderr || '').trim()}`);
    }

    const one = checkNoLedgerTracked(tmp);
    const two = checkEveryLedgerIgnored(tmp);
    const three = checkEvidenceTracked(tmp);

    if (one.ok) {
      return { ok: false, detail: 'case 1 passed against a repository with the ledgers committed, so the check does not bite' };
    }
    const named = LEDGERS.find((p) => one.detail.includes(p));
    if (!named) {
      return { ok: false, detail: `case 1 failed but did not name a tracked ledger: ${one.detail}` };
    }
    if (!two.ok) return { ok: false, detail: `case 2 failed in the bad repository: ${two.detail}` };
    if (!three.ok) return { ok: false, detail: `case 3 failed in the bad repository: ${three.detail}` };
    return { ok: true, detail: `case 1 failed and named ${named}; cases 2 and 3 held` };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const CASES = [
  ['no live ledger is tracked', () => checkNoLedgerTracked(ROOT)],
  ['every live ledger is ignored', () => checkEveryLedgerIgnored(ROOT)],
  ['the evidence stays tracked', () => checkEvidenceTracked(ROOT)],
  ['the test fails on a repository built to be bad', checkFailsOnBadRepo],
];

let failed = 0;
for (const [name, run] of CASES) {
  let result;
  try {
    result = run();
  } catch (err) {
    result = { ok: false, detail: err.message };
  }
  if (result.ok) {
    console.log(`PASS ${name} - ${result.detail}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name} - ${result.detail}`);
  }
}

const total = CASES.length;
console.log(
  failed
    ? `plan-ledgers: ${total - failed}/${total} cases pass - ${failed} failure(s)`
    : `plan-ledgers: ${total}/${total} cases pass - 1 untracked, 1 ignored, 1 evidence, 1 bad-repo`,
);
process.exitCode = failed ? 1 : 0;
