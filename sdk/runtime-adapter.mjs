// sdk/runtime-adapter.mjs - the version 1 runtime behind validate, repair, and run.
//
// This module is wiring, not language code. It imports the repository's existing engines
// and creates no second interpreter:
//
//   * spec/port/spike/fc-core-record.mjs - the recordable oracle. Validation and run both
//     step frames through it, which is what `run` needs (deterministic stepping) and what
//     the existing heal validator already uses.
//   * spec/heal/healer.mjs - `lint` (the detector) and `heal` (the deterministic repair
//     tier). Repair returns the suggested source; nothing is written or applied.
//
// Every export returns the response envelope of sdk/schemas/response.schema.json, with
// object keys sorted recursively (canonical JSON), so JSON.stringify of the returned
// value is the byte-identical canonical form the plan requires for repeated runs.
//
// Determinism rules this file keeps:
//   * Math.random is the mulberry32 stream of the same seed the wasm core takes, and the
//     host stream is restored after every call (spec/lang/run-node.mjs, frames-run.mjs).
//   * No operation reads the clock, the network, the environment, or a file it does not
//     hash for `runtimeVersion`; none writes a file. The one state the engine cannot
//     reset is its in-memory STORE (browser localStorage in the page), so a program that
//     reads what an earlier process wrote is not deterministic by the language's design.
//   * Every runtime this module creates is stopped when its result is collected, so a
//     frame captured by the oracle (`__FRAME`, shared module state) can never execute
//     under a later call.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import * as protocol from './protocol.mjs';
import {
  parse, Runtime, __CMDS, __step, __setKey, __setMouse, __bindRT,
} from '../spec/port/spike/fc-core-record.mjs';
import { lint, heal } from '../spec/heal/healer.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

// What executes, named by content rather than by a version this repository does not
// state. Stable for identical bytes; changes exactly when the engine or the healer does.
const ENGINE_FILES = ['spec/port/spike/fc-core-record.mjs', 'spec/heal/healer.mjs'];
const RUNTIME_VERSION = (() => {
  const hash = crypto.createHash('sha256');
  for (const rel of ENGINE_FILES) {
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(ROOT, rel)));
    hash.update('\0');
  }
  return 'sha256:' + hash.digest('hex').slice(0, 12);
})();

// The heal validator's frame budget: it proves a program runs, it does not play it.
const VALIDATE_FRAMES = 8;

// ---------------------------------------------------------------------------
// canonical JSON and the envelope
// ---------------------------------------------------------------------------

// Recursively key-sorted copy. Arrays keep their order (it is content). This is the
// plan's "nested state objects are sorted recursively", applied to the whole envelope
// so the writer has one rule instead of one per payload.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}

const zeroMetrics = () => ({ framesRequested: 0, framesCompleted: 0, operations: 0 });

function diagnostic(code, severity, message, extra) {
  return Object.assign({ code, severity, message }, extra || {});
}

function response(operation, ok, diagnostics, result, metrics) {
  return canonical({
    schemaVersion: protocol.SCHEMA_VERSION,
    runtimeVersion: RUNTIME_VERSION,
    operation,
    ok,
    diagnostics,
    result,
    artifacts: [],
    metrics,
  });
}

// Exported for sdk/cli.mjs. A refusal raised before an operation can run (input that is
// not JSON, an unreadable file) and a caught internal throw are the same envelope shape
// with a different code, so the CLI's stdout is one JSON document on every path that has
// a command to name. sdk/index.mjs still exports exactly validate, repair, run.
export function refused(operation, message, code = 'fc.request.invalid') {
  return response(operation, false, [diagnostic(code, 'error', message)], {}, zeroMetrics());
}

// ---------------------------------------------------------------------------
// input checks
// ---------------------------------------------------------------------------
const isInt = (v) => Number.isInteger(v);

function checkSource(operation, request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) return 'the request must be a JSON object';
  if (request.schemaVersion !== protocol.SCHEMA_VERSION) return `schemaVersion must be "${protocol.SCHEMA_VERSION}"`;
  if (request.operation !== operation) return `operation must be "${operation}"`;
  if (typeof request.source !== 'string' || request.source.length === 0) return 'source must be a non-empty string';
  return null;
}

// The event shapes are closed per type (request.schema.json#/$defs/event): a misspelled
// field is a refusal, not an ignored key, because an ignored input is a test that looks
// applied and never was.
const EVENT_FIELDS = Object.freeze({
  keyDown: ['frame', 'type', 'key'],
  keyUp: ['frame', 'type', 'key'],
  mouseMove: ['frame', 'type', 'x', 'y'],
  mouseClick: ['frame', 'type', 'x', 'y'],
});

