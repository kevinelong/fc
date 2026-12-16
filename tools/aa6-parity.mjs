#!/usr/bin/env node
// tools/aa6-parity.mjs - AA6 acceptance guard.
//
// Two facts are measured, not asserted by hand:
//
//   1. The standalone export of an fc program that carries imported art and audio
//      (`tools/aa-parity/alien-alley-slice.fc`) embeds those bytes, opens as a
//      single file:// document with no network, and its first canvas frame hashes
//      identically to the same program's first frame in the editor (raw RGBA
//      SHA-256, the visual-golden rule).
//   2. The fc Alien Alley slice screenshot (320x200) is compared against the
//      sibling Alien Alley repo's rust/shots and fidelity/original captures,
//      downscaled to 320x200 with nearest-neighbour exactly as aa/docs/FIDELITY.md
//      describes. Every capture is listed with exact pixels, differing pixels,
//      max/mean channel delta, differing bounding box and how many pixels exceed
//      23 levels (the DOSBox 6-bit palette floor), so the differences are measured.
//
//   node tools/aa6-parity.mjs
//   AA_HOME=C:/Users/kevin/aa node tools/aa6-parity.mjs
//
// Exits 0 when every check passes, 2 when Chrome or the aa reference captures are
// unavailable (a missing prerequisite, not a pass), 1 on a failed check.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { exportHtml } from '../sdk/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = path.join(ROOT, 'tools', 'aa-parity', 'alien-alley-slice.fc');
const SHOT_OUT = path.join(ROOT, 'tools', 'aa-parity', 'alien-alley-slice.png');
// The reference captures live beside the main checkout (<hw>/aa). A plan worktree
// sits under <repo>-work/<row>, so ROOT/.. is not <hw> there; walk up from ROOT's
// parent until a sibling `aa` directory is found.
function findAaHome(root) {
  let dir = path.resolve(root, '..');
  for (let i = 0; i < 4; i++) {
    const candidate = path.join(dir, 'aa');
    if (fs.existsSync(candidate)) return candidate;
    const up = path.resolve(dir, '..');
    if (up === dir) break;
    dir = up;
  }
  return path.resolve(root, '..', 'aa');
}
const AA_HOME = process.env.AA_HOME || findAaHome(ROOT);
const { findChrome } = createRequire(import.meta.url)('./chrome-path.cjs');
const CHROME = process.env.CHROME || findChrome();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const results = [];
function check(group, name, fn) {
  try { fn(); results.push({ group, name, ok: true }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.message ? e.message : String(e) }); }
}
function assert(cond, message) { if (!cond) throw new Error(message); }

