// spec/sdk/render-test.mjs - the focused guard for the `render` operation (C2.3).
//
//   node spec/sdk/render-test.mjs
//
// Exit 0 only when every check passes. The row's acceptance, verbatim: "pinned draw
// hashes match current engine goldens; a repeated PNG is byte-identical." It proves both,
// plus the plan's unit wording: canonical draw operations first, a PNG as an optional
// artifact, and no network.
//
// The oracle is not the SDK. `engineFrames` below steps the repository's own engine
// (spec/port/spike/fc-core-record.mjs) directly, the same way the existing visual-golden
// harness collects frames, and the committed `render-goldens.json` was generated from it.
// A check therefore compares three facts: the engine's ops, the pinned hash, and render's
// output. `render` is checked against the engine rather than against itself.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as sdk from '../../sdk/index.mjs';
import * as protocol from '../../sdk/protocol.mjs';
import { rasterize } from '../../sdk/raster.mjs';
import { parse, Runtime, __CMDS, __step, __bindRT } from '../../spec/port/spike/fc-core-record.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CLI = path.join(ROOT, 'sdk', 'cli.mjs');
const RENDERS = path.join(HERE, 'renders');
const GOLDENS = JSON.parse(fs.readFileSync(path.join(HERE, 'render-goldens.json'), 'utf8'));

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
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const drawHashLocal = (ops) => sha256(Buffer.from(JSON.stringify(canonical(ops)), 'utf8'));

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

const sourceOf = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const renderRequest = (source, extra) => Object.assign({
  schemaVersion: '1', operation: 'render', source, seed: 0, frames: 1, events: [], targetFrame: 0,
}, extra || {});

// The engine oracle: the same direct stepping visual-golden.mjs does, but returning every
// frame's ops so a target frame can be compared. It is deliberately not the SDK path.
const mulberry32 = (a) => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function engineFrames(source, seed, frames) {
  const saved = Math.random;
  Math.random = mulberry32(seed);
  try {
    __CMDS.length = 0;
    const rt = new Runtime();
    rt.reset();
    __bindRT(rt);
    const out = [];
    const take = () => out.push(JSON.parse(JSON.stringify(__CMDS)));
    rt.exec(parse(source));
    take();
    for (let f = 1; f < frames && rt.gameLoop && !rt.stopped; f++) {
      __CMDS.length = 0;
      __step();
      take();
    }
    rt.stopped = true;
    __CMDS.length = 0;
    return out;
  } finally {
    Math.random = saved;
  }
}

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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-render-'));
const tmp = (name) => path.join(TMP, name);
const SHAPES = sourceOf('spec/sdk/renders/shapes.fc');
const FRAMES = sourceOf('spec/sdk/renders/frames.fc');

// ---------------------------------------------------------------------------
// 1. surface and envelope
// ---------------------------------------------------------------------------
check('surface', 'index.mjs exports render beside the other six operations', () => {
  assert(typeof sdk.render === 'function', 'render is not exported');
  const names = Object.keys(sdk).sort();
  assert(same(names, ['exportHtml', 'render', 'repair', 'run', 'test', 'trace', 'validate']), `exports ${names}`);
});

check('envelope', 'render returns the version 1 envelope with its own operation', () => {
  const env = sdk.render(renderRequest(SHAPES));
  assertEnvelope(env, 'render');
  assert(env.ok === true, canonText(env.diagnostics));
  assert(env.artifacts.length === 0, 'render without outputFile must not name an artifact');
  assert(typeof env.runtimeVersion === 'string' && env.runtimeVersion.length > 0, 'runtimeVersion is missing');
});

check('envelope', 'the draw operations are canonical and come before the hashes in meaning', () => {
  const env = sdk.render(renderRequest(SHAPES));
  const ops = env.result.drawOps;
  assert(Array.isArray(ops) && ops.length === 5, `ops ${canonText(ops)}`);
  assert(same(ops.map((o) => o.op), ['rect', 'rect', 'circle', 'line', 'text']), `ops ${canonText(ops)}`);
  assert(env.result.drawHash === drawHashLocal(ops), 'drawHash is not sha256 of the canonical ops');
  assert(env.result.targetFrame === 0 && env.result.reached === true, 'target frame is not reported');
  assert(env.metrics.operations === ops.length, `metrics.operations ${env.metrics.operations}`);
});

