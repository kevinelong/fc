// sdk/runtime-adapter.mjs - the version 1 runtime behind validate, repair, run, render and trace.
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
import { capabilityGate, checkCapabilities } from './capability.mjs';
import {
  parse, Runtime, __CMDS, __step, __setKey, __setMouse, __bindRT,
} from '../spec/port/spike/fc-core-record.mjs';
import { lint, heal } from '../spec/heal/healer.mjs';
import { rasterize, pngBytes, pixelHashOf } from './raster.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

// What executes, named by content rather than by a version this repository does not
// state. Stable for identical bytes; changes exactly when the engine or the healer does.
export const ENGINE_FILES = ['spec/port/spike/fc-core-record.mjs', 'spec/heal/healer.mjs'];
export const RUNTIME_VERSION = (() => {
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

function response(operation, ok, diagnostics, result, metrics, artifacts) {
  return canonical({
    schemaVersion: protocol.SCHEMA_VERSION,
    runtimeVersion: RUNTIME_VERSION,
    operation,
    ok,
    diagnostics,
    result,
    artifacts: artifacts || [],
    metrics,
  });
}

// The one draw-hash rule: sha256 over the canonical JSON of a frame's draw commands.
// `scenario.mjs`'s drawHash assertion and `render`'s result use this same function, so the
// two cannot judge draw ops by different bytes.
export function drawHashOf(draws) {
  return crypto.createHash('sha256').update(JSON.stringify(canonical(draws)), 'utf8').digest('hex');
}

// Exported for sdk/cli.mjs. A refusal raised before an operation can run (input that is
// not JSON, an unreadable file) and a caught internal throw are the same envelope shape
// with a different code, so the CLI's stdout is one JSON document on every path that has
// a command to name. sdk/index.mjs still exports exactly validate, repair, run.
export function refused(operation, message, code = 'fc.request.invalid') {
  return response(operation, false, [diagnostic(code, 'error', message)], {}, zeroMetrics());
}

// A capability denial is a verdict, not a malformed request: the envelope is ok:false with
// one `fc.capability.denied` error per refused capability, and the zero metrics are the
// proof the operation never executed. `sdk/capability.mjs` owns the rule; this is its
// envelope.
function capabilityRefusal(operation, gate, extra) {
  return response(
    operation, false, gate.diagnostics,
    Object.assign({ capabilities: gate.record }, extra || {}), zeroMetrics(),
  );
}

// ---------------------------------------------------------------------------
// input checks
// ---------------------------------------------------------------------------
const isInt = (v) => Number.isInteger(v);

// The one source check: every source-only operation validates the same four facts, so a
// refusal cannot differ by operation. Exported for sdk/export.mjs, whose `export-html`
// takes a source and nothing else.
export function checkSource(operation, request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) return 'the request must be a JSON object';
  if (request.schemaVersion !== protocol.SCHEMA_VERSION) return `schemaVersion must be "${protocol.SCHEMA_VERSION}"`;
  if (request.operation !== operation) return `operation must be "${operation}"`;
  if (typeof request.source !== 'string' || request.source.length === 0) return 'source must be a non-empty string';
  return checkCapabilities(request.capabilities, 'capabilities');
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
// last frame it stepped (a script with no game loop draws in frame 0). `collectFrames`
// additionally keeps every executed frame's ops, which is what `render` indexes by
// `targetFrame`; the other operations pay nothing for a copy they do not read.
function runProgram(source, seed, frames, events, collectFrames = false) {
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
    const frameDraws = collectFrames ? [] : null;
    const takeDraws = () => {
      draws = JSON.parse(JSON.stringify(__CMDS));
      if (frameDraws) frameDraws.push(draws);
    };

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
      frameDraws,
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

  const gate = capabilityGate('validate', [request.capabilities], request.source);
  if (gate.diagnostics.length) return capabilityRefusal('validate', gate, { valid: false });

  const diagnostics = lint(request.source).map(lintDiagnostic);
  const out = runProgram(request.source, 0, VALIDATE_FRAMES, []);
  if (out.threw) diagnostics.push(diagnostic('fc.runtime.error', 'error', `the program threw: ${out.threw}`));
  for (const text of out.errors) diagnostics.push(engineDiagnostic(text));

  const ok = !hasError(diagnostics);
  return response(
    'validate', ok, diagnostics, { valid: ok, capabilities: gate.record },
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

  const gate = capabilityGate('repair', [request.capabilities], request.source);
  if (gate.diagnostics.length) return capabilityRefusal('repair', gate);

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
      capabilities: gate.record,
    },
    zeroMetrics(),
  );
}

// ---------------------------------------------------------------------------
// the run verdict, shared with scenario.mjs
// ---------------------------------------------------------------------------

// One program outcome, one verdict: the exit reason and the diagnostics that explain it.
// `run`, `test` and `trace` all use this, so a scenario cannot judge a program by a
// different rule than the run operation reports.
function outcome(out, frames, eventCount) {
  const diagnostics = [];
  if (out.threw) diagnostics.push(diagnostic('fc.runtime.error', 'error', `the program threw: ${out.threw}`));
  for (const text of out.errors) diagnostics.push(engineDiagnostic(text));

  let exitReason;
  if (out.threw) exitReason = 'error';
  else if (out.stopped) exitReason = 'stopped';
  else if (out.gameLoop) exitReason = 'frames-exhausted';
  else exitReason = 'completed';

  // A trace limit and a frame budget are different ends. When the trace limit is what
  // ended execution, say that instead of the budget warning, so the reported warning is
  // the one that happened. `run` and `test` never set `truncated`.
  if (out.truncated) {
    diagnostics.push(diagnostic(
      'fc.warning.trace', 'warning',
      `trace truncated at ${out.recorded} events (limit ${out.limit}); ` +
      `${out.stepped} of ${frames - 1} frame(s) after setup were traced`,
    ));
  } else if (exitReason === 'frames-exhausted') {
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
  const eventsApplied = isInt(out.applied) ? out.applied : eventCount - out.beyond;
  return { exitReason, diagnostics, eventsApplied };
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

  const gate = capabilityGate('run', [request.capabilities], request.source);
  if (gate.diagnostics.length) return capabilityRefusal('run', gate);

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
      capabilities: gate.record,
    },
    { framesRequested: request.frames, framesCompleted: out.completed, operations: 0 },
  );
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------

// Run as `run` does, then answer for one frame: its canonical draw commands, the two
// hashes over them (SHA-256 of the canonical JSON; SHA-256 of the rasterized RGBA), and -
// only when the caller names a file - the PNG artifact. The draw commands come first, as
// the plan says, because they are the machine contract; the PNG is an artifact for people.
//
// Writing is opt-in twice over: no file is opened unless `options.outputFile` is a
// non-empty string, and that string is the only path ever written. The request schema
// deliberately carries no output path (it was frozen at C1.1), so the CLI supplies the
// name with `--out`; the library takes it as the second argument.
export function render(request, options) {
  const problem = checkSource('render', request);
  if (problem) return refused('render', problem);
  if (!isInt(request.seed) || request.seed < 0 || request.seed > protocol.SEED_MAX) {
    return refused('render', `seed must be an integer in 0..${protocol.SEED_MAX}`);
  }
  if (!isInt(request.frames) || request.frames < 1) return refused('render', 'frames must be a positive integer');
  if (!isInt(request.targetFrame) || request.targetFrame < 0 || request.targetFrame >= request.frames) {
    return refused('render', `targetFrame must be an integer in 0..${request.frames - 1}`);
  }
  const eventProblem = checkEvents(request.events);
  if (eventProblem) return refused('render', eventProblem);

  const outputFile = options && options.outputFile !== undefined ? options.outputFile : null;
  if (outputFile !== null && (typeof outputFile !== 'string' || outputFile.length === 0)) {
    return refused('render', 'outputFile must be a non-empty string');
  }

  const gate = capabilityGate('render', [request.capabilities], request.source);
  if (gate.diagnostics.length) return capabilityRefusal('render', gate);

  const out = runProgram(request.source, request.seed, request.frames, request.events, true);
  const { exitReason, diagnostics, eventsApplied } = outcome(out, request.frames, request.events.length);

  // A target the program never reached is an error, not an empty frame: a script with no
  // game loop executes only frame 0, and a program that stops itself executes fewer. An
  // empty PNG would look like a successful render of a blank screen.
  const reached = request.targetFrame < out.frameDraws.length;
  if (!reached) {
    diagnostics.push(diagnostic(
      'fc.render.unreached', 'error',
      `targetFrame ${request.targetFrame} was not reached: the program ran ${out.frameDraws.length} frame(s)`,
    ));
  }
  const drawOps = reached ? out.frameDraws[request.targetFrame] : [];
  const rgba = reached ? rasterize(drawOps) : null;
  const png = rgba === null ? null : pngBytes(rgba);
  const pixelHash = rgba === null ? null : pixelHashOf(rgba);

  const artifacts = [];
  if (reached && outputFile) {
    try {
      fs.writeFileSync(outputFile, png);
      artifacts.push({ path: outputFile, sha256: crypto.createHash('sha256').update(png).digest('hex') });
    } catch (e) {
      diagnostics.push(diagnostic(
        'fc.render.write', 'error',
        `cannot write "${outputFile}": ${(e && e.message) || String(e)}`,
      ));
    }
  }

  const ok = !hasError(diagnostics);
  return response(
    'render', ok, diagnostics,
    {
      exitReason,
      eventsApplied,
      targetFrame: request.targetFrame,
      reached,
      drawOps,
      drawHash: reached ? drawHashOf(drawOps) : null,
      pixelHash,
      png: png === null ? null : {
        width: protocol.SCREEN.width,
        height: protocol.SCREEN.height,
        sha256: crypto.createHash('sha256').update(png).digest('hex'),
      },
      capabilities: gate.record,
    },
    { framesRequested: request.frames, framesCompleted: out.completed, operations: drawOps.length },
    artifacts,
  );
}

// ---------------------------------------------------------------------------
// trace
// ---------------------------------------------------------------------------

// The step debugger (index.html `runDebugTrace`) is what version 1's trace exposes. The
// recording is the engine's own: one `{ line, vars }` per top-level statement, with the
// variables formatted exactly as the debugger's panel shows them (`Runtime#_snapshotVars`),
// and one end-state entry flagged `final` because every entry snapshots state before its
// line runs. What is stepped is the debugger's span too: the program's setup, then the game
// loop's own function bodies directly - not a live frame. A live frame also runs event
// handlers, gravity, behaviours, animations and collisions, and injects `peers` and
// `connected`, so its snapshots are not the debugger's; the acceptance for C2.2 is that
// source lines and snapshots match the current debugger, so that is the execution traced.
//
// Two facts the page's one-frame scrubber has no room for and a machine trace does: each
// entry is stamped with the frame it ran in (0 is setup, 1.. are loop passes), and the
// span is the request's `frames` budget - `trace` with `frames: 2` is exactly the debugger's
// setup + one frame.
//
// The limit is the request's `traceLimit`, enforced by the recorder rather than by the
// engine's own 6000-event cap, so a smaller limit is real and the maximum is reachable.
function traceProgram(source, seed, frames, events, limit) {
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

    // The recorder *is* the engine's `_trace`: the engine pushes one entry per statement,
    // so no statement is re-walked here. It exposes `length` because the engine checks
    // `_trace.length < 6000` before pushing; past the limit it records nothing and sets
    // `over`, which stops the stepping below.
    const eventsOut = [];
    let frameNow = 0;
    let over = false;
    const recorder = {
      get length() { return eventsOut.length; },
      push(entry) {
        if (eventsOut.length < limit) {
          eventsOut.push({ frame: frameNow, line: entry.line, vars: entry.vars });
          return eventsOut.length;
        }
        over = true;
        return eventsOut.length;
      },
    };

    let applied = 0;
    const applyFrame = (f) => {
      for (const ev of (byFrame.get(f) || [])) { applyEvent(rt, ev); applied++; }
    };

    rt._trace = recorder;
    rt._traceLoopFuncs = null;

    let threw = null;
    try {
      applyFrame(0);
      rt.exec(parse(source));
    } catch (e) {
      threw = String((e && e.message) || e);
    }

    const loopFuncs = rt._traceLoopFuncs;
    const loopCaptured = !!(loopFuncs && loopFuncs.length);
    const stoppedAtSetup = !!rt.stopped;
    let stepped = 0;
    // A program that stopped itself is not stepped further: the trace must not show
    // statements a run would not execute. (The page's debugger forces `stopped = false` so
    // its scrubber always has one frame; a machine trace reports `stopped` instead.)
    if (threw === null && loopCaptured && !stoppedAtSetup) {
      for (let f = 1; f < frames; f++) {
        if (over) break;             // the limit was reached during setup: nothing to step
        frameNow = f;
        applyFrame(f);
        for (const name of loopFuncs) {
          if (over) break;
          const fn = rt.funcs[name];
          if (!fn || !fn.body) continue;
          try { rt.exec(fn.body); }
          catch (e) { threw = String((e && e.message) || e); break; }
          if (rt.stopped) break;
        }
        stepped++;
        if (over || threw !== null || rt.stopped) break;
      }
    }

    const recorded = eventsOut.length;
    const endedStopped = !!rt.stopped;
    // The debugger's end-state entry, so the last line's effect is visible. `final` marks
    // it; it is not a statement event and does not count against the limit.
    if (recorded > 0) {
      const last = eventsOut[recorded - 1];
      eventsOut.push({ final: true, frame: last.frame, line: last.line, vars: rt._snapshotVars() });
    }

    const out = {
      applied,
      beyond,
      errors: (rt.errors || []).slice(),
      events: eventsOut,
      gameLoop: loopCaptured,
      limit,
      loopCaptured,
      recorded,
      say: (rt.sayBuffer || []).slice(),
      stepped,
      stopped: endedStopped,
      threw,
      // Reaching the limit is the truncation, the rule the page debugger uses
      // (`trace.length >= 6000`): a program with exactly `limit` statements reports
      // truncated, because the recorder cannot know it had no more.
      truncated: over || recorded >= limit,
      vars: snapshotVars(rt.vars),
    };
    // Stop this runtime before dropping it: its captured frame stays in the module's
    // shared __FRAME slot, and a stopped runtime's frame() returns immediately.
    rt._trace = null;
    rt.stopped = true;
    __CMDS.length = 0;
    return out;
  });
}

