#!/usr/bin/env node
// schema-check.mjs — the version 1 SDK contract is frozen as JSON Schemas, and this is
// what proves the freeze means something.
//
// Why a hand-written validator: this repository has no package.json and no installed
// dependencies (every guard here is dependency-free, from core-copy-check.mjs on), and an
// SDK gate that SKIPs when npm is absent would be no gate. The cost is that we must not
// silently ignore a keyword: the linter below walks every schema and fails on a keyword
// this validator does not enforce, so a constraint can never be decoration.
//
// Rules are named in the schemas with `x-rule` (a string, or a map from keyword to rule
// id), and every reported error carries `code` (the rule) and `path` (an RFC 6901 JSON
// pointer into the instance). The row's acceptance is exactly that pair:
//
//   * valid fixtures pass;
//   * one invalid fixture per rule fails (and each fails on the rule and path it names);
//   * the schema version is exactly "1".
//
//   node spec/sdk/schema-check.mjs
//
// Exit 0 only when every case passes and every contract check holds.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as protocol from '../../sdk/protocol.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SCHEMA_DIR = path.join(ROOT, 'sdk', 'schemas');
const VALID_DIR = path.join(HERE, 'valid');
const CASES = path.join(HERE, 'invalid-cases.json');

const SCHEMA_FILES = [
  'capabilities.schema.json',
  'request.schema.json',
  'scenario.schema.json',
  'response.schema.json',
];

const ANNOTATIONS = new Set(['$schema', '$id', 'title', 'description', '$comment', 'x-rule', 'default', 'examples']);
const KEYWORDS = new Set([
  '$ref', '$defs', 'type', 'const', 'enum', 'required', 'properties', 'additionalProperties',
  'propertyNames', 'items', 'minItems', 'minimum', 'maximum', 'minLength', 'pattern',
  'allOf', 'if', 'then', 'else',
]);

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
const fail = [];
const failWith = (msg) => fail.push(msg);

const escapeToken = (t) => String(t).replace(/~/g, '~0').replace(/\//g, '~1');
const unescapeToken = (t) => t.replace(/~1/g, '/').replace(/~0/g, '~');
const join = (base, key) => base + '/' + escapeToken(key);
const tokens = (pointer) => (pointer === '' ? [] : pointer.slice(1).split('/').map(unescapeToken));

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
    default: throw new Error('checker does not implement type ' + JSON.stringify(t));
  }
}

// ---------------------------------------------------------------------------
// loading
// ---------------------------------------------------------------------------
const schemas = {};
for (const file of SCHEMA_FILES) {
  const abs = path.join(SCHEMA_DIR, file);
  if (!fs.existsSync(abs)) { failWith(`missing schema ${file}`); continue; }
  schemas[file] = JSON.parse(fs.readFileSync(abs, 'utf8'));
}
if (fail.length) { report(); }

const onDisk = fs.readdirSync(SCHEMA_DIR).filter((f) => f.endsWith('.schema.json')).sort();
if (!same(onDisk.slice().sort(), SCHEMA_FILES.slice().sort())) {
  failWith(`sdk/schemas holds ${JSON.stringify(onDisk)}; the contract is exactly ${JSON.stringify(SCHEMA_FILES)}`);
}

// ---------------------------------------------------------------------------
// schema linter: only keywords this validator enforces, and every one reachable
// ---------------------------------------------------------------------------
const declaredRules = new Set();
const RULE_ID = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9-]+)+$/;