// ---------------------------------------------------------------------------
// 2. pinned draw hashes against the current engine goldens
// ---------------------------------------------------------------------------
for (const golden of GOLDENS.cases) {
  check('goldens', `${golden.name}: engine == pinned == render at frame ${golden.targetFrame}`, () => {
    const source = sourceOf(golden.file);
    const frames = engineFrames(source, golden.seed, golden.frames);
    const engineOps = frames[golden.targetFrame];
    assert(engineOps, `the engine produced only ${frames.length} frame(s)`);
    assert(drawHashLocal(engineOps) === golden.drawHash,
      `the engine drifted from the pinned hash: ${drawHashLocal(engineOps)} != ${golden.drawHash}`);
    const env = sdk.render({
      schemaVersion: '1', operation: 'render', source, seed: golden.seed,
      frames: golden.frames, events: [], targetFrame: golden.targetFrame,
    });
    assertEnvelope(env, 'render');
    assert(env.result.reached === true, canonText(env.diagnostics));
    assert(same(env.result.drawOps, engineOps), 'render\'s draw ops differ from the engine\'s');
    assert(env.result.drawHash === golden.drawHash, `render hash ${env.result.drawHash} != pinned ${golden.drawHash}`);
    assert(env.result.drawOps.length === golden.operations, `operations ${env.result.drawOps.length} != pinned ${golden.operations}`);
  });
}

// ---------------------------------------------------------------------------
// 3. target frame selection and reachability
// ---------------------------------------------------------------------------
check('frames', 'targetFrame selects that frame, not the last one', () => {
  const xs = [0, 1, 2, 3].map((targetFrame) => {
    const env = sdk.render(renderRequest(FRAMES, { frames: 4, targetFrame }));
    assert(env.ok, canonText(env.diagnostics));
    const rect = env.result.drawOps.find((o) => o.op === 'rect' && o.color === '#ff004d');
    assert(rect, `no moving rect at frame ${targetFrame}`);
    return rect.x;
  });
  assert(same(xs, [8, 12, 16, 20]), `rect x by frame ${canonText(xs)}`);
});

check('frames', 'a script with no game loop renders its setup frame', () => {
  const env = sdk.render(renderRequest('draw rect at 2, 2 size 4, 4 in green', { targetFrame: 0 }));
  assert(env.ok, canonText(env.diagnostics));
  assert(env.result.reached && env.result.drawOps.length === 1, `ops ${canonText(env.result.drawOps)}`);
});

check('frames', 'a target the program never reached is an error, not a blank PNG', () => {
  const env = sdk.render(renderRequest('score is 0', { frames: 3, targetFrame: 2 }));
  assert(env.ok === false, 'an unreached frame must fail');
  assert(env.result.reached === false, 'reached must be false');
  assert(env.result.drawOps.length === 0 && env.result.png === null, 'no artifact may be implied');
  const d = env.diagnostics.find((x) => x.code === 'fc.render.unreached');
  assert(d && d.severity === 'error', canonText(env.diagnostics));
  assert(/ran 1 frame\(s\)/.test(d.message), `message ${d.message}`);
});

for (const [name, targetFrame, frames] of [
  ['negative', -1, 1],
  ['equal to the budget', 1, 1],
  ['past the budget', 5, 4],
  ['fractional', 1.5, 4],
  ['a string', '0', 1],
]) {
  check('strict', `targetFrame ${name} is refused`, () => {
    const env = sdk.render(renderRequest(SHAPES, { frames, targetFrame }));
    assert(env.ok === false && env.diagnostics[0].code === 'fc.request.invalid', canonText(env.diagnostics));
    assert(env.diagnostics[0].message.includes('targetFrame must be an integer in 0..'), env.diagnostics[0].message);
  });
}

