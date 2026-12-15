// spec/sdk/export-test.mjs - the focused guard for the `export-html` operation (C2.4).
//
//   node spec/sdk/export-test.mjs            # check the pins
//   node spec/sdk/export-test.mjs --update   # re-pin after a deliberate exporter change
//
// Exit 0 only when every check passes; exit 2 when no Chrome/Chromium is installed, because
// half of this acceptance is a browser fact and a skipped browser check is no check.
//
// The row's acceptance, verbatim: "an exported pinned example opens headlessly, changes the
// canvas, and needs no network." The plan's unit adds "throws no error; source and runtime
// versions are recorded in the result" and "wrap the shipped runnable-JavaScript export
// rather than implementing a second exporter; preserve its documented unsupported behavior."
//
// So there are four kinds of check here:
//
//   * the wrapper is the page's: the document inlines the page's own shim byte for byte and
//     the shipped transpiler's output - compared against the cited mirror at
//     spec/port/spike/transpile.mjs, which must stay byte-identical to the page's inline copy;
//   * the result records the source and runtime identities and the exporter's own bytes;
//   * headless Chrome opens the artifact from file:// with the network emulated offline and
//     the resolver dead, throwing no error and painting a different canvas a moment later;
//   * the documented unsupported behaviour is preserved: a program built on a tag, its hit
//     handler and the multiplayer socket still opens and animates, because the shim's
//     no-ops are inlined verbatim and nothing in the SDK implements them.
//
// The Chrome driver is the one tools/visual-golden.cjs and spec/port/spike/visual-golden.mjs
// already use: `--remote-debugging-port=0` plus the profile's DevToolsActivePort, asked to
// close itself over CDP (chrome.kill() reaches only the launcher on Windows - measured
// 2026-12-01). No fixed port and no HTTP server, so two gate runs never collide.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as sdk from '../../sdk/index.mjs';
import * as protocol from '../../sdk/protocol.mjs';
import { ENGINE_FILES, RUNTIME_VERSION } from '../../sdk/runtime-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CLI = path.join(ROOT, 'sdk', 'cli.mjs');
const PAGE = path.join(ROOT, 'index.html');
const MIRROR = path.join(ROOT, 'spec', 'port', 'spike', 'transpile.mjs');
const GOLDENS = path.join(HERE, 'export-goldens.json');

const UPDATE = process.argv.includes('--update');

const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const canonText = (v) => JSON.stringify(v);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}
const same = (a, b) => canonText(canonical(a)) === canonText(canonical(b));
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

const ENVELOPE_KEYS = ['artifacts', 'diagnostics', 'metrics', 'ok', 'operation', 'result', 'runtimeVersion', 'schemaVersion'];
function assertEnvelope(doc, operation) {
  assert(JSON.stringify(Object.keys(doc)) === JSON.stringify(ENVELOPE_KEYS),
    `envelope keys ${JSON.stringify(Object.keys(doc))}`);
  assert(doc.schemaVersion === protocol.SCHEMA_VERSION, `schemaVersion ${doc.schemaVersion}`);
  assert(doc.operation === operation, `operation ${doc.operation} != ${operation}`);
  assert(typeof doc.ok === 'boolean', 'ok is not a boolean');
  assert(Array.isArray(doc.diagnostics), 'diagnostics is not an array');
  assert(Array.isArray(doc.artifacts), 'artifacts is not an array');
  assert(JSON.stringify(Object.keys(doc.metrics)) === JSON.stringify(['framesCompleted', 'framesRequested', 'operations']),
    `metrics keys ${JSON.stringify(Object.keys(doc.metrics))}`);
}

// A program's bytes are part of its identity: the pins hash `sourceSha256` over the text the
// engine receives, so a CRLF worktree (core.autocrlf=true) must not move it. Normalize before
// hashing, as render-test.mjs already does, and the pin names the committed bytes on every
// checkout - `.gitattributes` keeps the worktree LF, this keeps the hash stable when it is not.
const sourceOf = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const exportRequest = (source) => ({ schemaVersion: '1', operation: 'export-html', source });

