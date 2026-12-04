// sdk/cli.mjs - the version 1 JSON CLI: validate, repair, run, trace, render, test,
// export-html.
//
//   node sdk/cli.mjs validate spec/sdk/valid/request.validate.json --json
//   node sdk/cli.mjs validate --json < request.json
//   node sdk/cli.mjs run - --json < request.json
//   node sdk/cli.mjs trace spec/sdk/valid/request.trace.json --json
//   node sdk/cli.mjs render spec/sdk/valid/request.render.json --json
//   node sdk/cli.mjs render spec/sdk/valid/request.render.json --json --out frame.png
//   node sdk/cli.mjs export-html spec/sdk/valid/request.export-html.json --json --out game.html
//   node sdk/cli.mjs test spec/sdk/scenarios/request.test.pass.json --json
//
// `render` and `export-html` take no output path in the frozen request schema; --out
// names it on the command line, and without it neither writes a file (stdout still
// carries render's draw ops and both hashes, and the standalone document itself).
//
// Input is one request document (sdk/schemas/request.schema.json), taken from the file
// named as the second argument or from stdin when that argument is "-" or absent. In
// --json mode stdout is exactly one JSON document - the response envelope - on every
// exit path that has a command to name; stderr carries only human text, so the two
// streams can never be one JSON document plus noise. Without --json a concise human
// view is printed to stdout and the exit code is the same.
//
// Exit codes are protocol.EXIT_CODES: 0 the verdict passed, 1 it failed, 2 the request
// could not be judged (malformed input, a refusal from the adapter, or usage), 3 the
// adapter itself threw.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import * as protocol from './protocol.mjs';
import { validate, repair, run, render, trace, refused } from './runtime-adapter.mjs';
import { test } from './scenario.mjs';
import { exportHtml } from './export.mjs';

// The two operations that write a caller-named file; every other command takes no --out.
const WRITES_OUTPUT = ['render', 'export-html'];
const COMMANDS = ['validate', 'repair', 'run', 'trace', 'render', 'test', 'export-html'];
const OPERATIONS = { validate, repair, run, trace, render, test, 'export-html': exportHtml };
const USAGE = `usage: node sdk/cli.mjs <${COMMANDS.join('|')}> [file|-] [--json] [--out FILE]

  Reads one request document (sdk/schemas/request.schema.json) from the given file, or
  from stdin when the argument is "-" or omitted. --json writes exactly one JSON
  document - the response envelope - to stdout; the default is a concise human view.
  --out FILE (render, export-html) writes the frame's PNG / the standalone document to
  exactly that path; without it neither writes a file.
  Exit codes: 0 passed, 1 failed, 2 invalid request or usage, 3 internal error.`;

// ---------------------------------------------------------------------------
// argument parsing
// ---------------------------------------------------------------------------

// A usage problem is reported with the command when one was named, so the refusal can
// still be an envelope for that operation; an unknown or missing command has no
// operation to name and the frozen schema has no value for "none".
function parseArgs(argv) {
  const positional = [];
  let json = false;
  let help = false;
  let unknown = null;
  let out = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--out' || arg.startsWith('--out=')) {
      const value = arg === '--out' ? argv[++i] : arg.slice('--out='.length);
      if (value === undefined || value.length === 0) { if (!unknown) unknown = '--out needs a file path'; }
      else out = value;
    } else if (arg.length > 1 && arg.startsWith('-') && arg !== '-') { if (!unknown) unknown = `unknown option "${arg}"`; }
    else positional.push(arg);
  }
  const command = COMMANDS.includes(positional[0]) ? positional[0] : null;
  if (help) return { help: true, json, command };
  if (unknown) return { problem: unknown, json, command };
  if (out !== null && !WRITES_OUTPUT.includes(command)) {
    return { problem: `option "--out" applies to ${WRITES_OUTPUT.join(' and ')} only`, json, command };
  }
  if (positional.length === 0) return { problem: `no command: expected one of ${COMMANDS.join(', ')}`, json, command };
  if (!command) return { problem: `unknown command "${positional[0]}": expected one of ${COMMANDS.join(', ')}`, json, command };
  if (positional.length > 2) return { problem: `unexpected argument "${positional[2]}"`, json, command };
  return { command, input: positional[1] === undefined ? '-' : positional[1], json, out };
}

// ---------------------------------------------------------------------------
// verdict -> exit code
// ---------------------------------------------------------------------------

// A request the adapter refused is not a failed verdict: the judge never ran (0/1 are
// verdicts, 2/3 mean it did not). Everything else is ok or assertionFailed.
function exitCodeFor(env) {
  const refusedRequest = env.diagnostics.some(
    (d) => d.code === 'fc.request.invalid' && d.severity === 'error',
  );
  if (refusedRequest) return protocol.EXIT_CODES.invalidRequest;
  return env.ok ? protocol.EXIT_CODES.ok : protocol.EXIT_CODES.assertionFailed;
}

