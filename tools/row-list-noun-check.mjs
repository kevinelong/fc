// Base-failing check for c4-4-list-noun-auto-image: `list of N <noun>` infers each
// sprite's image from the singular of <noun> when the list's own name does not.
// Fails at base because `forest is list of 12 trees` yields 12 sprites with no image.
import { parse, Runtime } from '../spec/lang/fc-core.mjs';

function fail(message) {
  console.error(`row-list-noun-check: FAIL - ${message}`);
  process.exit(1);
}

function run(src) {
  const rt = new Runtime();
  rt.reset();
  const saved = Math.random;
  Math.random = () => 0.5;
  try {
    rt.exec(parse(src));
  } finally {
    Math.random = saved;
  }
  const errors = rt.errors || [];
  if (errors.length) fail(`runtime errors for '${src.trim()}': ${errors.join('; ')}`);
  return rt.vars;
}

// 1. The noun names the sprite when the variable name does not.
{
  const v = run('forest is list of 12 trees\n');
  const list = v.forest;
  if (!Array.isArray(list) || list.length !== 12) fail('forest is not a list of 12 sprites');
  const wrong = list.filter(s => !s || s.image !== 'tree');
  if (wrong.length) fail(`forest has ${wrong.length}/12 sprites without image "tree" (first: ${JSON.stringify(wrong[0])})`);
}

// 2. Another clean plural whose singular is a built-in sprite.
{
  const v = run('party is list of 3 goblins\n');
  const list = v.party;
  if (!Array.isArray(list) || list.length !== 3) fail('party is not a list of 3 sprites');
  const wrong = list.filter(s => !s || s.image !== 'goblin');
  if (wrong.length) fail(`party has ${wrong.length}/3 sprites without image "goblin" (first: ${JSON.stringify(wrong[0])})`);
}

// 3. An explicit image always wins over the noun.
{
  const v = run('grove is list of 4 trees {image: "bush"}\n');
  const list = v.grove;
  if (!Array.isArray(list) || list.length !== 4) fail('grove is not a list of 4 sprites');
  const wrong = list.filter(s => !s || s.image !== 'bush');
  if (wrong.length) fail(`grove ignored the explicit image "bush" on ${wrong.length}/4 sprites (first: ${JSON.stringify(wrong[0])})`);
}

// 4. An irregular plural keeps the placeholder (no invented image).
{
  const v = run('bag is list of 2 children\n');
  const list = v.bag;
  if (!Array.isArray(list) || list.length !== 2) fail('bag is not a list of 2 sprites');
  const named = list.filter(s => s && s.image);
  if (named.length) fail(`bag gave ${named.length}/2 sprites an image for irregular "children": ${JSON.stringify(named[0])}`);
}

// 5. The list's own name (Q3) still works: coins -> coin.
{
  const v = run('coins is list of 4 sprites\n');
  const list = v.coins;
  if (!Array.isArray(list) || list.length !== 4) fail('coins is not a list of 4 sprites');
  const wrong = list.filter(s => !s || s.image !== 'coin');
  if (wrong.length) fail(`coins lost its list-name image "coin" on ${wrong.length}/4 sprites (first: ${JSON.stringify(wrong[0])})`);
}

console.log('row-list-noun-check: OK - noun auto-naming, explicit wins, irregular placeholder, list-name inference kept');
