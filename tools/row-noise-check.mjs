// Base-failing check for c4-3-crt-noise-aging: the optional animated noise / aging setting exists and is off by default.
// Fails at base because index.html has no Animated noise control or crtNoise setting.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
function fail(message) {
  console.error(`row-noise-check: FAIL - ${message}`);
  process.exit(1);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (!/Animated noise/i.test(html)) fail('index.html has no Animated noise display setting label');
if (!/crtNoise/.test(html)) fail('index.html has no crtNoise setting');
if (!/noise-overlay|noiseCanvas|noise-canvas|id=["']crt-noise/i.test(html)) {
  fail('index.html has no noise overlay element or canvas for the CRT container');
}
if (!/crtNoise\s*[:=]\s*false/.test(html) && !/default\s*[=:]\s*false[\s\S]{0,120}crtNoise/i.test(html)) {
  fail('crtNoise is not shown to default off');
}
console.log('row-noise-check: OK - optional CRT animated noise setting with default off');