// ---------------------------------------------------------------------------
// human view (default): the verdict, the counters that matter, then one line per
// diagnostic; repair also prints the suggestion, since that is the operation's output.
// ---------------------------------------------------------------------------
function human(env) {
  const result = env.result || {};
  const facts = [];
  // A refusal before execution (a denied capability, a malformed request) carries no
  // verdict and no program state, so those facts are omitted rather than printed as "?"
  // or "undefined" - the diagnostics below are the whole answer.
  if (env.operation === 'run') {
    if (result.exitReason) facts.push(result.exitReason);
    facts.push(`${env.metrics.framesCompleted}/${env.metrics.framesRequested} frames`);
  } else if (env.operation === 'trace') {
    if (result.exitReason) facts.push(result.exitReason);
    facts.push(`${env.metrics.framesCompleted}/${env.metrics.framesRequested} frames`);
    if (result.trace) {
      const t = result.trace;
      facts.push(`${Array.isArray(t.events) ? t.events.length : 0} events${t.truncated ? ' (truncated)' : ''}`);
    }
  } else if (env.operation === 'render') {
    if (result.exitReason) facts.push(result.exitReason);
    if (typeof result.targetFrame === 'number') {
      facts.push(`frame ${result.targetFrame}${result.reached ? '' : ' (not reached)'}`);
    }
    if (Array.isArray(result.drawOps)) facts.push(`${result.drawOps.length} ops`);
    if (env.artifacts.length) facts.push(`wrote ${env.artifacts[0].path}`);
  } else if (env.operation === 'export-html') {
    if (result.html && typeof result.html.bytes === 'number') facts.push(`${result.html.bytes} bytes of HTML`);
    if (result.source && result.source.sha256) facts.push(`source ${result.source.sha256.slice(0, 12)}`);
    if (env.artifacts.length) facts.push(`wrote ${env.artifacts[0].path}`);
  } else if (env.operation === 'test') {
    if (typeof result.total === 'number') facts.push(`${result.passed}/${result.total} assertions`);
    if (result.exitReason) facts.push(result.exitReason);
  } else if (env.operation === 'repair') {
    const n = Array.isArray(result.changes) ? result.changes.length : 0;
    facts.push(n === 0 ? 'no changes' : `${n} change${n === 1 ? '' : 's'}`);
  }
  const lines = [`${env.operation}: ${env.ok ? 'ok' : 'failed'}${facts.length ? ` - ${facts.join(', ')}` : ''}`];
  for (const d of env.diagnostics) {
    lines.push(`  ${d.severity} ${d.code}${d.line ? ` (line ${d.line})` : ''}: ${d.message}`);
  }
  if (env.operation === 'repair' && typeof result.source === 'string' && !result.unchanged) {
    lines.push('suggested source:');
    for (const line of result.source.split('\n')) lines.push(`  ${line}`);
  }
  return lines.join('\n');
}

const messageOf = (e) => (e && e.message ? e.message : String(e));

// ---------------------------------------------------------------------------
// the CLI, as a function (so the guard can drive the internal-error path too)
// ---------------------------------------------------------------------------

const REAL_WORLD = {
  stdinIsTTY: () => !!process.stdin.isTTY,
  readStdin: () => fs.readFileSync(0, 'utf8'),
  readFile: (file) => fs.readFileSync(file, 'utf8'),
  operations: OPERATIONS,
};

// Returns { code, stdout, stderr } and touches no global stream; `main` below writes it.
export function runCli(argv, io) {
  const world = Object.assign({}, REAL_WORLD, io);
  const out = { code: protocol.EXIT_CODES.ok, stdout: '', stderr: '' };
  const parsed = parseArgs(argv);

  if (parsed.help) {
    out.stdout = USAGE + '\n';
    return out;
  }

  const emit = (env) => { out.stdout = (parsed.json ? JSON.stringify(env) : human(env)) + '\n'; };
  const fail = (message, code) => {
    out.code = code;
    if (parsed.command) {
      emit(refused(parsed.command, message, code === protocol.EXIT_CODES.internal ? 'fc.internal' : 'fc.request.invalid'));
    } else {
      out.stderr = `${message}\n\n${USAGE}\n`;
    }
    return out;
  };
  const invalid = (message) => fail(message, protocol.EXIT_CODES.invalidRequest);

  if (parsed.problem) return invalid(parsed.problem);

  let text;
  if (parsed.input === '-') {
    if (world.stdinIsTTY()) return invalid('no request on stdin: pipe a request document or name a file');
    try { text = world.readStdin(); }
    catch (e) { return invalid(`cannot read stdin: ${messageOf(e)}`); }
  } else {
    try { text = world.readFile(parsed.input); }
    catch (e) { return invalid(`cannot read "${parsed.input}": ${messageOf(e)}`); }
  }

  if (typeof text !== 'string') return invalid('the request document is empty');
  // A UTF-8 BOM is what Windows editors write by default and JSON.parse refuses it; the
  // document starts at the first non-BOM byte.
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  if (text.trim().length === 0) return invalid('the request document is empty');
  let request;
  try { request = JSON.parse(text); }
  catch (e) { return invalid(`the request is not valid JSON: ${messageOf(e)}`); }

  let env;
  try {
    env = WRITES_OUTPUT.includes(parsed.command)
      ? world.operations[parsed.command](request, parsed.out === null ? undefined : { outputFile: parsed.out })
      : world.operations[parsed.command](request);
  } catch (e) { return fail(`internal error: ${messageOf(e)}`, protocol.EXIT_CODES.internal); }

  emit(env);
  out.code = exitCodeFor(env);
  return out;
}

// Run only when this file is the entry point (the guard imports runCli directly).
const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : null;
if (entry && entry === import.meta.url) {
  const { code, stdout, stderr } = runCli(process.argv.slice(2));
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  process.exitCode = code;
}
