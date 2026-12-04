// sdk/adapters/mcp.mjs - the agent adapter: the seven SDK operations as MCP tools.
//
// The plan (docs/PLAN-agent-worker-platform.md, C3.2) is exact about what this file may
// be: it exposes `fc_validate`, `fc_repair`, `fc_run`, `fc_trace`, `fc_render`, `fc_test`
// and `fc_export_html`; it "validates every request against the same schemas and returns
// the same response envelope"; and "it contains no runtime logic". So this file is a
// dispatcher and a JSON-RPC transport, and nothing else:
//
//   * every tool call's arguments ARE one fc request document, checked against
//     sdk/schemas/request.schema.json with sdk/schema-validate.mjs - the same validator
//     spec/sdk/schema-check.mjs uses - before anything is dispatched;
//   * the operation functions come from sdk/index.mjs unchanged, so the value returned is
//     byte-identical to calling the library (canonical JSON, sorted keys);
//   * no engine, parser, healer or rasterizer is imported here. If this file ever needs
//     to know how fc executes something, the change is in the SDK, not in the adapter.
//
// There is no publish, deploy, delete, payment, credential or feature-flag tool, and no
// tool takes an output path: `render` and `export-html` are called exactly as the library
// calls them without an `outputFile`, so their `artifacts` stay empty and the adapter
// writes nothing. Gate 4 (security review) inherits that boundary rather than having to
// audit a file write in a tool server.
//
// Transport: MCP over stdio, one JSON-RPC 2.0 message per line (the MCP stdio framing).
//   node sdk/adapters/mcp.mjs
// A request line is capped at MAX_REQUEST_BYTES (4 MiB); a larger one is refused with a
// JSON-RPC error rather than buffered. The cap is the adapter's, not the SDK's: a tool
// server holds whatever a client sends, so the bound belongs at the edge.

import path from 'node:path';
import { pathToFileURL } from 'node:url';

import * as sdk from '../index.mjs';
import { RUNTIME_VERSION, refused } from '../runtime-adapter.mjs';
import { SCHEMA_VERSION } from '../protocol.mjs';
import { loadSchemas, validateDocument, validateSchema } from '../schema-validate.mjs';

export const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

const REQUEST_SCHEMA = 'request.schema.json';
const ROOT_SCHEMA_FILE = REQUEST_SCHEMA;

const { schemas, problems: schemaProblems } = loadSchemas();

// ---------------------------------------------------------------------------
// the seven tools - names from the plan, operations from protocol.mjs
// ---------------------------------------------------------------------------
// `call` is the exact library export. It is given the request and nothing else: the two
// artifact-writing operations are deliberately not offered an `outputFile` argument.
export const TOOLS = Object.freeze([
  Object.freeze({
    name: 'fc_validate', operation: 'validate', call: sdk.validate,
    title: 'Validate an fc script',
    description: 'Lint and run an fc script for the validation budget. Returns the SDK ' +
      'response envelope; `result.valid` is the verdict and `diagnostics` says why not.',
  }),
  Object.freeze({
    name: 'fc_repair', operation: 'repair', call: sdk.repair,
    title: 'Repair an fc script',
    description: 'Return a deterministic suggestion for an fc script (`result.source`). ' +
      'The suggestion is never applied, and no file is written.',
  }),
  Object.freeze({
    name: 'fc_run', operation: 'run', call: sdk.run,
    title: 'Run an fc script',
    description: 'Run an fc script for a frame budget with frame-addressed input events. ' +
      'Returns the exit reason, variables, say buffer and applied events.',
  }),
  Object.freeze({
    name: 'fc_trace', operation: 'trace', call: sdk.trace,
    title: 'Trace an fc script',
    description: 'Run an fc script and return the statement trace (an explicit ' +
      '`traceLimit` is required; truncation is reported in the result).',
  }),
  Object.freeze({
    name: 'fc_render', operation: 'render', call: sdk.render,
    title: 'Render an fc frame',
    description: 'Return the draw operations and their hashes for one frame, plus the ' +
      'PNG identity. No PNG file is written; the tool takes no output path.',
  }),
  Object.freeze({
    name: 'fc_test', operation: 'test', call: sdk.test,
    title: 'Run an fc scenario',
    description: 'Run a scenario (source, inputs and assertions) and judge every ' +
      'assertion. `ok` is true only when all assertions passed.',
  }),
  Object.freeze({
    name: 'fc_export_html', operation: 'export-html', call: sdk.exportHtml,
    title: 'Export an fc script as a standalone page',
    description: 'Wrap an fc script in the shipped standalone page and return the ' +
      'document in `result.html.text` with its identity. No file is written.',
  }),
]);

const TOOL_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

