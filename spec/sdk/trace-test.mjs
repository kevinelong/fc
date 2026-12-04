// spec/sdk/trace-test.mjs - the focused guard for the `trace` operation (C2.2).
//
//   node spec/sdk/trace-test.mjs
//
// Exit 0 only when every check passes. The row's acceptance, verbatim: "source lines and
// snapshots match the current debugger on pinned inputs" and "reaching the limit is
// explicit and deterministic". It proves both, plus the plan's unit wording:
//
//   * on the pinned fixtures, the SDK's source lines and variable snapshots equal - entry
//     for entry, including the debugger's end-state entry - the page debugger's own trace;
//   * the limit is explicit (`traceLimit` is required and refused outside 1..6000), and
//     reaching it is a named warning plus `trace.truncated: true`, deterministically;
//   * a trace is byte-identical across three runs, in one process and in three CLI
//     processes, and it stays read-only.
//
// The comparison oracle is `pageDebuggerTrace` below: a transcription of index.html's
// `runDebugTrace` (the step debugger, index.html:5942-5979), kept line-for-line in the same
// order so a change there is visible here. It is not a second implementation to be
// trusted - it is the debugger, and `spec/sdk/traces/*.trace.json` are its output on the
// committed fixture sources, pinned so this file does not depend on the page to read them.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as sdk from '../../sdk/index.mjs';
import * as protocol from '../../sdk/protocol.mjs';
import { parse, Runtime } from '../../spec/port/spike/fc-core-record.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CLI = path.join(ROOT, 'sdk', 'cli.mjs');
const TRACES = path.join(HERE, 'traces');

const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const canonText = (v) => JSON.stringify(v);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}
const same = (a, b) => canonText(canonical(a)) === canonText(canonical(b));
const show = (v) => canonText(canonical(v));

const sourceOf = (file) => fs.readFileSync(path.join(TRACES, file), 'utf8');
const pinned = (file) => JSON.parse(fs.readFileSync(path.join(TRACES, file), 'utf8'));
const request = (source, extra) => Object.assign({
  schemaVersion: '1', operation: 'trace', source, seed: 0, frames: 2, events: [], traceLimit: 6000,
}, extra || {});

// ---------------------------------------------------------------------------
// the debugger, transcribed from index.html:5942-5979 (runDebugTrace)
// ---------------------------------------------------------------------------
function pageDebuggerTrace(source) {
  const runtime = new Runtime();
  runtime.stopped = true;                 // halt any JS-core RAF loop
  runtime.reset();                        // reset() clears stopped + _trace
  let program;
  try { program = parse(source); }
  catch (e) { return { trace: [], error: 'I got confused: ' + e.message }; }
  runtime._trace = [];
  runtime._traceLoopFuncs = null;
  try { runtime.exec(program); } catch (_) { /* keep whatever trace we captured */ }
  const loop = runtime._traceLoopFuncs;
  if (loop && loop.length) {              // it's a game - step one frame
    runtime.stopped = false;
    for (const fname of loop) {
      const f = runtime.funcs[fname];
      if (f && f.body) { try { runtime.exec(f.body); } catch (_) {} }
      if (runtime._trace.length >= 6000) break;
    }
  }
  // Each step snapshots state BEFORE its line runs, so append one final "end state" step.
  if (runtime._trace.length) {
    runtime._trace.push({ line: runtime._trace[runtime._trace.length - 1].line, vars: runtime._snapshotVars(), final: true });
  }
  const trace = runtime._trace;
  const truncated = trace.length >= 6000;
  runtime._trace = null;
  runtime.stopped = true;                 // stay stopped
  return { trace, truncated };
}

// The SDK's entries carry the frame each statement ran in; the debugger's do not.
const project = (events) => events.map((e) => (e.final
  ? { line: e.line, vars: e.vars, final: true }
  : { line: e.line, vars: e.vars }));
const steps = (events) => events.filter((e) => !e.final);

// ---------------------------------------------------------------------------
// envelope: the frozen shape and the public surface
// ---------------------------------------------------------------------------
const ENVELOPE_KEYS = ['artifacts', 'diagnostics', 'metrics', 'ok', 'operation', 'result', 'runtimeVersion', 'schemaVersion'];
const TRACE_KEYS = ['events', 'framesTraced', 'limit', 'truncated'];

