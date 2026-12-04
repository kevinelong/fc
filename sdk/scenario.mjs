// sdk/scenario.mjs - the version 1 `test` operation: one scenario in, one verdict out.
//
// A scenario is source + seed + frames + events + assertions
// (sdk/schemas/scenario.schema.json). The runner validates the document strictly - every
// object's field set is closed - so a misspelled field is a refusal instead of a test
// that silently checks less. It executes the program through the same driver and seed
// stream as `run` (sdk/runtime-adapter.mjs), so a scenario cannot judge a program by a
// different rule than `run` reports, and evaluates the eight version 1 assertion kinds in
// the order the document lists them.
//
// Ordering rule, which the plan requires to be documented and deterministic: an event is
// applied before the frame it names, and several events naming the same frame are applied
// in the order they appear in `events`. Two events at one frame are therefore meaningful
// (`keyDown` then `keyUp` is a tap that ends before the frame runs; the reverse holds the
// key through it), and a document always produces the same frames.
//
// Nothing here reads a clock, the network, the environment or a file, and nothing writes.

import crypto from 'node:crypto';

import * as protocol from './protocol.mjs';
import {
  refused, response, diagnostic, canonical, checkEvents, runProgram, outcome,
} from './runtime-adapter.mjs';

const isInt = (v) => Number.isInteger(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const sameJson = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const show = (v) => JSON.stringify(canonical(v));

// ---------------------------------------------------------------------------
// strict input checks: the schema's closed sets, written once in code
// ---------------------------------------------------------------------------

const REQUEST_FIELDS = ['schemaVersion', 'operation', 'scenario', 'capabilities'];
const SCENARIO_FIELDS = ['schemaVersion', 'source', 'seed', 'frames', 'events', 'capabilities', 'assertions'];
const SCENARIO_REQUIRED = ['schemaVersion', 'source', 'seed', 'frames', 'events', 'assertions'];

// `required` is also the allowed set for that kind: value's "value", exitReason's
// "reason", the two hash kinds' "sha256".
const ASSERTION_KINDS = Object.freeze({
  value: ['kind', 'path', 'value'],
  exists: ['kind', 'path'],
  missing: ['kind', 'path'],
  diagnosticsInclude: ['kind', 'code'],
  diagnosticsExclude: ['kind', 'code'],
  exitReason: ['kind', 'reason'],
  drawHash: ['kind', 'sha256'],
  pixelHash: ['kind', 'sha256'],
});
const PINNED_HASH = /^[0-9a-f]{64}$/;

function checkCapabilities(caps, where) {
  if (caps === undefined) return null;
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) return `${where} must be an object`;
  for (const name of Object.keys(caps)) {
    if (!protocol.CAPABILITIES.includes(name)) return `${where}: unknown capability "${name}"`;
    if (typeof caps[name] !== 'boolean') return `${where}.${name} must be a boolean`;
  }
  return null;
}

function checkAssertion(a, at) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return `${at} must be an object`;
  if (!protocol.ASSERTION_KINDS.includes(a.kind)) {
    return `${at}.kind must be one of ${protocol.ASSERTION_KINDS.join(', ')}`;
  }
  const fields = ASSERTION_KINDS[a.kind];
  const unknown = Object.keys(a).find((k) => !fields.includes(k));
  if (unknown) return `${at}: unknown field "${unknown}" for a ${a.kind} assertion`;
  for (const k of fields) if (!own(a, k)) return `${at} needs "${k}" for a ${a.kind} assertion`;
  if (own(a, 'path') && (typeof a.path !== 'string' || a.path.length === 0)) {
    return `${at}.path must be a non-empty string`;
  }
  if (own(a, 'code') && (typeof a.code !== 'string' || a.code.length === 0)) {
    return `${at}.code must be a non-empty string`;
  }
  if (own(a, 'reason') && (typeof a.reason !== 'string' || a.reason.length === 0)) {
    return `${at}.reason must be a non-empty string`;
  }
  if (own(a, 'sha256') && (typeof a.sha256 !== 'string' || !PINNED_HASH.test(a.sha256))) {
    return `${at}.sha256 must be 64 lowercase hex characters`;
  }
  return null;
}

