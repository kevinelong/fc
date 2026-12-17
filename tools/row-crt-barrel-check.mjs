// Base-failing check for c4-2-crt-barrel-distortion: the optional curvature setting exists and is off by default.
// Fails at base because index.html has no Barrel distortion control or barrelDistortion setting.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
function fail(message) {
  console.error(`row-crt-barrel-check: FAIL - ${message}`);
  process.exit(1);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (!/Barrel distortion/i.test(html)) fail('index.html has no Barrel distortion display setting label');
if (!/barrelDistortion/.test(html)) fail('index.html has no barrelDistortion setting');
if (!/perspective\(|svg|border-radius|transform\s*:/.test(html)) fail('index.html has no curvature treatment for the CRT container');
if (!/barrelDistortion\s*[:=]\s*false/.test(html) && !/default\s*[=:]\s*false[\s\S]{0,120}barrelDistortion/i.test(html)) {
  fail('barrelDistortion is not shown to default off');
}
console.log('row-crt-barrel-check: OK - optional CRT barrel distortion setting with default off');