// ---------------------------------------------------------------------------
// tool input schemas: request.schema.json with its cross-file refs inlined
// ---------------------------------------------------------------------------
// MCP clients receive `inputSchema` over the wire, where `$ref: "scenario.schema.json"`
// cannot be resolved. Each external schema is therefore hoisted once under `$defs` and
// every ref is rewritten to a local pointer - the same schema, made self-contained. The
// guard proves the bundle against the same fixtures the contract uses.
function bundleRequestSchema(all) {
  const splitRef = (ref) => {
    const hash = ref.indexOf('#');
    return {
      file: hash === -1 ? ref : ref.slice(0, hash),
      fragment: hash === -1 ? '' : ref.slice(hash + 1),
    };
  };

  const root = structuredClone(all[ROOT_SCHEMA_FILE]);
  const ownDefs = root.$defs && typeof root.$defs === 'object' ? root.$defs : {};
  const keyByFile = new Map();   // external schema file -> key under $defs
  const hoisted = new Map();     // key -> cloned schema document
  const queued = [];             // [file, key] in hoist order
  const usedKeys = new Set(Object.keys(ownDefs));

  const keyFor = (file) => {
    if (!keyByFile.has(file)) {
      const base = file.replace(/\.schema\.json$/, '');
      let key = base;
      let n = 2;
      while (usedKeys.has(key)) key = `${base}-${n++}`;
      usedKeys.add(key);
      keyByFile.set(file, key);
      hoisted.set(key, structuredClone(all[file]));
      queued.push([file, key]);
    }
    return keyByFile.get(file);
  };

  // Depth-first over every `$ref`, hoisting each external file once.
  const collect = (node) => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) collect(item); return; }
    if (typeof node.$ref === 'string') {
      const { file } = splitRef(node.$ref);
      if (file !== '' && file !== ROOT_SCHEMA_FILE && all[file]) {
        const before = queued.length;
        const key = keyFor(file);
        if (queued.length > before) collect(hoisted.get(key));
      }
    }
    for (const value of Object.values(node)) collect(value);
  };
  collect(root);

  // Rewrite every ref against its document's position in the bundle. A local ref keeps
  // the prefix of its own document; a cross-file ref names that file's key.
  const rewrite = (node, prefix) => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) rewrite(item, prefix); return; }
    if (typeof node.$ref === 'string') {
      const { file, fragment } = splitRef(node.$ref);
      const tail = fragment === '' ? '' : '/' + fragment.replace(/^\//, '');
      if (file === '') node.$ref = (prefix === '' ? '#' : prefix) + tail;
      else if (file === ROOT_SCHEMA_FILE) {
        node.$ref = fragment === '' ? '#' : '#' + tail;
      } else if (keyByFile.has(file)) {
        node.$ref = '#/$defs/' + keyByFile.get(file) + tail;
      }
      // A file the bundle never hoisted keeps its ref, so validateDocument throws and a
      // test sees the omission instead of a silently unenforced rule.
    }
    for (const value of Object.values(node)) rewrite(value, prefix);
  };
  rewrite(root, '');
  for (const [, key] of queued) rewrite(hoisted.get(key), '#/$defs/' + key);
  root.$defs = { ...ownDefs, ...Object.fromEntries(queued.map(([, key]) => [key, hoisted.get(key)])) };

  return root;
}

const BUNDLED = bundleRequestSchema(schemas);

// One schema per tool: the bundled request schema with `operation` pinned, so a client
// reading tools/list sees the fields the tool needs and the one operation it performs.
export function inputSchemaFor(operation) {
  const schema = structuredClone(BUNDLED);
  schema.properties.operation = { const: operation, enum: [operation] };
  schema.title = `fc request for the ${operation} operation (schemaVersion ${SCHEMA_VERSION})`;
  return schema;
}

export function toolDescriptor(tool) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: inputSchemaFor(tool.operation),
    // Every tool is a pure pass over the deterministic runtime: none writes, none touches
    // the network, none changes the caller's world.
    annotations: { readOnlyHint: true, openWorldHint: false },
  };
}

// ---------------------------------------------------------------------------
// dispatch - schema first, then the library function, untouched
// ---------------------------------------------------------------------------
function describeSchemaError(errors) {
  const first = errors[0];
  const where = first.path === '' ? '(root)' : first.path;
  const more = errors.length > 1 ? ` (+${errors.length - 1} more in the same request)` : '';
  return `the request does not match sdk/schemas/${REQUEST_SCHEMA}: ` +
    `${first.code} at ${where} (${first.keyword})${more}`;
}

export function runTool(tool, args) {
  if (schemaProblems.length) {
    return refused(tool.operation, `the SDK schemas are incomplete: ${schemaProblems.join('; ')}`, 'fc.internal');
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return refused(tool.operation, 'the tool arguments must be one fc request object');
  }
  let errors;
  try {
    errors = validateSchema(schemas, REQUEST_SCHEMA, args);
  } catch (e) {
    return refused(tool.operation, (e && e.message) || String(e), 'fc.internal');
  }
  if (errors.length) return refused(tool.operation, describeSchemaError(errors));
  try {
    return tool.call(args);
  } catch (e) {
    return refused(tool.operation, `the SDK threw: ${(e && e.message) || String(e)}`, 'fc.internal');
  }
}