function lintSchema(node, file, pointer) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    failWith(`${file}${pointer}: schema node is not an object`);
    return;
  }
  for (const key of Object.keys(node)) {
    if (!KEYWORDS.has(key) && !ANNOTATIONS.has(key)) {
      failWith(`${file}${pointer}: keyword "${key}" is not enforced by this checker (add support or remove it)`);
    }
  }
  if (node.$schema !== undefined && node.$schema !== 'https://json-schema.org/draft/2020-12/schema') {
    failWith(`${file}${pointer}: $schema must be draft 2020-12, found ${JSON.stringify(node.$schema)}`);
  }
  if (node['x-rule'] !== undefined) {
    const r = node['x-rule'];
    if (typeof r === 'string') {
      if (!RULE_ID.test(r)) failWith(`${file}${pointer}: x-rule id ${JSON.stringify(r)} is not lowercase.dotted`);
      declaredRules.add(r);
    } else if (r && typeof r === 'object' && !Array.isArray(r)) {
      for (const [kw, id] of Object.entries(r)) {
        if (!['type', 'required', 'additionalProperties', 'propertyNames'].includes(kw)) {
          failWith(`${file}${pointer}: x-rule maps keyword "${kw}", which has no rule form here`);
        }
        if (typeof id !== 'string' || !RULE_ID.test(id)) failWith(`${file}${pointer}: x-rule.${kw} id ${JSON.stringify(id)} is not lowercase.dotted`);
        declaredRules.add(id);
      }
    } else {
      failWith(`${file}${pointer}: x-rule must be a string or a keyword->id object`);
    }
  }
  if (node.$ref !== undefined) {
    if (typeof node.$ref !== 'string') failWith(`${file}${pointer}: $ref is not a string`);
    else resolveRef(node.$ref, file, pointer);
  }
  if (node.type !== undefined) {
    const ts = Array.isArray(node.type) ? node.type : [node.type];
    for (const t of ts) {
      if (!['object', 'array', 'integer', 'number', 'string', 'boolean', 'null'].includes(t)) {
        failWith(`${file}${pointer}: unknown type ${JSON.stringify(t)}`);
      }
    }
  }
  if (node.properties !== undefined) {
    if (!node.properties || typeof node.properties !== 'object' || Array.isArray(node.properties)) {
      failWith(`${file}${pointer}: properties is not an object`);
    } else {
      for (const [k, v] of Object.entries(node.properties)) lintSchema(v, file, `${pointer}/properties/${escapeToken(k)}`);
    }
  }
  if (node.$defs !== undefined) {
    for (const [k, v] of Object.entries(node.$defs)) lintSchema(v, file, `${pointer}/$defs/${escapeToken(k)}`);
  }
  if (node.items !== undefined) lintSchema(node.items, file, `${pointer}/items`);
  if (node.propertyNames !== undefined) lintSchema(node.propertyNames, file, `${pointer}/propertyNames`);
  if (node.additionalProperties !== undefined) {
    if (typeof node.additionalProperties !== 'boolean') lintSchema(node.additionalProperties, file, `${pointer}/additionalProperties`);
  }
  for (const kw of ['allOf']) {
    if (node[kw] !== undefined) {
      if (!Array.isArray(node[kw])) failWith(`${file}${pointer}: ${kw} is not an array`);
      else node[kw].forEach((v, i) => lintSchema(v, file, `${pointer}/${kw}/${i}`));
    }
  }
  for (const kw of ['if', 'then', 'else']) {
    if (node[kw] !== undefined) lintSchema(node[kw], file, `${pointer}/${kw}`);
  }
}

function resolveRef(ref, fromFile, pointer) {
  const hash = ref.indexOf('#');
  const filePart = hash === -1 ? ref : ref.slice(0, hash);
  const fragment = hash === -1 ? '' : ref.slice(hash + 1);
  const file = filePart === '' ? fromFile : filePart;
  if (!schemas[file]) { failWith(`${fromFile}${pointer}: $ref ${JSON.stringify(ref)} names an unknown schema file`); return null; }
  let node = schemas[file];
  if (fragment !== '') {
    for (const t of tokens(fragment)) {
      if (node === null || typeof node !== 'object' || !(t in node)) {
        failWith(`${fromFile}${pointer}: $ref ${JSON.stringify(ref)} does not resolve`);
        return null;
      }
      node = node[t];
    }
  }
  return { node, file };
}

for (const file of SCHEMA_FILES) {
  if (schemas[file]) lintSchema(schemas[file], file, '');
}

// ---------------------------------------------------------------------------
// the validator
// ---------------------------------------------------------------------------
function ruleFor(node, keyword, inherited) {
  const r = node['x-rule'];
  if (typeof r === 'string') return r;
  if (r && typeof r === 'object' && typeof r[keyword] === 'string') return r[keyword];
  return inherited;
}

function validate(node, instance, pointer, inherited, ctx, file, known) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return;
  if (node.$ref !== undefined) {
    const target = resolveRef(node.$ref, file, '');
    if (target) validate(target.node, instance, pointer, inherited, ctx, target.file, known);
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
        emit('required', { property: key }, join(pointer, key));
      }
    }
  }
  if (node.properties !== undefined && isType(instance, 'object')) {
    for (const [key, sub] of Object.entries(node.properties)) {
      if (Object.prototype.hasOwnProperty.call(instance, key)) {
        validate(sub, instance[key], join(pointer, key), nodeRule, ctx, file, knownHere);
      }
    }
  }
  if (node.additionalProperties === false && isType(instance, 'object')) {
    const known = node.properties ? Object.keys(node.properties) : [];
    for (const key of Object.keys(instance)) {
      if (!known.includes(key)) emit('additionalProperties', { property: key }, join(pointer, key));
    }
  }
  if (node.propertyNames !== undefined && isType(instance, 'object')) {
    for (const key of Object.keys(instance)) {
      if (knownHere && !knownHere.includes(key)) continue;   // additionalProperties owns it
      const scratch = { errors: [], schemas: ctx.schemas };
      validate(node.propertyNames, key, join(pointer, key), nodeRule, scratch, file, knownHere);
      if (scratch.errors.length) emit('propertyNames', { property: key }, join(pointer, key));
    }
  }
  if (node.items !== undefined && Array.isArray(instance)) {
    instance.forEach((item, i) => validate(node.items, item, join(pointer, i), nodeRule, ctx, file, knownHere));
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
    for (const sub of node.allOf) validate(sub, instance, pointer, nodeRule, ctx, file, knownHere);
  }
  if (node.if !== undefined) {
    const scratch = { errors: [], schemas: ctx.schemas };
    validate(node.if, instance, pointer, nodeRule, scratch, file, knownHere);
    const branch = scratch.errors.length === 0 ? node.then : node.else;
    if (branch !== undefined) validate(branch, instance, pointer, nodeRule, ctx, file, knownHere);
  }
}

