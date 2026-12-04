// spec/sdk/capability-test.mjs - the focused guard for sdk/capability.mjs (C3.1).
//
//   node spec/sdk/capability-test.mjs
//
// Exit 0 only when every check passes. It proves this row's acceptance: network, storage,
// multiplayer, audio and hosted features are refused with a named capability. Four facts
// make that concrete, and each has checks below:
//
//   * every capability version 1 names is refused: the four the language can reach
//     (network, storage, multiplayer, audio) by the source construct that reaches them,
//     and hostedMutations by the declaration, which is the only surface version 1 has for
//     it (sdk/protocol.mjs says so: no operation performs a hosted mutation);
//   * the refusal names it: one `fc.capability.denied` error per capability, the name in
//     quotes in the message, the source line when the source is what asked;
//   * the program never runs: a refused envelope's metrics are all zero and carries no
//     program state, so no effect can have fallen through to a host;
//   * source text alone cannot enable one: a construct is refused with no declaration at
//     all, and declaring `true` is refused too, in every operation.
//
// The operation split (sdk/capability.mjs's header) is pinned in two checks: `render`
// reports audio as used without refusing, and `export-html` reports multiplayer the same
// way - both produce an artifact, and neither performs the effect.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as sdk from '../../sdk/index.mjs';
import * as protocol from '../../sdk/protocol.mjs';
import { CONSTRUCTS, DENIED_CODE, capabilityGate, scanSource } from '../../sdk/capability.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CLI = path.join(ROOT, 'sdk', 'cli.mjs');

const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const canonText = (v) => JSON.stringify(v);
const same = (a, b) => canonText(a) === canonText(b);

function cli(args, input) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT, input, encoding: 'utf8', timeout: 60000,
  });
}

const ENVELOPE_KEYS = ['artifacts', 'diagnostics', 'metrics', 'ok', 'operation', 'result', 'runtimeVersion', 'schemaVersion'];
const METRIC_KEYS = ['framesCompleted', 'framesRequested', 'operations'];
const RECORD_KEYS = ['denied', 'granted', 'requested', 'used'];
const ZERO = { framesCompleted: 0, framesRequested: 0, operations: 0 };

function assertEnvelope(env, operation) {
  assert(env && typeof env === 'object' && !Array.isArray(env), 'the envelope is not an object');
  assert(same(Object.keys(env), ENVELOPE_KEYS), `envelope keys ${Object.keys(env)}`);
  assert(env.schemaVersion === protocol.SCHEMA_VERSION, `schemaVersion ${env.schemaVersion}`);
  assert(env.operation === operation, `operation ${env.operation} != ${operation}`);
  assert(typeof env.ok === 'boolean', 'ok is not a boolean');
  assert(Array.isArray(env.diagnostics), 'diagnostics is not an array');
  assert(same(Object.keys(env.metrics), METRIC_KEYS), `metrics keys ${Object.keys(env.metrics)}`);
  const record = env.result.capabilities;
  assert(record && same(Object.keys(record), RECORD_KEYS), `capability record ${canonText(record)}`);
  for (const key of RECORD_KEYS) {
    assert(Array.isArray(record[key]), `capabilities.${key} is not an array`);
    for (const name of record[key]) {
      assert(protocol.CAPABILITIES.includes(name), `capabilities.${key} names "${name}"`);
    }
  }
  assert(record.granted.length === 0, `version 1 granted ${canonText(record.granted)}`);
}

