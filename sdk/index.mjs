// sdk/index.mjs - the version 1 read-only SDK surface.
//
// Four exports and no others: validate, repair, run (docs/PLAN-agent-worker-platform.md,
// C1.2) and test (C2.1). Each takes a request document and returns the canonical response
// envelope; JSON.stringify of that value is its canonical JSON. Everything else - the
// engines, the diagnostics mapping, the envelope writer, the scenario assertions - is
// internal to runtime-adapter.mjs and scenario.mjs.
export { validate, repair, run } from './runtime-adapter.mjs';
export { test } from './scenario.mjs';