check('strict', 'an output path must be a non-empty string', () => {
  const env = sdk.render(renderRequest(SHAPES), { outputFile: '' });
  assert(env.ok === false && env.diagnostics[0].code === 'fc.request.invalid', canonText(env.diagnostics));
  assert(/outputFile must be a non-empty string/.test(env.diagnostics[0].message), env.diagnostics[0].message);
});

// ---------------------------------------------------------------------------
// 4. the PNG: a real 128x128 RGBA file, identical when repeated
// ---------------------------------------------------------------------------
check('png', 'the artifact is a real 128x128 RGBA PNG and is hashed', () => {
  const out = tmp('artifact.png');
  const env = sdk.render(renderRequest(SHAPES), { outputFile: out });
  assert(env.ok, canonText(env.diagnostics));
  assert(env.artifacts.length === 1 && env.artifacts[0].path === out, `artifacts ${canonText(env.artifacts)}`);
  const bytes = fs.readFileSync(out);
  assert(bytes.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'PNG signature');
  assert(bytes.readUInt32BE(16) === 128 && bytes.readUInt32BE(20) === 128, 'IHDR is not 128x128');
  assert(bytes[24] === 8 && bytes[25] === 6, 'not 8-bit RGBA');
  assert(env.artifacts[0].sha256 === sha256(bytes), 'artifact sha256 is not the file bytes');
  assert(env.result.png.sha256 === sha256(bytes), 'result.png.sha256 is not the file bytes');
});

check('png', 'a repeated PNG is byte-identical (library, two paths)', () => {
  const a = tmp('repeat-a.png');
  const b = tmp('repeat-b.png');
  const first = sdk.render(renderRequest(SHAPES), { outputFile: a });
  const second = sdk.render(renderRequest(SHAPES), { outputFile: b });
  assert(first.result.pixelHash === second.result.pixelHash, 'pixelHash differs');
  assert(fs.readFileSync(a).equals(fs.readFileSync(b)), 'PNG bytes differ between runs');
  assert(first.artifacts[0].sha256 === second.artifacts[0].sha256, 'artifact hashes differ');
});

check('png', 'a repeated PNG is byte-identical (two CLI processes)', () => {
  const a = tmp('cli-a.png');
  const b = tmp('cli-b.png');
  const request = canonText(renderRequest(SHAPES));
  const runA = cli(['render', '--json', '--out', a], request);
  const runB = cli(['render', '--json', '--out', b], request);
  assert(runA.code === 0 && runB.code === 0, `exits ${runA.code}/${runB.code}: ${runB.stderr}`);
  assert(fs.readFileSync(a).equals(fs.readFileSync(b)), 'CLI process runs wrote different bytes');
  const docA = oneDoc(runA);
  assertEnvelope(docA, 'render');
  assert(docA.artifacts[0].sha256 === sha256(fs.readFileSync(a)), 'CLI artifact hash differs');
});

check('png', 'pixels are the ops: a red rect lands where it was drawn', () => {
  const rgba = rasterize([{ op: 'rect', x: 0, y: 0, w: 2, h: 2, color: '#ff0000' }]);
  const at = (x, y) => Array.from(rgba.slice((y * 128 + x) * 4, (y * 128 + x) * 4 + 4));
  assert(same(at(0, 0), [255, 0, 0, 255]), `pixel (0,0) ${canonText(at(0, 0))}`);
  assert(same(at(1, 1), [255, 0, 0, 255]), `pixel (1,1) ${canonText(at(1, 1))}`);
  assert(same(at(2, 0), [0, 0, 0, 0]), `pixel (2,0) ${canonText(at(2, 0))}`);
});