// One refusal, checked the same way everywhere: envelope shape, ok false, zero metrics (so
// the operation never executed), one diagnostic per wanted capability naming it.
function refusedBy(env, operation, wanted) {
  assertEnvelope(env, operation);
  assert(env.ok === false, 'a refused capability must be ok:false');
  assert(same(env.metrics, ZERO), `the program ran: metrics ${canonText(env.metrics)}`);
  assert(env.artifacts.length === 0, 'a refused operation wrote an artifact');
  assert(env.diagnostics.every((d) => d.code === DENIED_CODE && d.severity === 'error'),
    `diagnostics ${canonText(env.diagnostics)}`);
  assert(same(env.result.capabilities.denied, wanted), `denied ${canonText(env.result.capabilities.denied)} != ${canonText(wanted)}`);
  for (const name of wanted) {
    const hit = env.diagnostics.find((d) => d.message.includes(`capability "${name}"`));
    assert(hit !== undefined, `no diagnostic names "${name}": ${canonText(env.diagnostics)}`);
  }
  assert(env.diagnostics.length === wanted.length,
    `${env.diagnostics.length} diagnostics for ${wanted.length} capabilit(ies): ${canonText(env.diagnostics)}`);
  return env;
}

const runRequest = (source, extra) => Object.assign({
  schemaVersion: '1', operation: 'run', source, seed: 0, frames: 2, events: [],
}, extra || {});
const renderRequest = (source) => ({
  schemaVersion: '1', operation: 'render', source, seed: 0, frames: 1, events: [], targetFrame: 0,
});
const traceRequest = (source) => ({
  schemaVersion: '1', operation: 'trace', source, seed: 0, frames: 2, events: [], traceLimit: 100,
});
const testRequest = (source, extra) => Object.assign({
  schemaVersion: '1', operation: 'test',
  scenario: { schemaVersion: '1', source, seed: 0, frames: 1, events: [], assertions: [{ kind: 'exitReason', reason: 'completed' }] },
}, extra || {});

// ---------------------------------------------------------------------------
// 1. the construct table: every reachable capability has a spelling
// ---------------------------------------------------------------------------
check('names', 'every source-reachable capability has at least one construct', () => {
  const reached = new Set();
  for (const construct of Object.values(CONSTRUCTS)) {
    for (const capability of construct.capabilities) {
      assert(protocol.CAPABILITIES.includes(capability), `construct names unknown "${capability}"`);
      reached.add(capability);
    }
  }
  assert(same([...reached].sort(), ['audio', 'multiplayer', 'network', 'storage'].sort()),
    `constructs reach ${canonText([...reached])}`);
  assert(!reached.has('hostedMutations'),
    'hostedMutations has a source construct - version 1 says no operation performs one');
});

const SOURCE_OF = [
  ['network', 'join game "x" room "y"', ['network', 'multiplayer']],
  ['multiplayer', 'broadcast {x: 1}', ['multiplayer']],
  ['storage save', 'save 1 as "k"', ['storage']],
  ['storage load in expression', 'score is load "k"', ['storage']],
  ['audio play sound', 'play sound "ding"', ['audio']],
  ['audio play music', 'play music "theme"', ['audio']],
  ['audio stop music', 'stop music', ['audio']],
  ['audio stop sound', 'stop sound', ['audio']],
  ['audio define sound', 'define sound "s" as square from 1 to 2 over 0.1', ['audio']],
  ['audio define song', 'song "s" at 120 "C4 E4"', ['audio']],
];
for (const [name, source, wanted] of SOURCE_OF) {
  check('names', `scanSource names ${name}`, () => {
    const used = scanSource(source).map((entry) => entry.capability);
    assert(same(used, wanted), `used ${canonText(used)} != ${canonText(wanted)}`);
  });
}

check('names', 'a construct reports the line a person wrote', () => {
  const program = 'score is 0\n\ndraw circle at 10, 10 in red\nplay sound "ding"\nrun game with draw';
  const used = scanSource(program);
  assert(used.length === 1 && used[0].capability === 'audio', `used ${canonText(used)}`);
  assert(used[0].line === 4, `line ${used[0].line} != 4`);
  assert(used[0].form === 'play sound', `form ${used[0].form}`);
});

