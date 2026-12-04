// sdk/capability.mjs - version 1's capability policy, in one place.
//
// The plan (docs/PLAN-agent-worker-platform.md, C3.1 and its invariant 7) makes every
// external effect deny-by-default: network, storage, multiplayer, audio and hosted
// mutations must be asked for explicitly, and may still be refused. Version 1 grants none
// of the five, so this module has one job - name every capability a request or a program
// asks for, and refuse it with a diagnostic that names it.
//
// Three facts, three pieces:
//
//   * `checkCapabilities` validates a declaration object's shape. The request, scenario
//     and capability schemas write the same closed set of names and booleans; the code
//     enforces it too, so a misspelling is a refusal (`fc.request.invalid`) rather than an
//     ignored key that silently weakens a run.
//   * `scanSource` reads the program's own AST - the same `parse` the engine executes - and
//     returns the capability each construct needs, with the line that asks. A string
//     token, a comment, or a variable whose name happens to read "save" is not a use; the
//     statement type is.
//   * `capabilityGate` decides what one operation refuses and returns the record every
//     result carries: `requested` (declared `true`), `used` (found in the source),
//     `denied` (refused for this request) and `granted` (empty, in every version 1 case).
//
// Denial is a verdict, not a request error. The document is well-formed - the schema
// allows `true` - so the envelope is `ok: false` with one `fc.capability.denied` error per
// refused capability, and the CLI's exit code is 1 (the judge ran and refused), not 2
// (the request could not be judged).
//
// Which operations refuse a *source* use is the one deliberate split here, written down
// rather than inferred:
//
//   * `validate`, `run`, `trace` and `test` answer for the program's own behaviour, so a
//     program that asks for a capability version 1 does not grant is refused before it
//     runs (the refusal envelope's zero metrics are the proof it never did).
//   * `render` executes the program to answer for one frame, and refuses `storage`: a
//     program that writes the engine's process-wide store would make two identical render
//     requests return different pixels, which the determinism contract forbids. Audio,
//     network and multiplayer perform no effect there - the oracle opens no audio device
//     and its NET is a stub - so render reports them in `used` without refusing.
//   * `export-html` executes nothing: it transpiles the source into the shipped shim's
//     document, whose multiplayer is a documented no-op and which the export guard proves
//     makes zero non-`file://` requests. It reports `used` and refuses only declarations.
//   * `repair` only suggests text and executes nothing.
//
// That split is also what keeps two accepted rows' pinned evidence intact: C2.3 renders
// `examples/pong.fc`, `flappy.fc` and `breakout.fc` (all audio) and C2.4 exports pong and
// a `broadcast` program, with the unsupported behaviour preserved on purpose. A gate that
// refused audio in render, or source use in export, would invalidate those pins without
// preventing any effect, because neither operation performs one.

import * as protocol from './protocol.mjs';
import { parse } from '../spec/port/spike/fc-core-record.mjs';

// The one diagnostic code a refused capability carries. `code` is the contract; the
// message names the capability so a person reading the envelope sees which one.
export const DENIED_CODE = 'fc.capability.denied';

// What asks for a capability, keyed by the parser's own node type. `form` is the language
// spelling a person wrote, so the diagnostic can quote it. `join game` is both a network
// act (it opens the relay socket) and a multiplayer one, which is why it maps to two.
export const CONSTRUCTS = Object.freeze({
  net_join: Object.freeze({ form: 'join game', capabilities: Object.freeze(['network', 'multiplayer']) }),
  broadcast: Object.freeze({ form: 'broadcast', capabilities: Object.freeze(['multiplayer']) }),
  save: Object.freeze({ form: 'save ... as ...', capabilities: Object.freeze(['storage']) }),
  load: Object.freeze({ form: 'load', capabilities: Object.freeze(['storage']) }),
  play_sound: Object.freeze({ form: 'play sound', capabilities: Object.freeze(['audio']) }),
  stop_music: Object.freeze({ form: 'stop sound', capabilities: Object.freeze(['audio']) }),
  def_sfx: Object.freeze({ form: 'define sound', capabilities: Object.freeze(['audio']) }),
  def_song: Object.freeze({ form: 'define song', capabilities: Object.freeze(['audio']) }),
});

// The operations whose verdict is about the program's behaviour (see the header).
const CONDUCT = new Set(['validate', 'run', 'trace', 'test']);
// The executing artifact operation, gated on storage only (see the header).
const STORAGE_ONLY = new Set(['render']);

