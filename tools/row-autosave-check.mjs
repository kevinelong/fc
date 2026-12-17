// Check for c4-7-checkpoint-autosave: an automatic 5-second checkpoint exists
// under the reserved fc:checkpoint: namespace, restores into the save map before
// the first frame unless a newer explicit save exists, has a clear-checkpoint
// path for a fresh start, and is registered in tools/checks.mjs.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { checkpointKey } from '../spec/lang/fc-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
function fail(message) {
  console.error(`row-autosave-check: FAIL - ${message}`);
  process.exit(1);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'spec/lang/fc-core.mjs'), 'utf8');
const checks = fs.readFileSync(path.join(ROOT, 'tools/checks.mjs'), 'utf8');

// 1. The pure key helper lives in the language core, is exported, and defines the
// reserved namespace shared with the browser.
if (typeof checkpointKey !== 'function') fail('spec/lang/fc-core.mjs does not export checkpointKey');
if (checkpointKey('score') !== 'fc:checkpoint:score') fail('checkpointKey does not use the fc:checkpoint: namespace');
if (checkpointKey('a:b') !== 'fc:checkpoint:a:b') fail('checkpointKey mangles names containing colons');
if (!/function checkpointKey\s*\(/.test(core)) fail('spec/lang/fc-core.mjs has no checkpointKey function');
if (!/function checkpointKey\s*\(/.test(html)) fail('index.html does not declare the shared checkpointKey helper');

// 2. The browser snapshots the save map every 5 seconds while a game runs, and on
// visibilitychange/pagehide.
if (!/CHECKPOINT_INTERVAL_MS\s*=\s*5000/.test(html)) fail('index.html does not schedule a 5-second checkpoint');
if (!/setInterval\(fcCheckpointSave,\s*CHECKPOINT_INTERVAL_MS\)/.test(html)) fail('index.html does not run the checkpoint timer');
if (!/visibilitychange/.test(html) || !/fcCheckpointSave/.test(html)) fail('index.html has no visibilitychange checkpoint');
if (!/pagehide/.test(html) || !/pagehide[\s\S]{0,100}?fcCheckpointSave/.test(html)) fail('index.html has no pagehide checkpoint');
if (!/function fcCheckpointSave\s*\(/.test(html)) fail('index.html has no fcCheckpointSave');
if (!/function fcCheckpointStart\s*\(/.test(html) || !/function fcCheckpointStop\s*\(/.test(html)) fail('index.html does not start/stop the checkpoint timer');
if (!/function fcCheckpointStop\s*\([\s\S]{0,80}?clearInterval/.test(html)) fail('fcCheckpointStop does not clear the timer');
if (!/function showHome\s*\([\s\S]{0,120}?fcCheckpointStop\(\)/.test(html)) fail('leaving a game does not stop the checkpoint timer');

// 3. The checkpoint is restored into the save map before the first frame of either
// engine, skipping keys with a newer explicit save.
const runBody = (html.match(/async function run\(source, explicit\) \{[\s\S]*?\n\}/) || [''])[0];
if (!runBody) fail('could not locate run() in index.html');
const restoreAt = runBody.indexOf('fcCheckpointRestore()');
if (restoreAt < 0) fail('run() does not restore the checkpoint');
const wasmAt = runBody.indexOf('WASMCORE.run(source)');
const jsAt = runBody.indexOf('runJSCore(source)');
if (wasmAt < 0 || jsAt < 0) fail('run() engine dispatch markers missing');
if (restoreAt > wasmAt || restoreAt > jsAt) fail('checkpoint restore happens after the first frame');
if (!/function fcCheckpointRestore\s*\(/.test(html)) fail('index.html has no fcCheckpointRestore');
if (!/explicit\[k\][^\n]*>=[^\n]*\bat\b/.test(html)) fail('restore does not let a newer explicit save win');
if (!/_noteExplicit\(/.test(html)) fail('explicit saves are not timestamped for the newer-save guard');
if (!/STORE\._mem\[k\]/.test(html) || !/localStorage\.setItem\(STORE\._k\(k\)/.test(html)) fail('restore does not write into the save map');

// 4. Clear-checkpoint path for a fresh start.
if (!/function fcCheckpointClear\s*\(/.test(html)) fail('index.html has no fcCheckpointClear');
if (!/function fcCheckpointClear\s*\([\s\S]{0,220}?removeItem\(checkpointKey\('state'\)\)/.test(html)) fail('fcCheckpointClear does not remove the checkpoint');
if (!/function newGame\s*\([\s\S]{0,260}?fcCheckpointClear\(\)/.test(html)) fail('New Game does not clear the checkpoint for a fresh start');
if (!/window\.FC_CHECKPOINT\s*=/.test(html)) fail('checkpoint API is not exposed on window.FC_CHECKPOINT');

// 5. The aggregate runner registers this guard.
if (!/row-autosave-check\.mjs/.test(checks)) fail('tools/checks.mjs does not register row-autosave-check.mjs');

console.log('row-autosave-check: OK - automatic checkpoint saves every 5 s and on hide, restores before the first frame, clears on New Game');