// ---------------------------------------------------------------------------
// minimal PNG decoder (8-bit, non-interlaced; types 0/2/3/4/6) - the reference
// captures are palette (DOSBox) and RGBA/RGB (Rust/HTML/Chrome canvas) PNGs.
// ---------------------------------------------------------------------------
function decodePng(buf) {
  assert(buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG', 'not a PNG');
  let pos = 8, ihdr = null, plte = null, trns = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), bit: data[8], ctype: data[9], interlace: data[12] };
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  assert(ihdr, 'PNG has no IHDR');
  assert(ihdr.bit === 8 && ihdr.interlace === 0, `unsupported PNG (bit ${ihdr.bit}, interlace ${ihdr.interlace})`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ihdr.ctype];
  assert(channels, `unsupported PNG colour type ${ihdr.ctype}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const { width, height } = ihdr;
  const stride = width * channels;
  let prev = Buffer.alloc(stride);
  let rp = 0;
  const out = Buffer.alloc(width * height * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const row = Buffer.from(raw.subarray(rp, rp + stride));
    rp += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      if (filter === 1) row[i] = (row[i] + a) & 255;
      else if (filter === 2) row[i] = (row[i] + b) & 255;
      else if (filter === 3) row[i] = (row[i] + ((a + b) >> 1)) & 255;
      else if (filter === 4) row[i] = (row[i] + paeth(a, b, c)) & 255;
      else assert(filter === 0, `unknown PNG filter ${filter}`);
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (ihdr.ctype === 6) { out[o] = row[x * 4]; out[o + 1] = row[x * 4 + 1]; out[o + 2] = row[x * 4 + 2]; out[o + 3] = row[x * 4 + 3]; }
      else if (ihdr.ctype === 2) { out[o] = row[x * 3]; out[o + 1] = row[x * 3 + 1]; out[o + 2] = row[x * 3 + 2]; out[o + 3] = 255; }
      else if (ihdr.ctype === 0) { out[o] = out[o + 1] = out[o + 2] = row[x]; out[o + 3] = 255; }
      else if (ihdr.ctype === 4) { out[o] = out[o + 1] = out[o + 2] = row[x * 2]; out[o + 3] = row[x * 2 + 1]; }
      else {
        const idx = row[x];
        out[o] = plte[idx * 3]; out[o + 1] = plte[idx * 3 + 1]; out[o + 2] = plte[idx * 3 + 2];
        out[o + 3] = (trns && idx < trns.length) ? trns[idx] : 255;
      }
    }
    prev = row;
  }
  return { width, height, data: out };
}

function hasAlpha(img) {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 255) return true;
  return false;
}

// nearest-neighbour resize to the 320x200 reference frame, as FIDELITY.md does
function at320x200(img) {
  if (img.width === 320 && img.height === 200) return img;
  const out = Buffer.alloc(320 * 200 * 4);
  const alpha = hasAlpha(img);
  for (let y = 0; y < 200; y++) {
    const sy = Math.floor((y * img.height) / 200);
    for (let x = 0; x < 320; x++) {
      const sx = Math.floor((x * img.width) / 320);
      const s = (sy * img.width + sx) * 4, d = (y * 320 + x) * 4;
      out[d] = img.data[s]; out[d + 1] = img.data[s + 1]; out[d + 2] = img.data[s + 2];
      out[d + 3] = alpha ? img.data[s + 3] : 255;
    }
  }
  return { width: 320, height: 200, data: out };
}

function comparePixels(a, b) {
  assert(a.width === b.width && a.height === b.height, `size mismatch ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  const total = a.width * a.height;
  let exact = 0, diff = 0, maxDelta = 0, sum = 0, over23 = 0;
  let bx0 = a.width, by0 = a.height, bx1 = -1, by1 = -1;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      const dr = Math.abs(a.data[i] - b.data[i]);
      const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
      const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
      sum += dr + dg + db;
      const m = Math.max(dr, dg, db);
      if (m === 0) exact++;
      else {
        diff++;
        if (m > 23) over23++;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
        if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
      if (m > maxDelta) maxDelta = m;
    }
  }
  return {
    total, exact, diff, maxDelta, over23,
    meanDelta: sum / (total * 3),
    exactPct: (exact / total) * 100,
    bbox: diff ? [bx0, by0, bx1, by1] : null,
  };
}

const rgbaHash = (img) => sha256(Buffer.from(img.data));

// ---------------------------------------------------------------------------
// headless Chrome via playwright-core (the harness visual-golden.cjs uses),
// with every non-file request aborted so the document needs no server.
// ---------------------------------------------------------------------------
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright-core')); }
catch (e) {
  if (e && e.code === 'MODULE_NOT_FOUND') {
    console.log('aa6-parity: playwright-core is not installed (npm i playwright-core in the repo root)');
    process.exit(2);
  }
  throw e;
}

