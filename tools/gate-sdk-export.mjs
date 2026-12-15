// Gate for c2-4-register-the-export-guard: the export guard is registered in tools/checks.mjs
// and its own test passes. Fails at base (no sdk-export entry); passes on the row's branch
// (entry present and spec/sdk/export-test.mjs reports 26/26).
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = fs.readFileSync(path.join(ROOT, 'tools', 'checks.mjs'), 'utf8');
const entry = /name:\s*'sdk-export'[^}]*run:\s*'node spec\/sdk\/export-test\.mjs'[^}]*min:\s*26[^}]*needs:\s*\['chrome'\]/s;
if (!entry.test(checks)) {
  console.error('gate-sdk-export: tools/checks.mjs has no sdk-export entry for node spec/sdk/export-test.mjs with min 26 and needs chrome');
  process.exit(1);
}
const r = spawnSync(process.execPath, ['spec/sdk/export-test.mjs'], { cwd: ROOT, encoding: 'utf8' });
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
if (r.status !== 0) {
  console.error(`gate-sdk-export: export-test exited ${r.status}`);
  process.exit(r.status || 1);
}
if (!/export: 26\/26 checks pass/.test(r.stdout || '')) {
  console.error('gate-sdk-export: export-test did not report 26/26 checks pass');
  process.exit(1);
}
console.log('gate-sdk-export: OK');