function checkScenario(sc) {
  if (!sc || typeof sc !== 'object' || Array.isArray(sc)) return 'scenario must be a JSON object';
  const unknown = Object.keys(sc).find((k) => !SCENARIO_FIELDS.includes(k));
  if (unknown) return `scenario: unknown field "${unknown}"`;
  const missing = SCENARIO_REQUIRED.find((k) => !own(sc, k));
  if (missing) return `scenario needs "${missing}"`;
  if (sc.schemaVersion !== protocol.SCHEMA_VERSION) {
    return `scenario.schemaVersion must be "${protocol.SCHEMA_VERSION}"`;
  }
  if (typeof sc.source !== 'string' || sc.source.length === 0) return 'scenario.source must be a non-empty string';
  if (!isInt(sc.seed) || sc.seed < 0 || sc.seed > protocol.SEED_MAX) {
    return `scenario.seed must be an integer in 0..${protocol.SEED_MAX}`;
  }
  if (!isInt(sc.frames) || sc.frames < 1) return 'scenario.frames must be a positive integer';
  const eventProblem = checkEvents(sc.events);
  if (eventProblem) return `scenario.${eventProblem}`;
  if (!Array.isArray(sc.assertions) || sc.assertions.length === 0) {
    return 'scenario.assertions must be a non-empty array';
  }
  for (let i = 0; i < sc.assertions.length; i++) {
    const problem = checkAssertion(sc.assertions[i], `scenario.assertions[${i}]`);
    if (problem) return problem;
  }
  return checkCapabilities(sc.capabilities, 'scenario.capabilities');
}

function checkRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return 'the request must be a JSON object';
  }
  if (request.schemaVersion !== protocol.SCHEMA_VERSION) {
    return `schemaVersion must be "${protocol.SCHEMA_VERSION}"`;
  }
  if (request.operation !== 'test') return 'operation must be "test"';
  const unknown = Object.keys(request).find((k) => !REQUEST_FIELDS.includes(k));
  if (unknown) return `request: unknown field "${unknown}"`;
  if (!own(request, 'scenario')) return 'the request needs "scenario"';
  return checkScenario(request.scenario) || checkCapabilities(request.capabilities, 'capabilities');
}

// ---------------------------------------------------------------------------
// assertion evaluation
// ---------------------------------------------------------------------------

// A variable path is dot-separated: "score", "ball.x", "items.0". A segment walks own
// properties of an object, or an index of an array; anything else - a missing key, an
// index past the end, a segment into a number - means the path does not exist. A value
// that is `undefined` is not a variable state JSON can carry, so it reads as absent.
function lookup(vars, text) {
  let at = vars;
  for (const segment of text.split('.')) {
    if (at === null || typeof at !== 'object') return { exists: false };
    if (Array.isArray(at)) {
      if (!/^(0|[1-9][0-9]*)$/.test(segment)) return { exists: false };
      const index = Number(segment);
      if (index >= at.length) return { exists: false };
      at = at[index];
    } else {
      if (!own(at, segment)) return { exists: false };
      at = at[segment];
    }
    if (at === undefined) return { exists: false };
  }
  return { exists: true, value: at };
}

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const drawHashOf = (draws) => sha256(JSON.stringify(canonical(draws)));

