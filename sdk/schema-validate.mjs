// sdk/schema-validate.mjs - the one JSON-Schema validator the SDK owns.
//
// `spec/sdk/schema-check.mjs` is the authority for the contract: it lints the keywords,
// runs one valid fixture per schema and one invalid case per declared rule, and checks the
// schemas against protocol.mjs. Its validator lived inside the guard until the agent
// adapter needed the same check (C3.2: "the adapter validates every request against the
// same schemas"). It is here so there are not two: the guard imports this, and
// sdk/adapters/mcp.mjs validates every request with it before it dispatches.
//
// Dependency-free on purpose - this repository has no package.json, and a gate that SKIPs
// when npm is absent is no gate. The schemas use only these keywords (schema-check fails on
// any other), so the walk below is complete for the documents under sdk/schemas:
//   $ref/$defs, type, const, enum, required, properties, additionalProperties,
//   propertyNames, items, minItems, minimum, maximum, minLength, pattern, allOf, if/then/else.
// Every reported error is { code, path, keyword, detail }, where `code` is the schema's
// `x-rule` id and `path` is an RFC 6901 pointer into the instance - the same pair
// schema-check's cases assert.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCHEMA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schemas');
export const SCHEMA_FILES = Object.freeze([
  'capabilities.schema.json',
  'request.schema.json',
  'scenario.schema.json',
  'response.schema.json',
]);

// Load every contract schema once. Problems are returned, not thrown, because the guard
// reports a missing schema as a failed case rather than a stack trace; a caller that must
// not run without the schemas (the adapter) decides for itself.
export function loadSchemas(dir = SCHEMA_DIR) {
  const schemas = {};
  const problems = [];
  for (const file of SCHEMA_FILES) {
    const abs = path.join(dir, file);
    if (!fs.existsSync(abs)) { problems.push(`missing schema ${file}`); continue; }
    try { schemas[file] = JSON.parse(fs.readFileSync(abs, 'utf8')); }
    catch (e) { problems.push(`${file}: ${(e && e.message) || String(e)}`); }
  }
  return { schemas, problems };
}

const escapeToken = (t) => String(t).replace(/~/g, '~0').replace(/\//g, '~1');
const unescapeToken = (t) => t.replace(/~1/g, '/').replace(/~0/g, '~');
const tokensOf = (pointer) => (pointer === '' ? [] : pointer.slice(1).split('/').map(unescapeToken));
const joinPointer = (base, key) => base + '/' + escapeToken(key);

// Walk a fragment ('', '/$defs/event', ...) from a schema document root.
function walk(root, fragment) {
  let node = root;
  for (const token of tokensOf(fragment)) {
    if (node === null || typeof node !== 'object' || !(token in node)) return { found: false, node: null };
    node = node[token];
  }
  return { found: true, node };
}

// Resolve a cross-document $ref (`scenario.schema.json#/...`) against the loaded schemas.
// Used by the guard's linter; returns null rather than reporting, so the caller owns the
// wording. The validator's own resolution is `deref` below, which also handles local refs.
export function resolveRef(schemas, ref, fromFile) {
  const hash = ref.indexOf('#');
  const filePart = hash === -1 ? ref : ref.slice(0, hash);
  const fragment = hash === -1 ? '' : ref.slice(hash + 1);
  const file = filePart === '' ? fromFile : filePart;
  if (!schemas[file]) return null;
  const walked = walk(schemas[file], fragment);
  return walked.found ? { node: walked.node, file } : null;
}

// Follow a $ref from inside `root`. A local ref stays in the current document; a
// cross-document ref switches to that document, which is then the root for refs below it.
function deref(schemas, ref, root) {
  if (ref.startsWith('#')) {
    const walked = walk(root, ref.slice(1));
    if (!walked.found) throw new Error(`$ref ${JSON.stringify(ref)} does not resolve`);
    return { node: walked.node, root };
  }
  const hash = ref.indexOf('#');
  const file = hash === -1 ? ref : ref.slice(0, hash);
  const fragment = hash === -1 ? '' : ref.slice(hash + 1);
  const doc = schemas[file];
  if (!doc) throw new Error(`$ref ${JSON.stringify(ref)} names an unknown schema file`);
  const walked = walk(doc, fragment);
  if (!walked.found) throw new Error(`$ref ${JSON.stringify(ref)} does not resolve`);
  return { node: walked.node, root: doc };
}

function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
}

function isType(v, t) {
  switch (t) {
    case 'object': return v !== null && typeof v === 'object' && !Array.isArray(v);
    case 'array': return Array.isArray(v);
    case 'integer': return typeof v === 'number' && Number.isInteger(v);
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'string': return typeof v === 'string';
    case 'boolean': return typeof v === 'boolean';
    case 'null': return v === null;
    default: throw new Error('validator does not implement type ' + JSON.stringify(t));
  }
}

function ruleFor(node, keyword, inherited) {
  const r = node['x-rule'];
  if (typeof r === 'string') return r;
  if (r && typeof r === 'object' && typeof r[keyword] === 'string') return r[keyword];
  return inherited;
}