function assertEnvelope(env, operation) {
  assert(env && typeof env === 'object' && !Array.isArray(env), 'the envelope is not an object');
  assert(canonText(Object.keys(env)) === canonText(ENVELOPE_KEYS), `envelope keys: ${Object.keys(env)}`);
  assert(env.schemaVersion === protocol.SCHEMA_VERSION, `schemaVersion ${env.schemaVersion}`);
  assert(typeof env.runtimeVersion === 'string' && env.runtimeVersion.length > 0, 'runtimeVersion missing');
  assert(env.operation === operation, `operation ${env.operation} != ${operation}`);
  assert(typeof env.ok === 'boolean', 'ok is not a boolean');
  assert(Array.isArray(env.diagnostics), 'diagnostics is not an array');
  assert(Array.isArray(env.artifacts) && env.artifacts.length === 0, 'artifacts must be empty');
  assert(canonText(Object.keys(env.metrics)) === canonText(['framesCompleted', 'framesRequested', 'operations']), 'metrics keys');
  for (const value of Object.values(env.metrics)) {
    assert(Number.isInteger(value) && value >= 0, `metric ${value}`);
  }
  assert(env.result && typeof env.result === 'object' && !Array.isArray(env.result), 'result is not an object');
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

check('envelope', 'a trace is one canonical envelope with the trace payload', () => {
  const env = sdk.trace(request(sourceOf('game.fc')));
  assertEnvelope(env, 'trace');
  assertCanonical(env);
  assert(canonText(Object.keys(env.result)) === canonText(['capabilities', 'eventsApplied', 'exitReason', 'say', 'trace', 'vars']),
    `result keys ${Object.keys(env.result)}`);
  assert(canonText(Object.keys(env.result.trace)) === canonText(TRACE_KEYS), `trace keys ${Object.keys(env.result.trace)}`);
  assert(Array.isArray(env.result.trace.events), 'trace.events is not an array');
});

// ---------------------------------------------------------------------------
// 1. the acceptance: source lines and snapshots equal the current debugger
// ---------------------------------------------------------------------------
const FIXTURES = ['script', 'game', 'handlers'];

check('debugger', 'every pinned fixture is committed with the debugger trace it was pinned from', () => {
  for (const name of FIXTURES) {
    const doc = pinned(`${name}.trace.json`);
    assert(doc.source === `${name}.fc`, `${name}: pinned source ${doc.source}`);
    assert(doc.frames === 2, `${name}: pinned frames ${doc.frames}`);
    assert(Array.isArray(doc.events) && doc.events.length === 0, `${name}: pinned events`);
    assert(Array.isArray(doc.trace) && doc.trace.length > 1, `${name}: pinned trace`);
    assert(fs.existsSync(path.join(TRACES, doc.source)), `${name}: missing ${doc.source}`);
  }
});

for (const name of FIXTURES) {
  check('debugger', `${name}: lines and snapshots equal the debugger, entry for entry`, () => {
    const source = sourceOf(`${name}.fc`);
    const doc = pinned(`${name}.trace.json`);
    const env = sdk.trace(request(source, { frames: doc.frames, events: doc.events, traceLimit: 6000 }));
    const sdkTrace = project(env.result.trace.events);
    // 1. the SDK's trace is the debugger's, as the page's own code produces it now.
    assert(same(sdkTrace, pageDebuggerTrace(source).trace),
      `${name}: SDK ${show(sdkTrace)} != debugger ${show(pageDebuggerTrace(source).trace)}`);
    // 2. it is also the pinned expectation, so the pin is the debugger's output and not
    //    the SDK's own opinion of itself.
    assert(same(sdkTrace, doc.trace), `${name}: SDK ${show(sdkTrace)} != pinned ${show(doc.trace)}`);
    // 3. the end-state entry is last and flags itself.
    const last = env.result.trace.events[env.result.trace.events.length - 1];
    assert(last.final === true, `${name}: the last entry is not the end-state entry`);
    assert(env.result.trace.truncated === false, `${name}: a fixture within the limit reported truncation`);
  });
}

check('debugger', 'the pinned script traces its loop body twice, as the debugger does', () => {
  const env = sdk.trace(request(sourceOf('script.fc')));
  const lines = steps(env.result.trace.events).map((e) => e.line);
  assert(canonText(lines) === canonText([1, 2, 3, 3, 4, 5]), `lines ${lines}`);
  assert(env.result.exitReason === 'completed', `exitReason ${env.result.exitReason}`);
  assert(env.metrics.framesCompleted === 0, `framesCompleted ${env.metrics.framesCompleted}`);
});

// The frame stamp is the one fact the page's one-frame scrubber cannot carry; it must
// agree with the frame budget and the debugger's per-frame step.
check('frames', 'setup is frame 0 and each loop pass is its own frame', () => {
  const source = sourceOf('game.fc');
  const two = steps(sdk.trace(request(source, { frames: 2 })).result.trace.events);
  const linesAt = (events, frame) => events.filter((e) => e.frame === frame).map((e) => e.line);
  assert(canonText(linesAt(two, 0)) === canonText([1, 8]), `frame 0 lines ${linesAt(two, 0)}`);
  assert(canonText(linesAt(two, 1)) === canonText([3, 4, 6, 7]), `frame 1 lines ${linesAt(two, 1)}`);

  const three = steps(sdk.trace(request(source, { frames: 3 })).result.trace.events);
  assert(canonText(linesAt(three, 1)) === canonText([3, 4, 6, 7]), `frame 1 lines ${linesAt(three, 1)}`);
  assert(canonText(linesAt(three, 2)) === canonText([3, 4, 6, 7]), `frame 2 lines ${linesAt(three, 2)}`);
  assert(three.every((e) => e.frame <= 2), 'a frame beyond the budget was traced');
});

check('frames', 'frames 1 is the setup alone, as run with frames 1', () => {
  const env = sdk.trace(request(sourceOf('game.fc'), { frames: 1 }));
  const events = steps(env.result.trace.events);
  assert(events.every((e) => e.frame === 0), `frames ${events.map((e) => e.frame)}`);
  assert(events.length === 2, `setup statements ${events.length}`);
  assert(env.result.exitReason === 'frames-exhausted', `exitReason ${env.result.exitReason}`);
  assert(env.metrics.framesCompleted === 1, `framesCompleted ${env.metrics.framesCompleted}`);
});

check('frames', 'a scripted event is applied before the frame it names', () => {
  // keyDown at frame 1, keyUp at frame 2: the body runs on frame 1 only.
  const env = sdk.trace(request(sourceOf('keys.fc'), {
    frames: 4,
    events: [{ frame: 1, type: 'keyDown', key: 'right' }, { frame: 2, type: 'keyUp', key: 'right' }],
  }));
  const events = steps(env.result.trace.events);
  const at = (line) => events.filter((e) => e.line === line).map((e) => e.frame);
  assert(canonText(at(4)) === canonText([1]), `the body ran in frames ${at(4)}, not just 1`);
  assert(env.result.vars.player.x === 52, `player.x ${env.result.vars.player.x} != 52`);
  assert(env.result.eventsApplied === 2, `eventsApplied ${env.result.eventsApplied}`);
});

// The debugger's span is the loop's own function bodies: engine services that run inside
// a live frame (event handlers included) are not statement events there, so the handler
// body never appears - the same lines the debugger shows.
check('frames', 'a `when key` handler is registered but not stepped, as in the debugger', () => {
  const env = sdk.trace(request(sourceOf('handlers.fc'), {
    frames: 2,
    events: [{ frame: 0, type: 'keyDown', key: 'space' }, { frame: 1, type: 'keyUp', key: 'space' }],
  }));
  const lines = steps(env.result.trace.events).map((e) => e.line);
  assert(!lines.includes(3), `the handler body was traced: ${lines}`);
  assert(env.result.vars.jumps === 0, `jumps ${env.result.vars.jumps}`);
  assert(env.result.eventsApplied === 2, `eventsApplied ${env.result.eventsApplied}`);
  assert(same(project(env.result.trace.events), pinned('handlers.trace.json').trace),
    'an applied event changed the debugger-identical trace');
});

// ---------------------------------------------------------------------------
// 2. the limit: explicit, announced, deterministic
// ---------------------------------------------------------------------------
check('limit', 'the limit is required and bounded by TRACE_LIMIT_MAX', () => {
  assert(protocol.TRACE_LIMIT_MAX === 6000, `protocol cap ${protocol.TRACE_LIMIT_MAX}`);
  const source = sourceOf('script.fc');
  for (const value of [undefined, 0, -1, 1.5, 6001, '10']) {
    const req = request(source);
    if (value === undefined) delete req.traceLimit; else req.traceLimit = value;
    const env = sdk.trace(req);
    assert(env.ok === false, `traceLimit ${value}: not refused`);
    assert(env.diagnostics.length === 1, `traceLimit ${value}: ${show(env.diagnostics)}`);
    assert(env.diagnostics[0].code === 'fc.request.invalid', `traceLimit ${value}: code ${env.diagnostics[0].code}`);
  }
  assert(sdk.trace(request(source, { traceLimit: 6000 })).ok === true, 'the maximum refused');
});

check('limit', 'reaching the limit is a named warning and a truncated result', () => {
  const env = sdk.trace(request(sourceOf('game.fc'), { frames: 2, traceLimit: 4 }));
  const t = env.result.trace;
  assert(t.truncated === true, 'truncated is not true');
  assert(t.limit === 4, `limit ${t.limit}`);
  assert(steps(t.events).length === 4, `recorded ${steps(t.events).length}`);
  assert(t.events.length === 5 && t.events[4].final === true, 'the end-state entry is missing after truncation');
  assert(t.framesTraced === 1, `framesTraced ${t.framesTraced}`);
  assert(env.metrics.operations === 4, `operations ${env.metrics.operations}`);
  const warning = env.diagnostics.filter((d) => d.code === 'fc.warning.trace');
  assert(warning.length === 1, `trace warnings ${show(env.diagnostics)}`);
  assert(warning[0].severity === 'warning', `severity ${warning[0].severity}`);
  assert(warning[0].message === 'trace truncated at 4 events (limit 4); 1 of 1 frame(s) after setup were traced',
    `message ${warning[0].message}`);
  assert(!env.diagnostics.some((d) => d.code === 'fc.warning.budget'), 'a truncated trace also claimed the frame budget ended it');
  assert(env.ok === true, 'a trace warning failed the operation');
});

check('limit', 'a larger limit traces a longer prefix of the same trace', () => {
  const source = sourceOf('game.fc');
  const four = sdk.trace(request(source, { frames: 2, traceLimit: 4 })).result.trace.events;
  const five = sdk.trace(request(source, { frames: 2, traceLimit: 5 })).result.trace.events;
  const full = sdk.trace(request(source, { frames: 2, traceLimit: 6000 })).result.trace.events;
  assert(steps(five).length === 5 && five[5].final === true, `limit 5 recorded ${steps(five).length}`);
  assert(same(steps(five).slice(0, 4), steps(four)), 'the two limits disagree on their shared prefix');
  assert(same(steps(five), steps(full).slice(0, 5)), 'the limited trace is not a prefix of the full one');
});

check('limit', 'a limit exactly at the event count counts as reached', () => {
  const source = sourceOf('script.fc');
  const full = steps(sdk.trace(request(source)).result.trace.events);
  assert(full.length === 6, `script statements ${full.length}`);
  const at = sdk.trace(request(source, { traceLimit: full.length })).result.trace;
  const above = sdk.trace(request(source, { traceLimit: full.length + 1 })).result.trace;
  assert(at.truncated === true, 'limit == events did not report truncation');
  assert(above.truncated === false, 'limit > events reported truncation');
  assert(same(steps(at.events), full) && same(steps(above.events), full), 'the traces differ');
});

check('limit', 'the maximum records 6000 events and stops there', () => {
  const source = Array.from({ length: 6010 }, (_, i) => `v is ${i}`).join('\n');
  const env = sdk.trace(request(source, { frames: 1, traceLimit: protocol.TRACE_LIMIT_MAX }));
  const t = env.result.trace;
  assert(steps(t.events).length === 6000, `recorded ${steps(t.events).length}`);
  assert(t.events.length === 6001 && t.events[6000].final === true, 'the end-state entry is missing at the ceiling');
  assert(t.truncated === true, 'the ceiling did not report truncation');
  assert(env.metrics.operations === 6000, `operations ${env.metrics.operations}`);
});

check('limit', 'a limit reached during setup does not step a frame', () => {
  const env = sdk.trace(request(sourceOf('game.fc'), { frames: 2, traceLimit: 1 }));
  const t = env.result.trace;
  assert(t.truncated === true, 'truncated is not true');
  assert(steps(t.events).length === 1 && steps(t.events)[0].line === 1, `recorded ${show(steps(t.events))}`);
  assert(t.framesTraced === 0, `framesTraced ${t.framesTraced}`);
  assert(env.metrics.framesCompleted === 1, `framesCompleted ${env.metrics.framesCompleted}`);
  assert(env.result.eventsApplied === 0, `eventsApplied ${env.result.eventsApplied}`);
  const warning = env.diagnostics.find((d) => d.code === 'fc.warning.trace');
  assert(warning.message === 'trace truncated at 1 events (limit 1); 0 of 1 frame(s) after setup were traced',
    `message ${warning.message}`);
});

// ---------------------------------------------------------------------------
// 3. the verdict: the same vocabulary as run, one rule
// ---------------------------------------------------------------------------
check('verdict', 'a script completes without a budget warning', () => {
  const env = sdk.trace(request(sourceOf('script.fc')));
  assert(env.result.exitReason === 'completed', `exitReason ${env.result.exitReason}`);
  assert(env.diagnostics.length === 0, `diagnostics ${show(env.diagnostics)}`);
});

check('verdict', 'a live loop at the budget is frames-exhausted, with the budget warning', () => {
  const env = sdk.trace(request(sourceOf('game.fc'), { frames: 5 }));
  assert(env.result.exitReason === 'frames-exhausted', `exitReason ${env.result.exitReason}`);
  assert(env.metrics.framesCompleted === 5, `framesCompleted ${env.metrics.framesCompleted}`);
  assert(env.diagnostics.some((d) => d.code === 'fc.warning.budget'), 'the budget warning is missing');
});

check('verdict', 'stop is an explicit exit and the trace does not step past it', () => {
  const env = sdk.trace(request('score is 0\nstop\nrun game with draw', { frames: 4 }));
  assert(env.result.exitReason === 'stopped', `exitReason ${env.result.exitReason}`);
  assert(env.result.trace.framesTraced === 0, `framesTraced ${env.result.trace.framesTraced}`);
  assert(env.ok === true, 'stop failed the trace');
});

check('verdict', 'an engine error is a diagnostic and fails the trace', () => {
  const env = sdk.trace(request('q is 10 / 0', { frames: 1 }));
  assert(env.ok === false, 'an engine error passed');
  const error = env.diagnostics.find((d) => d.code === 'fc.runtime.error');
  assert(error && error.severity === 'error' && error.line === 1, `diagnostics ${show(env.diagnostics)}`);
});

check('verdict', 'events beyond the budget are announced and not applied', () => {
  const env = sdk.trace(request(sourceOf('keys.fc'), { frames: 1, events: [{ frame: 3, type: 'keyDown', key: 'a' }] }));
  assert(env.result.eventsApplied === 0, `eventsApplied ${env.result.eventsApplied}`);
  assert(env.diagnostics.some((d) => d.code === 'fc.warning.events'), 'the events warning is missing');
  assert(env.result.vars.player.x === 50, `player.x ${env.result.vars.player.x}`);
});

// ---------------------------------------------------------------------------
// 4. strict input: a misspelling is a refusal
// ---------------------------------------------------------------------------
const REFUSALS = [
  ['missing source', () => { const r = request('x is 1'); delete r.source; return r; }],
  ['operation mismatch', () => request('x is 1', { operation: 'run' })],
  ['missing seed', () => { const r = request('x is 1'); delete r.seed; return r; }],
  ['seed out of range', () => request('x is 1', { seed: protocol.SEED_MAX + 1 })],
  ['frames zero', () => request('x is 1', { frames: 0 })],
  ['frames fractional', () => request('x is 1', { frames: 2.5 })],
  ['unknown event field', () => request('x is 1', { events: [{ frame: 0, type: 'keyDown', key: 'a', code: 'x' }] })],
  ['unknown event key', () => request('x is 1', { events: [{ frame: 0, type: 'keyDown', key: 'enter' }] })],
];

for (const [name, make] of REFUSALS) {
  check('strict', `refused: ${name}`, () => {
    const env = sdk.trace(make());
    assert(env.ok === false, `${name}: not refused`);
    assert(env.diagnostics.length === 1 && env.diagnostics[0].code === 'fc.request.invalid',
      `${name}: ${show(env.diagnostics)}`);
    assertEnvelope(env, 'trace');
  });
}

// ---------------------------------------------------------------------------
// 5. determinism: three runs, byte for byte
// ---------------------------------------------------------------------------
check('determinism', 'the same request is byte-identical across three runs', () => {
  const req = request(sourceOf('game.fc'), { frames: 4 });
  const first = canonText(sdk.trace(req));
  for (let i = 0; i < 2; i++) assert(canonText(sdk.trace(req)) === first, `run ${i + 2} differs`);
  const limited = request(sourceOf('game.fc'), { frames: 4, traceLimit: 3 });
  const limitedText = canonText(sdk.trace(limited));
  for (let i = 0; i < 2; i++) assert(canonText(sdk.trace(limited)) === limitedText, `limited run ${i + 2} differs`);
});

// ---------------------------------------------------------------------------
// 6. the CLI: one document, both input channels, both verdicts
// ---------------------------------------------------------------------------
const TRACE_REQUEST = path.join(HERE, 'valid', 'request.trace.json');

function cli(args, input) {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT, input: input === undefined ? '' : input, encoding: 'utf8',
  });
  assert(!res.error, `spawn failed: ${res.error && res.error.message}`);
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

