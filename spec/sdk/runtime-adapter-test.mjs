// spec/sdk/runtime-adapter-test.mjs - the focused test for sdk/runtime-adapter.mjs.
//
//   node spec/sdk/runtime-adapter-test.mjs
//
// Exit 0 only when every check passes. The acceptance this proves (C1.2):
//
//   * three identical runs produce byte-identical canonical JSON;
//   * valid and invalid program fixtures match current engine behavior - the whole
//     spec/corpus is validated and run on the plain core (spec/lang/fc-core.mjs) and the
//     adapter must agree, and the healer's own cases must repair exactly as they promise;
//   * validate and run perform no network or persistent writes (fs and fetch are
//     replaced with recording throwers for the duration);
//   * operation-budget (frame budget) exhaustion is an explicit diagnostic and exit
//     reason, never a silent partial success;
//   * every envelope carries the fields the frozen response schema requires.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validate, repair, run } from '../../sdk/index.mjs';
import * as protocol from '../../sdk/protocol.mjs';
import { parse, Runtime } from '../lang/fc-core.mjs';
import { lint } from '../heal/healer.mjs';
import { validate as legacyValidate } from '../heal/validate.mjs';
import { CASES } from '../heal/cases.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CORPUS = path.join(ROOT, 'spec', 'corpus');
const VALID = path.join(HERE, 'valid');

const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const canonText = (v) => JSON.stringify(v);
const req = (file) => JSON.parse(fs.readFileSync(path.join(VALID, file), 'utf8'));

// ---------------------------------------------------------------------------
// the frozen envelope, checked against the constants the schemas share
// ---------------------------------------------------------------------------
const ENVELOPE_KEYS = ['artifacts', 'diagnostics', 'metrics', 'ok', 'operation', 'result', 'runtimeVersion', 'schemaVersion'];

function assertEnvelope(env, operation) {
  assert(env && typeof env === 'object' && !Array.isArray(env), 'the envelope is not an object');
  assert(canonText(Object.keys(env).sort()) === canonText(ENVELOPE_KEYS), `envelope keys: ${Object.keys(env)}`);
  assert(env.schemaVersion === protocol.SCHEMA_VERSION, `schemaVersion ${env.schemaVersion}`);
  assert(typeof env.runtimeVersion === 'string' && env.runtimeVersion.length > 0, 'runtimeVersion missing');
  assert(env.operation === operation, `operation ${env.operation} != ${operation}`);
  assert(typeof env.ok === 'boolean', 'ok is not a boolean');
  assert(Array.isArray(env.diagnostics), 'diagnostics is not an array');
  const DIAGNOSTIC_KEYS = ['code', 'column', 'endColumn', 'endLine', 'fixes', 'line', 'message', 'severity'];
  for (const d of env.diagnostics) {
    assert(Object.keys(d).every((k) => DIAGNOSTIC_KEYS.includes(k)), `diagnostic keys ${Object.keys(d)}`);
    assert(['code', 'message', 'severity'].every((k) => k in d), `diagnostic missing ${Object.keys(d)}`);
    assert(typeof d.code === 'string' && d.code.length > 0, 'diagnostic code');
    assert(protocol.SEVERITIES.includes(d.severity), `diagnostic severity ${d.severity}`);
    assert(typeof d.message === 'string' && d.message.length > 0, 'diagnostic message');
    if (d.line !== undefined) assert(Number.isInteger(d.line) && d.line >= 1, `diagnostic line ${d.line}`);
  }
  assert(env.result && typeof env.result === 'object' && !Array.isArray(env.result), 'result is not an object');
  assert(Array.isArray(env.artifacts) && env.artifacts.length === 0, 'artifacts must be empty');
  assert(canonText(Object.keys(env.metrics).sort()) === canonText(['framesCompleted', 'framesRequested', 'operations']), 'metrics keys');
  for (const value of Object.values(env.metrics)) {
    assert(Number.isInteger(value) && value >= 0, `metric ${value}`);
  }
}