// The trace limit is explicit and never defaulted (docs/PLAN-agent-worker-platform.md,
// C2.2: "Require an explicit trace-event limit and mark truncation in the result").
export function trace(request) {
  const problem = checkSource('trace', request);
  if (problem) return refused('trace', problem);
  if (!isInt(request.seed) || request.seed < 0 || request.seed > protocol.SEED_MAX) {
    return refused('trace', `seed must be an integer in 0..${protocol.SEED_MAX}`);
  }
  if (!isInt(request.frames) || request.frames < 1) return refused('trace', 'frames must be a positive integer');
  const eventProblem = checkEvents(request.events);
  if (eventProblem) return refused('trace', eventProblem);
  if (!isInt(request.traceLimit) || request.traceLimit < 1 || request.traceLimit > protocol.TRACE_LIMIT_MAX) {
    return refused('trace',
      `traceLimit must be an integer in 1..${protocol.TRACE_LIMIT_MAX} - the limit is explicit, never defaulted`);
  }

  const gate = capabilityGate('trace', [request.capabilities], request.source);
  if (gate.diagnostics.length) return capabilityRefusal('trace', gate);

  const out = traceProgram(request.source, request.seed, request.frames, request.events, request.traceLimit);
  const { exitReason, diagnostics, eventsApplied } = outcome(out, request.frames, request.events.length);

  const ok = !hasError(diagnostics);
  return response(
    'trace', ok, diagnostics,
    {
      exitReason,
      eventsApplied,
      say: out.say,
      vars: out.vars,
      trace: {
        events: out.events,
        framesTraced: out.stepped,
        limit: request.traceLimit,
        truncated: out.truncated,
      },
      capabilities: gate.record,
    },
    {
      framesRequested: request.frames,
      framesCompleted: (out.loopCaptured ? 1 : 0) + out.stepped,
      operations: out.recorded,
    },
  );
}

// ---------------------------------------------------------------------------
// the internal seam sdk/scenario.mjs builds on
// ---------------------------------------------------------------------------
// Exported so the scenario runner validates and executes with exactly the rules above
// (one event checker, one canonical envelope, one run verdict) instead of a copy that
// can drift. sdk/index.mjs still exposes only the public operations.
export { response, diagnostic, canonical, checkEvents, runProgram, outcome, capabilityRefusal };