async function openAndSample(browser, url, sel, label) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const errors = [], requests = [], failures = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'assert') errors.push('console.' + m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('exception: ' + (e && e.message ? e.message : String(e))));
  page.on('request', (r) => requests.push(r.url()));
  page.on('requestfailed', (r) => failures.push(r.url() + ' ' + ((r.failure() && r.failure().errorText) || 'failed')));
  await page.route('**', (route) => (route.request().url().startsWith('file:') ? route.continue() : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const snap = (withPng) => page.evaluate(({ sel, withPng }) => {
    const c = document.querySelector(sel);
    if (!c) return { missing: true };
    const g = c.getContext('2d');
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let nz = 0, h = 5381;
    for (let i = 0; i < d.length; i++) { if (d[i]) nz++; h = ((h * 33) ^ d[i]) >>> 0; }
    const out = { width: c.width, height: c.height, nonZero: nz, hash: 'h' + h,
      frame: typeof window.frame === 'number' ? window.frame : null,
      audioLog: Array.isArray(window.fcAudioLog) ? window.fcAudioLog.slice() : null };
    if (withPng) out.png = c.toDataURL('image/png');
    return out;
  }, { sel, withPng });
  try {
    let last = null, final = null;
    for (let i = 0; i < 120; i++) {
      await sleep(150);
      let s = null;
      try { s = await snap(false); } catch (_) {}
      if (s && !s.missing && s.width === 320 && s.height === 200 && s.nonZero > 0) {
        if (last && last.hash === s.hash && last.width === s.width && last.height === s.height) {
          await sleep(150);
          const again = await snap(true);
          if (again && again.hash === s.hash) { final = again; break; }
        }
        last = s;
      }
    }
    if (!final) throw new Error(label + ' never produced a stable 320x200 canvas');
    return { ...final, errors, requests, failures, url };
  } finally {
    await page.close();
  }
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------
const source = fs.readFileSync(FIXTURE, 'utf8');
const imageDecl = source.match(/^[ \t]*image[ \t]+"([^"]+)"[ \t]+is[ \t]+"([^"]+)"/m);
const audioDecls = [...source.matchAll(/^[ \t]*(music|sample)[ \t]+"([^"]+)"[ \t]+is[ \t]+"([^"]+)"/gm)].map((m) => ({ kind: m[1], name: m[2], src: m[3] }));
const titlePng = Buffer.from(imageDecl[2].split(',').pop(), 'base64');
const titleImg = decodePng(titlePng);
const expectedTitle = at320x200(titleImg);

const env = exportHtml({ schemaVersion: '1', operation: 'export-html', source });
const html = env.result.html.text;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-aa6-export-'));
const exportFile = path.join(TMP, 'alien-alley-slice.html');
fs.writeFileSync(exportFile, html);

const refs = [
  { id: 'rust/shots/title.png', file: 'rust/shots/title.png', screen: 'title' },
  { id: 'fidelity/original/html-title.png', file: 'fidelity/original/html-title.png', screen: 'title' },
  { id: 'fidelity/original/dos-now.png', file: 'fidelity/original/dos-now.png', screen: 'title' },
  { id: 'rust/shots/play.png', file: 'rust/shots/play.png', screen: 'play' },
  { id: 'fidelity/original/rust-play-320.png', file: 'fidelity/original/rust-play-320.png', screen: 'play' },
  { id: 'fidelity/original/html-play.png', file: 'fidelity/original/html-play.png', screen: 'play' },
  { id: 'fidelity/original/dos-playA.png', file: 'fidelity/original/dos-playA.png', screen: 'play' },
  { id: 'fidelity/original/dos-playB.png', file: 'fidelity/original/dos-playB.png', screen: 'play' },
];

let exported = null, inEditor = null, fcImg = null;
if (!CHROME) {
  console.log('aa6-parity: no Chrome/Chromium found - set CHROME=/path/to/chrome');
  process.exit(2);
}
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND', '--autoplay-policy=no-user-gesture-required'],
});
try {
  exported = await openAndSample(browser, 'file:///' + exportFile.replace(/\\/g, '/'), '#fcx', 'export');
  const inEdCode = encodeURIComponent(Buffer.from(source, 'utf8').toString('base64'));
  const inEdUrl = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?code=' + inEdCode;
  inEditor = await openAndSample(browser, inEdUrl, '#screen', 'editor');
} catch (e) {
  console.error('aa6-parity: browser check failed: ' + e.message);
  process.exit(1);
} finally {
  await browser.close();
}
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}

fcImg = decodePng(Buffer.from(exported.png.split(',')[1], 'base64'));
const inEdImg = decodePng(Buffer.from(inEditor.png.split(',')[1], 'base64'));
const fcSha = rgbaHash(fcImg);
const inEdSha = rgbaHash(inEdImg);