check('names', 'a construct inside a function, a handler and a loop block is found', () => {
  const program = [
    'to draw',
    '  play sound "ding"',
    'when space is pressed',
    '  save 1 as "k"',
    'repeat 2 times',
    '  broadcast {x: 1}',
  ].join('\n');
  const used = scanSource(program);
  assert(same(used.map((u) => u.capability), ['storage', 'multiplayer', 'audio']), `used ${canonText(used)}`);
  const lines = used.map((u) => u.line);
  assert(same(lines, [4, 6, 2]), `lines ${canonText(lines)}`);
});

check('names', 'a comment and a string are not uses', () => {
  const program = [
    '-- save 1 as "k" is how you remember a value',
    'label is "join game is not a statement"',
    'draw write label at 4, 4',
  ].join('\n');
  assert(scanSource(program).length === 0, `used ${canonText(scanSource(program))}`);
});

check('names', 'a variable whose name reads like a keyword is not a use', () => {
  const program = 'save is 3\nscore is save + 1';
  assert(scanSource(program).length === 0, `used ${canonText(scanSource(program))}`);
  const env = sdk.run(runRequest(program));
  assert(env.ok === true, canonText(env.diagnostics));
  assert(env.result.vars.score === 4, `vars ${canonText(env.result.vars)}`);
});

check('names', 'a program the parser rejects asks for nothing', () => {
  assert(scanSource('+++').length === 0, 'a parse error produced a capability use');
});

// ---------------------------------------------------------------------------
// 2. refusals: the five capabilities, each named
// ---------------------------------------------------------------------------
check('refused', 'network: join game', () => {
  refusedBy(sdk.run(runRequest('join game "x" room "y"')), 'run', ['network', 'multiplayer']);
});

check('refused', 'multiplayer: broadcast', () => {
  const env = refusedBy(sdk.run(runRequest('broadcast {x: 1}')), 'run', ['multiplayer']);
  assert(env.diagnostics[0].message.includes('line 1 uses "broadcast"'), env.diagnostics[0].message);
});

check('refused', 'storage: save', () => {
  const env = refusedBy(sdk.run(runRequest('save 1 as "k"')), 'run', ['storage']);
  assert(env.diagnostics[0].line === 1, `line ${env.diagnostics[0].line}`);
});

check('refused', 'storage: load', () => {
  refusedBy(sdk.run(runRequest('score is load "k"')), 'run', ['storage']);
});

check('refused', 'audio: play sound', () => {
  const env = refusedBy(sdk.run(runRequest('play sound "ding"')), 'run', ['audio']);
  assert(env.diagnostics[0].message.includes('line 1 uses "play sound"'), env.diagnostics[0].message);
});

check('refused', 'audio: define sound', () => {
  refusedBy(sdk.run(runRequest('define sound "s" as square from 1 to 2 over 0.1')), 'run', ['audio']);
});

check('refused', 'hosted mutations: the declaration is the version 1 surface', () => {
  const env = refusedBy(
    sdk.run(runRequest('score is 0', { capabilities: { hostedMutations: true } })),
    'run', ['hostedMutations'],
  );
  assert(env.diagnostics[0].message.includes('the request asks for it'), env.diagnostics[0].message);
  assert(!('line' in env.diagnostics[0]), 'a declaration-only denial carries a source line');
});

check('refused', 'the program never ran: a refused envelope has no program state', () => {
  const env = sdk.run(runRequest('score is 41\njoin game "x" room "y"'));
  refusedBy(env, 'run', ['network', 'multiplayer']);
  assert(!('vars' in env.result) && !('exitReason' in env.result),
    `a refused run reported state: ${canonText(env.result)}`);
});

check('refused', 'validate refuses and reports the verdict as invalid', () => {
  const env = refusedBy(
    sdk.validate({ schemaVersion: '1', operation: 'validate', source: 'play sound "ding"' }),
    'validate', ['audio'],
  );
  assert(env.result.valid === false, `valid ${env.result.valid}`);
});

check('refused', 'trace refuses', () => {
  refusedBy(sdk.trace(traceRequest('play sound "ding"\ndraw circle at 10, 10 in red')), 'trace', ['audio']);
});

check('refused', 'test refuses', () => {
  refusedBy(sdk.test(testRequest('save 1 as "k"')), 'test', ['storage']);
});