check('png', 'the text raster uses the 3x5 glyph table', () => {
  const rgba = rasterize([{ op: 'text', text: 'A', x: 0, y: 0, color: '#ffffff' }]);
  const rows = [0b010, 0b101, 0b111, 0b101, 0b101];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      const set = !!(rows[y] & (1 << (2 - x)));
      const alpha = rgba[(y * 128 + x) * 4 + 3];
      assert((alpha === 255) === set, `glyph pixel (${x},${y}) alpha ${alpha}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 5. scenario pixelHash is now the rendered pixels of the same frame
// ---------------------------------------------------------------------------
check('scenario', 'pixelHash passes against render\'s hash and fails on a wrong one', () => {
  const rendered = sdk.render(renderRequest(SHAPES));
  const scenario = (hash) => ({
    schemaVersion: '1', operation: 'test', scenario: {
      schemaVersion: '1', source: SHAPES, seed: 0, frames: 1, events: [],
      assertions: [{ kind: 'pixelHash', sha256: hash }],
    },
  });
  const good = sdk.test(scenario(rendered.result.pixelHash));
  assert(good.ok, canonText(good.diagnostics));
  assert(good.result.assertions[0].actual === rendered.result.pixelHash, 'the assertion reports a different hash');

  const bad = sdk.test(scenario('0'.repeat(64)));
  assert(bad.ok === false, 'a wrong pixelHash must fail');
  assert(bad.diagnostics.some((d) => d.code === 'fc.assertion.failed'), canonText(bad.diagnostics));
  assert(!bad.diagnostics.some((d) => d.code === 'fc.assertion.unsupported'), 'pixelHash is still marked unsupported');
});

check('scenario', 'drawHash and render report one rule for the same frame', () => {
  const env = sdk.render(renderRequest(FRAMES, { frames: 4, targetFrame: 3 }));
  const scenario = {
    schemaVersion: '1', operation: 'test', scenario: {
      schemaVersion: '1', source: FRAMES, seed: 0, frames: 4, events: [],
      assertions: [{ kind: 'drawHash', sha256: env.result.drawHash }],
    },
  };
  const verdict = sdk.test(scenario);
  assert(verdict.ok, canonText(verdict.diagnostics));
});

// ---------------------------------------------------------------------------
// 6. CLI: stdin/file input, --out, the human view, refusals
// ---------------------------------------------------------------------------
check('cli', 'render --json prints one envelope and names no artifact without --out', () => {
  const res = cli(['render', '--json'], canonText(renderRequest(SHAPES)));
  assert(res.code === 0, `exit ${res.code}: ${res.stderr}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'render');
  assert(doc.result.drawHash === sdk.render(renderRequest(SHAPES)).result.drawHash, 'CLI and library disagree');
  assert(doc.artifacts.length === 0, 'an artifact is named without --out');
});