const PONG = 'examples/pong.fc';
const UNSUPPORTED = 'spec/sdk/exports/unsupported.fc';
const PINS = fs.existsSync(GOLDENS) ? JSON.parse(fs.readFileSync(GOLDENS, 'utf8')) : {};
if (!UPDATE && !fs.existsSync(GOLDENS)) {
  console.log(`export: no ${path.relative(ROOT, GOLDENS)} - run \`node spec/sdk/export-test.mjs --update\` once and review the diff`);
  process.exit(1);
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-export-'));
const tmp = (name) => path.join(TMP, name);

// Real CLI process, the way a caller sees it.
function cli(args, input) {
  const res = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, input: input === undefined ? '' : input, encoding: 'utf8' });
  assert(!res.error, `spawn failed: ${res.error && res.error.message}`);
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}
function oneDoc(res) {
  assert(res.stdout.endsWith('\n'), 'stdout does not end with a newline');
  const body = res.stdout.slice(0, -1);
  assert(!body.includes('\n'), 'stdout is not exactly one document');
  return JSON.parse(body);
}

// ---------------------------------------------------------------------------
// the page's three exporter regions, read the way sdk/export.mjs reads them
// ---------------------------------------------------------------------------
function pageRegions() {
  // Normalize the page to LF the way sdk/export.mjs does, so the regions (and the page
  // hash) are the committed bytes on a CRLF worktree as well as an LF one.
  const page = fs.readFileSync(PAGE, 'utf8').replace(/\r\n/g, '\n');
  const open = page.indexOf('<script type="text/plain" id="fc-runtime-src">');
  assert(open >= 0, 'index.html has no #fc-runtime-src block');
  const body = page.slice(open + '<script type="text/plain" id="fc-runtime-src">'.length);
  const close = body.indexOf('</script>');
  assert(close >= 0, 'the #fc-runtime-src block is not closed');
  const shim = body.slice(0, close).replace(/^\r?\n/, '');
  const t0 = page.indexOf('// <FC-TRANSPILE-BEGIN>');
  const t1 = page.indexOf('// <FC-TRANSPILE-END>', t0);
  assert(t0 >= 0 && t1 > t0, 'index.html has no FC-TRANSPILE region');
  return { page, shim, transpiler: page.slice(t0, t1) };
}

const REGIONS = pageRegions();

// What the page would embed: the shipped transpiler's JavaScript for this source, with its
// top-level let/const hoisted to var exactly as buildExportHtml does it, and any
// `</script>` escaped so the inline block cannot close early.
async function pageProgram(source) {
  const { transpile } = await import('../../spec/port/spike/transpile.mjs');
  const { parse } = await import('../../spec/port/spike/fc-core-record.mjs');
  const js = transpile(parse(source), 'js').replace(/^(let|const) /gm, 'var ');
  return String(js).replace(/<\/script>/gi, '<\\/script>');
}

// ---------------------------------------------------------------------------
// headless Chrome driver
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { findChrome } = createRequire(import.meta.url)('../../tools/chrome-path.cjs');
const CHROME = process.env.CHROME || findChrome();

