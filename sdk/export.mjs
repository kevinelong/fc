// sdk/export.mjs - the `export-html` operation: fc's SHIPPED runnable-JavaScript
// export, wrapped rather than rebuilt.
//
// What ships is one page. `index.html` holds three pieces of the exporter and nothing
// else does: the fc -> JavaScript transpiler between its FC-TRANSPILE sentinels, the
// fc-runtime shim in the `text/plain` block `#fc-runtime-src`, and `buildExportHtml()`,
// the function the "run this" and "download" buttons call. This module reads those three
// regions out of the page and then calls the page's own function with a document stub,
// so the artifact a machine receives is the artifact the button produces - one exporter,
// not a second one that would drift from it.
//
// Consequences worth knowing before reading the diff:
//
//   * `parse` comes from the engine (spec/port/spike/fc-core-record.mjs), which is the
//     parser the page transpiles from as well. The transpiler region is compiled with
//     `new Function` from the page's own bytes; spec/sdk/export-test.mjs asserts that
//     region is byte-identical to the cited mirror at spec/port/spike/transpile.mjs,
//     which `transpile-embed-check.mjs` already keeps honest.
//   * The stub answers exactly the two element ids the shipped function reads
//     (`editor` and `fc-runtime-src`). If the page's exporter starts reading a third
//     thing, the call throws and the CLI reports `fc.internal` - loud, never a quietly
//     different document.
//   * The documented unsupported behaviour is preserved by construction: the shim is
//     inlined verbatim, so tag-collision, behaviours, inventory and multiplayer are the
//     same safe no-ops (or the same `console.error` from the shim's `safe()` wrapper)
//     they are on the page. Nothing here implements one of them.
//   * Nothing is written unless the caller names a file, exactly as `render` behaves.
//     The frozen request schema has no output field (it was closed at C1.1), so the CLI
//     supplies the path with `--out` and the library with `{ outputFile }`.
//   * Nothing here reads the clock, the network, or any file but `index.html`: the same
//     source produces the same HTML bytes, which is what `result.html.sha256` pins.
//   * The page's line endings are normalized to LF before its three regions are read, so a
//     CRLF worktree (core.autocrlf=true, or a stale checkout from before `.gitattributes`)
//     inlines the same bytes and emits the same document as an LF checkout.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { parse } from '../spec/port/spike/fc-core-record.mjs';
import {
  checkSource, refused, response, diagnostic, ENGINE_FILES, RUNTIME_VERSION,
  capabilityRefusal,
} from './runtime-adapter.mjs';
import { capabilityGate } from './capability.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const PAGE_FILE = 'index.html';
const PAGE = path.join(ROOT, PAGE_FILE);

// The three regions of the page that are the exporter, by the markers the page itself
// already carries (the transpiler's sentinels are the pair transpile-embed-check.mjs
// verifies against the mirror).
const SHIM_OPEN = '<script type="text/plain" id="fc-runtime-src">';
const SHIM_CLOSE = '</script>';
const TRANSPILER_OPEN = '// <FC-TRANSPILE-BEGIN>';
const TRANSPILER_CLOSE = '// <FC-TRANSPILE-END>';
const BUILDER_OPEN = 'function buildExportHtml(){';
// `buildExportHtml` is written at two-space indentation inside the page's IIFE, so its
// closing brace is the first following line that is exactly `  }`. A reformat that breaks
// this is a loud failure naming the marker, never a silently truncated function.
const BUILDER_CLOSE = '  }';

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

// The marker-inclusive slice: the transpiler region starts with its sentinel comment,
// which is part of the code that compiles.
function span(text, open, close, what) {
  const a = text.indexOf(open);
  if (a < 0) throw new Error(`${PAGE_FILE} no longer holds ${what}: ${JSON.stringify(open)} is missing`);
  const b = text.indexOf(close, a + open.length);
  if (b < 0) throw new Error(`${PAGE_FILE} no longer holds the end of ${what}: ${JSON.stringify(close)} is missing`);
  return text.slice(a, b);
}

function shimOf(page) {
  const open = page.indexOf(SHIM_OPEN);
  if (open < 0) throw new Error(`${PAGE_FILE} no longer holds the fc-runtime shim: ${JSON.stringify(SHIM_OPEN)} is missing`);
  const body = page.slice(open + SHIM_OPEN.length);
  const close = body.indexOf(SHIM_CLOSE);
  if (close < 0) throw new Error(`${PAGE_FILE} no longer closes the fc-runtime shim: ${JSON.stringify(SHIM_CLOSE)} is missing`);
  // The page's own text begins right after the opening tag's newline, and the element's
  // textContent is exactly this slice - the same bytes buildExportHtml inlines.
  return body.slice(0, close).replace(/^\r?\n/, '');
}

