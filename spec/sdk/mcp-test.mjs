#!/usr/bin/env node
// spec/sdk/mcp-test.mjs - the C3.2 guard: the agent adapter is the SDK, reachable.
//
// The plan (docs/PLAN-agent-worker-platform.md, C3.2) says the adapter exposes exactly
// seven tools, validates every request against the same schemas, returns the same
// response envelope, and contains no runtime logic. Each claim has a check here, over a
// real MCP process driven on its stdin/stdout:
//
//   * handshake        initialize + initialized + ping, one JSON-RPC message per line;
//   * tools            exactly the seven names, no publish/deploy/delete/payment/
//                      credential/feature-flag tool, each inputSchema self-contained;
//   * parity           each tool's text is byte-identical to the library call's envelope;
//   * refusals         schema violations, operation mismatch, capability denial, and that
//                      a schema refusal happens before any execution;
//   * read-only        no outputFile argument, empty artifacts, child cwd stays empty;
//   * limits           malformed JSON, unknown tool/method, batches, oversize line, and
//                      the session still answering afterwards.
//
//   node spec/sdk/mcp-test.mjs
//
// Exit 0 only when every check passes.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as sdk from '../../sdk/index.mjs';
import { RUNTIME_VERSION } from '../../sdk/runtime-adapter.mjs';
import { OPERATIONS, SCHEMA_VERSION } from '../../sdk/protocol.mjs';
import { loadSchemas, validateDocument } from '../../sdk/schema-validate.mjs';
import { MAX_REQUEST_BYTES, TOOLS } from '../../sdk/adapters/mcp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const MCP = path.join(ROOT, 'sdk', 'adapters', 'mcp.mjs');
const VALID = path.join(HERE, 'valid');

const EXPECTED = [
  ['fc_validate', 'validate'],
  ['fc_repair', 'repair'],
  ['fc_run', 'run'],
  ['fc_trace', 'trace'],
  ['fc_render', 'render'],
  ['fc_test', 'test'],
  ['fc_export_html', 'export-html'],
];
const FORBIDDEN = /publish|deploy|delete|payment|credential|secret|feature.?flag|enable|account/i;
const ALLOWED_IMPORTS = new Set([
  'node:path', 'node:url',
  '../index.mjs', '../runtime-adapter.mjs', '../protocol.mjs', '../schema-validate.mjs',
]);

let total = 0;
let passed = 0;
const failures = [];
function check(ok, name, detail) {
  total++;
  if (ok) { passed++; return; }
  failures.push(detail === undefined ? name : `${name}: ${detail}`);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
// a minimal MCP client over the child's stdio
// ---------------------------------------------------------------------------
const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-mcp-'));
const child = spawn(process.execPath, [MCP], { cwd: workdir, stdio: ['pipe', 'pipe', 'pipe'] });
let stderr = '';
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => { stderr += chunk; });

const inbox = [];
let waiter = null;
const reader = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
reader.on('line', (line) => {
  let message;
  try { message = JSON.parse(line); }
  catch (e) { message = { __unparsable: line, __error: String(e) }; }
  if (waiter) { const resolve = waiter; waiter = null; resolve(message); }
  else inbox.push(message);
});

function nextMessage(ms = 20000) {
  if (inbox.length) return Promise.resolve(inbox.shift());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiter = null; reject(new Error('timed out waiting for an MCP message')); }, ms);
    waiter = (message) => { clearTimeout(timer); resolve(message); };
  });
}

let nextId = 0;
function send(message) {
  child.stdin.write(JSON.stringify(message) + '\n');
}
async function rpc(method, params) {
  const id = ++nextId;
  send({ jsonrpc: '2.0', id, method, params });
  const message = await nextMessage();
  if (message && message.id !== id) {
    throw new Error(`expected a reply to ${method} id ${id}, got ${JSON.stringify(message).slice(0, 200)}`);
  }
  return message;
}
async function callTool(name, args) {
  const message = await rpc('tools/call', { name, arguments: args });
  if (message.error) throw new Error(`tools/call ${name} failed: ${message.error.message}`);
  const text = message.result.content[0].text;
  return { text, envelope: JSON.parse(text) };
}

const fixture = (operation) => JSON.parse(fs.readFileSync(path.join(VALID, `request.${operation}.json`), 'utf8'));
const clone = (value) => structuredClone(value);

