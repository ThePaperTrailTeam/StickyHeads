// The HTTP server. It serves the built client, the token exchange, a health
// check, and the WebSocket of the game.

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Auth } from './auth.js';
import { Hub } from './hub.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const clientId = process.env.DISCORD_CLIENT_ID ?? '';
const clientSecret = process.env.DISCORD_CLIENT_SECRET ?? '';
const allowDevLogin = process.env.ALLOW_DEV_LOGIN === '1';
const here = fileURLToPath(new URL('.', import.meta.url));
const staticDir = resolve(process.env.STATIC_DIR ?? findClientDist());

function findClientDist(): string {
  // From server/src/ when run with tsx, and from server/dist/ when built.
  for (const up of ['../../client/dist']) {
    const dir = resolve(here, up);
    if (existsSync(dir)) return dir;
  }
  return resolve(here, '../../client/dist');
}

if (!clientSecret) console.warn('DISCORD_CLIENT_SECRET is empty. The Discord login does not work.');
if (allowDevLogin) console.warn('ALLOW_DEV_LOGIN is on. Do not use this on a public server.');

const auth = new Auth({ clientId, clientSecret, allowDevLogin });
const hub = new Hub((token) => auth.identify(token));
setInterval(() => hub.tick(), 1000).unref();

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

// Discord sends requests through its proxy. A request can still start with
// "/.proxy" when it comes from a local test, so remove that part.
// The result is null when the URL is not valid. An error that goes out of a
// request handler stops the process, so this function does not throw.
function routePath(req: IncomingMessage): string | null {
  let path: string;
  try {
    path = new URL(req.url ?? '/', 'http://x').pathname;
    decodeURIComponent(path);
  } catch {
    return null;
  }
  return path.startsWith('/.proxy/') ? path.slice('/.proxy'.length) : path;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage, limit = 8192): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error('too large');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function token(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = JSON.parse(await readBody(req)) as { code?: unknown };
    if (typeof body.code !== 'string' || body.code.length > 512) {
      sendJson(res, 400, { error: 'bad_code' });
      return;
    }
    const accessToken = await auth.exchangeCode(body.code);
    if (!accessToken) {
      sendJson(res, 401, { error: 'exchange_failed' });
      return;
    }
    sendJson(res, 200, { access_token: accessToken });
  } catch {
    sendJson(res, 400, { error: 'bad_request' });
  }
}

function serveStatic(path: string, res: ServerResponse): void {
  const safe = normalize(decodeURIComponent(path)).replace(/^([/\\])+/, '');
  let file = join(staticDir, safe);
  if (!file.startsWith(staticDir + sep) && file !== staticDir) {
    res.writeHead(403).end();
    return;
  }
  // "/terms" serves "terms.html" when that file exists.
  if (!extname(file) && existsSync(`${file}.html`)) file = `${file}.html`;
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(staticDir, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('The client is not built.');
    return;
  }
  const ext = extname(file);
  res.writeHead(200, {
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  // A read that fails closes the response. A client that goes away closes the file.
  pipeline(createReadStream(file), res, (error) => {
    if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('A static file read failed.', error);
  });
}

const server = createServer((req, res) => {
  const path = routePath(req);
  if (path === null) {
    sendJson(res, 400, { error: 'bad_url' });
  } else if (path === '/api/health') {
    sendJson(res, 200, { ok: true, rooms: hub.rooms.size });
  } else if (path === '/api/token' && req.method === 'POST') {
    void token(req, res);
  } else if (path.startsWith('/api/')) {
    sendJson(res, 404, { error: 'not_found' });
  } else if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(path, res);
  } else {
    res.writeHead(405).end();
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const path = routePath(req);
  if (path === null) {
    // Node removes its own error listener from the socket before this event.
    socket.on('error', () => socket.destroy());
    socket.once('finish', () => socket.destroy());
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    return;
  }
  if (path !== '/api/ws') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const alive = ws as typeof ws & { alive?: boolean };
    alive.alive = true;
    ws.on('pong', () => (alive.alive = true));
    hub.open(ws);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      void hub.message(ws, data.toString());
    });
    ws.on('close', () => hub.close(ws));
    ws.on('error', () => ws.close());
  });
});

// Close idle connections that a proxy or a phone dropped without a close frame.
setInterval(() => {
  for (const ws of wss.clients) {
    const alive = ws as typeof ws & { alive?: boolean };
    if (alive.alive === false) {
      ws.terminate();
      continue;
    }
    alive.alive = false;
    ws.ping();
  }
}, 30_000).unref();

server.listen(port, host, () => {
  console.log(`Sticky Heads listens on http://${host}:${port}, static files from ${staticDir}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    for (const ws of wss.clients) ws.close(1001, 'server stops');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