function withChrome(fn) {
  return new Promise((resolve, reject) => {
    if (!CHROME) { reject(Object.assign(new Error('no Chrome/Chromium found - set CHROME=/path/to/chrome'), { noBrowser: true })); return; }
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-export-browser-'));
    // --host-resolver-rules makes every DNS lookup fail: if the document ever reaches for a
    // network name, it fails here instead of quietly succeeding on a connected machine.
    const chrome = spawn(CHROME, [
      '--headless=new', '--no-sandbox', '--disable-gpu',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`,
      '--host-resolver-rules=MAP * ~NOTFOUND', 'about:blank',
    ], { stdio: 'ignore' });

    const done = async (err, value) => {
      try {
        if (dport) {
          try {
            const v = await (await fetch(`http://127.0.0.1:${dport}/json/version`)).json();
            const b = new WebSocket(v.webSocketDebuggerUrl);
            await new Promise((res, rej) => { b.addEventListener('open', res); b.addEventListener('error', rej); });
            b.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
            await sleep(400);
          } catch (_) {}
        }
      } finally {
        try { chrome.kill(); } catch (_) {}
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
      }
      err ? reject(err) : resolve(value);
    };

    let dport = null;
    (async () => {
      try {
        const portFile = path.join(profile, 'DevToolsActivePort');
        for (let i = 0; i < 100 && !dport; i++) {
          try { const first = fs.readFileSync(portFile, 'utf8').split('\n')[0]; if (/^\d+$/.test(first)) dport = Number(first); } catch (_) {}
          if (!dport) await sleep(100);
        }
        if (!dport) throw new Error('chrome never opened a devtools port - it did not start');
        let page = null;
        for (let i = 0; i < 80 && !page; i++) {
          try { const l = await (await fetch(`http://127.0.0.1:${dport}/json/list`)).json(); page = l.find((t) => t.type === 'page'); } catch (_) {}
          if (!page) await sleep(100);
        }
        if (!page) throw new Error('chrome started but exposed no page target');

        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('devtools websocket refused'))); });
        let id = 0; const waiting = new Map(); const events = [];
        ws.addEventListener('message', (ev) => {
          const m = JSON.parse(ev.data);
          if (m.id && waiting.has(m.id)) {
            const w = waiting.get(m.id); waiting.delete(m.id);
            m.error ? w.reject(new Error(JSON.stringify(m.error))) : w.resolve(m.result);
          } else if (m.method) events.push(m);
        });
        const send = (method, params) => new Promise((res, rej) => {
          const i = ++id; waiting.set(i, { resolve: res, reject: rej });
          ws.send(JSON.stringify({ id: i, method, params: params || {} }));
        });
        // The page asks the user to click before keys are heard, so the shim's own banner is
        // the only such text; nothing else needs a gesture.
        await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
        await send('Network.enable');
        await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
        const value = await fn({ send, events });
        try { ws.close(); } catch (_) {}
        await done(null, value);
      } catch (e) { await done(e); }
    })();
  });
}

// The canvas signature the page can compute itself: a 32-bit hash of the 128x128 RGBA
// bytes plus how many bytes are non-zero (a fully black frame would pass a hash check).
const CANVAS_EXPR = `(() => {
  const c = document.getElementById('fcx');
  if (!c) return { missing: true };
  const d = c.getContext('2d').getImageData(0, 0, 128, 128).data;
  let h = 5381, nz = 0;
  for (let i = 0; i < d.length; i++) { if (d[i]) nz++; h = ((h * 33) ^ d[i]) >>> 0; }
  return { hash: 'h' + h, pixels: nz, frame: typeof window.frame === 'number' ? window.frame : null };
})()`;

// Opens one exported document from file:// and samples its canvas. Returns what was seen so
// the checks can judge it; nothing is thrown for a page-level fact (a check should name it).
async function sampleExport(file) {
  return withChrome(async ({ send, events }) => {
    events.length = 0;
    const url = 'file:///' + path.resolve(file).replace(/\\/g, '/');
    await send('Page.navigate', { url });
    const samples = [];
    for (let i = 0; i < 8; i++) {
      await sleep(120);
      const r = await send('Runtime.evaluate', { expression: CANVAS_EXPR, returnByValue: true });
      samples.push(r.result.value);
    }
    const errors = [];
    for (const e of events) {
      if (e.method === 'Runtime.exceptionThrown') errors.push(`exception: ${e.params.exceptionDetails.text}`);
      else if (e.method === 'Runtime.consoleAPICalled' && (e.params.type === 'error' || e.params.type === 'assert')) {
        errors.push(`console.${e.params.type}: ` + (e.params.args || []).map((a) => a.value !== undefined ? a.value : a.description).join(' '));
      } else if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') errors.push(`log: ${e.params.entry.text}`);
    }
    const requests = events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
    const failures = events.filter((e) => e.method === 'Network.loadingFailed').map((e) => e.params.errorText);
    const warnings = events.filter((e) => e.method === 'Log.entryAdded' && e.params.entry.level !== 'error')
      .map((e) => e.params.entry.text);
    return { url, samples, errors, requests, failures, warnings };
  });
}

// ---------------------------------------------------------------------------
// 1. surface
// ---------------------------------------------------------------------------
check('surface', 'index.mjs exports exportHtml beside the other six operations', () => {
  assert(typeof sdk.exportHtml === 'function', 'exportHtml is not exported');
  const names = Object.keys(sdk).sort();
  assert(same(names, ['exportHtml', 'render', 'repair', 'run', 'test', 'trace', 'validate']), `exports ${names}`);
});