function check(schemaFile, instance) {
  const ctx = { errors: [], schemas };
  validate(schemas[schemaFile], instance, '', undefined, ctx, schemaFile);
  return ctx.errors;
}

// ---------------------------------------------------------------------------
// contract: protocol.mjs and the schemas say the same thing
// ---------------------------------------------------------------------------
const at = (root, ...p) => p.reduce((n, k) => (n === undefined || n === null ? undefined : n[k]), root);
const schemaVersionConsts = ['request.schema.json', 'scenario.schema.json', 'response.schema.json'].map((f) => at(schemas[f], 'properties', 'schemaVersion', 'const'));
const event = at(schemas['request.schema.json'], '$defs', 'event');
const assertion = at(schemas['scenario.schema.json'], '$defs', 'assertion');

const CONTRACT = [
  ['schemaVersion is exactly "1"', () => protocol.SCHEMA_VERSION === '1'],
  ['every schema pins schemaVersion to it', () => schemaVersionConsts.every((c) => c === protocol.SCHEMA_VERSION)],
  ['request operations equal protocol.OPERATIONS', () => same(at(schemas['request.schema.json'], 'properties', 'operation', 'enum'), protocol.OPERATIONS.slice())],
  ['response operations equal protocol.OPERATIONS', () => same(at(schemas['response.schema.json'], 'properties', 'operation', 'enum'), protocol.OPERATIONS.slice())],
  ['event types equal protocol.EVENT_TYPES', () => same(at(event, 'properties', 'type', 'enum'), protocol.EVENT_TYPES.slice())],
  ['event keys equal protocol.EVENT_KEYS', () => same(at(event, 'properties', 'key', 'enum'), protocol.EVENT_KEYS.slice())],
  ['diagnostic severities equal protocol.SEVERITIES', () => same(at(schemas['response.schema.json'], '$defs', 'diagnostic', 'properties', 'severity', 'enum'), protocol.SEVERITIES.slice())],
  ['capability names equal protocol.CAPABILITIES', () => same(Object.keys(at(schemas['capabilities.schema.json'], 'properties')), protocol.CAPABILITIES.slice())],
  ['assertion kinds equal protocol.ASSERTION_KINDS', () => same(at(assertion, 'properties', 'kind', 'enum'), protocol.ASSERTION_KINDS.slice())],
  ['seed maximum is SEED_MAX in request and scenario', () => ['request.schema.json', 'scenario.schema.json'].every((f) => at(schemas[f], 'properties', 'seed', 'maximum') === protocol.SEED_MAX)],
  ['traceLimit maximum is TRACE_LIMIT_MAX', () => at(schemas['request.schema.json'], 'properties', 'traceLimit', 'maximum') === protocol.TRACE_LIMIT_MAX],
  ['event coordinates stop at the screen edge', () => at(event, 'properties', 'x', 'maximum') === protocol.SCREEN.width - 1 && at(event, 'properties', 'y', 'maximum') === protocol.SCREEN.height - 1],
  ['frames minimum is 1 in request and scenario', () => ['request.schema.json', 'scenario.schema.json'].every((f) => at(schemas[f], 'properties', 'frames', 'minimum') === 1)],
  ['exit codes are 0..3, each once', () => {
    const codes = Object.values(protocol.EXIT_CODES);
    return codes.length === 4 && new Set(codes).size === 4 && codes.every((c) => Number.isInteger(c) && c >= 0 && c <= 3);
  }],
  ['scenario events reference the one event definition', () => at(schemas['scenario.schema.json'], 'properties', 'events', 'items', '$ref') === 'request.schema.json#/$defs/event'],
  ['every schema is draft 2020-12', () => SCHEMA_FILES.every((f) => schemas[f].$schema === 'https://json-schema.org/draft/2020-12/schema')],
];

for (const [name, run] of CONTRACT) {
  try { if (!run()) failWith(`contract check failed: ${name}`); } catch (e) { failWith(`contract check threw: ${name} (${e.message})`); }
}

