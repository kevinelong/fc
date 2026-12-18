// Base-failing check for c4-8-sprite-class-inheritance: sprites can be
// extended as single-inheritance classes, e.g.
//   class enemy extends sprite { hp: 3, behavior: chase }
//   class boss extends enemy { hp: 30 }
// and instances (`e is enemy`, `e is enemy { hp: 9 }`) carry the inherited
// fields with an explicit instance field winning over the class default.
// Also checks the transpiler and the inlined code-panel transpiler mirror the
// class shape, and that tools/checks.mjs registers this check.
// Fails at base because fc-core has no class system yet.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse, Runtime } from '../spec/lang/fc-core.mjs';
import { transpile } from '../spec/port/spike/transpile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function fail(message) {
  console.error(`row-sprite-class-check: FAIL - ${message}`);
  process.exit(1);
}

const SOURCE = [
  'class enemy extends sprite { hp: 3, behavior: chase }',
  'class boss extends enemy { hp: 30 }',
  'e is enemy',
  'b is boss',
  'e2 is enemy { hp: 9 }',
  'b2 is boss { hp: 50 }',
  '',
].join('\n');

// 1. The parser accepts class declarations and class instances.
let program;
try {
  program = parse(SOURCE);
} catch (e) {
  fail(`parse() rejected sprite classes: ${e.message}`);
}
if (!Array.isArray(program) || program.length === 0) fail('parse() returned no statements for the class program');

// 2. The core runtime accepts the class declarations and builds instances from
//    them with inherited fields.
const rt = new Runtime();
rt.reset();
try {
  rt.exec(program);
} catch (e) {
  fail(`runtime threw on the class program: ${e.message}`);
}
if (rt.errors && rt.errors.length) fail(`runtime errors for sprite classes: ${rt.errors.join('; ')}`);

const e = rt.vars.e;
if (!e || typeof e !== 'object') fail(`rt.vars.e is not an object (got ${JSON.stringify(e)})`);
if (e.hp !== 3) fail(`e.hp is ${JSON.stringify(e.hp)}, expected class default 3`);
if (e.behavior !== 'chase') fail(`e.behavior is ${JSON.stringify(e.behavior)}, expected "chase"`);

const b = rt.vars.b;
if (!b || typeof b !== 'object') fail(`rt.vars.b is not an object (got ${JSON.stringify(b)})`);
if (b.hp !== 30) fail(`b.hp is ${JSON.stringify(b.hp)}, expected subclass override 30`);
if (b.behavior !== 'chase') fail(`b.behavior is ${JSON.stringify(b.behavior)}, expected inherited "chase"`);

// 3. An explicit field on the instance wins over the class default, while the
//    other class fields are still inherited.
const e2 = rt.vars.e2;
if (!e2 || typeof e2 !== 'object') fail(`rt.vars.e2 is not an object (got ${JSON.stringify(e2)})`);
if (e2.hp !== 9) fail(`e2.hp is ${JSON.stringify(e2.hp)}, expected instance override 9`);
if (e2.behavior !== 'chase') fail(`e2.behavior is ${JSON.stringify(e2.behavior)}, expected inherited "chase"`);

const b2 = rt.vars.b2;
if (!b2 || typeof b2 !== 'object') fail(`rt.vars.b2 is not an object (got ${JSON.stringify(b2)})`);
if (b2.hp !== 50) fail(`b2.hp is ${JSON.stringify(b2.hp)}, expected instance override 50`);
if (b2.behavior !== 'chase') fail(`b2.behavior is ${JSON.stringify(b2.behavior)}, expected inherited "chase"`);

// 4. The transpiler mirrors the class shape for the teaching panel.
let py, js;
try {
  py = transpile(program, 'python');
  js = transpile(program, 'js');
} catch (e) {
  fail(`transpile() threw on sprite classes: ${e.message}`);
}
if (!/class\s+enemy\s*\(\s*sprite\s*\)/.test(py)) fail('Python transpile has no `class enemy(sprite)`');
if (!/class\s+boss\s*\(\s*enemy\s*\)/.test(py)) fail('Python transpile has no `class boss(enemy)`');
if (!/class\s+enemy\s+extends\s+sprite/.test(js)) fail('JS transpile has no `class enemy extends sprite`');
if (!/class\s+boss\s+extends\s+enemy/.test(js)) fail('JS transpile has no `class boss extends enemy`');
if (!/hp\s*[:=]\s*3/.test(py) || !/hp\s*[:=]\s*30/.test(py)) fail('Python transpile does not carry the hp defaults');
if (!/hp\s*[:=]\s*3/.test(js) || !/hp\s*[:=]\s*30/.test(js)) fail('JS transpile does not carry the hp defaults');

// 5. The code panel uses the same transpiler: the FC-TRANSPILE region inlined in
//    index.html must match the spike source of truth (normalised line endings).
const BEGIN = '// <FC-TRANSPILE-BEGIN>';
const END = '// <FC-TRANSPILE-END>';
function transpileRegion(text, where) {
  const b = text.indexOf(BEGIN), e = text.indexOf(END);
  if (b < 0 || e < 0) fail(`FC-TRANSPILE sentinels not found in ${where}`);
  return text.slice(b, e + END.length).replace(/\r\n/g, '\n');
}
const spikePath = path.join(ROOT, 'spec', 'port', 'spike', 'transpile.mjs');
const htmlPath = path.join(ROOT, 'index.html');
const spikeRegion = transpileRegion(fs.readFileSync(spikePath, 'utf8'), 'transpile.mjs');
const htmlRegion = transpileRegion(fs.readFileSync(htmlPath, 'utf8'), 'index.html');
if (spikeRegion !== htmlRegion) fail('index.html code-panel transpiler drifts from spec/port/spike/transpile.mjs');

// 6. The aggregate runner registers this guard.
const checks = fs.readFileSync(path.join(ROOT, 'tools', 'checks.mjs'), 'utf8');
if (!/row-sprite-class-check\.mjs/.test(checks)) fail('tools/checks.mjs does not register row-sprite-class-check.mjs');

console.log('row-sprite-class-check: OK - sprite classes parse, inherit fields, instance overrides win, transpiler/code panel mirror class shape, checks.mjs registers the guard');
