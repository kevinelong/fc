// spec/sdk/scenario-test.mjs - the focused guard for sdk/scenario.mjs (the `test` op).
//
//   node spec/sdk/scenario-test.mjs
//
// Exit 0 only when every check passes. It proves the row's acceptance (C2.1):
//
//   * the same scenario is byte-identical across three runs - in one process and in three
//     CLI processes;
//   * a deliberately wrong assertion fails with the expected line and value: the document
//     names the failing assertion's position (`assertions[0]`) and prints both values;
//   * malformed scenarios exit 2 (a refusal envelope, never a silent weaker test);
//   * events at the same frame are applied in document order, deterministically.
//
// It also exercises all eight version 1 assertion kinds - pixelHash now hashes the
// rendered last frame (C2.3 render) - and checks the `test` op stays read-only.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as sdk from '../../sdk/index.mjs';
import * as protocol from '../../sdk/protocol.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CLI = path.join(ROOT, 'sdk', 'cli.mjs');
const SCENARIOS = path.join(HERE, 'scenarios');
const CORPUS = path.join(ROOT, 'spec', 'corpus');

const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const canonText = (v) => JSON.stringify(v);
const read = (file) => fs.readFileSync(path.join(SCENARIOS, file), 'utf8');
const fixture = (file) => JSON.parse(read(file));
const clone = (v) => JSON.parse(JSON.stringify(v));

const PASS = fixture('request.test.pass.json');
const WRONG = fixture('request.test.wrong.json');
const MALFORMED = fixture('request.test.malformed.json');

// ---------------------------------------------------------------------------
// envelope: the frozen shape, canonical order, and the public surface
// ---------------------------------------------------------------------------
const ENVELOPE_KEYS = ['artifacts', 'diagnostics', 'metrics', 'ok', 'operation', 'result', 'runtimeVersion', 'schemaVersion'];

function assertEnvelope(env, operation) {
  assert(env && typeof env === 'object' && !Array.isArray(env), 'the envelope is not an object');
  assert(canonText(Object.keys(env)) === canonText(ENVELOPE_KEYS), `envelope keys: ${Object.keys(env)}`);
  assert(env.schemaVersion === protocol.SCHEMA_VERSION, `schemaVersion ${env.schemaVersion}`);
  assert(env.operation === operation, `operation ${env.operation} != ${operation}`);
  assert(typeof env.ok === 'boolean', 'ok is not a boolean');
  assert(Array.isArray(env.diagnostics), 'diagnostics is not an array');
  assert(Array.isArray(env.artifacts) && env.artifacts.length === 0, 'artifacts must be empty');
  assert(canonText(Object.keys(env.metrics)) === canonText(['framesCompleted', 'framesRequested', 'operations']), 'metrics keys');
}