// Returns { ok, detail, message } - `message` is null when the assertion passes, and is
// the fixed wording a failure prints. Detail fields are the machine-readable form of the
// same fact, so a caller never parses prose.
function evaluate(assertion, index, ctx) {
  const at = `assertions[${index}]`;
  switch (assertion.kind) {
    case 'value': {
      const hit = lookup(ctx.vars, assertion.path);
      const actual = hit.exists ? hit.value : null;
      const ok = hit.exists && sameJson(actual, assertion.value);
      return {
        ok,
        detail: { path: assertion.path, expected: assertion.value, actual },
        message: ok ? null
          : `${at} value "${assertion.path}": expected ${show(assertion.value)}, got ` +
            (hit.exists ? show(actual) : 'nothing (the path does not exist)'),
      };
    }
    case 'exists': {
      const hit = lookup(ctx.vars, assertion.path);
      return {
        ok: hit.exists,
        detail: { path: assertion.path, exists: hit.exists },
        message: hit.exists ? null : `${at} exists "${assertion.path}": the variable path does not exist`,
      };
    }
    case 'missing': {
      const hit = lookup(ctx.vars, assertion.path);
      return {
        ok: !hit.exists,
        detail: { path: assertion.path, exists: hit.exists },
        message: hit.exists ? `${at} missing "${assertion.path}": the variable path exists with ${show(hit.value)}` : null,
      };
    }
    case 'diagnosticsInclude': {
      const found = ctx.diagnostics.some((d) => d.code === assertion.code);
      return {
        ok: found,
        detail: { code: assertion.code, found },
        message: found ? null : `${at} diagnosticsInclude "${assertion.code}": no diagnostic has that code`,
      };
    }
    case 'diagnosticsExclude': {
      const found = ctx.diagnostics.some((d) => d.code === assertion.code);
      return {
        ok: !found,
        detail: { code: assertion.code, found },
        message: found ? `${at} diagnosticsExclude "${assertion.code}": a diagnostic has that code` : null,
      };
    }
    case 'exitReason': {
      const ok = ctx.exitReason === assertion.reason;
      return {
        ok,
        detail: { expected: assertion.reason, actual: ctx.exitReason },
        message: ok ? null : `${at} exitReason: expected "${assertion.reason}", got "${ctx.exitReason}"`,
      };
    }
    case 'drawHash': {
      const actual = drawHashOf(ctx.draws);
      const ok = actual === assertion.sha256;
      return {
        ok,
        detail: { expected: assertion.sha256, actual },
        message: ok ? null : `${at} drawHash: expected ${assertion.sha256}, got ${actual}`,
      };
    }
    case 'pixelHash':
    default:
      // The only per-pixel renderer in this repository is the page's (index.html's canvas
      // and 3x5 font); hashing the draw ops would report a different fact under this
      // name, and a second rasterizer in sdk/ could never be validated against the page's
      // pixels. So a pixelHash assertion is a named failure, never a silent pass, until
      // C2.3 render supplies pixels.
      return {
        ok: false,
        unsupported: true,
        detail: { expected: assertion.sha256 },
        message: `${at} pixelHash: this version has no renderer, so rendered pixels cannot be hashed; C2.3 render supplies the pixel path`,
      };
  }
}

// ---------------------------------------------------------------------------
// test
// ---------------------------------------------------------------------------

// Runs one scenario. `ok` is the assertion verdict, which is what exit 1 means for this
// operation ("a scenario assertion failed"); the program's own diagnostics - engine
// errors and the budget/events warnings - are reported in the envelope and are what
// diagnosticsInclude/Exclude judge. A scenario that pins nothing about a failing program
// therefore passes: the assertions are the test, and one that names no program error does
// not fail the verdict on an error the author never asserted.
export function test(request) {
  const problem = checkRequest(request);
  if (problem) return refused('test', problem);

  const scenario = request.scenario;
  const out = runProgram(scenario.source, scenario.seed, scenario.frames, scenario.events);
  const verdict = outcome(out, scenario.frames, scenario.events.length);
  // Assertions read the program's own diagnostics, not the assertion-failure diagnostics
  // this evaluation is about to add, so diagnosticsInclude/Exclude judge the program.
  const ctx = {
    vars: out.vars,
    diagnostics: verdict.diagnostics,
    exitReason: verdict.exitReason,
    draws: out.draws,
  };

  const assertions = [];
  const failures = [];
  for (let i = 0; i < scenario.assertions.length; i++) {
    const assertion = scenario.assertions[i];
    const result = evaluate(assertion, i, ctx);
    const entry = Object.assign({ index: i, kind: assertion.kind, ok: result.ok }, result.detail);
    if (result.unsupported) entry.unsupported = true;
    assertions.push(entry);
    if (!result.ok) {
      failures.push(diagnostic(
        result.unsupported ? 'fc.assertion.unsupported' : 'fc.assertion.failed',
        'error', result.message,
      ));
    }
  }

  const diagnostics = verdict.diagnostics.concat(failures);
  const ok = assertions.every((a) => a.ok);
  const passed = assertions.filter((a) => a.ok).length;
  return response(
    'test', ok, diagnostics,
    {
      total: assertions.length,
      passed,
      failed: assertions.length - passed,
      exitReason: verdict.exitReason,
      eventsApplied: verdict.eventsApplied,
      assertions,
    },
    { framesRequested: scenario.frames, framesCompleted: out.completed, operations: 0 },
  );
}