check('surface', 'one export is the version 1 envelope for its own operation', () => {
  const env = sdk.exportHtml(exportRequest(sourceOf(PONG)));
  assertEnvelope(env, 'export-html');
  assert(env.ok === true, `ok ${env.ok}: ${JSON.stringify(env.diagnostics)}`);
  assert(env.diagnostics.length === 0, 'a successful export carries diagnostics');
  assert(env.metrics.framesRequested === 0 && env.metrics.framesCompleted === 0 && env.metrics.operations === 0,
    `export executes no frames: ${JSON.stringify(env.metrics)}`);
  assert(same(JSON.parse(JSON.stringify(env)), env), 'the envelope is not JSON-stable');
});

check('surface', 'the result records the source and runtime identities', () => {
  const source = sourceOf(PONG);
  const env = sdk.exportHtml(exportRequest(source));
  const r = env.result;
  assert(same(Object.keys(r), ['capabilities', 'html', 'runtime', 'shipped', 'source']), `result keys ${Object.keys(r)}`);
  assert(r.source.sha256 === sha256(Buffer.from(source, 'utf8')), `source.sha256 ${r.source.sha256}`);
  assert(r.source.bytes === Buffer.byteLength(source, 'utf8'), `source.bytes ${r.source.bytes}`);
  assert(r.runtime.version === RUNTIME_VERSION, `runtime.version ${r.runtime.version} != ${RUNTIME_VERSION}`);
  assert(r.runtime.version === env.runtimeVersion, 'the result and the envelope name different runtimes');
  assert(same(r.runtime.files, ENGINE_FILES), `runtime.files ${JSON.stringify(r.runtime.files)}`);
  assert(r.shipped.page === 'index.html', `shipped.page ${r.shipped.page}`);
  assert(r.shipped.pageSha256 === sha256(REGIONS.page), 'shipped.pageSha256 does not name the page');
  assert(r.shipped.shimSha256 === sha256(REGIONS.shim), 'shipped.shimSha256 does not name the shim');
  assert(r.shipped.transpilerSha256 === sha256(REGIONS.transpiler), 'shipped.transpilerSha256 does not name the transpiler');
});

// ---------------------------------------------------------------------------
// 2. the wrapper is the page's exporter
// ---------------------------------------------------------------------------
check('shipped', 'the page transpiler is the cited mirror byte for byte', () => {
  // REGIONS.transpiler comes from the page normalized to LF (pageRegions), so normalize the
  // mirror the same way: git stores LF and a Windows checkout writes CRLF, and
  // transpile-embed-check.mjs (the rule's owner) ignores line endings for the same reason.
  // Measured 2026-12-15: raw CRLF mirror vs LF page failed this check on a CRLF worktree while
  // transpile-embed-check passed; normalized, 26/26 pass.
  const mirror = fs.readFileSync(MIRROR, 'utf8').replace(/\r\n/g, '\n');
  const t0 = mirror.indexOf('// <FC-TRANSPILE-BEGIN>');
  const t1 = mirror.indexOf('// <FC-TRANSPILE-END>', t0);
  assert(t0 >= 0 && t1 > t0, 'the mirror has no FC-TRANSPILE region');
  assert(mirror.slice(t0, t1) === REGIONS.transpiler,
    'index.html and spec/port/spike/transpile.mjs have drifted (transpile-embed-check.mjs is the owner of that rule)');
});

check('shipped', 'the document inlines the page shim verbatim', () => {
  const env = sdk.exportHtml(exportRequest(sourceOf(PONG)));
  const html = env.result.html.text;
  assert(html.includes(REGIONS.shim), 'the page shim is not inlined byte for byte');
  assert(sha256(REGIONS.shim) === env.result.shipped.shimSha256, 'the shipped shim id does not name the inlined shim');
});

await (async () => {
  const pong = sourceOf(PONG);
  const program = await pageProgram(pong);
  check('shipped', 'the embedded program is the shipped transpiler output', () => {
    const html = sdk.exportHtml(exportRequest(pong)).result.html.text;
    assert(html.includes(program), 'the page transpiler output is not the program in the document');
  });
  check('shipped', 'top-level state is hoisted to globals the shim can read', () => {
    const html = sdk.exportHtml(exportRequest(pong)).result.html.text;
    assert(/^var mode = "play";$/m.test(html), 'mode is not a global var, so the shim cannot dispatch screens');
    for (const name of ['mode', 'ball', 'score1']) {
      assert(!new RegExp(`^(let|const) ${name}\\b`, 'm').test(html), `top-level ${name} is not hoisted, so the shim cannot see it`);
    }
  });
})();

