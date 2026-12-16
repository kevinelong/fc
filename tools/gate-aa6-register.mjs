// Gate for aa-7-register-aa6-parity: the AA6 parity guard is registered in tools/checks.mjs
// and its own test passes. Fails at base (no aa6-parity entry); passes on the row's branch
// (entry present and tools/aa6-parity.mjs reports 14/14 checks pass).
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = fs.readFileSync(path.join(ROOT, 'tools', 'checks.mjs'), 'utf8');
const entry = /name:\s*'aa6-parity'[^}]*run:\s*'node tools\/aa6-parity\.mjs'[^}]*min:\s*14[^}]*needs:\s*\['chrome'\]/s;
if (!entry.test(checks)) {
  console.error('gate-aa6-register: tools/checks.mjs has no aa6-parity entry for node tools/aa6-parity.mjs with min 14 and needs chrome');
  process.exit(1);
}
const r = spawnSync(process.execPath, ['tools/aa6-parity.mjs'], { cwd: ROOT, encoding: 'utf8' });
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
if (r.status !== 0) {
  console.error(`gate-aa6-register: aa6-parity exited ${r.status}`);
  process.exit(r.status || 1);
}
if (!/aa6-parity: 14\/14 checks pass/.test(r.stdout || '')) {
  console.error('gate-aa6-register: aa6-parity did not report 14/14 checks pass');
  process.exit(1);
}
console.log('gate-aa6-register: OK');