// ---------------------------------------------------------------------------
// JSON-RPC 2.0 over stdio
// ---------------------------------------------------------------------------
const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze(['2025-06-18', '2024-11-05']);

const ERROR_CODES = Object.freeze({
  parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602,
});

function errorResponse(id, code, message) {
  return { jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } };
}

function handleRequest(message) {
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const isRequest = hasId;
  const id = isRequest ? message.id : undefined;

  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return isRequest || !hasId ? errorResponse(id, ERROR_CODES.invalidRequest, 'not a JSON-RPC 2.0 request') : null;
  }
  const params = message.params === undefined ? {} : message.params;

  if (!isRequest) {
    // Notifications carry no response. `notifications/initialized` and
    // `notifications/cancelled` are the only ones version 1 can receive; anything else is
    // ignored rather than answered, which is what the transport requires.
    return null;
  }

  switch (message.method) {
    case 'initialize': {
      const asked = params && typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(asked) ? asked : SUPPORTED_PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'fc-sdk', version: RUNTIME_VERSION },
          instructions: 'fc is a deterministic microgame runtime. Every tool takes one fc ' +
            'request document (schemaVersion 1) and returns the SDK response envelope; ' +
            'requests are validated against sdk/schemas/request.schema.json. No tool ' +
            'writes a file, opens a network connection, or changes an account.',
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS.map(toolDescriptor) } };
    case 'tools/call': {
      if (params === null || typeof params !== 'object' || typeof params.name !== 'string') {
        return errorResponse(id, ERROR_CODES.invalidParams, 'tools/call needs a string "name"');
      }
      const tool = TOOL_BY_NAME.get(params.name);
      if (!tool) {
        return errorResponse(id, ERROR_CODES.invalidParams, `unknown tool ${JSON.stringify(params.name)}`);
      }
      const envelope = runTool(tool, params.arguments === undefined ? {} : params.arguments);
      // `ok: false` is a verdict, not a transport failure: the JSON is the answer, so the
      // MCP result is a normal one and the caller reads the envelope rather than guessing
      // from an error flag.
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(envelope) }] },
      };
    }
    case 'resources/list':
    case 'prompts/list':
      return errorResponse(id, ERROR_CODES.methodNotFound, `${message.method} is not offered by this server`);
    default:
      return errorResponse(id, ERROR_CODES.methodNotFound, `unknown method ${JSON.stringify(message.method)}`);
  }
}

export function handleLine(line, write = (message) => process.stdout.write(JSON.stringify(message) + '\n')) {
  if (line.trim() === '') return;
  let message;
  try { message = JSON.parse(line); }
  catch (_) { write(errorResponse(null, ERROR_CODES.parse, 'the line is not JSON')); return; }
  if (Array.isArray(message)) {
    write(errorResponse(null, ERROR_CODES.invalidRequest, 'JSON-RPC batches are not supported'));
    return;
  }
  if (message === null || typeof message !== 'object') {
    write(errorResponse(null, ERROR_CODES.invalidRequest, 'not a JSON-RPC 2.0 request'));
    return;
  }
  const response = handleRequest(message);
  if (response) write(response);
}

// Stream stdin as lines, refusing a request that grows past the cap instead of buffering
// it. After the refusal the rest of that line is discarded up to its newline, so one
// oversized message cannot swallow the session.
function serve() {
  let pending = '';
  let discarding = false;
  const oversize = () => errorResponse(null, ERROR_CODES.invalidRequest,
    `the request exceeds ${MAX_REQUEST_BYTES} bytes`);

  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    pending += chunk;
    for (;;) {
      const newline = pending.indexOf('\n');
      if (newline === -1) break;
      const line = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      if (discarding) { discarding = false; continue; }
      if (Buffer.byteLength(line, 'utf8') > MAX_REQUEST_BYTES) {
        process.stdout.write(JSON.stringify(oversize()) + '\n');
        continue;
      }
      handleLine(line);
    }
    if (!discarding && Buffer.byteLength(pending, 'utf8') > MAX_REQUEST_BYTES) {
      discarding = true;
      pending = '';
      process.stdout.write(JSON.stringify(oversize()) + '\n');
    }
  });
  process.stdin.on('end', () => {
    if (!discarding && pending.trim() !== '') handleLine(pending);
  });
  if (schemaProblems.length) {
    process.stderr.write(`fc-sdk: ${schemaProblems.join('; ')}\n`);
    process.exit(3);
  }
}

const invokedAs = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (invokedAs === import.meta.url) serve();
