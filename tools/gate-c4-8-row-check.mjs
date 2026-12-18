// Gate for the repair row c4-8-row-check-fails-at-base: the head row
// c4-8-sprite-class-inheritance names tools/row-sprite-class-check.mjs as its
// acceptance command. The driver's preflight reports a row unclassified unless
// that command exists on main and exits nonzero at base, so the command has to
// be committed with the row, not created by the worker. Fails at base because
// tools/row-sprite-class-check.mjs is missing.
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function fail(message) {
  console.error(`gate-c4-8-row-check: FAIL - ${message}`);
  process.exit(1);
}
const rowPath = path.join(ROOT, 'docs', 'rows', 'c4-8-sprite-class-inheritance.json');
if (!fs.existsSync(rowPath)) fail('docs/rows/c4-8-sprite-class-inheritance.json is missing');
const row = JSON.parse(fs.readFileSync(rowPath, 'utf8'));
if (!/tools\/row-sprite-class-check\.mjs/.test(row.acceptance || '')) {
  fail('c4-8 acceptance does not name tools/row-sprite-class-check.mjs');
}
const checkPath = path.join(ROOT, 'tools', 'row-sprite-class-check.mjs');
if (!fs.existsSync(checkPath)) {
  fail('tools/row-sprite-class-check.mjs is not on main - c4-8 preflights unclassified');
}
const r = spawnSync(process.execPath, [checkPath], { cwd: ROOT, encoding: 'utf8' });
if (r.status === 0) {
  fail('tools/row-sprite-class-check.mjs exits 0 at base - the check must fail before the feature lands');
}
console.log(`gate-c4-8-row-check: OK - tools/row-sprite-class-check.mjs exists and exits ${r.status} at base`);