async function main() {
  // -------------------------------------------------------------------------
  // handshake
  // -------------------------------------------------------------------------
  const init = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'spec/sdk/mcp-test.mjs', version: '0' },
  });
  check(init && init.result && init.result.protocolVersion === '2025-06-18',
    'initialize echoes a supported protocolVersion', init && init.result && init.result.protocolVersion);
  check(init && init.result && init.result.serverInfo && init.result.serverInfo.name === 'fc-sdk',
    'initialize names the server fc-sdk');
  check(init && init.result && init.result.serverInfo && init.result.serverInfo.version === RUNTIME_VERSION,
    'serverInfo.version is the runtime content id, not an invented version');
  check(init && init.result && init.result.capabilities && typeof init.result.capabilities.tools === 'object',
    'initialize advertises tools');

  // A notification gets no reply: the next message must be the ping's own answer.
  const pingId = nextId + 1;
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: pingId, method: 'ping' });
  nextId = pingId;
  const ping = await nextMessage();
  check(ping && ping.id === pingId && same(ping.result, {}),
    'notifications/initialized is not answered; ping is', JSON.stringify(ping));

  // -------------------------------------------------------------------------
  // tools: names, absence of dangerous tools, advertised schemas
  // -------------------------------------------------------------------------
  const listed = await rpc('tools/list', {});
  const tools = listed.result.tools;
  const names = tools.map((tool) => tool.name);
  check(same(names, EXPECTED.map(([name]) => name)), 'tools/list is exactly the plan\'s seven, in plan order', JSON.stringify(names));
  check(!names.some((name) => FORBIDDEN.test(name)), 'no publish/deploy/delete/payment/credential/feature-flag tool', JSON.stringify(names));
  check(tools.every((tool) => typeof tool.title === 'string' && tool.title.length > 0 && typeof tool.description === 'string' && tool.description.length > 0),
    'every tool carries a title and a description');
  check(tools.every((tool) => tool.annotations && tool.annotations.readOnlyHint === true && tool.annotations.openWorldHint === false),
    'every tool is annotated read-only and closed-world');

  const { schemas } = loadSchemas();
  for (const [name, operation] of EXPECTED) {
    const tool = tools.find((t) => t.name === name);
    check(tool && tool.inputSchema && tool.inputSchema.type === 'object' &&
      tool.inputSchema.additionalProperties === false &&
      tool.inputSchema.properties.operation.const === operation &&
      Array.isArray(tool.inputSchema.properties.operation.enum) &&
      tool.inputSchema.properties.operation.enum.length === 1 &&
      tool.inputSchema.properties.operation.enum[0] === operation &&
      !Object.prototype.hasOwnProperty.call(tool.inputSchema.properties, 'outputFile'),
    `${name} advertises a closed request schema for "${operation}"`);
    // Self-contained: validate the operation's valid fixture with an EMPTY schema map, so
    // a ref the bundle failed to inline throws instead of being silently unchecked.
    let errors = null;
    try { errors = validateDocument(tool.inputSchema, fixture(operation), {}); }
    catch (e) { errors = [{ code: 'threw', path: '', keyword: String(e.message) }]; }
    check(errors.length === 0, `${name} inputSchema validates its valid fixture with no external schemas`,
      errors && errors.map((e) => `${e.code}@${e.path}`).join(','));
  }

  // The adapter's list is the SDK's operation list, one tool each.
  check(TOOLS.length === OPERATIONS.length && EXPECTED.every(([, op]) => OPERATIONS.includes(op)),
    'the adapter maps one tool per protocol operation');

  // -------------------------------------------------------------------------
  // parity: same request in, same envelope out
  // -------------------------------------------------------------------------
  const library = {
    validate: sdk.validate, repair: sdk.repair, run: sdk.run, trace: sdk.trace,
    render: sdk.render, test: sdk.test, 'export-html': sdk.exportHtml,
  };
  for (const [name, operation] of EXPECTED) {
    const request = fixture(operation);
    const expected = JSON.stringify(library[operation](clone(request)));
    const got = await callTool(name, clone(request));
    check(got.text === expected, `${name} returns the library's envelope byte for byte`,
      `adapter ${got.text.slice(0, 160)} / library ${expected.slice(0, 160)}`);
  }

  const first = await callTool('fc_run', fixture('run'));
  const second = await callTool('fc_run', fixture('run'));
  check(first.text === second.text, 'two identical runs are byte-identical through the adapter');

  const envelope = first.envelope;
  check(envelope.schemaVersion === SCHEMA_VERSION && envelope.operation === 'run' &&
    typeof envelope.runtimeVersion === 'string' && typeof envelope.ok === 'boolean' &&
    Array.isArray(envelope.diagnostics) && Array.isArray(envelope.artifacts) &&
    envelope.metrics && typeof envelope.metrics.framesRequested === 'number',
  'the adapter returns the response envelope, not a tool-specific shape');

  // -------------------------------------------------------------------------
  // refusals: the schema decides, and it decides before anything executes
  // -------------------------------------------------------------------------
  const unknownField = { ...fixture('run'), teleport: true };
  const refused = await callTool('fc_run', unknownField);
  check(refused.envelope.ok === false &&
    refused.envelope.diagnostics.some((d) => d.code === 'fc.request.invalid' && /request\.unknownField/.test(d.message) && /\/teleport/.test(d.message)),
  'an unknown request field is a schema refusal naming the rule and the path',
  JSON.stringify(refused.envelope.diagnostics));

  const missing = clone(fixture('run'));
  delete missing.events;
  const missingEvents = await callTool('fc_run', missing);
  check(missingEvents.envelope.ok === false &&
    missingEvents.envelope.diagnostics.some((d) => d.code === 'fc.request.invalid' && /request\.run\.fields/.test(d.message) && /\/events/.test(d.message)),
  'a missing required field is refused by its operation rule',
  JSON.stringify(missingEvents.envelope.diagnostics));

  const mismatched = await callTool('fc_run', fixture('validate'));
  check(mismatched.envelope.ok === false &&
    mismatched.envelope.diagnostics.some((d) => d.code === 'fc.request.invalid' && /operation must be "run"/.test(d.message)),
  'a request for another operation is refused by the library, not silently retargeted',
  JSON.stringify(mismatched.envelope.diagnostics));

  const notObject = await callTool('fc_run', 'not a request');
  check(notObject.envelope.ok === false && notObject.envelope.diagnostics[0].code === 'fc.request.invalid',
    'arguments that are not an object are refused in the envelope');

  // A source that would ask for `storage`, plus a field the schema rejects: the adapter
  // must answer with the schema refusal and zero metrics, never the capability verdict a
  // run would have produced - proof the request was judged before it was executed.
  const beforeExecution = { ...fixture('run'), source: 'save 1 as "k"\nrun game with draw', teleport: true };
  const before = await callTool('fc_run', beforeExecution);
  check(before.envelope.ok === false &&
    before.envelope.diagnostics.every((d) => d.code !== 'fc.capability.denied') &&
    before.envelope.metrics.framesRequested === 0 && before.envelope.metrics.operations === 0,
  'a schema refusal happens before any execution (no capability verdict, zero metrics)',
  JSON.stringify(before.envelope.diagnostics));

  const declared = clone(fixture('run'));
  declared.capabilities = { ...(declared.capabilities || {}), network: true };
  const denied = await callTool('fc_run', declared);
  check(denied.envelope.ok === false &&
    denied.envelope.diagnostics.some((d) => d.code === 'fc.capability.denied' && /network/.test(d.message)),
  'the adapter does not bypass capability enforcement',
  JSON.stringify(denied.envelope.diagnostics));

  // -------------------------------------------------------------------------
  // read-only: no path argument, no artifacts, nothing written
  // -------------------------------------------------------------------------
  // A render that actually draws: the schema's valid fixture is a valid *document* whose
  // program the engine rejects, so it cannot carry the read-only claim.
  const renderRequest = {
    schemaVersion: SCHEMA_VERSION, operation: 'render',
    source: fs.readFileSync(path.join(HERE, 'renders', 'shapes.fc'), 'utf8'),
    seed: 0, frames: 2, events: [], targetFrame: 0,
  };
  const renderWithPath = { ...renderRequest, outputFile: path.join(workdir, 'x.png') };
  const renderRefused = await callTool('fc_render', renderWithPath);
  check(renderRefused.envelope.ok === false &&
    renderRefused.envelope.diagnostics.some((d) => d.code === 'fc.request.invalid' && /\/outputFile/.test(d.message)),
  'the adapter accepts no outputFile, so render cannot write a file',
  JSON.stringify(renderRefused.envelope.diagnostics));

  const rendered = await callTool('fc_render', renderRequest);
  check(rendered.envelope.ok === true && rendered.envelope.result.drawOps.length > 0 &&
    same(rendered.envelope.artifacts, []),
  'a successful render returns draw ops and no artifacts through the adapter');

  const exported = await callTool('fc_export_html', fixture('export-html'));
  check(same(exported.envelope.artifacts, []) &&
    typeof exported.envelope.result.html.text === 'string' && exported.envelope.result.html.text.length > 0,
  'export-html returns the document inline with no artifact');
  check(fs.readdirSync(workdir).length === 0, 'the adapter process wrote nothing to its working directory',
    fs.readdirSync(workdir).join(','));

  // -------------------------------------------------------------------------
  // limits and protocol errors
  // -------------------------------------------------------------------------
  const unknownTool = await rpc('tools/call', { name: 'fc_publish', arguments: {} });
  check(unknownTool.error && unknownTool.error.code === -32602 && /unknown tool/.test(unknownTool.error.message),
    'an unknown tool is a JSON-RPC invalid-params error', JSON.stringify(unknownTool.error));

  const unknownMethod = await rpc('prompts/execute', {});
  check(unknownMethod.error && unknownMethod.error.code === -32601,
    'an unknown method is method-not-found', JSON.stringify(unknownMethod.error));

  const batchId = nextId + 1;
  send([{ jsonrpc: '2.0', id: batchId, method: 'ping' }]);
  const batch = await nextMessage();
  check(batch.error && batch.error.code === -32600 && /batches/.test(batch.error.message),
    'a JSON-RPC batch is refused, not half-processed', JSON.stringify(batch));

  child.stdin.write('{not json\n');   // raw: send() JSON-encodes its argument
  const parseError = await nextMessage();
  check(parseError.error && parseError.error.code === -32700 && parseError.id === null,
    'a malformed line is parse error -32700 with a null id', JSON.stringify(parseError));

  // One request larger than the documented cap: refused, then the rest of that line is
  // dropped and the session keeps answering. The payload is fixed at 5 MiB rather than
  // derived from the constant, so raising the constant is caught instead of followed.
  const DOCUMENTED_CAP = 4 * 1024 * 1024;
  check(MAX_REQUEST_BYTES === DOCUMENTED_CAP, 'the adapter\'s request cap is the documented 4 MiB',
    String(MAX_REQUEST_BYTES));
  const oversize = JSON.stringify({ ...fixture('run'), source: 'a'.repeat(DOCUMENTED_CAP + 1024 * 1024) });
  child.stdin.write(oversize + '\n');
  const tooBig = await nextMessage(40000);
  check(tooBig.error && tooBig.error.code === -32600 && /exceeds/.test(tooBig.error.message),
    'a request over the documented cap is refused before it is buffered', JSON.stringify(tooBig).slice(0, 200));
  const alive = await rpc('ping', {});
  check(alive && same(alive.result, {}), 'the session still answers after an oversize request');

  // -------------------------------------------------------------------------
  // "contains no runtime logic": the adapter imports the SDK surface only
  // -------------------------------------------------------------------------
  const source = fs.readFileSync(MCP, 'utf8');
  const specifiers = [...source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const unknownImports = specifiers.filter((s) => !ALLOWED_IMPORTS.has(s));
  check(specifiers.length > 0 && unknownImports.length === 0,
    'the adapter imports the SDK surface only (no engine, parser, healer or rasterizer)',
    JSON.stringify(unknownImports));
  check(!/\bfs\.|\bfetch\(|\bspawn\(|writeFile|createServer/.test(source),
    'the adapter performs no filesystem, network or child-process I/O');
}

try {
  await main();
} catch (e) {
  check(false, 'the guard completed', (e && e.message) || String(e));
} finally {
  reader.close();
  child.stdin.end();
  if (child.exitCode === null) child.kill();
  await new Promise((resolve) => { if (child.exitCode !== null) resolve(); else child.once('exit', resolve); });
  // Windows keeps a directory locked until the process that made it its cwd is gone.
  try { fs.rmSync(workdir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  catch (_) { /* the OS reclaims the temp directory; nothing here is evidence */ }
}

if (failures.length) {
  for (const failure of failures) console.log(`FAIL ${failure}`);
  if (stderr.trim()) console.log(`FAIL the adapter wrote to stderr: ${stderr.trim().slice(0, 500)}`);
  console.log(`mcp: ${passed}/${total} checks pass - ${total - passed} failure(s)`);
  process.exit(1);
}
console.log(
  `mcp: ${total}/${total} checks pass - handshake, seven tools, byte parity, refusals, read-only, limits`,
);