check('refused', 'render refuses storage: a written store makes a repeated frame differ', () => {
  refusedBy(sdk.render(renderRequest('save 1 as "k"\ndraw circle at 10, 10 in red')), 'render', ['storage']);
});

check('refused', 'audio and multiplayer are reported, not refused, by the artifact operation', () => {
  const audio = sdk.render(renderRequest('play sound "ding"\ndraw circle at 10, 10 in red'));
  assertEnvelope(audio, 'render');
  assert(audio.ok === true, `ok ${audio.ok}: ${canonText(audio.diagnostics)}`);
  assert(same(audio.result.capabilities.used, ['audio']), `used ${canonText(audio.result.capabilities.used)}`);
  assert(audio.result.capabilities.denied.length === 0, `denied ${canonText(audio.result.capabilities.denied)}`);
  assert(audio.result.drawOps.length === 1, `ops ${canonText(audio.result.drawOps)}`);

  const net = sdk.render(renderRequest('join game "x" room "y"\ndraw circle at 10, 10 in red'));
  assertEnvelope(net, 'render');
  assert(net.ok === true, `ok ${net.ok}: ${canonText(net.diagnostics)}`);
  assert(same(net.result.capabilities.used, ['network', 'multiplayer']),
    `used ${canonText(net.result.capabilities.used)}`);
  assert(net.result.capabilities.denied.length === 0, `denied ${canonText(net.result.capabilities.denied)}`);
});

check('refused', 'export reports multiplayer as used and does not refuse it', () => {
  const env = sdk.exportHtml({
    schemaVersion: '1', operation: 'export-html', source: 'broadcast {x: 0}\ndraw circle at 10, 10 in red',
  });
  assertEnvelope(env, 'export-html');
  assert(env.ok === true, `ok ${env.ok}: ${canonText(env.diagnostics)}`);
  assert(same(env.result.capabilities.used, ['multiplayer']), `used ${canonText(env.result.capabilities.used)}`);
  assert(env.result.capabilities.denied.length === 0, `denied ${canonText(env.result.capabilities.denied)}`);
});

check('refused', 'repair reports audio as used and still suggests', () => {
  const env = sdk.repair({ schemaVersion: '1', operation: 'repair', source: 'play sound "ding"' });
  assertEnvelope(env, 'repair');
  assert(env.ok === true, `ok ${env.ok}: ${canonText(env.diagnostics)}`);
  assert(same(env.result.capabilities.used, ['audio']), `used ${canonText(env.result.capabilities.used)}`);
  assert(env.result.unchanged === true, 'repair changed a clean program');
});

// ---------------------------------------------------------------------------
// 3. declarations: `true` is a request, and version 1 refuses every one
// ---------------------------------------------------------------------------
const OPS = [
  ['validate', (caps) => ({ schemaVersion: '1', operation: 'validate', source: 'score is 0', capabilities: caps })],
  ['repair', (caps) => ({ schemaVersion: '1', operation: 'repair', source: 'score is 0', capabilities: caps })],
  ['run', (caps) => runRequest('score is 0', { capabilities: caps })],
  ['trace', (caps) => Object.assign(traceRequest('score is 0'), { capabilities: caps })],
  ['render', (caps) => Object.assign(renderRequest('draw circle at 10, 10 in red'), { capabilities: caps })],
  ['test', (caps) => testRequest('score is 0', { capabilities: caps })],
  ['export-html', (caps) => ({ schemaVersion: '1', operation: 'export-html', source: 'draw circle at 10, 10 in red', capabilities: caps })],
];
const CALL = {
  validate: sdk.validate, repair: sdk.repair, run: sdk.run, trace: sdk.trace,
  render: sdk.render, test: sdk.test, 'export-html': sdk.exportHtml,
};
for (const [operation, build] of OPS) {
  check('declarations', `${operation} refuses a declared network capability`, () => {
    const env = refusedBy(CALL[operation](build({ network: true })), operation, ['network']);
    assert(same(env.result.capabilities.requested, ['network']), `requested ${canonText(env.result.capabilities.requested)}`);
    assert(env.result.capabilities.used.length === 0, `used ${canonText(env.result.capabilities.used)}`);
  });
}

