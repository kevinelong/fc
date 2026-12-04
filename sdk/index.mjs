// sdk/index.mjs - the version 1 read-only SDK surface.
//
// Six exports and no others: validate, repair, run (docs/PLAN-agent-worker-platform.md,
// C1.2), trace (C2.2), render (C2.3) and test (C2.1). Each takes a request document and
// returns the canonical response envelope; JSON.stringify of that value is its canonical
// JSON. `render` takes an optional second argument - `{ outputFile }` - and writes only
// that explicitly named path. Everything else - the engines, the diagnostics mapping, the
// envelope writer, the raster, the scenario assertions - is internal to runtime-adapter.mjs,
// raster.mjs and scenario.mjs.
export { validate, repair, run, render, trace } from './runtime-adapter.mjs';
export { test } from './scenario.mjs';
