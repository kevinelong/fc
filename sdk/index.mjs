// sdk/index.mjs - the version 1 read-only SDK surface.
//
// Three exports and no others (docs/PLAN-agent-worker-platform.md, C1.2). Each takes a
// request document and returns the canonical response envelope; JSON.stringify of that
// value is its canonical JSON. Everything else - the engines, the diagnostics mapping,
// the envelope writer - is internal to runtime-adapter.mjs.
export { validate, repair, run } from './runtime-adapter.mjs';
