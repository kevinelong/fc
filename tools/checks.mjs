#!/usr/bin/env node
// checks.mjs — one command that runs every harness and asserts each one's *summary*.
//
// Why: `frames-run.mjs` spent an unknown stretch throwing before its first frame (an
// unbound `mouse` map) while its "12/12" claim kept being repeated, and the spike's
// visual-golden still cannot run on a machine without Linux paths. Exit code alone is
// not a guard — a harness that dies silently, runs zero cases, or stops printing its
// summary must fail here. Every check therefore needs:
//   * exit status 0,
//   * a summary line matching a regex that encodes "N/N passed",
//   * at least `min` cases in that summary (so 0/0 is not a pass).
//
//   node tools/checks.mjs              fast set (fuzz 500)
//   node tools/checks.mjs --full       fuzz 2000 as well
//   node tools/checks.mjs --only ast   one check (substring match)
//   node tools/checks.mjs --list
//
// Checks that need something this machine may not have (a built wasm, Chrome, apid's
// node_modules, playwright-core for the browser goldens) SKIP loudly rather than
// pretending. A check whose *input* is generated rather than committed declares a
// `pre` step (ast) — otherwise it fails on every clean checkout, which is how it
// looked like a parser bug for the three CI runs before this one.
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPIKE = path.join(ROOT, 'spec', 'port', 'spike');
const require = createRequire(import.meta.url);
// The same finder the harnesses use, so a gate and the harness it gates agree.
const { findChrome } = require('./chrome-path.cjs');
const N = '(\\d+)';
const same = re => new RegExp(re, 'm');