check('cli', 'render --out writes exactly the named file and reports it', () => {
  const out = tmp('cli-out.png');
  const res = cli(['render', '--json', '--out', out], canonText(renderRequest(SHAPES)));
  assert(res.code === 0, `exit ${res.code}: ${res.stderr}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'render');
  assert(doc.artifacts.length === 1 && doc.artifacts[0].path === out, `artifacts ${canonText(doc.artifacts)}`);
  assert(fs.existsSync(out), 'the named file was not written');
});

check('cli', 'the human view names the frame, the ops and the file', () => {
  const out = tmp('cli-human.png');
  const res = cli(['render', '--out', out], canonText(renderRequest(SHAPES)));
  assert(res.code === 0, `exit ${res.code}`);
  assert(/^render: ok - frames-exhausted, frame 0, 5 ops, wrote .*cli-human\.png$/m.test(res.stdout),
    `view ${JSON.stringify(res.stdout)}`);
});

check('cli', 'a target past the budget exits 2 with an envelope', () => {
  const res = cli(['render', '--json'], canonText(renderRequest(SHAPES, { frames: 1, targetFrame: 1 })));
  assert(res.code === protocol.EXIT_CODES.invalidRequest, `exit ${res.code}`);
  const doc = oneDoc(res);
  assertEnvelope(doc, 'render');
  assert(doc.diagnostics[0].code === 'fc.request.invalid', `code ${doc.diagnostics[0].code}`);
  assert(doc.diagnostics[0].message.includes('targetFrame must be an integer in 0..'), doc.diagnostics[0].message);
});

check('cli', 'an unreached target exits 1', () => {
  const res = cli(['render', '--json'], canonText(renderRequest('score is 0', { frames: 3, targetFrame: 2 })));
  assert(res.code === protocol.EXIT_CODES.assertionFailed, `exit ${res.code}`);
  const doc = oneDoc(res);
  assert(doc.ok === false && doc.result.reached === false, 'the verdict does not name the unreached frame');
});

check('cli', '--out is refused for another command, and a missing value is refused', () => {
  const validate = cli(['validate', '--json', '--out', tmp('x.png')], JSON.stringify({ schemaVersion: '1', operation: 'validate', source: 'x is 1' }));
  assert(validate.code === protocol.EXIT_CODES.invalidRequest, `exit ${validate.code}`);
  const doc = oneDoc(validate);
  assert(doc.diagnostics[0].message.includes('applies to render and export-html only'), doc.diagnostics[0].message);

  const missing = cli(['render', '--json', '--out'], canonText(renderRequest(SHAPES)));
  assert(missing.code === protocol.EXIT_CODES.invalidRequest, `exit ${missing.code}`);
  assert(oneDoc(missing).diagnostics[0].message.includes('--out needs a file path'), oneDoc(missing).diagnostics[0].message);
});

// ---------------------------------------------------------------------------
// 7. determinism and the write boundary
// ---------------------------------------------------------------------------
check('determinism', 'three renders of one request are byte-identical', () => {
  const text = canonText(sdk.render(renderRequest(FRAMES, { frames: 4, targetFrame: 2 })));
  for (let i = 2; i <= 3; i++) {
    assert(canonText(sdk.render(renderRequest(FRAMES, { frames: 4, targetFrame: 2 }))) === text, `run ${i} differs`);
  }
  const a = cli(['render', '--json'], canonText(renderRequest(FRAMES, { frames: 4, targetFrame: 2 })));
  const b = cli(['render', '--json'], canonText(renderRequest(FRAMES, { frames: 4, targetFrame: 2 })));
  assert(a.stdout === b.stdout, 'two CLI processes produced different envelopes');
});

check('safety', 'render without an output path performs no writes and no network', () => {
  const attempted = [];
  const WRITE_FNS = ['writeFileSync', 'writeFile', 'appendFileSync', 'appendFile', 'mkdirSync', 'mkdir',
    'rmSync', 'rm', 'unlinkSync', 'unlink', 'renameSync', 'rename', 'createWriteStream', 'openSync'];
  const saved = new Map();
  for (const name of WRITE_FNS) {
    if (typeof fs[name] !== 'function') continue;
    saved.set(name, fs[name]);
    fs[name] = (...args) => { attempted.push([name, String(args[0])]); throw new Error(`write attempted: ${name}`); };
  }
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (...args) => { attempted.push(['fetch', String(args[0])]); throw new Error('network attempted'); };
  let env;
  try { env = sdk.render(renderRequest(SHAPES)); } finally {
    for (const [name, original] of saved) fs[name] = original;
    globalThis.fetch = savedFetch;
  }
  assert(attempted.length === 0, `attempted: ${canonText(attempted)}`);
  assertEnvelope(env, 'render');
});

check('safety', 'the only file written is the one that was named', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'named-'));
  const out = path.join(dir, 'only.png');
  const attempted = [];
  const saved = fs.writeFileSync;
  fs.writeFileSync = (...args) => { attempted.push(String(args[0])); return saved(...args); };
  try { sdk.render(renderRequest(SHAPES), { outputFile: out }); } finally { fs.writeFileSync = saved; }
  assert(same(attempted, [out]), `writes ${canonText(attempted)}`);
  assert(same(fs.readdirSync(dir), ['only.png']), `dir ${canonText(fs.readdirSync(dir))}`);
});

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
const total = results.length;
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');
console.log(`render: ${total - failed.length}/${total} checks pass - ${counts}`);
process.exit(failed.length ? 1 : 0);
