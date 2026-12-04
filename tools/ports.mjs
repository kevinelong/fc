// ports.mjs — the one place a harness asks for an address.
//
// Why: every harness used to declare its own fixed port (app-api-e2e 8095/8096 and CDP 9336,
// share-e2e and a11y-check 8097, class-e2e 8098/8099). Two gate runs in one checkout therefore
// bound the same numbers, the second apid died with EADDRINUSE, and the run reported a red tree
// the tree did not have (measured 2026-12-03: `--strict` said `27 passed · 4 failed`, two of the
// four `EADDRINUSE ... 8095/8097`). A port is a resource the run owns, so the OS hands out a free
// one and the harness uses exactly that number.
//
// LEGACY_FIXED_PORTS is the only place the old literals survive, and only so
// tools/gate-parallel-test.mjs can assert no harness has started binding them again.
import net from 'net';

export const LEGACY_FIXED_PORTS = [8095, 8096, 8097, 9336];

// One port, bound and released. There is a small window between the release and the caller's own
// bind — that is what an ephemeral port is — but the window is per-run, not shared with another
// run the way a literal was.
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Several *distinct* ports in one go. They are held open together and released together, because
// asking twice in sequence can answer the same number — the first one is free again by then — and
// a harness that puts its API and its web server on one port fails for a reason it cannot see.
export async function freePorts(n) {
  const servers = await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  })));
  const ports = servers.map(s => s.address().port);
  await Promise.all(servers.map(s => new Promise(resolve => s.close(resolve))));
  return ports;
}
