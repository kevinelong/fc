// spec/sdk/cli-test.mjs - the guard for sdk/cli.mjs.
//
//   node spec/sdk/cli-test.mjs
//
// Exit 0 only when every check passes. The acceptance this proves (C1.3, as the row
// states it: stdin and file input both work; stdout contains exactly one JSON document)
// plus the plan's remaining clauses: stderr never corrupts JSON, exit codes match the
// contract, and every exit-code path is exercised.
//
// Real behaviour is measured by spawning the CLI as a process, so stdout, stderr and the
// exit status are the ones a caller sees. The one path a spawn cannot reach without a
// fake is exit 3 - the adapter throwing - so that case drives the exported `runCli` with
// a throwing operation; everything else goes through `node sdk/cli.mjs`.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { validate } from '../../sdk/index.mjs';
import { runCli } from '../../sdk/cli.mjs';
import * as protocol from '../../sdk/protocol.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CLI = path.join(ROOT, 'sdk', 'cli.mjs');
const VALID = path.join(HERE, 'valid');

const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const read = (file) => fs.readFileSync(path.join(VALID, file), 'utf8');

// Run the CLI as a real process. An empty stdin is a closed pipe, never a hang: the CLI
// refuses an interactive stdin instead of waiting on it.
function cli(args, input) {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    input: input === undefined ? '' : input,
    encoding: 'utf8',
  });
  assert(!res.error, `spawn failed: ${res.error && res.error.message}`);
  return { code: res.status, stdout: res.stdout, stderr: res.stderr, signal: res.signal };
}

// "Exactly one JSON document" is checked as: one line, one trailing newline, the whole
// line parses, and stderr holds no JSON text that a line-oriented reader could pick up.
function oneDoc(res) {
  assert(res.stdout.length > 0, 'stdout is empty: no JSON document');
  assert(res.stdout.endsWith('\n'), 'stdout does not end with exactly one newline');
  const body = res.stdout.slice(0, -1);
  assert(!body.includes('\n'), `stdout carries ${body.split('\n').length} lines, not one document`);
  assert(body.trimStart() === body, 'stdout begins with whitespace before the document');
  assert(!res.stderr.includes('{'), `stderr carries JSON text: ${res.stderr.slice(0, 120)}`);
  const doc = JSON.parse(body);
  assert(doc && typeof doc === 'object' && !Array.isArray(doc), 'the document is not a JSON object');
  return doc;
}

const ENVELOPE_KEYS = ['artifacts', 'diagnostics', 'metrics', 'ok', 'operation', 'result', 'runtimeVersion', 'schemaVersion'];
function assertEnvelope(doc, operation) {
  assert(JSON.stringify(Object.keys(doc)) === JSON.stringify(ENVELOPE_KEYS),
    `envelope keys ${JSON.stringify(Object.keys(doc))}`);
  assert(doc.schemaVersion === protocol.SCHEMA_VERSION, `schemaVersion ${doc.schemaVersion}`);
  assert(doc.operation === operation, `operation ${doc.operation} != ${operation}`);
  assert(typeof doc.ok === 'boolean', 'ok is not a boolean');
  assert(Array.isArray(doc.diagnostics), 'diagnostics is not an array');
  assert(Array.isArray(doc.artifacts) && doc.artifacts.length === 0, 'artifacts must be empty');
  assert(JSON.stringify(Object.keys(doc.metrics)) === JSON.stringify(['framesCompleted', 'framesRequested', 'operations']),
    `metrics keys ${JSON.stringify(Object.keys(doc.metrics))}`);
}

// ---------------------------------------------------------------------------
// stdin and file input both work, and agree byte for byte
// ---------------------------------------------------------------------------
const VALIDATE_TEXT = read('request.validate.json');
const RUN_TEXT = read('request.run.json');
const REPAIR_TEXT = read('request.repair.json');