// The walk. `root` is the document a local ref resolves in; `inherited` is the rule id the
// enclosing schema declared (x-rule propagates to subschemas that name none); `known` is
// the property set of the enclosing object schema, which propertyNames must not double-
// report as an unknown field.
function validateNode(node, instance, pointer, inherited, ctx, root, schemas, known) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return;
  let currentRoot = root;
  if (node.$ref !== undefined) {
    const target = deref(schemas, node.$ref, root);
    validateNode(target.node, instance, pointer, inherited, ctx, target.root, schemas, known);
    currentRoot = target.root;
    // draft 2020-12 evaluates siblings of $ref too; here siblings are annotations only.
  }

  const emit = (keyword, detail, at) => ctx.errors.push({
    code: ruleFor(node, keyword, inherited) || 'schema.unnamed',
    path: at === undefined ? pointer : at,
    keyword,
    detail: detail || {},
  });
  const nodeRule = typeof node['x-rule'] === 'string' ? node['x-rule'] : inherited;
  // The property names this instance level may use. `propertyNames` blocks are evaluated
  // in `then` subschemas that carry no `properties` of their own, so the set is inherited
  // from the enclosing object schema. A name absent from it is `additionalProperties`'
  // error, not this one: one defect, one diagnostic.
  const knownHere = node.properties && typeof node.properties === 'object' ? Object.keys(node.properties) : known;

  if (node.type !== undefined) {
    const ts = Array.isArray(node.type) ? node.type : [node.type];
    if (!ts.some((t) => isType(instance, t))) emit('type', { expected: ts });
  }
  if (node.const !== undefined && !same(instance, node.const)) emit('const', { expected: node.const });
  if (node.enum !== undefined && !node.enum.some((e) => same(instance, e))) {
    emit('enum', { expected: node.enum });
  }
  if (node.required !== undefined && isType(instance, 'object')) {
    for (const key of node.required) {
      if (!Object.prototype.hasOwnProperty.call(instance, key)) {
        emit('required', { property: key }, joinPointer(pointer, key));
      }
    }
  }
  if (node.properties !== undefined && isType(instance, 'object')) {
    for (const [key, sub] of Object.entries(node.properties)) {
      if (Object.prototype.hasOwnProperty.call(instance, key)) {
        validateNode(sub, instance[key], joinPointer(pointer, key), nodeRule, ctx, currentRoot, schemas, knownHere);
      }
    }
  }
  if (node.additionalProperties === false && isType(instance, 'object')) {
    const own = node.properties ? Object.keys(node.properties) : [];
    for (const key of Object.keys(instance)) {
      if (!own.includes(key)) emit('additionalProperties', { property: key }, joinPointer(pointer, key));
    }
  }
  if (node.propertyNames !== undefined && isType(instance, 'object')) {
    for (const key of Object.keys(instance)) {
      if (knownHere && !knownHere.includes(key)) continue;   // additionalProperties owns it
      const scratch = { errors: [] };
      validateNode(node.propertyNames, key, joinPointer(pointer, key), nodeRule, scratch, currentRoot, schemas, knownHere);
      if (scratch.errors.length) emit('propertyNames', { property: key }, joinPointer(pointer, key));
    }
  }
  if (node.items !== undefined && Array.isArray(instance)) {
    instance.forEach((item, i) => validateNode(node.items, item, joinPointer(pointer, i), nodeRule, ctx, currentRoot, schemas, knownHere));
  }
  if (node.minItems !== undefined && Array.isArray(instance) && instance.length < node.minItems) {
    emit('minItems', { minimum: node.minItems, actual: instance.length });
  }
  if (typeof instance === 'number') {
    if (node.minimum !== undefined && instance < node.minimum) emit('minimum', { minimum: node.minimum, actual: instance });
    if (node.maximum !== undefined && instance > node.maximum) emit('maximum', { maximum: node.maximum, actual: instance });
  }
  if (typeof instance === 'string') {
    if (node.minLength !== undefined && instance.length < node.minLength) emit('minLength', { minimum: node.minLength, actual: instance.length });
    if (node.pattern !== undefined && !new RegExp(node.pattern).test(instance)) emit('pattern', { pattern: node.pattern });
  }
  if (node.allOf !== undefined) {
    for (const sub of node.allOf) validateNode(sub, instance, pointer, nodeRule, ctx, currentRoot, schemas, knownHere);
  }
  if (node.if !== undefined) {
    const scratch = { errors: [] };
    validateNode(node.if, instance, pointer, nodeRule, scratch, currentRoot, schemas, knownHere);
    const branch = scratch.errors.length === 0 ? node.then : node.else;
    if (branch !== undefined) validateNode(branch, instance, pointer, nodeRule, ctx, currentRoot, schemas, knownHere);
  }
}

// Validate one instance against a named contract schema. Returns [] or the errors above.
export function validateSchema(schemas, schemaFile, instance) {
  const root = schemas[schemaFile];
  if (!root) throw new Error(`no schema named ${schemaFile}`);
  const ctx = { errors: [] };
  validateNode(root, instance, '', undefined, ctx, root, schemas, undefined);
  return ctx.errors;
}

// Validate against a schema document that is not one of the loaded files (the adapter's
// bundled tool schemas). Local refs resolve inside `schema`; cross-document refs still go
// through `schemas`, so a bundle that forgot to inline a reference is refused rather than
// silently accepted. Passing an empty `schemas` is how a test proves self-containedness.
export function validateDocument(schema, instance, schemas = {}) {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new Error('the schema must be an object');
  }
  const ctx = { errors: [] };
  validateNode(schema, instance, '', undefined, ctx, schema, schemas, undefined);
  return ctx.errors;
}