function deniesSourceUse(operation, capability) {
  if (CONDUCT.has(operation)) return true;
  return STORAGE_ONLY.has(operation) && capability === 'storage';
}

// ---------------------------------------------------------------------------
// declarations
// ---------------------------------------------------------------------------

// The schema's closed sets, in code: an unknown name or a non-boolean value is a refusal.
// `where` names the object's position, so the same rule reports `capabilities.network` and
// `scenario.capabilities.network` without a second copy.
export function checkCapabilities(caps, where) {
  if (caps === undefined) return null;
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) return `${where} must be an object`;
  for (const name of Object.keys(caps)) {
    if (!protocol.CAPABILITIES.includes(name)) return `${where}: unknown capability "${name}"`;
    if (typeof caps[name] !== 'boolean') return `${where}.${name} must be a boolean`;
  }
  return null;
}

// The names a declaration object asks for: only `true` asks. Absent and `false` are the
// same fact, which is what "deny-by-default" means at this layer.
function askedNames(caps) {
  const asked = new Set();
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) return asked;
  for (const name of protocol.CAPABILITIES) if (caps[name] === true) asked.add(name);
  return asked;
}

// ---------------------------------------------------------------------------
// source
// ---------------------------------------------------------------------------

// A generic AST walk: every object and array, with the nearest enclosing statement's line
// carried down, so an expression node that carries no `lineNum` of its own (`load "k"` is
// one) still reports the line a person wrote. A WeakSet keeps a shared node from being
// walked twice.
function walk(node, line, visit, seen) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, line, visit, seen);
    return;
  }
  if (!node || typeof node !== 'object') return;
  if (seen.has(node)) return;
  seen.add(node);
  const at = Number.isInteger(node.lineNum) ? node.lineNum : line;
  visit(node, at);
  for (const key of Object.keys(node)) {
    if (key === 'lineNum') continue;
    walk(node[key], at, visit, seen);
  }
}

// The capabilities one program asks for, in protocol order, first use of each: one entry
// per capability is all a denial needs, and the first line is the one a person reads first.
// A program the parser rejects asks for nothing here; the operation reports the parse
// error on its own path.
export function scanSource(source) {
  if (typeof source !== 'string' || source.length === 0) return [];
  let program;
  try { program = parse(source); } catch (_) { return []; }

  const first = new Map();
  walk(program, null, (node, line) => {
    const construct = CONSTRUCTS[node.type];
    if (!construct) return;
    for (const capability of construct.capabilities) {
      if (!first.has(capability)) first.set(capability, { capability, line, form: construct.form });
    }
  }, new Set());

  return protocol.CAPABILITIES.filter((name) => first.has(name)).map((name) => first.get(name));
}

// ---------------------------------------------------------------------------
// the gate
// ---------------------------------------------------------------------------

// One operation's capability decision. `declarations` is every declaration object the
// request carries (a `test` request carries the request's and the scenario's), so two
// places cannot disagree about what was asked. `source` is scanned for what it uses.
//
// Returns `{ record, diagnostics }`; a non-empty `diagnostics` means the operation is
// refused and must not execute, and `record` is what the result reports either way.
export function capabilityGate(operation, declarations, source) {
  const asked = new Set();
  for (const caps of declarations) for (const name of askedNames(caps)) asked.add(name);

  const used = scanSource(source);
  const denied = [];
  const diagnostics = [];

  for (const capability of protocol.CAPABILITIES) {
    const isAsked = asked.has(capability);
    const use = used.find((entry) => entry.capability === capability);
    const isUsed = use !== undefined && deniesSourceUse(operation, capability);
    if (!isAsked && !isUsed) continue;

    const reasons = [];
    if (isUsed) reasons.push(`line ${use.line} uses "${use.form}"`);
    if (isAsked) reasons.push('the request asks for it');

    denied.push(capability);
    const entry = {
      code: DENIED_CODE,
      severity: 'error',
      message: `capability "${capability}" is denied in version 1: ${reasons.join('; ')}`,
    };
    if (isUsed) entry.line = use.line;
    diagnostics.push(entry);
  }

  return {
    record: {
      requested: protocol.CAPABILITIES.filter((name) => asked.has(name)),
      used: used.map((entry) => entry.capability),
      denied,
      granted: [],
    },
    diagnostics,
  };
}