// ---------------------------------------------------------------------------
// valid fixtures
// ---------------------------------------------------------------------------
const fixtureFiles = fs.readdirSync(VALID_DIR).filter((f) => f.endsWith('.json')).sort();
const fixtures = new Map();
const coveredSchemas = new Set();
for (const file of fixtureFiles) {
  const doc = JSON.parse(fs.readFileSync(path.join(VALID_DIR, file), 'utf8'));
  const schemaName = file.split('.')[0];
  const schemaFile = `${schemaName}.schema.json`;
  if (!schemas[schemaFile]) { failWith(`valid/${file}: no schema named ${schemaFile}`); continue; }
  fixtures.set(file, doc);
  coveredSchemas.add(schemaFile);
  const errors = check(schemaFile, doc);
  if (errors.length) {
    failWith(`valid/${file}: expected 0 errors, got ${errors.length}: ${errors.map((e) => `${e.code} at ${JSON.stringify(e.path)}`).join(', ')}`);
  }
}
for (const file of SCHEMA_FILES) {
  if (!coveredSchemas.has(file)) failWith(`no valid fixture exercises ${file}`);
}

// ---------------------------------------------------------------------------
// invalid cases: one per rule, each naming the rule and the path
// ---------------------------------------------------------------------------
const cases = JSON.parse(fs.readFileSync(CASES, 'utf8'));

function patch(doc, pointer, value) {
  const parts = tokens(pointer);
  if (parts.length === 0) return value;
  let node = doc;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = node[parts[i]];
    if (next === null || typeof next !== 'object') throw new Error(`cannot walk ${pointer} through ${parts[i]}`);
    node = next;
  }
  node[parts[parts.length - 1]] = value;
  return doc;
}

function unpatch(doc, pointer) {
  const parts = tokens(pointer);
  if (parts.length === 0) throw new Error('cannot drop the document root');
  let node = doc;
  for (let i = 0; i < parts.length - 1; i++) {
    node = node[parts[i]];
    if (node === null || typeof node !== 'object') throw new Error(`cannot walk ${pointer}`);
  }
  const last = parts[parts.length - 1];
  if (Array.isArray(node)) {
    if (!(last in node)) throw new Error(`drop ${pointer}: index ${last} absent`);
    node.splice(Number(last), 1);
  } else {
    if (!Object.prototype.hasOwnProperty.call(node, last)) throw new Error(`drop ${pointer}: key ${last} absent`);
    delete node[last];
  }
  return doc;
}

const ruleToCases = new Map();
for (const c of cases) {
  const base = fixtures.get(c.base);
  if (!base) { failWith(`case ${c.rule}: base valid/${c.base} not found`); continue; }
  const schemaFile = `${c.base.split('.')[0]}.schema.json`;
  let doc;
  try {
    doc = structuredClone(base);
    if (Object.prototype.hasOwnProperty.call(c, 'set')) doc = patch(doc, c.at, structuredClone(c.set));
    else if (Object.prototype.hasOwnProperty.call(c, 'drop')) doc = unpatch(doc, c.drop);
    else throw new Error('case has neither set nor drop');
  } catch (e) {
    failWith(`case ${c.rule} (${c.base} ${c.at}): ${e.message}`);
    continue;
  }
  const errors = check(schemaFile, doc);
  if (errors.length !== 1) {
    failWith(`case ${c.rule} (${c.base} ${c.at}): expected exactly 1 error, got ${errors.length}: ${errors.map((e) => `${e.code} at ${JSON.stringify(e.path)}`).join(', ')}`);
    continue;
  }
  const got = errors[0];
  const want = c.at;
  if (got.code !== c.rule) { failWith(`case ${c.rule} (${c.base} ${c.at}): rule reported ${got.code}${got.detail && got.detail.property ? ` (${got.keyword} ${got.detail.property})` : ''}`); continue; }
  if (got.path !== want) { failWith(`case ${c.rule} (${c.base} ${c.at}): path reported ${JSON.stringify(got.path)}`); continue; }
  ruleToCases.set(c.rule, (ruleToCases.get(c.rule) || 0) + 1);
}

for (const rule of declaredRules) {
  if (!ruleToCases.has(rule)) failWith(`rule ${rule} has no invalid case - a declared rule nothing proves is a comment`);
}
for (const c of cases) {
  if (!declaredRules.has(c.rule)) failWith(`case names rule ${c.rule}, which no schema declares`);
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
function report() {
  for (const f of fail) console.log(`FAIL ${f}`);
  console.log('schema-check: 0/0 cases pass - the check could not run');
  process.exit(1);
}

const caseCount = fixtures.size + cases.length;
if (fail.length) report();

console.log(
  `schema-check: ${caseCount}/${caseCount} cases pass - ${fixtures.size} valid fixtures, ` +
  `${cases.length} invalid cases over ${declaredRules.size} rules; ${CONTRACT.length} contract checks OK`,
);