const CHECKS = [
  // ---- language cores: the same program must behave identically everywhere ----
  { name: 'tokenize', cwd: SPIKE, run: 'node tokenize-diff.mjs', min: 1000, expect: same(`Lexer differential test: ${N}/${N} lines match, 0 diff`) },
  // The candidate AST is generated from the built wasm and is gitignored (spike/.gitignore),
  // so it must be produced here: ast-diff compares it against the committed golden.
  { name: 'ast', cwd: SPIKE, pre: 'node parse-ast.mjs', run: 'node ast-diff.mjs', min: 40, expect: same(`Parser differential test: (\\d+)/\\1 programs match`) },
  { name: 'exec', cwd: SPIKE, run: 'node exec-diff.mjs', min: 40, expect: same(`Runtime exec: (\\d+)/\\1 match`) },
  { name: 'draw', cwd: SPIKE, run: 'node draw-diff.mjs', min: 8, expect: same(`Render cmds: (\\d+)/\\1 match`) },
  { name: 'examples', cwd: SPIKE, run: 'node examples-diff.mjs', min: 15, expect: same(`(\\d+)/\\1 examples render bit-identical`) },
  { name: 'dump-vars', cwd: SPIKE, run: 'node dump-vars-diff.mjs', min: 15, expect: same(`(\\d+)/\\1 examples: dump_vars`) },
  { name: 'frames', cwd: SPIKE, run: 'node frames-run.mjs', min: 5, expect: same(`Frames \\(\\d+ each\\): (\\d+)/\\1 programs match`) },
  { name: 'smoke', cwd: SPIKE, run: 'node smoke.mjs', min: 8, expect: same(`(\\d+)/\\1 games pass interaction-aware smoke`) },
  { name: 'mp-smoke', cwd: SPIKE, run: 'node mp-smoke.mjs', min: 3, expect: same(`(\\d+)/\\1 multiplayer games pass`) },
  { name: 'shape', cwd: SPIKE, run: 'node shape-diff.mjs', min: 0, expect: same(`shape-diff: .*· OK$`) },
  { name: 'err', cwd: SPIKE, run: 'node err-diff.mjs', min: 0, expect: same(`err-diff: .*· OK$`) },
  { name: 'transpile', cwd: SPIKE, run: 'node transpile-diff.mjs', min: 40, expect: same(`transpile-diff: OK`) },
  { name: 'embed', cwd: SPIKE, run: 'node transpile-embed-check.mjs', min: 0, expect: same(`transpile-embed-check: OK`) },
  { name: 'core-copy', cwd: ROOT, run: 'node tools/core-copy-check.mjs', min: 0, expect: same(`core-copy-check: OK`) },
  { name: 'mirror', cwd: SPIKE, run: 'node transpile-mirror.mjs', min: 1, expect: same('transpile-mirror: .*· OK$') },
  { name: 'fuzz', cwd: SPIKE, run: 'node fuzz.mjs 500 1', min: 400, expect: same(`fuzz: (\\d+)/\\1 programs match`) },
  { name: 'heal', cwd: ROOT, run: 'node spec/heal/eval.mjs', min: 0, expect: same(`Phase 3 floor: .*(valid|matches)`) },
  // The SDK contract (C1.1-C1.3) grew a guard - spec/sdk/cli-test.mjs - that nothing but a
  // person typing its path ran, so a regression could sit green. C1.4 registers that guard
  // rather than restating its cases: one entry, its own summary, and a minimum so a silent
  // or 0/0 run fails here as it would anywhere else.
  { name: 'sdk-cli', cwd: ROOT, run: 'node spec/sdk/cli-test.mjs', min: 21, expect: same(`cli: (\\d+)/\\1 checks pass`) },
  // The same gap as sdk-cli, one layer along: spec/sdk/scenario-test.mjs (59 checks, C2.1) was
  // run by nobody but a person typing its path. Registered, not restated - one entry, the
  // guard's own summary, and a floor so a silent or 0/0 run fails here too.
  { name: 'sdk-scenario', cwd: ROOT, run: 'node spec/sdk/scenario-test.mjs', min: 59, expect: same(`scenario: (\\d+)/\\1 checks pass`) },
  // And once more: spec/sdk/trace-test.mjs (36 checks, C2.2) landed from a row declared as
  // sdk/ + spec/sdk/ only, so nothing but a person typing its path ran it. Registered, not
  // restated - one entry, the guard's own summary (including the debugger-parity comparison
  // against the pinned traces), and a floor so a silent or 0/0 run fails here too.
  { name: 'sdk-trace', cwd: ROOT, run: 'node spec/sdk/trace-test.mjs', min: 36, expect: same(`trace: (\\d+)/\\1 checks pass`) },
  // And again: spec/sdk/render-test.mjs (34 checks, C2.3) landed from a row declared as sdk/ +
  // spec/sdk/ only, so nothing but a person typing its path ran it. Registered, not restated -
  // one entry, the guard's own summary (including the engine-golden draw-hash comparison and
  // the repeated-PNG byte check), and a floor so a silent or 0/0 run fails here too.
  { name: 'sdk-render', cwd: ROOT, run: 'node spec/sdk/render-test.mjs', min: 34, expect: same(`render: (\\d+)/\\1 checks pass`) },
  // And the capability guard: spec/sdk/capability-test.mjs (50 checks, C3.1) also landed from a
  // row declared as sdk/ + spec/sdk/ only, so nothing but a person typing its path ran it - and
  // the failure mode it guards is silent (a program runs without the capability it asked for,
  // with zero metrics to notice). Registered, not restated - one entry, the guard's own summary,
  // and a floor so a silent or 0/0 run fails here too.
  { name: 'sdk-capability', cwd: ROOT, run: 'node spec/sdk/capability-test.mjs', min: 50, expect: same(`capability: (\\d+)/\\1 checks pass`) },
  // And the agent-adapter guard: spec/sdk/mcp-test.mjs (52 checks, C3.2) landed from a row
  // declared as sdk/ + spec/sdk/ only, so nothing but a person typing its path ran it. What
  // it guards is the surface an outside agent drives - a real MCP child over stdio, the
  // seven offered tools, byte parity with the library, and schema refusals that must precede
  // execution - so a regression here is the one a user meets first. Registered, not restated -
  // one entry, the guard's own summary, and a floor so a silent or 0/0 run fails here too.
  { name: 'sdk-mcp', cwd: ROOT, run: 'node spec/sdk/mcp-test.mjs', min: 52, expect: same(`mcp: (\\d+)/\\1 checks pass`) },
  // And the export guard: spec/sdk/export-test.mjs (26 checks, C2.4) landed from a row declared as
  // sdk/ + spec/sdk/ only, so nothing but a person typing its path ran it. Half its acceptance is
  // a browser fact (two headless Chrome opens with the network offline and DNS dead), so the
  // entry declares Chrome - the guard itself exits 2 without one rather than passing on half a
  // measurement. Registered, not restated - one entry, the guard's own summary, and a floor so a
  // silent or 0/0 run fails here too.
  { name: 'sdk-export', cwd: ROOT, run: 'node spec/sdk/export-test.mjs', min: 26, needs: ['chrome'], expect: same(`export: (\\d+)/\\1 checks pass`) },
  // The optional CRT barrel distortion setting (default off, so the pinned pixel goldens
  // are untouched) has its own guard; registered so the aggregate keeps it from rotting.
  { name: 'crt-barrel', cwd: ROOT, run: 'node tools/row-crt-barrel-check.mjs', min: 0, expect: same(`row-crt-barrel-check: OK`) },
  // The optional CRT animated noise / aging setting (default off, so the pinned pixel
  // goldens are untouched) has its own guard; registered so the aggregate keeps it from rotting.
  { name: 'crt-noise', cwd: ROOT, run: 'node tools/row-noise-check.mjs', min: 0, expect: same(`row-noise-check: OK`) },
  // The optional CRT phosphor bleed pass (default off, so the pinned pixel goldens
  // are untouched) has its own guard; registered so the aggregate keeps it from rotting.
  { name: 'crt-phosphor', cwd: ROOT, run: 'node tools/row-phosphor-check.mjs', min: 0, expect: same(`row-phosphor-check: OK`) },
  // The C#/Unity teaching mirror (C4.1) has its own guard: the C# dialect emits a
  // using System / class Program / method shape rather than falling back to Python,
  // the panel offers C#, and the golden pins the csharp output of the whole corpus.
  { name: 'csharp-target', cwd: ROOT, run: 'node tools/row-csharp-target-check.mjs', min: 0, expect: same(`row-csharp-target-check: OK`) },
  // `list of 12 trees` auto-names sprites from the singular noun after the count
  // when the list's own name does not; registered so the inference cannot rot.
  { name: 'list-noun', cwd: ROOT, run: 'node tools/row-list-noun-check.mjs', min: 0, expect: same(`row-list-noun-check: OK`) },
  // `set scene to "forest at night" | "space" | "dungeon"` picks one of three built-in
  // procedural backdrops; registered so the parser, runtime state and page art cannot rot.
  { name: 'scene', cwd: ROOT, run: 'node tools/row-scene-check.mjs', min: 0, expect: same(`row-scene-check: OK`) },
  // The automatic checkpoint (C4.7) snapshots the save map every 5 seconds and on
  // visibilitychange/pagehide under fc:checkpoint:, restores it before the first
  // frame unless a newer explicit save exists, and clears it on New Game.
  { name: 'autosave', cwd: ROOT, run: 'node tools/row-autosave-check.mjs', min: 0, expect: same(`row-autosave-check: OK`) },
  // Sprite classes (C4.8): `class name extends sprite { ... }` and extending a user
  // class inherit fields left-to-right, instance fields win, and the transpiler/code
  // panel mirror the class shape.
  { name: 'sprite-class', cwd: ROOT, run: 'node tools/row-sprite-class-check.mjs', min: 0, expect: same(`row-sprite-class-check: OK`) },
  // The AA6 acceptance guard (export with assets and first-frame parity) landed from a row
  // declared as the export/manual paths only, so nothing but a person typing its path ran it.
  // Registered, not restated - one entry, the guard's own summary (including the 8 measured
  // 1994/port capture comparisons), and a floor so a silent or 0/0 run fails here too. It is a
  // browser measurement (exported page and editor page opened headless offline), so the entry
  // declares Chrome - the guard exits 2 without one rather than passing on half a measurement.
  { name: 'aa6-parity', cwd: ROOT, run: 'node tools/aa6-parity.mjs', min: 14, needs: ['chrome'], expect: same(`aa6-parity: (\\d+)/\\1 checks pass`) },
  // The WASM ABI doc drifted from the core once (a binary buffer it never emitted), and both
  // sides are machine-readable — the emitted `op` set and the exports the host calls — so the
  // mismatch is checked rather than trusted.
  { name: 'wasm-doc', cwd: ROOT, run: 'node tools/wasm-doc-check.mjs', min: 0, expect: same('wasm-doc-check: .*· OK$') },
  // The teaching material is executable, so it gets tested like the engine: every HOW-TO recipe on
  // the learn page must parse, run and stay quiet (they are the snippets people copy).
  { name: 'learn-recipes', cwd: ROOT, run: 'node tools/learn-recipes-check.mjs', min: 10, expect: same(`(\\d+)/\\1 learn recipes run clean`) },
  // The command reference is where users are sent for "how do I…?"; it is executable content too,
  // and LINT_VERBS is the definition of the verbs it must cover.
  { name: 'reference-docs', cwd: ROOT, run: 'node tools/reference-check.mjs', min: 20, expect: same(`(\\d+)/\\1 reference examples run clean`) },
  // Deploy safety: the service worker's strategy (a wrong one pins PWA users to a stale build),
  // its precache paths, and fc-version.js against the newest published release.
  { name: 'release-check', cwd: ROOT, run: 'node tools/release-check.mjs', min: 8, expect: same(`(\\d+)/\\1 release checks pass`) },
  // The pages around the app (reference, tutorial, teachers, projects, privacy) were never audited
  // for accessibility; axe-core when present, plus a dependency-free structural pass.
  { name: 'a11y', cwd: ROOT, run: 'node tools/a11y-check.mjs', min: 30, needs: ['chrome', 'pw'], expect: same(`(\\d+)/\\1 accessibility checks pass`) },
  // ---- browser and server surfaces ----
  { name: 'visual-golden', cwd: ROOT, run: 'node tools/visual-golden.cjs', min: 15, needs: ['chrome', 'pw'], expect: same(`(\\d+)/\\1 visual goldens match`) },
  // The colourblind-safe palette has its own pinned set (spec/golden-shots/cvd/), because it is
  // a shipped accessibility feature whose only previous coverage was a "prove it bites" mode.
  { name: 'visual-golden-cvd', cwd: ROOT, run: 'node tools/visual-golden.cjs --cvd', min: 15, needs: ['chrome', 'pw'], expect: same(`(\\d+)/\\1 visual goldens match`) },
  // The spike's independent pixel harness (ops replayed onto a real canvas) was never wired into
  // this runner, so it could rot silently; it needs python3 for its static server.
  { name: 'spike-golden', cwd: SPIKE, run: 'node visual-golden.mjs', min: 15, needs: ['chrome', 'python'], expect: same(`(\\d+)/\\1 examples pixel-identical`) },
  // The relay is public and every multiplayer example depends on it; its caps had no guard at all.
  { name: 'huntd-limits', cwd: ROOT, run: 'node tools/huntd-limits.mjs', min: 5, needs: ['huntd'], expect: same(`(\\d+)/\\1 relay limit checks pass`) },
  { name: 'ui-check', cwd: ROOT, run: 'node tools/ui-check.mjs starfield', min: 60, needs: ['chrome'], expect: same(`(\\d+)/\\1 UI checks pass`) },
  { name: 'class-e2e', cwd: ROOT, run: 'node tools/class-e2e.mjs', min: 8, needs: ['chrome', 'apid'], expect: same(`(\\d+)/\\1 classroom end-to-end checks pass`) },
  { name: 'share-e2e', cwd: ROOT, run: 'node tools/share-e2e.mjs', min: 4, needs: ['apid'], expect: same(`(\\d+)/\\1 share-page checks pass`) },
  { name: 'api-e2e', cwd: ROOT, run: 'node tools/api-e2e.mjs', min: 6, needs: ['apid'], expect: same(`(\\d+)/\\1 api checks pass`) },
  // The app↔server contract: the endpoints the app calls, the CSRF header it sends, the state
  // round trip a running game performs — none of which ui-check's stubs or class-e2e cover.
  { name: 'app-api-e2e', cwd: ROOT, run: 'node tools/app-api-e2e.mjs', min: 10, needs: ['chrome', 'apid'], expect: same(`(\\d+)/\\1 app-server contract checks pass`) },
  // Two gate runs in one checkout collided on fixed ports and on apid/data, and the collision made a
  // green tree look red (2026-12-03: `27 passed · 4 failed`, two of them EADDRINUSE). This runs the
  // two harnesses that used to share those resources at the same time and asserts each took its own.
  { name: 'gate-parallel', cwd: ROOT, run: 'node tools/gate-parallel-test.mjs', min: 3, needs: ['chrome', 'apid'], expect: same(`gate-parallel: (\\d+)/\\1 cases pass`) },
];

