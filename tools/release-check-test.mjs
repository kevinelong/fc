#!/usr/bin/env node
// release-check-test.mjs - release-check must authenticate its GitHub request.
//
// Why: api.github.com rate-limits unauthenticated requests to 60/hour per IP. On
// 2026-12-14 the gate failed release-check with `GitHub answered 403` while the release
// was readable through `gh`, and the whole row was blocked on that transient answer.
// A local server that answers 403 without a Bearer token is the known-bad case: the old
// unauthenticated fetch fails it, the fixed script passes it.
//
//   node tools/release-check-test.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_CODE = Number(
  fs.readFileSync(path.join(ROOT, 'fc-version.js'), 'utf8').match(/"versionCode"\s*:\s*(\d+)/)[1],
);
const TOKEN = 'test-token';

const server = http.createServer((req, res) => {
  if (req.url !== '/repos/kevinelong/fc-releases/releases/latest') {
    res.writeHead(404); res.end('{}'); return;
  }
  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    res.writeHead(403, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'API rate limit exceeded' }));
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ tag_name: `v1.0.3-${VERSION_CODE}` }));
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// spawn, not spawnSync: the local server lives in this process, so a blocking spawn
// would deadlock the event loop the child's HTTP request needs answered.
function run(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'release-check.mjs')], {
      cwd: ROOT, env: { ...process.env, FC_RELEASE_API_BASE: base, ...env },
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', reject);
    child.on('close', status => resolve({ status, stdout, stderr }));
  });
}

let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  - ' + detail : ''}`);
  if (!ok) failures++;
};

try {
  // Case 1 (fixed): a token in the environment is sent, the 403-only-unauth server answers.
  const authed = await run({ GITHUB_TOKEN: TOKEN, GH_TOKEN: '' });
  check('a bearer token from GITHUB_TOKEN reads the release (9/9)',
    authed.status === 0 && /9\/9 release checks pass/.test(authed.stdout),
    (authed.stdout + authed.stderr).split('\n').slice(-4).join(' | '));

  // Case 2 (known-bad): no token and no gh CLI means an unauthenticated request, which the
  // server answers 403 - the script must report the failure rather than call it green.
  const anon = await run({ GITHUB_TOKEN: '', GH_TOKEN: '', PATH: '' });
  check('without a token the 403 is reported as a failure (7/8, exit 1)',
    anon.status === 1 && /7\/8 release checks pass/.test(anon.stdout) && /GitHub answered 403/.test(anon.stdout),
    (anon.stdout + anon.stderr).split('\n').slice(-4).join(' | '));
} finally {
  server.close();
}

console.log(`\n${failures ? 0 : 2}/2 release-check cases pass`);
process.exitCode = failures ? 1 : 0;
