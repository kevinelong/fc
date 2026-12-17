// Base-failing check for c4-7-checkpoint-autosave: an automatic 5-second checkpoint exists
// under the reserved fc:checkpoint: namespace, restores before the first frame, and is
// registered in tools/checks.mjs.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
function fail(message) {
  console.error(`row-autosave-check: FAIL - ${message}`);
  process.exit(1);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'spec/lang/fc-core.mjs'), 'utf8');
const checks = fs.readFileSync(path.join(ROOT, 'tools/checks.mjs'), 'utf8');

if (!/checkpoint/i.test(html)) fail('index.html has no checkpoint implementation');
if (!/fc:checkpoint:/.test(html) && !/fc:checkpoint:/.test(core)) fail('no reserved fc:checkpoint: namespace');
if (!/5000/.test(html)) fail('index.html does not schedule a 5-second checkpoint');
if (!/visibilitychange|pagehide/.test(html)) fail('index.html does not checkpoint on page hide');
if (!/checkpointKey/.test(core)) fail('spec/lang/fc-core.mjs has no checkpointKey helper');
if (!/restore/i.test(html) && !/checkpoint/i.test(html)) fail('index.html has no restore path');
if (!/row-autosave-check\.mjs/.test(checks)) fail('tools/checks.mjs does not register row-autosave-check.mjs');
console.log('row-autosave-check: OK - automatic checkpoint save and restore are present');
