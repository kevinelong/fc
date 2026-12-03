// sdk/protocol.mjs - schemaVersion 1 of the fc SDK wire contract, named once.
//
// The JSON Schemas under sdk/schemas/ are the authority for *shapes*. This module names
// the *values* those shapes must agree with, so a schema, the checker, and (later) the
// adapter and CLI cannot drift without `node spec/sdk/schema-check.mjs` saying so.
//
// Version 1 is frozen before any runtime code exists (docs/PLAN-agent-worker-platform.md,
// "Public contract version 1"). A schema change after Gate 1 needs a work-log entry and
// owner review; that is why every value here is a literal, never derived from a run.

// The envelope's `schemaVersion`. A string, exactly "1" - not a number, so a reader
// cannot mistake it for a semantic version.
export const SCHEMA_VERSION = '1';

// Operations in the order the plan's table lists them. There is deliberately no
// publish, deploy, save-cloud, delete, or enable-feature operation in version 1.
export const OPERATIONS = Object.freeze([
  'validate', 'repair', 'run', 'trace', 'render', 'test', 'export-html',
]);

// CLI exit codes. 0 and 1 are verdicts (the program was judged); 2 and 3 mean the
// judge never ran (bad input, broken adapter), which is why they are distinct.
export const EXIT_CODES = Object.freeze({ ok: 0, assertionFailed: 1, invalidRequest: 2, internal: 3 });

// Diagnostic severities. `error` fails the operation's assertions; `warning` and `info`
// are reported and do not.
export const SEVERITIES = Object.freeze(['error', 'warning', 'info']);

// Scripted input, version 1: frame-addressed events only.
// The seven key names are the runtime's own namespace - the JS oracle indexes exactly
// this list (spec/port/spike/fc-core-record.mjs:35) and the wasm core matches it
// (spec/port/spike/src/lib.rs set_key). Any other name is a schema error, because the
// oracle writes key "undefined" for it silently.
export const EVENT_TYPES = Object.freeze(['keyDown', 'keyUp', 'mouseMove', 'mouseClick']);
export const EVENT_KEYS = Object.freeze(['up', 'down', 'left', 'right', 'space', 'a', 'b']);

// The screen both engines draw at (index.html:424, fc-core-record.mjs canvas). Mouse
// coordinates are integers in [0, width-1] / [0, height-1]; one past the edge is
// outside the screen, not a near miss.
export const SCREEN = Object.freeze({ width: 128, height: 128 });

// Seeded randomness: an unsigned 32-bit integer, fed to the mulberry32 generator the
// JS harnesses install as Math.random (spec/port/spike/frames-run.mjs:13-19) and to the
// wasm `parse_*(..., seed)`. One generator, one range; see docs/evidence/plan-review.md.
export const SEED_MAX = 4294967295;

// Trace limit: the existing engines cap a trace at 6000 events (index.html:4586,
// spec/lang/fc-core.mjs:3580). Version 1 makes that the maximum, and requires the limit
// to be explicit rather than defaulted.
export const TRACE_LIMIT_MAX = 6000;

// Capabilities are deny-by-default: absent or false is refused. `hostedMutations` exists
// because the plan names hostile mutation as a capability, but version 1 has no operation
// that would perform one.
export const CAPABILITIES = Object.freeze([
  'network', 'storage', 'multiplayer', 'audio', 'hostedMutations',
]);

// Version 1's assertion set - deliberately small, with no expression language.
//   value               variable path equals a JSON value
//   exists / missing    variable path exists / does not exist
//   diagnosticsInclude  a diagnostic with this code is present
//   diagnosticsExclude  no diagnostic has this code
//   exitReason          the run's exit reason equals a string
//   drawHash / pixelHash  a pinned sha256 of draw ops / rendered pixels
export const ASSERTION_KINDS = Object.freeze([
  'value', 'exists', 'missing', 'diagnosticsInclude', 'diagnosticsExclude',
  'exitReason', 'drawHash', 'pixelHash',
]);