check('shipped', 'the document is one standalone page with no external reference', () => {
  const html = sdk.exportHtml(exportRequest(sourceOf(PONG))).result.html.text;
  assert(html.startsWith('<!doctype html>\n<html lang="en">'), 'the document head is not the shipped one');
  assert(html.includes('<canvas id="fcx" width="128" height="128"'), 'the 128x128 canvas is not the shipped one');
  assert(html.includes('Made with fc'), 'the shipped hint line is missing');
  const external = html.match(/https?:\/\//i) || html.match(/(?:src|href)\s*=\s*["']\/\//i) || html.match(/<link\b/i);
  assert(!external, `the document reaches outside itself: ${external && external[0]}`);
  assert((html.match(/<script\b/g) || []).length === 2, 'the document must carry exactly the shim and the program');
});

check('shipped', "the shim's documented no-ops are the inlined ones", () => {
  const html = sdk.exportHtml(exportRequest(sourceOf(UNSUPPORTED))).result.html.text;
  for (const name of ['set_tag', 'set_behavior', 'player_hits', 'broadcast', 'join_room']) {
    assert(html.includes(`'${name}'`), `${name} is not among the shim's no-ops`);
  }
  assert(html.includes('function safe(fn)'), 'the shim\'s per-frame guard is missing');
});

// ---------------------------------------------------------------------------
// 3. pins and determinism
// ---------------------------------------------------------------------------
check('pin', 'both pinned examples still export to their pinned bytes', () => {
  for (const file of [PONG, UNSUPPORTED]) {
    const pin = PINS[file];
    assert(pin, `no pin for ${file}`);
    const env = sdk.exportHtml(exportRequest(sourceOf(file)));
    assert(env.ok, `${file} does not export: ${JSON.stringify(env.diagnostics)}`);
    assert(env.result.source.sha256 === pin.sourceSha256, `${file}: source hash moved`);
    assert(env.result.html.sha256 === pin.htmlSha256, `${file}: html hash moved (${env.result.html.bytes} bytes, pinned ${pin.htmlBytes})`);
    assert(env.result.html.bytes === pin.htmlBytes, `${file}: html bytes ${env.result.html.bytes} != ${pin.htmlBytes}`);
    assert(env.result.shipped.shimSha256 === pin.shimSha256, `${file}: the shim moved`);
    assert(env.result.shipped.transpilerSha256 === pin.transpilerSha256, `${file}: the transpiler moved`);
  }
});

check('determinism', 'three exports of one source are byte-identical', () => {
  const text = canonText(sdk.exportHtml(exportRequest(sourceOf(PONG))));
  for (let i = 2; i <= 3; i++) {
    assert(canonText(sdk.exportHtml(exportRequest(sourceOf(PONG)))) === text, `export ${i} differs`);
  }
});

check('determinism', 'two CLI processes export the same document', () => {
  const request = canonText(exportRequest(sourceOf(PONG)));
  const a = oneDoc(cli(['export-html', '--json'], request));
  const b = oneDoc(cli(['export-html', '--json'], request));
  assert(a.result.html.sha256 === b.result.html.sha256, 'the two processes disagree');
  assert(a.result.html.text === b.result.html.text, 'the documents differ although their hashes agree');
});

// ---------------------------------------------------------------------------
// 4. the write boundary
// ---------------------------------------------------------------------------
check('write', 'no file is written unless the caller names one', () => {
  const before = fs.readdirSync(TMP).sort();
  const env = sdk.exportHtml(exportRequest(sourceOf(PONG)));
  assert(env.artifacts.length === 0, `artifacts ${JSON.stringify(env.artifacts)}`);
  const cliEnv = oneDoc(cli(['export-html', '--json'], canonText(exportRequest(sourceOf(PONG)))));
  assert(cliEnv.artifacts.length === 0, 'the CLI reported an artifact without --out');
  assert(same(fs.readdirSync(TMP).sort(), before), 'a file appeared where nothing was named');
});

check('write', 'a named path is written byte for byte and reported as one artifact', () => {
  const out = tmp('pong.html');
  const env = sdk.exportHtml(exportRequest(sourceOf(PONG)), { outputFile: out });
  assert(env.ok, `ok ${env.ok}: ${JSON.stringify(env.diagnostics)}`);
  assert(env.artifacts.length === 1 && env.artifacts[0].path === out, `artifacts ${JSON.stringify(env.artifacts)}`);
  const bytes = fs.readFileSync(out);
  assert(bytes.equals(Buffer.from(env.result.html.text, 'utf8')), 'the file is not result.html.text');
  assert(env.artifacts[0].sha256 === env.result.html.sha256, 'the artifact hash is not the document hash');
  assert(env.artifacts[0].sha256 === sha256(bytes), 'the artifact hash is not the file hash');
});

check('write', 'the CLI --out writes exactly the named file', () => {
  const out = tmp('pong-cli.html');
  const res = cli(['export-html', '--json', '--out', out], canonText(exportRequest(sourceOf(PONG))));
  assert(res.code === protocol.EXIT_CODES.ok, `exit ${res.code}: ${res.stdout}`);
  const doc = oneDoc(res);
  assert(doc.artifacts.length === 1 && doc.artifacts[0].path === out, `artifacts ${JSON.stringify(doc.artifacts)}`);
  assert(fs.readFileSync(out, 'utf8') === doc.result.html.text, 'the CLI file is not the envelope document');
});

check('write', 'an unwritable path is an error with the document still returned', () => {
  const out = path.join(TMP, 'no-such-dir', 'game.html');
  const env = sdk.exportHtml(exportRequest(sourceOf(PONG)), { outputFile: out });
  assert(env.ok === false, 'ok is true although the write failed');
  assert(env.diagnostics.length === 1 && env.diagnostics[0].code === 'fc.export.write', `diagnostics ${JSON.stringify(env.diagnostics)}`);
  assert(env.artifacts.length === 0, 'an artifact is reported for a failed write');
  assert(typeof env.result.html.text === 'string' && env.result.html.bytes > 0, 'the document was lost with the write');
});

// ---------------------------------------------------------------------------
// 5. refusals and the program the transpiler cannot take
// ---------------------------------------------------------------------------
function refuses(args, input, wanted) {
  const res = cli(args, input);
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'export-html');
  assert(doc.ok === false, 'a refused request must be ok:false');
  assert(doc.diagnostics[0].code === 'fc.request.invalid', `code ${doc.diagnostics[0].code}`);
  assert(doc.diagnostics[0].message.includes(wanted), `message ${JSON.stringify(doc.diagnostics[0].message)} does not name ${JSON.stringify(wanted)}`);
  return doc;
}