function assertCanonical(env) {
  const walk = (v, where) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where}[${i}]`)); return; }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      assert(canonText(keys) === canonText(keys.slice().sort()), `${where} keys are not sorted: ${keys}`);
      for (const k of keys) walk(v[k], `${where}.${k}`);
    }
  };
  walk(env, '$');
}

check('envelope', 'the public surface is validate, repair, run, trace, render, test, export-html', () => {
  assert(canonText(Object.keys(sdk).sort()) === canonText(['exportHtml', 'render', 'repair', 'run', 'test', 'trace', 'validate']),
    `sdk/index.mjs exports ${Object.keys(sdk)}`);
});

check('envelope', 'a passing scenario is one canonical envelope', () => {
  const env = sdk.test(clone(PASS));
  assertEnvelope(env, 'test');
  assertCanonical(env);
  assert(env.ok === true, `ok ${env.ok}: ${canonText(env.diagnostics)}`);
  assert(env.metrics.framesRequested === 6 && env.metrics.framesCompleted === 6, `metrics ${canonText(env.metrics)}`);
  assert(canonText(Object.keys(env.result)) ===
    canonText(['assertions', 'capabilities', 'eventsApplied', 'exitReason', 'failed', 'passed', 'total']),
    `result keys ${Object.keys(env.result)}`);
  assert(env.result.passed === 7 && env.result.failed === 0 && env.result.total === 7,
    `counts ${canonText([env.result.passed, env.result.failed, env.result.total])}`);
  assert(env.result.assertions.every((a, i) => a.index === i), 'assertions lost their document order');
});

check('envelope', 'a refused request is the same envelope with fc.request.invalid', () => {
  const env = sdk.test({ schemaVersion: '1', operation: 'test' });
  assertEnvelope(env, 'test');
  assert(env.ok === false && env.diagnostics.length === 1, canonText(env.diagnostics));
  assert(env.diagnostics[0].code === 'fc.request.invalid', `code ${env.diagnostics[0].code}`);
  assert(env.diagnostics[0].message === 'the request needs "scenario"', `message ${env.diagnostics[0].message}`);
});

// ---------------------------------------------------------------------------
// 1. the same scenario is byte-identical across three runs
// ---------------------------------------------------------------------------
for (const [name, request] of [
  ['passing scenario', clone(PASS)],
  ['wrong assertions', clone(WRONG)],
  ['malformed scenario', clone(MALFORMED)],
]) {
  check('determinism', `three in-process runs agree byte for byte: ${name}`, () => {
    const text = canonText(sdk.test(request));
    for (let i = 2; i <= 3; i++) assert(canonText(sdk.test(request)) === text, `run ${i} differs from run 1`);
  });
}

// Run the CLI as a real process; an empty stdin is a closed pipe, never a hang.
function cli(args, input) {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT, input: input === undefined ? '' : input, encoding: 'utf8',
  });
  assert(!res.error, `spawn failed: ${res.error && res.error.message}`);
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

check('determinism', 'three CLI processes agree byte for byte, and with the library', () => {
  const one = cli(['test', path.join(SCENARIOS, 'request.test.pass.json'), '--json']);
  assert(one.code === 0, `exit ${one.code}, stderr: ${one.stderr}`);
  assert(one.stderr === '', `stderr: ${one.stderr}`);
  for (let i = 2; i <= 3; i++) {
    const again = cli(['test', path.join(SCENARIOS, 'request.test.pass.json'), '--json']);
    assert(again.stdout === one.stdout, `process ${i} differs from process 1`);
  }
  assert(one.stdout === canonText(sdk.test(clone(PASS))) + '\n', 'the CLI document is not the library envelope');
});

check('determinism', 'stdin and file input produce the same bytes', () => {
  const file = cli(['test', path.join(SCENARIOS, 'request.test.pass.json'), '--json']);
  const piped = cli(['test', '--json'], read('request.test.pass.json'));
  const dashed = cli(['test', '-', '--json'], read('request.test.pass.json'));
  assert(piped.stdout === file.stdout && dashed.stdout === file.stdout, 'stdin and file input disagree');
});

// ---------------------------------------------------------------------------
// 2. a deliberately wrong assertion fails with the expected line and value
// ---------------------------------------------------------------------------
check('verdict', 'the wrong-assertion scenario exits 1 and names position, expected and actual', () => {
  const env = sdk.test(clone(WRONG));
  assertEnvelope(env, 'test');
  assert(env.ok === false, 'a wrong assertion must fail the verdict');
  assert(env.result.passed === 0 && env.result.failed === 2, `counts ${canonText(env.result)}`);
  const first = env.diagnostics.find((d) => d.code === 'fc.assertion.failed');
  assert(first && first.severity === 'error', 'no fc.assertion.failed error');
  assert(first.message === 'assertions[0] value "player.x": expected 54, got 53',
    `message ${canonText(first.message)}`);
  const second = env.diagnostics.filter((d) => d.code === 'fc.assertion.failed')[1];
  assert(second.message === 'assertions[1] exitReason: expected "completed", got "frames-exhausted"',
    `message ${canonText(second.message)}`);
  const entry = env.result.assertions[0];
  assert(entry.expected === 54 && entry.actual === 53 && entry.path === 'player.x',
    `structured result ${canonText(entry)}`);
});

check('verdict', 'the CLI exits 1 for a wrong assertion and keeps one JSON document', () => {
  const res = cli(['test', path.join(SCENARIOS, 'request.test.wrong.json'), '--json']);
  assert(res.code === protocol.EXIT_CODES.assertionFailed, `exit ${res.code}`);
  assert(res.stdout.endsWith('\n') && !res.stdout.slice(0, -1).includes('\n'), 'not exactly one line');
  assert(!res.stderr.includes('{'), `stderr carries JSON: ${res.stderr}`);
  const doc = JSON.parse(res.stdout.slice(0, -1));
  assertEnvelope(doc, 'test');
  assert(doc.ok === false, 'ok must be false');
});

check('verdict', 'the human view names the assertion counts and the failures', () => {
  const res = cli(['test', path.join(SCENARIOS, 'request.test.wrong.json')]);
  assert(res.code === protocol.EXIT_CODES.assertionFailed, `exit ${res.code}`);
  assert(/^test: failed - 0\/2 assertions, frames-exhausted$/m.test(res.stdout), `view ${canonText(res.stdout)}`);
  assert(/assertions\[0\] value "player\.x": expected 54, got 53/.test(res.stdout), 'the failing assertion is not named');
});

// ---------------------------------------------------------------------------
// 3. every assertion kind, right and wrong
// ---------------------------------------------------------------------------
const SOURCE = [
  'player is {x: 50, y: 64}',
  'to update',
  '  if key "right" is held',
  '    increase player.x by 1',
  '  end',
  'to draw',
  '  clear screen to black',
  'run game with update and draw',
].join('\n');
const EVENTS = [
  { frame: 0, type: 'keyDown', key: 'right' },
  { frame: 3, type: 'keyUp', key: 'right' },
];
const PINNED_DRAW = 'e8facf8bad93d6461119c0aa6be434e52bb4964b1b5801fbcc8d85963130689a';

function scenario(assertions, source = SOURCE, events = EVENTS, frames = 6) {
  return { schemaVersion: '1', operation: 'test', scenario: {
    schemaVersion: '1', source, seed: 0, frames, events, assertions,
  } };
}

for (const [name, assertion, wanted] of [
  ['value', { kind: 'value', path: 'player.x', value: 53 }, true],
  ['value (wrong)', { kind: 'value', path: 'player.x', value: 54 }, false],
  ['exists', { kind: 'exists', path: 'player.y' }, true],
  ['exists (wrong)', { kind: 'exists', path: 'ghost' }, false],
  ['missing', { kind: 'missing', path: 'ghost' }, true],
  ['missing (wrong)', { kind: 'missing', path: 'player' }, false],
  ['diagnosticsInclude', { kind: 'diagnosticsInclude', code: 'fc.warning.budget' }, true],
  ['diagnosticsInclude (wrong)', { kind: 'diagnosticsInclude', code: 'fc.runtime.error' }, false],
  ['diagnosticsExclude', { kind: 'diagnosticsExclude', code: 'fc.runtime.error' }, true],
  ['diagnosticsExclude (wrong)', { kind: 'diagnosticsExclude', code: 'fc.warning.budget' }, false],
  ['exitReason', { kind: 'exitReason', reason: 'frames-exhausted' }, true],
  ['exitReason (wrong)', { kind: 'exitReason', reason: 'completed' }, false],
  ['drawHash', { kind: 'drawHash', sha256: PINNED_DRAW }, true],
  ['drawHash (wrong)', { kind: 'drawHash', sha256: '0'.repeat(64) }, false],
]) {
  check('assertions', name, () => {
    const env = sdk.test(scenario([assertion]));
    assertEnvelope(env, 'test');
    assert(env.result.assertions[0].ok === wanted, `ok ${env.result.assertions[0].ok} != ${wanted}`);
    assert(env.ok === wanted, `envelope ok ${env.ok} != ${wanted}`);
    assert(env.diagnostics.some((d) => d.code === 'fc.assertion.failed') === !wanted, 'failure diagnostic disagreement');
  });
}

check('assertions', 'value compares deep JSON, including arrays and objects', () => {
  const env = sdk.test(scenario([
    { kind: 'value', path: 'list', value: ['a', 'b', 'c'] },
    { kind: 'value', path: 'list.1', value: 'b' },
    { kind: 'value', path: 'player', value: { y: 64, x: 50 } },
  ], 'list is ["a", "b", "c"]\nplayer is {x: 50, y: 64}\nrun game with draw', [], 2));
  assert(env.ok, `deep equality failed: ${canonText(env.diagnostics)}`);
});

check('assertions', 'diagnosticsInclude can pin a real engine error', () => {
  const source = fs.readFileSync(path.join(CORPUS, 'divide_by_zero.fc'), 'utf8');
  const env = sdk.test(scenario([{ kind: 'diagnosticsInclude', code: 'fc.runtime.error' }], source, [], 1));
  assert(env.ok === true, `ok ${env.ok}: ${canonText(env.diagnostics)}`);
  assert(env.diagnostics.filter((d) => d.code === 'fc.runtime.error').length === 2, canonText(env.diagnostics));
});

check('assertions', 'pixelHash hashes the rendered last frame', () => {
  // C2.3 render supplies the pixel path: the hash is render's `pixelHash` for the same
  // frame, and a wrong pin fails as an ordinary assertion rather than as unsupported.
  const rendered = sdk.render({
    schemaVersion: '1', operation: 'render', source: SOURCE, seed: 0, frames: 6,
    events: EVENTS, targetFrame: 5,
  });
  const good = sdk.test(scenario([{ kind: 'pixelHash', sha256: rendered.result.pixelHash }]));
  assert(good.ok, canonText(good.diagnostics));
  assert(good.result.assertions[0].actual === rendered.result.pixelHash, 'the assertion reports a different hash');

  const env = sdk.test(scenario([{ kind: 'pixelHash', sha256: PINNED_DRAW }, { kind: 'exitReason', reason: 'frames-exhausted' }]));
  assert(env.ok === false, 'pixelHash must not pass');
  assert(env.result.assertions[1].ok === true, 'the other assertion still runs');
  const d = env.diagnostics.find((x) => x.code === 'fc.assertion.failed');
  assert(d && d.severity === 'error', canonText(env.diagnostics));
  assert(/assertions\[0\] pixelHash: expected/.test(d.message), `message ${d.message}`);
  const res = cli(['test', '--json'], canonText(scenario([{ kind: 'pixelHash', sha256: PINNED_DRAW }])));
  assert(res.code === protocol.EXIT_CODES.assertionFailed, `CLI exit ${res.code}`);
});

// ---------------------------------------------------------------------------
// 4. events at the same frame: document order, deterministic
// ---------------------------------------------------------------------------
const ORDER_SOURCE = SOURCE;
const downThenUp = [{ frame: 0, type: 'keyDown', key: 'right' }, { frame: 0, type: 'keyUp', key: 'right' }];
const upThenDown = [{ frame: 0, type: 'keyUp', key: 'right' }, { frame: 0, type: 'keyDown', key: 'right' }];

check('order', 'same-frame events apply in document order', () => {
  const a = sdk.test(scenario([{ kind: 'value', path: 'player.x', value: 50 }], ORDER_SOURCE, downThenUp, 4));
  const b = sdk.test(scenario([{ kind: 'value', path: 'player.x', value: 54 }], ORDER_SOURCE, upThenDown, 4));
  assert(a.ok && b.ok, `order is not document order: ${canonText([a.diagnostics, b.diagnostics])}`);
});

check('order', 'the same ordered document is byte-identical across runs', () => {
  const request = scenario([{ kind: 'value', path: 'player.x', value: 54 }], ORDER_SOURCE, upThenDown, 4);
  const text = canonText(sdk.test(request));
  for (let i = 2; i <= 3; i++) assert(canonText(sdk.test(request)) === text, `run ${i} differs`);
});

// ---------------------------------------------------------------------------
// 5. strict refusal: a misspelling is exit 2, never a weaker test
// ---------------------------------------------------------------------------
function refused(env, wanted) {
  assertEnvelope(env, 'test');
  assert(env.ok === false, 'a refused scenario must be ok:false');
  assert(env.diagnostics.length === 1, `diagnostics ${canonText(env.diagnostics)}`);
  assert(env.diagnostics[0].code === 'fc.request.invalid', `code ${env.diagnostics[0].code}`);
  assert(env.diagnostics[0].message.includes(wanted), `message ${canonText(env.diagnostics[0].message)} does not name ${canonText(wanted)}`);
  return env;
}

const base = () => clone(PASS.scenario);
for (const [name, mutate, wanted] of [
  ['unknown scenario field', (sc) => { sc.assertionz = []; }, 'scenario: unknown field "assertionz"'],
  ['unknown assertion field', (sc) => { sc.assertions[0].code = 'fc.runtime.error'; }, 'unknown field "code" for a value assertion'],
  ['missing assertion kind', (sc) => { delete sc.assertions[0].kind; }, 'kind must be one of'],
  ['missing value', (sc) => { delete sc.assertions[0].value; }, 'needs "value" for a value assertion'],
  ['empty assertions', (sc) => { sc.assertions = []; }, 'non-empty array'],
  ['frames zero', (sc) => { sc.frames = 0; }, 'scenario.frames must be a positive integer'],
  ['frames fractional', (sc) => { sc.frames = 1.5; }, 'scenario.frames must be a positive integer'],
  ['seed above the range', (sc) => { sc.seed = protocol.SEED_MAX + 1; }, 'scenario.seed must be an integer in 0..'],
  ['event unknown field', (sc) => { sc.events[0].code = 'x'; }, 'unknown field "code"'],
  ['event key not in the namespace', (sc) => { sc.events[0].key = 'enter'; }, 'key must be one of'],
  ['event frame negative', (sc) => { sc.events[0].frame = -1; }, 'non-negative integer'],
  ['coordinate past the screen', (sc) => { sc.events[0] = { frame: 0, type: 'mouseClick', x: 128, y: 0 }; }, 'inside 128x128'],
  ['unknown capability', (sc) => { sc.capabilities = { network: false, teleport: true }; }, 'unknown capability "teleport"'],
  ['capability not a boolean', (sc) => { sc.capabilities = { network: 1 }; }, 'must be a boolean'],
  ['scenario schemaVersion', (sc) => { sc.schemaVersion = '2'; }, 'scenario.schemaVersion must be "1"'],
  ['scenario source not a string', (sc) => { sc.source = ['no']; }, 'scenario.source must be a non-empty string'],
  ['hash not 64 lowercase hex', (sc) => { sc.assertions[6].sha256 = 'ABC'; }, '64 lowercase hex characters'],
  ['empty reason', (sc) => { sc.assertions[5].reason = ''; }, 'non-empty string'],
  ['empty path', (sc) => { sc.assertions[0].path = ''; }, '.path must be a non-empty string'],
]) {
  check('strict', name, () => {
    const sc = base();
    mutate(sc);
    refused(sdk.test({ schemaVersion: '1', operation: 'test', scenario: sc }), wanted);
  });
}

for (const [name, request, wanted] of [
  ['request unknown field', Object.assign(clone(PASS), { frames: 6 }), 'request: unknown field "frames"'],
  ['request missing scenario', { schemaVersion: '1', operation: 'test' }, 'the request needs "scenario"'],
  ['operation mismatch', Object.assign(clone(PASS), { operation: 'run' }), 'operation must be "test"'],
  ['request schemaVersion', Object.assign(clone(PASS), { schemaVersion: '2' }), 'schemaVersion must be "1"'],
  ['not an object', null, 'the request must be a JSON object'],
  ['scenario is an array', { schemaVersion: '1', operation: 'test', scenario: [] }, 'scenario must be a JSON object'],
]) {
  check('strict', name, () => refused(sdk.test(request), wanted));
}

check('strict', 'the CLI exits 2 for a malformed scenario', () => {
  const res = cli(['test', path.join(SCENARIOS, 'request.test.malformed.json'), '--json']);
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  const doc = JSON.parse(res.stdout.slice(0, -1));
  assertEnvelope(doc, 'test');
  assert(doc.diagnostics[0].code === 'fc.request.invalid', `code ${doc.diagnostics[0].code}`);
});

check('strict', 'the CLI exits 2 when the document names another operation', () => {
  const res = cli(['test', '--json'], canonText(Object.assign(clone(PASS), { operation: 'validate' })));
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
});

check('strict', 'run refuses a field its event type does not have', () => {
  const request = {
    schemaVersion: '1', operation: 'run', source: 'x is 1', seed: 0, frames: 1,
    events: [{ frame: 0, type: 'keyDown', key: 'a', code: 'fc.runtime.error' }],
  };
  const env = sdk.run(request);
  assert(env.ok === false && env.diagnostics[0].code === 'fc.request.invalid', canonText(env.diagnostics));
  assert(env.diagnostics[0].message === 'events[0]: unknown field "code"', `message ${env.diagnostics[0].message}`);
});

// ---------------------------------------------------------------------------
// 6. read-only: no network, no persistent writes
// ---------------------------------------------------------------------------
const WRITE_FNS = ['writeFileSync', 'writeFile', 'appendFileSync', 'appendFile', 'mkdirSync', 'mkdir',
  'rmSync', 'rm', 'unlinkSync', 'unlink', 'renameSync', 'rename', 'createWriteStream', 'openSync'];

check('safety', 'test performs no writes and no network', () => {
  const attempted = [];
  const saved = new Map();
  for (const name of WRITE_FNS) {
    if (typeof fs[name] !== 'function') continue;
    saved.set(name, fs[name]);
    fs[name] = (...args) => { attempted.push([name, String(args[0])]); throw new Error(`write attempted: ${name}`); };
  }
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (...args) => { attempted.push(['fetch', String(args[0])]); throw new Error('network attempted'); };
  let env;
  try { env = sdk.test(clone(PASS)); } finally {
    for (const [name, original] of saved) fs[name] = original;
    globalThis.fetch = savedFetch;
  }
  assert(attempted.length === 0, `attempted: ${canonText(attempted)}`);
  assertEnvelope(env, 'test');
});

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
const total = results.length;
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');
console.log(`scenario: ${total - failed.length}/${total} checks pass - ${counts}`);
process.exit(failed.length ? 1 : 0);