// canonical JSON: keys sorted at every depth, arrays in order
function assertCanonical(env) {
  const walk = (v, where) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where}[${i}]`)); return; }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      const sorted = keys.slice().sort();
      assert(canonText(keys) === canonText(sorted), `${where} keys are not sorted: ${keys}`);
      for (const k of keys) walk(v[k], `${where}.${k}`);
    }
  };
  walk(env, '$');
}

// ---------------------------------------------------------------------------
// 1. envelope shape
// ---------------------------------------------------------------------------
check('envelope', 'validate envelope', () => assertEnvelope(validate(req('request.validate.json')), 'validate'));
check('envelope', 'repair envelope', () => assertEnvelope(repair(req('request.repair.json')), 'repair'));
check('envelope', 'run envelope', () => assertEnvelope(run(req('request.run.json')), 'run'));
check('envelope', 'refused request envelope', () => {
  const env = run({ schemaVersion: '1', operation: 'run', source: 'x is 1' });
  assertEnvelope(env, 'run');
  assert(env.ok === false, 'a refused request must be ok:false');
  assert(env.diagnostics[0].code === 'fc.request.invalid', 'refusal code');
});
check('envelope', 'canonical key order at every depth', () => {
  for (const env of [run(req('request.run.json')), validate(req('request.validate.json')), repair(req('request.repair.json'))]) {
    assertCanonical(env);
  }
});

// ---------------------------------------------------------------------------
// 2. three identical runs, byte-identical canonical JSON
// ---------------------------------------------------------------------------
const determinismSubjects = [
  ['run request fixture', () => run(req('request.run.json'))],
  ['run no-loop program', () => run({ schemaVersion: '1', operation: 'run', source: 'score is 0\nrepeat 3 times\n  increase score by 1\nend', seed: 0, frames: 1, events: [] })],
  ['run frame program', () => run({
    schemaVersion: '1', operation: 'run',
    source: fs.readFileSync(path.join(ROOT, 'spec/port/spike/frame-tests/f_input.fc'), 'utf8'),
    seed: 12345, frames: 6,
    events: [{ frame: 1, type: 'keyDown', key: 'right' }, { frame: 3, type: 'keyUp', key: 'right' }],
  })],
  ['run say program', () => run({ schemaVersion: '1', operation: 'run', source: 'say "hello"\nsay "world"', seed: 0, frames: 1, events: [] })],
  ['run refused', () => run({ schemaVersion: '1', operation: 'run', source: 'x is 1', seed: 0, frames: 0, events: [] })],
  ['validate', () => validate(req('request.validate.json'))],
  ['repair', () => repair(req('request.repair.json'))],
];
for (const [name, call] of determinismSubjects) {
  check('determinism', name, () => {
    const text = canonText(call());
    assert(text.length > 2, 'empty canonical JSON');
    for (let i = 0; i < 3; i++) {
      assert(canonText(call()) === text, `run ${i + 2} differs from run 1`);
    }
  });
}

// ---------------------------------------------------------------------------
// 3. engine parity: the whole corpus, validated and run on the plain core
// ---------------------------------------------------------------------------
// An independent driver on the ordinary core (the one index.html extracts), written the
// way spec/lang/run-node.mjs drives it - not the adapter's record core.
function plainRun(source, seed) {
  const rt = new Runtime();
  rt.reset();
  const saved = Math.random;
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try { rt.exec(parse(source)); } catch (_) { /* the golden records an empty state */ }
  finally { Math.random = saved; }
  const vars = {};
  for (const k of Object.keys(rt.vars)) {
    const v = rt.vars[k];
    try { vars[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v; }
    catch (_) { vars[k] = String(v); }
  }
  return { vars, errors: (rt.errors || []).slice() };
}

const goldens = JSON.parse(fs.readFileSync(path.join(CORPUS, '_goldens.json'), 'utf8'));
const corpusFiles = Object.keys(goldens).sort();
const canonTree = (v) => Array.isArray(v) ? v.map(canonTree)
  : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonTree(v[k])])) : v;

for (const file of corpusFiles) {
  const source = fs.readFileSync(path.join(CORPUS, file), 'utf8');
  check('parity', `validate ${file}`, () => {
    const env = validate({ schemaVersion: '1', operation: 'validate', source });
    const got = env.diagnostics.filter((d) => d.code === 'fc.runtime.error').map((d) => d.message);
    const want = goldens[file].errors.map((e) => e.replace(/^Line \d+: /, ''));
    assert(canonText(got) === canonText(want), `engine errors: got ${canonText(got)}, golden ${canonText(want)}`);
    const lintFree = lint(source).length === 0;
    assert(env.ok === (lintFree && want.length === 0), `ok ${env.ok} for lintFree=${lintFree} errors=${want.length}`);
    assert(env.result.valid === env.ok, 'result.valid disagrees with ok');
    assert(env.ok === legacyValidate(source).ok || (legacyValidate(source).ok && want.length > 0),
      'the adapter is not stricter than the existing heal gate except for engine errors');
  });
}

for (const file of corpusFiles) {
  const source = fs.readFileSync(path.join(CORPUS, file), 'utf8');
  check('parity', `run ${file}`, () => {
    const env = run({ schemaVersion: '1', operation: 'run', source, seed: 0, frames: 1, events: [] });
    const plain = plainRun(source, 0);
    assert(canonText(canonTree(env.result.vars)) === canonText(canonTree(plain.vars)),
      `vars differ from the plain core: adapter ${canonText(env.result.vars)} plain ${canonText(plain.vars)}`);
    assert(canonText(env.diagnostics.filter((d) => d.code === 'fc.runtime.error').map((d) => d.message)) ===
           canonText(plain.errors.map((e) => e.replace(/^Line \d+: /, ''))), 'engine errors differ from the plain core');
  });
}

// The healer's own cases are its contract: clean in, clean out; a `want` is the exact
// suggestion; nothing is left flagged.
let casesValidateOk = 0;
for (const c of CASES) {
  check('parity', `validate case ${c.name}`, () => {
    const env = validate({ schemaVersion: '1', operation: 'validate', source: c.src });
    assert(env.ok === legacyValidate(c.src).ok, `adapter ok=${env.ok} legacy ok=${legacyValidate(c.src).ok}`);
  });
  check('parity', `repair case ${c.name}`, () => {
    const env = repair({ schemaVersion: '1', operation: 'repair', source: c.src });
    assert(env.ok, `repair not ok: ${canonText(env.diagnostics)}`);
    assert(env.diagnostics.every((d) => d.severity === 'info'), 'remaining issues after repair');
    if (c.clean) {
      assert(env.result.unchanged && env.result.changes.length === 0, 'clean case was changed');
      assert(env.result.source === c.src, 'clean source was altered');
    } else if (c.want) {
      assert(env.result.source === c.want, `healed source ${canonText(env.result.source)} != want ${canonText(c.want)}`);
      assert(!env.result.unchanged, 'a repaired case reports unchanged');
    }
  });
  if (legacyValidate(c.src).ok) casesValidateOk++;
}

// ---------------------------------------------------------------------------
// 4. frame semantics, pinned: budget, stopped, events
// ---------------------------------------------------------------------------
const KEY_SOURCE = [
  'player is {x: 50, y: 64}',
  'to update',
  '  if key "right" is held',
  '    increase player.x by 1',
  '  end',
  'to draw',
  '  clear screen to black',
  'run game with update and draw',
].join('\n');

check('pinned', 'held key moves on the frames it is held', () => {
  const env = run({
    schemaVersion: '1', operation: 'run', source: KEY_SOURCE, seed: 0, frames: 6,
    events: [{ frame: 0, type: 'keyDown', key: 'right' }, { frame: 3, type: 'keyUp', key: 'right' }],
  });
  assert(env.result.vars.player.x === 53, `x ${env.result.vars.player.x} != 53`);
  assert(env.metrics.framesCompleted === 6 && env.metrics.framesRequested === 6, `metrics ${canonText(env.metrics)}`);
  assert(env.result.exitReason === 'frames-exhausted', `exitReason ${env.result.exitReason}`);
  assert(env.diagnostics.length === 1 && env.diagnostics[0].code === 'fc.warning.budget', 'budget diagnostic missing');
  assert(env.diagnostics[0].severity === 'warning' && env.ok === true, 'budget is a warning, not a failure');
});

check('pinned', 'one mouse click is dispatched once', () => {
  const env = run({
    schemaVersion: '1', operation: 'run', seed: 0, frames: 4,
    source: 'clicks is 0\nwhen mouse is clicked\n  increase clicks by 1\nto draw\n  clear screen to black\nrun game with draw',
    events: [{ frame: 2, type: 'mouseClick', x: 64, y: 64 }],
  });
  assert(env.result.vars.clicks === 1, `clicks ${env.result.vars.clicks} != 1`);
  assert(env.result.vars.mouse.x === 64 && env.result.vars.mouse.y === 64, 'mouse position not delivered');
});

check('pinned', 'stop is an explicit exit, not budget exhaustion', () => {
  const env = run({ schemaVersion: '1', operation: 'run', source: 'score is 0\nstop\nrun game with draw', seed: 0, frames: 3, events: [] });
  assert(env.result.exitReason === 'stopped', `exitReason ${env.result.exitReason}`);
  assert(env.metrics.framesCompleted === 0, `framesCompleted ${env.metrics.framesCompleted}`);
  assert(!env.diagnostics.some((d) => d.code === 'fc.warning.budget'), 'a stopped run reported budget exhaustion');
});

check('pinned', 'events beyond the budget are announced', () => {
  const env = run({ schemaVersion: '1', operation: 'run', source: 'score is 0', seed: 0, frames: 2, events: [{ frame: 5, type: 'keyDown', key: 'a' }] });
  assert(env.result.eventsApplied === 0, `eventsApplied ${env.result.eventsApplied}`);
  assert(env.diagnostics.some((d) => d.code === 'fc.warning.events'), 'unapplied events were silent');
});

const REFUSALS = [
  ['missing source', { schemaVersion: '1', operation: 'run', seed: 0, frames: 1, events: [] }],
  ['bad schemaVersion', { schemaVersion: '2', operation: 'run', source: 'x is 1', seed: 0, frames: 1, events: [] }],
  ['seed out of range', { schemaVersion: '1', operation: 'run', source: 'x is 1', seed: protocol.SEED_MAX + 1, frames: 1, events: [] }],
  ['frames zero', { schemaVersion: '1', operation: 'run', source: 'x is 1', seed: 0, frames: 0, events: [] }],
  ['unknown key', { schemaVersion: '1', operation: 'run', source: 'x is 1', seed: 0, frames: 1, events: [{ frame: 0, type: 'keyDown', key: 'enter' }] }],
  ['pointer out of range', { schemaVersion: '1', operation: 'run', source: 'x is 1', seed: 0, frames: 1, events: [{ frame: 0, type: 'mouseClick', x: 128, y: 0 }] }],
];
for (const [name, request] of REFUSALS) {
  check('pinned', `refused: ${name}`, () => {
    const env = run(request);
    assertEnvelope(env, 'run');
    assert(env.ok === false && env.diagnostics.length === 1, `${name}: ${canonText(env.diagnostics)}`);
    assert(env.diagnostics[0].code === 'fc.request.invalid', `${name}: code ${env.diagnostics[0].code}`);
  });
}

// ---------------------------------------------------------------------------
// 5. no network, no persistent writes
// ---------------------------------------------------------------------------
const TOUCHY_SOURCE = 'save "x" as "k"\nplay sound "coin"\njoin "room"\nscore is 1';
const WRITE_FNS = ['writeFileSync', 'writeFile', 'appendFileSync', 'appendFile', 'mkdirSync', 'mkdir',
  'rmSync', 'rm', 'unlinkSync', 'unlink', 'renameSync', 'rename', 'createWriteStream', 'openSync'];

function withRecordingIo(fn) {
  const attempted = [];
  const saved = new Map();
  for (const name of WRITE_FNS) {
    if (typeof fs[name] !== 'function') continue;
    saved.set(name, fs[name]);
    fs[name] = (...args) => { attempted.push([name, String(args[0])]); throw new Error(`write attempted: ${name}`); };
  }
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (...args) => { attempted.push(['fetch', String(args[0])]); throw new Error('network attempted'); };
  try { fn(); } finally {
    for (const [name, original] of saved) fs[name] = original;
    globalThis.fetch = savedFetch;
  }
  return attempted;
}

for (const [name, request] of [
  ['validate', { schemaVersion: '1', operation: 'validate', source: TOUCHY_SOURCE }],
  ['run', { schemaVersion: '1', operation: 'run', source: TOUCHY_SOURCE, seed: 0, frames: 1, events: [] }],
  ['repair', { schemaVersion: '1', operation: 'repair', source: 'clera screen to black' }],
]) {
  check('safety', `${name} performs no writes and no network`, () => {
    let env;
    const attempted = withRecordingIo(() => {
      env = name === 'validate' ? validate(request) : name === 'repair' ? repair(request) : run(request);
    });
    assert(attempted.length === 0, `attempted: ${canonText(attempted)}`);
    assertEnvelope(env, name);
  });
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
const total = results.length;
const by = (g) => results.filter((r) => r.group === g).length;
console.log(
  `runtime-adapter: ${total - failed.length}/${total} checks pass - ` +
  `${by('determinism')} determinism, ${by('parity')} engine parity, ${by('pinned')} pinned, ` +
  `${by('safety')} safety, ${by('envelope')} envelope`,
);
if (failed.length) process.exit(1);
