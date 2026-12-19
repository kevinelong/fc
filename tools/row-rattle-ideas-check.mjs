// Base-failing gate for rattle-compiler-ideas: the Rattle study note exists,
// cites the source, covers at least four concrete ideas, and ranks recommendations.
// Fails at base because the note does not exist yet.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NOTE = path.join(ROOT, 'docs', 'RATTLE-IDEAS-2026-12-19.md');

function fail(msg) {
  console.error(`row-rattle-ideas-check: FAIL - ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(NOTE)) fail('docs/RATTLE-IDEAS-2026-12-19.md does not exist');
const text = fs.readFileSync(NOTE, 'utf8');
if (!/https:\/\/github\.com\/anthropics\/rattle/.test(text)) fail('note does not cite https://github.com/anthropics/rattle');
if (!/2026-12-19/.test(text)) fail('note does not carry the 2026-12-19 date');

const ideas = [
  ['contracts', /requires|ensures|contract/i],
  ['AnTT', /\bAnTT\b|dependent type|proof/i],
  ['verified compiler/backend', /verified (compiler|backend)|compiler.*verif|proof.*backend/i],
  ['fast incremental builds', /incremental|100\s*ms|fast.*build/i],
  ['formal x86/Linux model', /x86-64|Linux.*model|processor model|formal model/i],
  ['threat model/trusted base', /threat model|trusted base|trusted codebase/i],
  ['agent skills', /skills?\b|agent skill/i],
];
const found = ideas.filter(([, re]) => re.test(text)).map(([name]) => name);
if (found.length < 4) {
  fail(`note covers only ${found.length} concrete Rattle idea(s) (${found.join(', ')}); need at least 4`);
}

const ideaSection = /^##\s+(Ideas for fc|fc-actionable|Recommendation|Recommendations)\b/im.exec(text);
if (!ideaSection) fail('note has no "Ideas for fc" or "Recommendation" section');
const after = text.slice(ideaSection.index);
const bullets = after.split(/\r?\n/).filter((line) => /^\s*(?:[-*]|\d+\.)\s+\S/.test(line) || /^\s*\|\s*[^|]+\|/.test(line));
if (bullets.length < 3) fail(`recommendation section has only ${bullets.length} concrete item(s); need at least 3`);
if (!/(adopt|borrow|not copy|not adopt|skip|ignore|cost|cheap|medium|expensive)/i.test(after)) {
  fail('recommendation section does not classify what to adopt/borrow/skip or its cost');
}

console.log(`row-rattle-ideas-check: OK (${found.length} ideas, ${bullets.length} ranked items)`);
