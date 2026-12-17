// Base-failing check for c4-5-scene-backgrounds: `set scene to "..."` selects a
// built-in procedural scene background, and index.html draws the three named scenes.
// Fails at base because the runtime has no scene state and the scenes are absent.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse, Runtime } from '../spec/lang/fc-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function fail(message) {
  console.error(`row-scene-check: FAIL - ${message}`);
  process.exit(1);
}

function run(src) {
  const rt = new Runtime();
  rt.reset();
  try {
    rt.exec(parse(src));
  } catch (e) {
    fail(`threw on '${src.trim()}': ${e.message}`);
  }
  return rt;
}

// 1. Each named scene is accepted and recorded on the runtime.
for (const name of ['forest at night', 'space', 'dungeon']) {
  const src = `set scene to "${name}"\n`;
  const rt = run(src);
  if (rt.errors && rt.errors.length) fail(`errors for ${src.trim()}: ${rt.errors.join('; ')}`);
  if (rt.scene !== name) fail(`rt.scene is ${JSON.stringify(rt.scene)} after ${src.trim()}, expected ${JSON.stringify(name)}`);
}

// 2. An unknown scene is named in a runtime error and leaves the scene unchanged.
{
  const rt = run('set scene to "space"\nset scene to "moon base"\n');
  const hit = (rt.errors || []).some(e => /moon base|no scene/i.test(String(e)));
  if (!hit) fail(`unknown scene produced no naming error (errors: ${JSON.stringify(rt.errors)})`);
  if (rt.scene !== 'space') fail(`unknown scene changed rt.scene to ${JSON.stringify(rt.scene)} instead of keeping "space"`);
}

// 3. reset clears the scene.
{
  const rt = run('set scene to "dungeon"\n');
  rt.reset();
  if (rt.scene) fail(`rt.reset() left scene ${JSON.stringify(rt.scene)}`);
}

// 4. index.html hosts the three built-in scenes.
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const name of ['forest at night', 'space', 'dungeon']) {
    if (!html.includes(name)) fail(`index.html does not define the scene "${name}"`);
  }
}

console.log('row-scene-check: OK - set scene names three built-in scenes, unknown scene named, reset clears, index.html hosts them');