check('refusal', 'a missing source is refused by name', () => {
  refuses(['export-html', '--json'], JSON.stringify({ schemaVersion: '1', operation: 'export-html' }), 'source must be a non-empty string');
});

check('refusal', 'the schema version and the operation must match', () => {
  refuses(['export-html', '--json'], JSON.stringify({ schemaVersion: '2', operation: 'export-html', source: 'x is 1' }), 'schemaVersion must be "1"');
  refuses(['export-html', '--json'], JSON.stringify({ schemaVersion: '1', operation: 'run', source: 'x is 1' }), 'operation must be "export-html"');
});

check('refusal', 'an empty output path is refused, and --out applies to this command', () => {
  const env = sdk.exportHtml(exportRequest(sourceOf(PONG)), { outputFile: '' });
  assert(env.ok === false && env.diagnostics[0].code === 'fc.request.invalid', `diagnostics ${JSON.stringify(env.diagnostics)}`);
  const res = cli(['validate', '--json', '--out', tmp('x.html')], JSON.stringify({ schemaVersion: '1', operation: 'validate', source: 'x is 1' }));
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  assert(oneDoc(res).diagnostics[0].message.includes('applies to render and export-html only'), oneDoc(res).diagnostics[0].message);
});

check('build', 'an unknown console verb falls back the shipped way instead of failing', () => {
  // The transpiler's own documented fallback: a rarer verb is emitted as a labeled
  // comment, not dropped and not an error. Wrapping the page's exporter must keep that.
  const env = sdk.exportHtml(exportRequest('score is 0\nshapeshift the moon\nrun game with draw'));
  assert(env.ok === true, `ok ${env.ok}: ${JSON.stringify(env.diagnostics)}`);
  assert(env.result.html.text.includes('// shapeshift the moon') || env.result.html.text.includes('-- shapeshift the moon'),
    'the unknown verb is not carried into the document as the transpiler\'s labeled fallback');
});

