// Starts the real server in its own process, so that a test sees if an
// error stops that process.

import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url));
const UPGRADE = [
  'Connection: Upgrade',
  'Upgrade: websocket',
  'Sec-WebSocket-Version: 13',
  'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
];

let staticDir: string;
let server: ChildProcess;
let port: number;

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const probe = createServer().on('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
}

beforeEach(async () => {
  staticDir = mkdtempSync(join(tmpdir(), 'sticky-heads-'));
  writeFileSync(join(staticDir, 'index.html'), 'the client');
  port = await freePort();
  server = spawn(process.execPath, ['--import', 'tsx', entry], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', STATIC_DIR: staticDir },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await new Promise<void>((done, fail) => {
    server.stdout!.on('data', (text) => String(text).includes('listens') && done());
    server.on('exit', () => fail(new Error('The server did not start.')));
    server.on('error', fail);
  });
}, 20_000);

afterEach(async () => {
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((done) => server.on('exit', done));
    server.kill('SIGKILL');
    await stopped;
  }
  rmSync(staticDir, { recursive: true, force: true });
});

// Writes the request to a raw socket, because a normal client changes the
// path. Gives the status, or null when the server closes with no answer.
function status(path: string, headers: string[] = ['Connection: close']): Promise<number | null> {
  return new Promise((done) => {
    let text = '';
    const socket = connect(port, '127.0.0.1');
    socket.write([`GET ${path} HTTP/1.1`, 'Host: localhost', ...headers, '', ''].join('\r\n'));
    socket.on('data', (data) => (text += data));
    socket.on('error', () => {});
    socket.on('close', () => done(text ? Number(text.split(' ')[1]) : null));
  });
}

async function expectHealthy(): Promise<void> {
  const res = await fetch(`http://127.0.0.1:${port}/api/health`);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true });
}

describe('HTTP server', () => {
  it('serves the client', async () => {
    expect(await status('/')).toBe(200);
    await expectHealthy();
  });

  it.each(['/%', '//', '/.proxy/%'])('answers 400 to the bad URL %s and continues', async (path) => {
    expect(await status(path)).toBe(400);
    await expectHealthy();
  });

  it.each(['/%', '//'])('answers 400 to an upgrade with the bad URL %s and continues', async (path) => {
    expect(await status(path, UPGRADE)).toBe(400);
    await expectHealthy();
  });

  // The root user can read each file, so the read does not fail for root.
  it.skipIf(process.getuid?.() === 0)('continues after a file read that fails', async () => {
    const file = join(staticDir, 'closed.txt');
    writeFileSync(file, 'text');
    chmodSync(file, 0o000);
    expect(await status('/closed.txt')).toBeNull();
    await expectHealthy();
  });
});