function builderOf(page) {
  const start = page.indexOf(BUILDER_OPEN);
  if (start < 0) throw new Error(`${PAGE_FILE} no longer holds the shipped exporter: ${JSON.stringify(BUILDER_OPEN)} is missing`);
  const lines = page.slice(start).split('\n');
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].replace(/\r$/, '') === BUILDER_CLOSE) return lines.slice(0, i + 1).join('\n').replace(/\r$/, '');
  }
  throw new Error(`${PAGE_FILE}: the shipped exporter has no closing ${JSON.stringify(BUILDER_CLOSE)} line`);
}

// Read and compile the shipped exporter once per process. Compiling is `new Function` on
// text that is in this repository; the parameters are the two globals the page's function
// closes over (`fcTranspile`, `parse`) and the one it reads (`document`), named so the
// compiled function cannot reach anything else by accident.
let loaded = null;
function shipped() {
  if (loaded) return loaded;
  const page = fs.readFileSync(PAGE, 'utf8').replace(/\r\n/g, '\n');
  const shim = shimOf(page);
  const transpiler = span(page, TRANSPILER_OPEN, TRANSPILER_CLOSE, 'the transpiler region');
  const builder = builderOf(page);
  const fcTranspile = new Function(transpiler + '\nreturn fcTranspile;')();
  if (typeof fcTranspile !== 'function') throw new Error(`${PAGE_FILE}: the transpiler region did not define fcTranspile`);
  const build = new Function('document', 'fcTranspile', 'parse', `return (${builder});`);
  loaded = {
    shim,
    builder,
    shimSha256: sha256(shim),
    transpilerSha256: sha256(transpiler),
    pageSha256: sha256(page),
    build,
    fcTranspile,
  };
  return loaded;
}

// The page's function, called the way the page calls it: the editor's text and the shim
// element's textContent. Its null return (the page's "Couldn't build a runnable version of
// this program yet.") is reachable only if the transpiler throws, which the transpiler's
// own labeled fallback keeps from happening for any program the parser accepts; a
// non-string here therefore means the page's exporter changed, not that the program is
// bad, and it is reported as an internal error rather than as a verdict on the source.
function buildDocument(page, source) {
  const document = {
    getElementById(id) {
      if (id === 'editor') return { value: source };
      if (id === 'fc-runtime-src') return { textContent: page.shim };
      return null;
    },
  };
  return page.build(document, page.fcTranspile, parse)();
}

const zeroMetrics = () => ({ framesRequested: 0, framesCompleted: 0, operations: 0 });

// ---------------------------------------------------------------------------
// export-html
// ---------------------------------------------------------------------------

// One envelope per request. `result` records the two identities the plan's acceptance
// asks for - the source's content hash and the runtime's content id - plus the page bytes
// the exporter itself came from, because a change to index.html changes this output
// without touching a line of sdk/.
export function exportHtml(request, options) {
  const operation = 'export-html';
  const problem = checkSource(operation, request);
  if (problem) return refused(operation, problem);

  const outputFile = options && options.outputFile !== undefined ? options.outputFile : null;
  if (outputFile !== null && (typeof outputFile !== 'string' || outputFile.length === 0)) {
    return refused(operation, 'outputFile must be a non-empty string');
  }

  // Export transpiles and writes a document; it executes nothing, so a capability the
  // source uses is reported in `used` and not refused (sdk/capability.mjs's header says
  // why). A declaration that asks for one is refused everywhere.
  const gate = capabilityGate(operation, [request.capabilities], request.source);
  if (gate.diagnostics.length) return capabilityRefusal(operation, gate);

  let page;
  try { page = shipped(); }
  catch (e) { return refused(operation, (e && e.message) || String(e), 'fc.export.shipped'); }

  const sourceBytes = Buffer.from(request.source, 'utf8');
  const identity = {
    source: { sha256: sha256(sourceBytes), bytes: sourceBytes.length },
    runtime: { version: RUNTIME_VERSION, files: ENGINE_FILES.slice() },
    shipped: {
      page: PAGE_FILE,
      pageSha256: page.pageSha256,
      shimSha256: page.shimSha256,
      transpilerSha256: page.transpilerSha256,
    },
  };

  const html = buildDocument(page, request.source);
  if (typeof html !== 'string' || html.length === 0) {
    throw new Error(`${PAGE_FILE}: the shipped exporter returned no document for this source`);
  }

  const htmlBytes = Buffer.from(html, 'utf8');
  const diagnostics = [];
  const artifacts = [];
  if (outputFile !== null) {
    try {
      fs.writeFileSync(outputFile, htmlBytes);
      artifacts.push({ path: outputFile, sha256: sha256(htmlBytes) });
    } catch (e) {
      diagnostics.push(diagnostic(
        'fc.export.write', 'error',
        `cannot write "${outputFile}": ${(e && e.message) || String(e)}`,
      ));
    }
  }

  identity.html = { bytes: htmlBytes.length, sha256: sha256(htmlBytes), text: html };
  identity.capabilities = gate.record;
  const ok = !diagnostics.some((d) => d.severity === 'error');
  return response(operation, ok, diagnostics, identity, zeroMetrics(), artifacts);
}