function checkEvents(events) {
  if (!Array.isArray(events)) return 'events must be an array';
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const at = `events[${i}]`;
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return `${at} must be an object`;
    if (!isInt(ev.frame) || ev.frame < 0) return `${at}.frame must be a non-negative integer`;
    if (!protocol.EVENT_TYPES.includes(ev.type)) return `${at}.type must be one of ${protocol.EVENT_TYPES.join(', ')}`;
    const unknown = Object.keys(ev).find((k) => !EVENT_FIELDS[ev.type].includes(k));
    if (unknown) return `${at}: unknown field "${unknown}"`;
    if (ev.type === 'keyDown' || ev.type === 'keyUp') {
      if (!protocol.EVENT_KEYS.includes(ev.key)) return `${at}.key must be one of ${protocol.EVENT_KEYS.join(', ')}`;
    } else if (!isInt(ev.x) || !isInt(ev.y) ||
               ev.x < 0 || ev.y < 0 ||
               ev.x >= protocol.SCREEN.width || ev.y >= protocol.SCREEN.height) {
      return `${at} needs integer x,y inside ${protocol.SCREEN.width}x${protocol.SCREEN.height}`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// the one execution driver: existing core, existing seed stream, one frame at a time
// ---------------------------------------------------------------------------

// seed 0 is a real seed, not "unset": run-node.mjs says mapping it to 1 would put the
// two engines on different streams. The host stream is restored in a finally.
function seeded(seed, fn) {
  const saved = Math.random;
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try { return fn(); } finally { Math.random = saved; }
}

// The runtime's key namespace is exactly protocol.EVENT_KEYS (schema-check's contract
// check compares the enum with it); __setKey takes the same order as an index.
function applyEvent(rt, ev) {
  if (ev.type === 'keyDown') __setKey(protocol.EVENT_KEYS.indexOf(ev.key), true);
  else if (ev.type === 'keyUp') __setKey(protocol.EVENT_KEYS.indexOf(ev.key), false);
  else if (ev.type === 'mouseMove') { rt.mouseState.x = ev.x; rt.mouseState.y = ev.y; }
  else if (ev.type === 'mouseClick') __setMouse(ev.x, ev.y);
}

function snapshotVars(vars) {
  const out = {};
  for (const key of Object.keys(vars)) {
    const v = vars[key];
    try { out[key] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v; }
    catch (_) { out[key] = String(v); }
  }
  return out;
}

// Executes `source` with `seed`, applying each event before the frame it names (frame 0
// is the frame the game loop runs inside exec). Returns the frame count actually run,
// the final state, the say buffer, the engine's own error lines, and the draw ops of the
// last frame it stepped (a script with no game loop draws in frame 0).
function runProgram(source, seed, frames, events) {
  return seeded(seed, () => {
    __CMDS.length = 0;
    const rt = new Runtime();
    rt.reset();
    __bindRT(rt);

    const byFrame = new Map();
    let beyond = 0;
    for (const ev of events) {
      if (ev.frame >= frames) { beyond++; continue; }
      if (!byFrame.has(ev.frame)) byFrame.set(ev.frame, []);
      byFrame.get(ev.frame).push(ev);
    }

    // A copy, never a live reference: __CMDS is module state the next run clears.
    let draws = [];
    const takeDraws = () => { draws = JSON.parse(JSON.stringify(__CMDS)); };

    let completed = 0;
    let threw = null;
    try {
      for (const ev of (byFrame.get(0) || [])) applyEvent(rt, ev);
      rt.exec(parse(source));
      takeDraws();
      if (rt.gameLoop) completed = 1;
      for (let f = 1; f < frames && rt.gameLoop && !rt.stopped; f++) {
        for (const ev of (byFrame.get(f) || [])) applyEvent(rt, ev);
        __CMDS.length = 0;
        __step();
        takeDraws();
        if (rt.gameLoop) completed++;
      }
    } catch (e) {
      threw = String((e && e.message) || e);
      takeDraws();
    }

    const out = {
      completed,
      gameLoop: !!rt.gameLoop,
      stopped: !!rt.stopped,
      vars: snapshotVars(rt.vars),
      say: (rt.sayBuffer || []).slice(),
      errors: (rt.errors || []).slice(),
      draws,
      beyond,
      threw,
    };
    // Stop this runtime before dropping it: its captured frame stays in the module's
    // shared __FRAME slot, and a stopped runtime's frame() returns immediately.
    rt.stopped = true;
    __CMDS.length = 0;
    return out;
  });
}

// The engine's own error strings are "Line N: message", or a bare message past its cap.
function engineDiagnostic(text) {
  const m = /^Line (\d+): ([\s\S]*)$/.exec(text);
  return m
    ? diagnostic('fc.runtime.error', 'error', m[2], { line: Number(m[1]) })
    : diagnostic('fc.runtime.error', 'error', text);
}

function lintDiagnostic(issue) {
  const what = issue.kind === 'color' ? 'color' : 'command';
  const message = `"${issue.token}" is not a known ${what}` +
    (issue.suggestion ? ` - did you mean "${issue.suggestion}"?` : '');
  const extra = { line: issue.line };
  if (issue.suggestion) extra.fixes = [{ title: `use "${issue.suggestion}"`, replacement: issue.suggestion }];
  return diagnostic(`fc.lint.${issue.kind}`, 'error', message, extra);
}

const hasError = (diagnostics) => diagnostics.some((d) => d.severity === 'error');

// ---------------------------------------------------------------------------
// validate
// ---------------------------------------------------------------------------

// Valid = the deterministic lint is clean, the program runs eight frames without
// throwing, and the engine itself logs no error along the way. The engine's errors are
// the ones a person already sees in the app, so they are diagnostics here, not silence.
export function validate(request) {
  const problem = checkSource('validate', request);
  if (problem) return refused('validate', problem);

  const diagnostics = lint(request.source).map(lintDiagnostic);
  const out = runProgram(request.source, 0, VALIDATE_FRAMES, []);
  if (out.threw) diagnostics.push(diagnostic('fc.runtime.error', 'error', `the program threw: ${out.threw}`));
  for (const text of out.errors) diagnostics.push(engineDiagnostic(text));

  const ok = !hasError(diagnostics);
  return response(
    'validate', ok, diagnostics, { valid: ok },
    { framesRequested: VALIDATE_FRAMES, framesCompleted: out.completed, operations: 0 },
  );
}

// ---------------------------------------------------------------------------
// repair
// ---------------------------------------------------------------------------

// Deterministic suggestion only: `result.source` is the healed text and nothing applies
// it. `ok` is true when no lint issue remains in the suggestion, matching the healer's
// own contract (spec/heal/cases.mjs).
export function repair(request) {
  const problem = checkSource('repair', request);
  if (problem) return refused('repair', problem);

  const { code, changes, remaining } = heal(request.source);
  const diagnostics = changes.map((c) => diagnostic(
    'fc.repair.change', 'info', c.reason, { line: c.line },
  ));
  for (const issue of remaining) diagnostics.push(lintDiagnostic(issue));

  const ok = remaining.length === 0;
  return response(
    'repair', ok, diagnostics,
    {
      source: code,
      unchanged: changes.length === 0,
      changes: changes.map((c) => ({ line: c.line, from: c.from, to: c.to, reason: c.reason })),
    },
    zeroMetrics(),
  );
}

// ---------------------------------------------------------------------------
// the run verdict, shared with scenario.mjs
// ---------------------------------------------------------------------------

// One program outcome, one verdict: the exit reason and the diagnostics that explain it.
// `run` and `test` both use this, so a scenario cannot judge a program by a different
// rule than the run operation reports.
function outcome(out, frames, eventCount) {
  const diagnostics = [];
  if (out.threw) diagnostics.push(diagnostic('fc.runtime.error', 'error', `the program threw: ${out.threw}`));
  for (const text of out.errors) diagnostics.push(engineDiagnostic(text));

  let exitReason;
  if (out.threw) exitReason = 'error';
  else if (out.stopped) exitReason = 'stopped';
  else if (out.gameLoop) exitReason = 'frames-exhausted';
  else exitReason = 'completed';

  if (exitReason === 'frames-exhausted') {
    diagnostics.push(diagnostic(
      'fc.warning.budget', 'warning',
      `stopped at the frame budget (${frames} frames)`,
    ));
  }
  if (out.beyond > 0) {
    diagnostics.push(diagnostic(
      'fc.warning.events', 'warning',
      `${out.beyond} event(s) at or beyond the frame budget were not applied`,
    ));
  }
  return { exitReason, diagnostics, eventsApplied: eventCount - out.beyond };
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------

// Runs the requested frame budget. The budget is the operation's limit: reaching it with
// the game loop still live is `frames-exhausted` plus a warning diagnostic, never a quiet
// "completed". Engine errors are diagnostics; warnings do not fail the run.
export function run(request) {
  const problem = checkSource('run', request);
  if (problem) return refused('run', problem);
  if (!isInt(request.seed) || request.seed < 0 || request.seed > protocol.SEED_MAX) {
    return refused('run', `seed must be an integer in 0..${protocol.SEED_MAX}`);
  }
  if (!isInt(request.frames) || request.frames < 1) return refused('run', 'frames must be a positive integer');
  const eventProblem = checkEvents(request.events);
  if (eventProblem) return refused('run', eventProblem);

  const out = runProgram(request.source, request.seed, request.frames, request.events);
  const { exitReason, diagnostics, eventsApplied } = outcome(out, request.frames, request.events.length);

  const ok = !hasError(diagnostics);
  return response(
    'run', ok, diagnostics,
    {
      exitReason,
      vars: out.vars,
      say: out.say,
      eventsApplied,
    },
    { framesRequested: request.frames, framesCompleted: out.completed, operations: 0 },
  );
}

// ---------------------------------------------------------------------------
// the internal seam sdk/scenario.mjs builds on
// ---------------------------------------------------------------------------
// Exported so the scenario runner validates and executes with exactly the rules above
// (one event checker, one canonical envelope, one run verdict) instead of a copy that
// can drift. sdk/index.mjs still exposes only the public operations.
export { response, diagnostic, canonical, checkEvents, runProgram, outcome };
