// Base-failing check for c4-1-csharp-target: the transpiler emits C# and the panel offers it.
// Fails at base because transpile('csharp') falls back to Python and index.html has no C# option.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from '../spec/lang/fc-core.mjs';
import { transpile } from '../spec/port/spike/transpile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function fail(message) {
  console.error(`row-csharp-target-check: FAIL - ${message}`);
  process.exit(1);
}

const sourcePath = path.join(ROOT, 'examples', 'coin-quest.fc');
if (!fs.existsSync(sourcePath)) fail(`missing example ${sourcePath}`);
let program;
try {
  program = parse(fs.readFileSync(sourcePath, 'utf8'));
} catch (error) {
  fail(`could not parse coin-quest.fc: ${error.message}`);
}
const out = transpile(program, 'csharp');
if (typeof out !== 'string' || !out.trim()) fail('transpile(program, "csharp") returned no text');
if (/Illustrative Python translation/.test(out)) fail('csharp fell back to the Python dialect');
if (!/using\s+System\s*;/.test(out)) fail('C# output does not declare using System;');
if (!/\b(class|struct)\s+\w+/.test(out)) fail('C# output has no class or struct');
if (!/\b(void|static)\b/.test(out)) fail('C# output has no method shape');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (!/C#/.test(html)) fail('index.html real-code panel does not offer C#');
console.log('row-csharp-target-check: OK - C# target transpiles coin-quest and the panel offers C#');