function oneDoc(res) {
  assert(res.stdout.length > 0, 'stdout is empty');
  assert(res.stdout.endsWith('\n'), 'stdout does not end with one newline');
  const body = res.stdout.slice(0, -1);
  assert(!body.includes('\n'), 'stdout carries more than one line');
  assert(!res.stderr.includes('{'), 'stderr carries JSON text');
  return JSON.parse(body);
}

check('cli', 'file and stdin input agree byte for byte, one document, exit 0', () => {
  const text = fs.readFileSync(TRACE_REQUEST, 'utf8');
  const fromFile = cli(['trace', TRACE_REQUEST, '--json']);
  const fromStdin = cli(['trace', '-', '--json'], text);
  assert(fromFile.code === protocol.EXIT_CODES.ok, `exit ${fromFile.code}`);
  assert(fromFile.stdout === fromStdin.stdout, 'file and stdin stdout differ');
  const doc = oneDoc(fromFile);
  assertEnvelope(doc, 'trace');
  assert(doc.result.trace.limit === 500, `limit ${doc.result.trace.limit}`);
});

check('cli', 'three trace processes are byte-identical', () => {
  const text = fs.readFileSync(TRACE_REQUEST, 'utf8');
  const expected = canonText(sdk.trace(JSON.parse(text))) + '\n';
  const runs = [0, 1, 2].map(() => cli(['trace', TRACE_REQUEST, '--json']).stdout);
  assert(runs[0] === runs[1] && runs[1] === runs[2], 'three CLI runs differ');
  assert(runs[0] === expected, 'the CLI document is not the canonical library envelope');
});