let fileStdout = '';
check('input', 'file input: validate from a file exits 0 with one envelope', () => {
  const res = cli(['validate', path.join(VALID, 'request.validate.json'), '--json']);
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  assert(res.stderr === '', `stderr not empty: ${res.stderr}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'validate');
  assert(doc.ok === true, 'a clean program must validate ok');
  fileStdout = res.stdout;
});

check('input', 'stdin input: no file argument reads the request from stdin', () => {
  const res = cli(['validate', '--json'], VALIDATE_TEXT);
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  oneDoc(res);
  assert(res.stdout === fileStdout, 'stdin and file input produced different bytes');
});

check('input', 'stdin input: "-" names stdin explicitly', () => {
  const res = cli(['validate', '-', '--json'], VALIDATE_TEXT);
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  assert(res.stdout === fileStdout, '"-" produced different bytes than the file input');
});

check('input', 'a UTF-8 BOM is tolerated, as Windows editors write one', () => {
  const res = cli(['validate', '--json'], '\uFEFF' + VALIDATE_TEXT);
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  assert(res.stdout === fileStdout, 'a BOM changed the document');
});

check('input', 'the CLI document is the library envelope, byte for byte', () => {
  const expected = JSON.stringify(validate(JSON.parse(VALIDATE_TEXT))) + '\n';
  assert(fileStdout === expected, 'the CLI envelope differs from sdk/index.mjs validate()');
});

check('input', 'run from stdin applies the request\'s frames and events', () => {
  const res = cli(['run', '--json'], RUN_TEXT);
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'run');
  assert(doc.result.exitReason === 'frames-exhausted', `exitReason ${doc.result.exitReason}`);
  assert(doc.metrics.framesRequested === 60 && doc.metrics.framesCompleted === 60,
    `frames ${doc.metrics.framesCompleted}/${doc.metrics.framesRequested}`);
  assert(doc.result.eventsApplied === 4, `eventsApplied ${doc.result.eventsApplied}`);
});

check('input', 'repair from stdin returns the suggestion', () => {
  const source = 'clear screen to gren';
  const res = cli(['repair', '--json'], JSON.stringify({ schemaVersion: '1', operation: 'repair', source }));
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'repair');
  assert(doc.result.source === 'clear screen to green' && doc.result.changes.length === 1,
    `unexpected suggestion: ${JSON.stringify(doc.result)}`);
});

check('input', 'repair reports an unchanged program as unchanged', () => {
  // The frozen request.repair.json fixture is not one of the healer's cases: the
  // deterministic tier has nothing to suggest for it, and says so rather than inventing
  // a change. A clean `ok` with `unchanged: true` is the whole result.
  const res = cli(['repair', '-', '--json'], REPAIR_TEXT);
  assert(res.code === 0, `exit ${res.code}, stderr: ${res.stderr}`);
  const doc = oneDoc(res);
  assert(doc.result.unchanged === true && doc.result.changes.length === 0, 'a change was invented');
  assert(doc.result.source === JSON.parse(REPAIR_TEXT).source, 'the source was altered without a change');
});

// ---------------------------------------------------------------------------
// human mode: the default view, same exit codes, and never a JSON document
// ---------------------------------------------------------------------------
check('human', 'default mode prints a concise view, not JSON', () => {
  const res = cli(['run'], RUN_TEXT);
  assert(res.code === 0, `exit ${res.code}`);
  assert(!res.stdout.trimStart().startsWith('{'), 'human mode printed a JSON document');
  assert(/^run: ok - frames-exhausted, 60\/60 frames$/m.test(res.stdout), `human view: ${JSON.stringify(res.stdout)}`);
});

check('human', 'default mode reports a failed verdict', () => {
  const res = cli(['validate'], JSON.stringify({ schemaVersion: '1', operation: 'validate', source: 'clear screen to gren' }));
  assert(res.code === 1, `exit ${res.code}`);
  assert(/^validate: failed$/m.test(res.stdout), `human view: ${JSON.stringify(res.stdout)}`);
  assert(/fc\.lint\.color/.test(res.stdout), 'the diagnostic is missing from the human view');
});

// ---------------------------------------------------------------------------
// exit 0 vs exit 1: the verdict
// ---------------------------------------------------------------------------
check('exit', '0: a passing verdict', () => {
  const res = cli(['validate', '--json'], VALIDATE_TEXT);
  assert(res.code === protocol.EXIT_CODES.ok, `exit ${res.code}`);
});

check('exit', '1: a program that fails the verdict', () => {
  const res = cli(['validate', '--json'], JSON.stringify({ schemaVersion: '1', operation: 'validate', source: 'clear screen to gren' }));
  assert(res.code === protocol.EXIT_CODES.assertionFailed, `exit ${res.code}`);
  const doc = oneDoc(res);
  assert(doc.ok === false, 'ok must be false');
  assert(doc.diagnostics.some((d) => d.code === 'fc.lint.color' && d.severity === 'error'), 'lint diagnostic missing');
  assertEnvelope(doc, 'validate');
});

// ---------------------------------------------------------------------------
// exit 2: the request could not be judged (and stdout is still one envelope when the
// command is known)
// ---------------------------------------------------------------------------
function refuses(args, input, wanted) {
  const res = cli(args, input);
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}, stderr: ${res.stderr}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, args.find((a) => protocol.OPERATIONS.includes(a)));
  assert(doc.ok === false, 'a refused request must be ok:false');
  const first = doc.diagnostics[0];
  assert(first.code === 'fc.request.invalid' && first.severity === 'error', `refusal code ${first.code}`);
  assert(first.message.includes(wanted), `message ${JSON.stringify(first.message)} does not name ${JSON.stringify(wanted)}`);
  return doc;
}

check('exit', '2: malformed JSON', () => {
  refuses(['validate', '--json'], '{"schemaVersion":', 'not valid JSON');
});

check('exit', '2: empty stdin', () => {
  refuses(['validate', '--json'], '   \n', 'empty');
});

check('exit', '2: schemaVersion is refused by name', () => {
  const doc = refuses(['validate', '--json'],
    JSON.stringify({ schemaVersion: '2', operation: 'validate', source: 'x is 1' }),
    'schemaVersion must be "1"');
  assert(doc.schemaVersion === protocol.SCHEMA_VERSION, 'the envelope still states version 1');
});

check('exit', '2: operation must match the command', () => {
  refuses(['validate', '--json'], RUN_TEXT, 'operation must be "validate"');
});

check('exit', '2: an unreadable file', () => {
  refuses(['validate', path.join(HERE, 'no-such-request.json'), '--json'], '', 'cannot read');
});

check('exit', '2: an unknown option', () => {
  refuses(['validate', '--yaml', '--json'], VALIDATE_TEXT, 'unknown option "--yaml"');
});

check('exit', '2: an unknown command has no operation, so stderr carries the usage', () => {
  const res = cli(['publish', '--json'], VALIDATE_TEXT);
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  assert(res.stdout === '', `stdout must be empty, got ${JSON.stringify(res.stdout.slice(0, 80))}`);
  assert(/unknown command "publish"/.test(res.stderr), `stderr: ${res.stderr}`);
  assert(/^usage: node sdk\/cli\.mjs/m.test(res.stderr), 'the usage line is missing');
});

check('exit', '2: no command at all', () => {
  const res = cli(['--json'], VALIDATE_TEXT);
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  assert(res.stdout === '', 'stdout must be empty');
  assert(/no command/.test(res.stderr), `stderr: ${res.stderr}`);
});

// ---------------------------------------------------------------------------
// exit 3: the adapter threw (driven through the exported entry point)
// ---------------------------------------------------------------------------
check('exit', '3: an internal throw is a judged-never-ran path with an envelope', () => {
  const res = runCli(['validate', '--json'], {
    stdinIsTTY: () => false,
    readStdin: () => VALIDATE_TEXT,
    operations: {
      validate() { throw new Error('engine exploded'); },
      repair() { throw new Error('unused'); },
      run() { throw new Error('unused'); },
    },
  });
  assert(res.code === protocol.EXIT_CODES.internal, `exit ${res.code}`);
  const body = res.stdout;
  assert(body.endsWith('\n') && !body.slice(0, -1).includes('\n'), 'not exactly one document');
  const doc = JSON.parse(body);
  assertEnvelope(doc, 'validate');
  assert(doc.ok === false && doc.diagnostics[0].code === 'fc.internal', `diagnostic ${JSON.stringify(doc.diagnostics)}`);
  assert(doc.diagnostics[0].message.includes('engine exploded'), 'the throw text is not reported');
  assert(res.stderr === '', `stderr: ${res.stderr}`);
});

// ---------------------------------------------------------------------------
// summary
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');
if (failed.length) {
  for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
}
console.log(`cli: ${results.length - failed.length}/${results.length} checks pass - ${counts}`);
process.exit(failed.length ? 1 : 0);