// keep one fc screenshot in the fixture directory when it is not there yet
if (!fs.existsSync(SHOT_OUT)) {
  fs.writeFileSync(SHOT_OUT, Buffer.from(exported.png.split(',')[1], 'base64'));
}

check('export', 'the envelope is ok and the document is one standalone page', () => {
  assert(env.ok === true, 'export failed: ' + JSON.stringify(env.diagnostics));
  assert((html.match(/<script\b/g) || []).length === 2, 'expected exactly two inline script blocks');
  assert(!/<link\b/i.test(html), 'document carries a <link> element');
  assert(!/https?:\/\//i.test(html), 'document references an http(s) URL');
  assert(!/(?:src|href)\s*=\s*["']\/\//i.test(html), 'document references a protocol-relative URL');
});

check('assets', 'the imported image and both audio files are embedded byte for byte', () => {
  assert(html.includes(imageDecl[2]), 'the image data URI is not in the exported document');
  assert(audioDecls.length === 2, `expected music + sample, found ${audioDecls.length}`);
  for (const a of audioDecls) assert(html.includes(a.src), `${a.kind} "${a.name}" data URI is not in the exported document`);
  assert(html.length > 900000, `exported document is only ${html.length} bytes; assets not embedded?`);
});

check('browser', 'the exported page opens offline with no error and no network', () => {
  assert(exported.width === 320 && exported.height === 200, `canvas ${exported.width}x${exported.height}`);
  assert(exported.errors.length === 0, exported.errors.join('; '));
  assert(exported.failures.length === 0, 'load failures: ' + exported.failures.join('; '));
  const remote = exported.requests.filter((u) => !u.startsWith('file://'));
  assert(remote.length === 0, 'requested ' + remote.join(', '));
  assert(exported.requests.length === 1 && exported.requests[0] === exported.url, 'requests ' + JSON.stringify(exported.requests));
});

check('parity', 'exported first frame == in-editor first frame (raw RGBA SHA-256)', () => {
  assert(fcSha === inEdSha, `hash mismatch: exported ${fcSha} vs editor ${inEdSha}`);
});

check('parity', 'exported first frame is the imported title art pixel for pixel', () => {
  assert(fcImg.width === 320 && fcImg.height === 200, `frame ${fcImg.width}x${fcImg.height}`);
  const m = comparePixels(fcImg, expectedTitle);
  assert(m.exact === m.total, `${m.diff} of ${m.total} pixels differ from the embedded title.png (max ${m.maxDelta})`);
});

check('audio', 'the exported page decodes and plays the embedded files and the editor agrees', () => {
  const a = exported.audioLog || [], b = inEditor.audioLog || [];
  assert(a.includes('sound:explode'), `exported audio log ${JSON.stringify(a)} has no sound:explode`);
  assert(a.includes('music:alienend'), `exported audio log ${JSON.stringify(a)} has no music:alienend`);
  assert(JSON.stringify(a) === JSON.stringify(b), `exported ${JSON.stringify(a)} != editor ${JSON.stringify(b)}`);
});

// ---------------------------------------------------------------------------
// the 1994 frame comparison at 320x200
// ---------------------------------------------------------------------------
if (!fs.existsSync(AA_HOME)) {
  console.log(`aa6-parity: reference captures not found at ${AA_HOME} (set AA_HOME=/path/to/aa)`);
  console.log(`aa6-parity: self-contained checks still ran: ${results.filter(r => r.ok).length}/${results.length}`);
  process.exit(2);
}

const comparisons = [];
for (const ref of refs) {
  const file = path.join(AA_HOME, ref.file);
  if (!fs.existsSync(file)) { comparisons.push({ ...ref, missing: true }); continue; }
  const raw = decodePng(fs.readFileSync(file));
  const norm = at320x200(raw);
  const m = comparePixels(fcImg, norm);
  comparisons.push({ ...ref, srcW: raw.width, srcH: raw.height, m });
}

// The title-screen references are the same screen as the slice; play references
// are a different screen (their differences are expected to be structural).
for (const c of comparisons.filter((x) => x.screen === 'title')) {
  check('capture', `${c.id} (${c.srcW}x${c.srcH} -> 320x200)`, () => {
    assert(!c.missing, 'file missing: ' + c.file);
    if (c.id === 'fidelity/original/dos-now.png') {
      assert(c.m.over23 === 0, `${c.m.over23} pixels differ by more than 23 levels from the 1994 capture`);
      assert(c.m.maxDelta <= 23, `max channel delta ${c.m.maxDelta} exceeds the 23-level DOSBox palette floor`);
      assert(c.m.meanDelta < 5, `mean channel delta ${c.m.meanDelta.toFixed(2)} is too large for a palette-only difference`);
    } else if (c.id === 'fidelity/original/html-title.png') {
      assert(c.m.exactPct > 95, `only ${c.m.exactPct.toFixed(2)}% exact`);
      assert(c.m.bbox && c.m.bbox[1] >= 170, `differences are outside the bottom hint band: ${JSON.stringify(c.m.bbox)}`);
    } else if (c.id === 'rust/shots/title.png') {
      assert(c.m.exactPct > 98, `only ${c.m.exactPct.toFixed(2)}% exact`);
      assert(c.m.bbox && c.m.bbox[1] >= 170, `differences are outside the bottom hint band: ${JSON.stringify(c.m.bbox)}`);
    }
  });
}

for (const c of comparisons.filter((x) => x.screen === 'play')) {
  check('capture', `${c.id} is a different screen and is listed, not hidden`, () => {
    assert(!c.missing, 'file missing: ' + c.file);
    assert(c.m.meanDelta > 10, `title slice apparently matches the play capture (mean ${c.m.meanDelta.toFixed(2)})`);
  });
}

// print the comparison table after the checks
const failed = results.filter((r) => !r.ok);
console.log(`\nexported document: ${env.result.html.bytes} bytes  sha256 ${env.result.html.sha256}`);
console.log(`embedded assets: image ${imageDecl[1]} (${titlePng.length} bytes), ` + audioDecls.map((a) => `${a.kind} ${a.name} (${Buffer.from(a.src.split(',').pop(), 'base64').length} bytes)`).join(', '));
console.log(`\nfc Alien Alley slice: ${fcImg.width}x${fcImg.height}  RGBA sha256 ${fcSha}`);
console.log(`in-editor first frame: ${inEdImg.width}x${inEdImg.height}  RGBA sha256 ${inEdSha}`);
console.log(`\nreference captures at 320x200 (nearest-neighbour downscale), compared with the fc slice:`);
console.log('  capture'.padEnd(44) + 'src'.padEnd(11) + 'exact px'.padEnd(22) + 'max'.padEnd(5) + 'mean'.padEnd(7) + '>23px'.padEnd(8) + 'bbox');
for (const c of comparisons) {
  if (c.missing) { console.log('  ' + c.id.padEnd(42) + 'MISSING'); continue; }
  const m = c.m;
  console.log('  ' + c.id.padEnd(42) + `${c.srcW}x${c.srcH}`.padEnd(11) +
    `${m.exact}/${m.total} ${m.exactPct.toFixed(2)}%`.padEnd(22) +
    String(m.maxDelta).padEnd(5) + m.meanDelta.toFixed(2).padEnd(7) +
    String(m.over23).padEnd(8) + (m.bbox ? '[' + m.bbox.join(',') + ']' : '-') +
    (c.screen === 'play' ? '  (different screen)' : ''));
}
if (failed.length) {
  for (const f of failed) console.log(`FAIL ${f.group}/${f.name}: ${f.error}`);
}
const groups = [...new Set(results.map((r) => r.group))];
const counts = groups.map((g) => `${results.filter((r) => r.group === g).length} ${g}`).join(', ');
console.log(`\naa6-parity: ${results.length - failed.length}/${results.length} checks pass - ${counts}`);
process.exit(failed.length ? 1 : 0);
