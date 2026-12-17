// Base-failing check for c4-6-phosphor-bleed: the optional CRT phosphor bleed
// composites the screen through an offscreen canvas with a blur pass and the
// scanline mask drawn after the blur, off by default.
// Fails at base because index.html has no phosphorBleed display setting or pass.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
function fail(message) {
  console.error(`row-phosphor-check: FAIL - ${message}`);
  process.exit(1);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (!/Phosphor bleed/i.test(html)) fail('index.html has no Phosphor bleed display setting label');
if (!/phosphorBleed/.test(html)) fail('index.html has no phosphorBleed setting');
if (!/phosphorBleed\s*[:=]\s*false/.test(html)) fail('phosphorBleed is not shown to default off');
if (!/a11y:phosphor-bleed/.test(html)) fail('index.html has no a11y:phosphor-bleed toggle entry');
if (!/OffscreenCanvas|createElement\(['"]canvas['"]\)/.test(html)) {
  fail('index.html has no offscreen canvas for the CRT composite pass');
}
if (!/getImageData/.test(html) || !/putImageData/.test(html)) {
  fail('index.html has no pixel blur pass (getImageData/putImageData)');
}
const bleedIdx = html.indexOf('id="phosphor-bleed"');
const scanIdx = html.indexOf('id="scanlines"');
if (bleedIdx < 0 || scanIdx < 0 || scanIdx < bleedIdx) {
  fail('the scanline mask is not layered after the phosphor bleed canvas');
}
if (!/reduce-motion[^\n]*phosphor|phosphor[^\n]*reduce-motion/i.test(html)) {
  fail('reduced motion does not turn the phosphor bleed pass off');
}
console.log('row-phosphor-check: OK - optional offscreen phosphor bleed pass with default off');