check('declarations', 'all five declared at once are refused in protocol order, each named', () => {
  const caps = Object.fromEntries(protocol.CAPABILITIES.map((name) => [name, true]));
  const env = refusedBy(sdk.run(runRequest('score is 0', { capabilities: caps })), 'run', protocol.CAPABILITIES.slice());
  assert(same(env.diagnostics.map((d) => d.message.match(/capability "([^"]+)"/)[1]), protocol.CAPABILITIES.slice()),
    `diagnostics ${canonText(env.diagnostics.map((d) => d.message))}`);
});

check('declarations', 'false is not a request: absent and false are the same fact', () => {
  const caps = Object.fromEntries(protocol.CAPABILITIES.map((name) => [name, false]));
  const env = sdk.run(runRequest('score is 0', { capabilities: caps }));
  assertEnvelope(env, 'run');
  assert(env.ok === true, `ok ${env.ok}: ${canonText(env.diagnostics)}`);
  assert(same(env.result.capabilities, { denied: [], granted: [], requested: [], used: [] }),
    `record ${canonText(env.result.capabilities)}`);
});

check('declarations', 'a scenario declaration is refused at the scenario too', () => {
  const env = sdk.test(testRequest('score is 0', { scenario: {
    schemaVersion: '1', source: 'score is 0', seed: 0, frames: 1, events: [],
    capabilities: { multiplayer: true }, assertions: [{ kind: 'exitReason', reason: 'completed' }],
  } }));
  refusedBy(env, 'test', ['multiplayer']);
  assert(same(env.result.capabilities.requested, ['multiplayer']), `requested ${canonText(env.result.capabilities.requested)}`);
});

check('declarations', 'asked and used is one diagnostic naming both', () => {
  const env = refusedBy(
    sdk.run(runRequest('join game "x" room "y"', { capabilities: { network: true } })),
    'run', ['network', 'multiplayer'],
  );
  const message = env.diagnostics[0].message;
  assert(message.includes('line 1 uses "join game"') && message.includes('the request asks for it'), message);
});

check('declarations', 'an unknown capability is a refused request, not a granted one', () => {
  for (const [name, caps, wanted] of [
    ['unknown name', { teleport: true }, 'unknown capability "teleport"'],
    ['non-boolean', { network: 'yes' }, 'capabilities.network must be a boolean'],
    ['array', [], 'capabilities must be an object'],
  ]) {
    const env = sdk.run(runRequest('score is 0', { capabilities: caps }));
    assert(env.ok === false && env.diagnostics.length === 1, `${name}: ${canonText(env.diagnostics)}`);
    assert(env.diagnostics[0].code === 'fc.request.invalid', `${name}: code ${env.diagnostics[0].code}`);
    assert(env.diagnostics[0].message.includes(wanted), `${name}: message ${env.diagnostics[0].message}`);
  }
});

// ---------------------------------------------------------------------------
// 4. determinism and the CLI
// ---------------------------------------------------------------------------
check('determinism', 'one refusal is byte-identical across three calls', () => {
  const request = runRequest('play sound "ding"');
  const text = canonText(sdk.run(request));
  for (let i = 2; i <= 3; i++) assert(canonText(sdk.run(request)) === text, `call ${i} differs`);
});

check('determinism', 'one refusal is byte-identical across three CLI processes', () => {
  const input = canonText(runRequest('score is 0', { capabilities: { audio: true } }));
  const first = cli(['run', '-', '--json'], input);
  assert(first.status === protocol.EXIT_CODES.assertionFailed, `exit ${first.status}`);
  for (let i = 2; i <= 3; i++) {
    const again = cli(['run', '-', '--json'], input);
    assert(again.stdout === first.stdout, `process ${i} differs`);
  }
});

check('determinism', 'the CLI prints one JSON document and exits 1 for a denied capability', () => {
  const res = cli(['run', '-', '--json'], canonText(runRequest('join game "x" room "y"')));
  assert(res.status === protocol.EXIT_CODES.assertionFailed, `exit ${res.status}: ${res.stderr}`);
  assert(res.stdout.endsWith('\n') && res.stdout.indexOf('\n') === res.stdout.length - 1,
    'stdout is not exactly one terminated JSON document');
  const env = JSON.parse(res.stdout);
  assertEnvelope(env, 'run');
  assert(same(env.result.capabilities.denied, ['network', 'multiplayer']), `denied ${canonText(env.result.capabilities.denied)}`);
  assert(!res.stderr.includes('{'), `stderr carries JSON: ${res.stderr}`);
});

check('determinism', 'the human view names the denied capability and prints no placeholder', () => {
  const run = cli(['run', '-'], canonText(runRequest('play sound "ding"')));
  assert(run.status === protocol.EXIT_CODES.assertionFailed, `exit ${run.status}`);
  assert(/^run: failed - 0\/0 frames$/m.test(run.stdout), `run view ${canonText(run.stdout)}`);
  assert(run.stdout.includes('capability "audio" is denied'), `run view ${canonText(run.stdout)}`);
  const test = cli(['test', '-'], canonText(testRequest('save 1 as "k"')));
  assert(test.status === protocol.EXIT_CODES.assertionFailed, `exit ${test.status}`);
  assert(/^test: failed$/m.test(test.stdout), `test view ${canonText(test.stdout)}`);
  assert(!test.stdout.includes('undefined'), `test view ${canonText(test.stdout)}`);
});

check('determinism', 'the gate is the published one: capabilityGate reports what the operations refuse', () => {
  const gate = capabilityGate('run', [undefined, { audio: true }], 'play sound "ding"');
  assert(same(gate.record.requested, ['audio']) && same(gate.record.used, ['audio']), `record ${canonText(gate.record)}`);
  assert(same(gate.record.denied, ['audio']) && gate.record.granted.length === 0, `record ${canonText(gate.record)}`);
  assert(gate.diagnostics.length === 1 && gate.diagnostics[0].code === DENIED_CODE, `diagnostics ${canonText(gate.diagnostics)}`);
});

// ---------------------------------------------------------------------------
// 5. safety: a refused run performs nothing
// ---------------------------------------------------------------------------
const WRITE_FNS = ['writeFileSync', 'writeFile', 'appendFileSync', 'appendFile', 'mkdirSync', 'mkdir',
  'rmSync', 'rm', 'unlinkSync', 'unlink', 'renameSync', 'rename', 'createWriteStream', 'openSync'];

check('safety', 'a refused run writes nothing and touches no network', () => {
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
  try {
    env = sdk.run(runRequest('save 1 as "k"\njoin game "x" room "y"\nplay sound "ding"'));
  } finally {
    for (const [name, original] of saved) fs[name] = original;
    globalThis.fetch = savedFetch;
  }
  assert(attempted.length === 0, `attempted: ${canonText(attempted)}`);
  refusedBy(env, 'run', ['network', 'storage', 'multiplayer', 'audio']);
});

check('safety', 'a clean program still runs with an empty capability record', () => {
  const env = sdk.run(runRequest('score is 0\nrun game with draw'));
  assertEnvelope(env, 'run');
  assert(env.ok === true, `ok ${env.ok}: ${canonText(env.diagnostics)}`);
  assert(env.result.exitReason === 'frames-exhausted', `exitReason ${env.result.exitReason}`);
  assert(same(env.result.capabilities, { denied: [], granted: [], requested: [], used: [] }),
    `record ${canonText(env.result.capabilities)}`);
});

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
const total = results.length;
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');
console.log(`capability: ${total - failed.length}/${total} checks pass - ${counts}`);
process.exit(failed.length ? 1 : 0);