const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const full = argv.includes('--full');
// CI installs every prerequisite on purpose, so there a SKIP means the environment silently
// changed (a runner dropped Chrome, `python3` was renamed, a deps step was skipped) and the
// guard that needed it has quietly stopped guarding. `--strict` turns that into a failure;
// a workstation keeps the tolerant default because it legitimately lacks pw/apid/huntd.
const strict = argv.includes('--strict');
if (argv.includes('--list')) { for (const c of CHECKS) console.log(c.name.padEnd(14) + (c.needs || []).join(',')); process.exit(0); }

const have = {
  chrome: !!findChrome(),
  apid: fs.existsSync(path.join(ROOT, 'apid', 'node_modules')),
  huntd: fs.existsSync(path.join(ROOT, 'huntd', 'node_modules')),
  wasm: fs.existsSync(path.join(SPIKE, 'target', 'wasm32-unknown-unknown', 'release', 'fc_spike.wasm')),
  // The browser goldens drive Chrome through playwright-core, which is deliberately not
  // a committed dependency (the repo stays install-free): without it that check has to
  // SKIP, not die as a MODULE_NOT_FOUND.
  pw: spawnSync(process.execPath, ['-e', "require.resolve('playwright-core')"], { cwd: ROOT, encoding: 'utf8' }).status === 0,
  // The spike's pixel harness serves the repo with `python3 -m http.server`.
  python: spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0,
};