check('cli', 'the human view names the verdict, the frames and the events', () => {
  const res = cli(['trace', TRACE_REQUEST]);
  assert(res.code === protocol.EXIT_CODES.ok, `exit ${res.code}`);
  assert(/^trace: ok - /m.test(res.stdout), `stdout: ${res.stdout}`);
  assert(/\d+\/\d+ frames/.test(res.stdout), `frame counts missing: ${res.stdout}`);
  assert(/\d+ events/.test(res.stdout), `event count missing: ${res.stdout}`);
});

check('cli', 'a refused trace is exit 2 with one envelope', () => {
  const req = JSON.parse(fs.readFileSync(TRACE_REQUEST, 'utf8'));
  delete req.traceLimit;
  const res = cli(['trace', '-', '--json'], JSON.stringify(req));
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  const doc = oneDoc(res);
  assert(doc.ok === false && doc.diagnostics[0].code === 'fc.request.invalid', show(doc.diagnostics));
});

// ---------------------------------------------------------------------------
// 7. read-only: no network, no persistent writes
// ---------------------------------------------------------------------------
const WRITE_FNS = ['writeFileSync', 'writeFile', 'appendFileSync', 'appendFile', 'mkdirSync', 'mkdir',
  'rmSync', 'rm', 'unlinkSync', 'unlink', 'renameSync', 'rename', 'createWriteStream', 'openSync'];

check('safety', 'trace performs no writes and no network', () => {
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
  try { env = sdk.trace(request(sourceOf('handlers.fc'))) } finally {
    for (const [name, original] of saved) fs[name] = original;
    globalThis.fetch = savedFetch;
  }
  assert(attempted.length === 0, `attempted: ${show(attempted)}`);
  assertEnvelope(env, 'trace');
});

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
const total = results.length;
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');
console.log(`trace: ${total - failed.length}/${total} checks pass - ${counts}`);
process.exit(failed.length ? 1 : 0);
