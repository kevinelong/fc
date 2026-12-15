// Gate for the repair row the-export-guard-row-names-a-base-failing-gate: the c2-4 row's
// acceptance starts with node tools/gate-sdk-export.mjs and keeps its prose. Fails at base
// because the row still names node spec/sdk/export-test.mjs, which passes at base (26/26).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const row = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'rows', 'c2-4-register-the-export-guard.json'), 'utf8'));
const acceptance = String(row.acceptance || '');
if (!/^\s*`?node tools\/gate-sdk-export\.mjs`?\b/.test(acceptance)) {
  console.error('gate-sdk-export-row: c2-4 acceptance does not start with node tools/gate-sdk-export.mjs');
  process.exit(1);
}
if (!acceptance.includes('tools/checks.mjs') || !acceptance.includes('sdk-export')) {
  console.error('gate-sdk-export-row: c2-4 acceptance lost its tools/checks.mjs or sdk-export prose');
  process.exit(1);
}
console.log('gate-sdk-export-row: OK');