// ---------------------------------------------------------------------------
// 6. the acceptance: headless open, canvas change, no network, no error
// ---------------------------------------------------------------------------
const OBSERVED = new Map();
for (const file of [PONG, UNSUPPORTED]) {
  const out = tmp(path.basename(file).replace(/\.fc$/, '.html'));
  sdk.exportHtml(exportRequest(sourceOf(file)), { outputFile: out });
  try {
    OBSERVED.set(file, await sampleExport(out));
  } catch (e) {
    if (e.noBrowser) {
      console.log('export: no Chrome/Chromium found - the headless half of this acceptance cannot be measured');
      console.log('        set CHROME=/path/to/chrome and run again');
      process.exit(2);
    }
    throw e;
  }
}

for (const file of [PONG, UNSUPPORTED]) {
  const seen = () => {
    const v = OBSERVED.get(file);
    assert(v, `${file} was never opened`);
    return v;
  };

  check('headless', `${file}: opens headlessly and throws no error`, () => {
    const v = seen();
    assert(v.samples.every((s) => s && !s.missing), 'the document has no #fcx canvas');
    assert(v.errors.length === 0, v.errors.join('; '));
    assert(v.failures.length === 0, `load failures: ${v.failures.join('; ')}`);
  });

  check('headless', `${file}: the canvas changes`, () => {
    const v = seen();
    const hashes = new Set(v.samples.map((s) => s.hash));
    assert(v.samples[0].pixels > 0, 'the first frame is blank');
    assert(hashes.size > 1, `the canvas never changed: ${[...hashes].join(',')}`);
    assert(typeof v.samples[0].frame === 'number' && v.samples.at(-1).frame > v.samples[0].frame,
      `the game loop did not advance (${v.samples.map((s) => s.frame).join(',')})`);
  });

  check('network', `${file}: needs no network`, () => {
    const v = seen();
    const remote = v.requests.filter((u) => !u.startsWith('file://'));
    assert(remote.length === 0, `the document requested ${remote.join(', ')}`);
    assert(v.requests.length === 1 && v.requests[0] === v.url, `requests ${JSON.stringify(v.requests)}`);
  });
}

// ---------------------------------------------------------------------------
// summary
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');

if (UPDATE) {
  const pins = {};
  for (const file of [PONG, UNSUPPORTED]) {
    const env = sdk.exportHtml(exportRequest(sourceOf(file)));
    if (!env.ok) { console.log(`cannot pin ${file}: ${JSON.stringify(env.diagnostics)}`); process.exit(1); }
    pins[file] = {
      sourceSha256: env.result.source.sha256,
      htmlSha256: env.result.html.sha256,
      htmlBytes: env.result.html.bytes,
      shimSha256: env.result.shipped.shimSha256,
      transpilerSha256: env.result.shipped.transpilerSha256,
    };
  }
  fs.writeFileSync(GOLDENS, JSON.stringify(pins, null, 2) + '\n');
  console.log(`wrote ${Object.keys(pins).length} export pins -> ${path.relative(ROOT, GOLDENS)}`);
  process.exit(0);
}

if (failed.length) {
  for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
}
// What was seen, one line per document, so the evidence file can quote the guard rather
// than a separate run.
for (const [file, v] of OBSERVED) {
  const hashes = new Set(v.samples.map((s) => s.hash));
  const frames = `${v.samples[0].frame}->${v.samples.at(-1).frame}`;
  const remote = v.requests.filter((u) => !u.startsWith('file://'));
  console.log(`  ${file}: frames ${frames}, ${hashes.size}/${v.samples.length} distinct canvas signatures, ` +
    `${v.requests.length} request(s) (${remote.length} remote), ${v.errors.length} error(s)`);
}
// The warnings the browser itself emits are recorded rather than judged: Chrome's
// getImageData advice is about this sampler, not about the exported game.
const warnings = [...OBSERVED.values()].flatMap((v) => v.warnings);
console.log(`export: ${results.length - failed.length}/${results.length} checks pass - ${counts}; ` +
  `${OBSERVED.size} documents opened in headless Chrome offline, ${warnings.length} browser warning(s)`);
process.exit(failed.length ? 1 : 0);
