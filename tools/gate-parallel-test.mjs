#!/usr/bin/env node
// gate-parallel-test — two gate runs in one checkout must not collide on a port or on apid/data.
//
// Why this exists: 2026-12-03, two `node tools/checks.mjs --strict` runs in one repository ran at
// once. Every harness declared its own fixed port and every apid-backed harness seeded
// apid/data/db.json, restoring its own backup afterwards, so the second run's apid died with
// EADDRINUSE or answered "401 not signed in" for the session it had just written. The 16:19 strict
// run reported `27 passed · 4 failed` on a tree that was green when run alone.
//
// A port and a data directory are resources a run owns. The harnesses now take both from the OS
// (tools/ports.mjs, APID_DATA_DIR); this asserts the two that used to collide can run beside each
// other, that neither run writes the shared apid/data, and that no harness has started binding a
// literal port again. All three cases fail at the base commit.
//
//   node tools/gate-parallel-test.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LEGACY_FIXED_PORTS } from './ports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APID_DATA = path.join(ROOT, 'apid', 'data');
const DB = path.join(APID_DATA, 'db.json');

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  — ' + detail}`);
};

const run = (args) => new Promise(resolve => {
  const child = spawn(process.execPath, args, { cwd: ROOT });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('close', code => resolve({ code, out, what: args.join(' ') }));
});

const statDb = () => {
  if (!fs.existsSync(DB)) return null;
  const s = fs.statSync(DB);
  return { size: s.size, at: s.mtimeMs };
};

// ---- the experiment: both gate runs start at the same time -------------------
// `--only app-api` drives the real apid + Chrome, `--only share` drives apid alone. They collide
// only if they share something, so starting them together is the experiment, not a convenience.
const before = statDb();
const [appApi, share] = await Promise.all([
  run(['tools/checks.mjs', '--only', 'app-api']),
  run(['tools/checks.mjs', '--only', 'share']),
]);
const after = statDb();

// ---- case 1 -------------------------------------------------------------------
const eaddr = /\bEADDRINUSE\b/.test(appApi.out + share.out);
const tail = r => r.out.split(/\r?\n/).filter(l => l.trim()).slice(-6).join(' | ');
check('two concurrent gates do not share a listening port',
  appApi.code === 0 && share.code === 0 && !eaddr,
  [`${appApi.what}: exit ${appApi.code}`, `${share.what}: exit ${share.code}`,
    eaddr && 'EADDRINUSE in the output',
    appApi.code !== 0 && 'app-api: ' + tail(appApi),
    share.code !== 0 && 'share: ' + tail(share)].filter(Boolean).join(' · '));

// ---- case 2 -------------------------------------------------------------------
// Each run names the apid data directory it took; the gate echoes that line as
// `apid data: <path> (<check>)`, and a harness prints `apid data: <path>` when run directly.
const dataPaths = (out) => [...new Set([...out.matchAll(/^apid data: (.+)$/gm)]
  .map(m => m[1].replace(/\s+\([\w-]+\)$/, '').trim()))];
const aPaths = dataPaths(appApi.out), bPaths = dataPaths(share.out);
const same = aPaths[0] === bPaths[0];
const shared = [aPaths[0], bPaths[0]].includes(APID_DATA);
check('a concurrent gate gets its own apid data directory',
  aPaths.length === 1 && bPaths.length === 1 && !same && !shared && JSON.stringify(before) === JSON.stringify(after),
  [`app-api data: ${aPaths.join(', ') || '(none named)'}`,
    `share data: ${bPaths.join(', ') || '(none named)'}`,
    same && 'the two runs share a directory',
    shared && `a run used ${APID_DATA}`,
    JSON.stringify(before) !== JSON.stringify(after) && 'apid/data/db.json changed under the runs'].filter(Boolean).join(' · '));

// ---- case 3 -------------------------------------------------------------------
// The literals the harnesses used to bind live in tools/ports.mjs, which hands out ports; if one
// reappears in a harness it is a fixed port again, whatever the harness does with it.
const owners = [
  ...fs.readdirSync(path.join(ROOT, 'tools')).filter(f => /\.(mjs|cjs)$/.test(f)).map(f => path.join('tools', f)),
  ...fs.readdirSync(path.join(ROOT, 'apid')).filter(f => /\.(js|mjs|cjs)$/.test(f)).map(f => path.join('apid', f)),
];
const offender = owners.filter(rel => rel !== path.join('tools', 'ports.mjs')
  && LEGACY_FIXED_PORTS.some(n => new RegExp(`\\b${n}\\b`).test(fs.readFileSync(path.join(ROOT, rel), 'utf8'))));
check('no harness binds a fixed port', offender.length === 0, `fixed port in ${offender.join(', ')}`);

const failed = results.filter(r => !r.ok).length;
console.log(`\ngate-parallel: ${results.length - failed}/${results.length} cases pass`);
process.exit(failed ? 1 : 0);