const results = [];
// Keep a failing harness's own words: the table has room only for an exit code, and
// "exit 2" on its own cost a blind CI diagnosis (the cause was a missing generated input).
const tailOut = r => ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/).filter(l => l.trim()).slice(-12).join('\n');
for (const c of CHECKS) {
  if (only && !(CHECKS.some(c => c.name === only) ? c.name === only : c.name.includes(only))) continue;
  const missing = (c.needs || []).filter(k => !have[k]);
  if (missing.length) { results.push({ ...c, status: 'SKIP', why: 'needs ' + missing.join('+') }); continue; }
  if (!c.needs) c.needs = [];
  if (['tokenize', 'ast', 'exec', 'draw', 'examples', 'dump-vars', 'frames', 'smoke', 'mp-smoke', 'shape', 'err', 'transpile', 'embed', 'fuzz'].includes(c.name) && !have.wasm) {
    results.push({ ...c, status: 'SKIP', why: 'needs the built wasm' }); continue;
  }
  const cmd = full && c.name === 'fuzz' ? 'node fuzz.mjs 2000 1' : c.run;
  const started = Date.now();
  // A generated input (ast's rust-ast.json) is produced here, before the diff: a missing
  // candidate file is a harness-setup failure, not a verdict on the parser.
  if (c.pre) {
    const p = spawnSync(c.pre, { cwd: c.cwd, shell: true, encoding: 'utf8' });
    if (p.status !== 0) {
      results.push({ ...c, status: 'FAIL', why: `prepare failed (exit ${p.status})`, out: tailOut(p), ms: Date.now() - started });
      continue;
    }
  }
  const r = spawnSync(cmd, { cwd: c.cwd, shell: true, encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  // A harness that owns a resource (its own apid data directory) names it on one line; echo it,
  // because the table has no column for it and the collision this prevents was two runs on one
  // directory. `apid data: <path>` is the line tools/gate-parallel-test.mjs reads back.
  const resource = ((out.match(/^apid data: (.+)$/m) || [])[1] || '').trim() || null;
  const m = out.match(c.expect);
  const cases = m && m[1] ? Number(m[1]) : null;
  let status = 'PASS', why = '';
  if (r.status !== 0) { status = 'FAIL'; why = 'exit ' + r.status; }
  else if (!m) { status = 'FAIL'; why = 'no summary line — the harness may have gone silent'; }
  else if (cases !== null && cases < c.min) { status = 'FAIL'; why = `${cases} cases (min ${c.min})`; }
  results.push({ ...c, status, why, ms: Date.now() - started, out: tailOut(r), resource });
}

const pad = (s, n) => String(s).padEnd(n);
for (const r of results.filter(r => r.status === 'FAIL' && r.out)) {
  console.log(`\n--- ${r.name} · ${r.why}`);
  console.log(r.out.split('\n').map(l => '    ' + l).join('\n'));
}
console.log('\n' + pad('check', 15) + pad('', 2) + 'detail');
for (const r of results) {
  const detail = r.status === 'PASS' ? `${(r.ms / 1000).toFixed(1)}s` : (r.why || '');
  console.log(pad(r.name, 15) + (r.status === 'PASS' ? 'ok  ' : (r.status === 'SKIP' ? 'skip' : 'FAIL')) + '  ' + detail);
}
// What each run took, named. A gate log that cannot say which directory a run used cannot explain
// a collision after the fact; `(name)` follows the path so one grep answers "whose?".
for (const r of results) if (r.resource) console.log(`apid data: ${r.resource} (${r.name})`);

const pass = results.filter(r => r.status === 'PASS').length;
const fail = results.filter(r => r.status === 'FAIL').length;
const skip = results.filter(r => r.status === 'SKIP').length;
if (strict && skip) {
  console.log(`\n--strict: ${skip} check(s) SKIPPED, which is a failure here — this environment must have every prerequisite:`);
  for (const r of results.filter(r => r.status === 'SKIP')) console.log(`  ${r.name}: ${r.why}`);
}
console.log(`\n${pass} passed · ${fail} failed · ${skip} skipped of ${results.length}`);
process.exit(fail || (strict && skip) ? 1 : 0);
