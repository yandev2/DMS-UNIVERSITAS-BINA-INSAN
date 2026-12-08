import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { Readable } from 'node:stream';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import { loadRootEnv } from '@dms/env/load';

// Muat .env root monorepo SEBELUM mengimpor bundle SSR agar API_PORT / API_INTERNAL_URL terbaca sejak inisialisasi modul.
loadRootEnv();

const { default: serverEntry } = await import('./dist/server/server.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, 'dist/client');
const host = process.env['HOST'] || '0.0.0.0';
const port = Number(process.env['PORT'] || process.env['WEB_PORT'] || 3000);

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.ttf', 'font/ttf'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.xml', 'application/xml; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

function resolveStaticAsset(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded === '/') return null;

  const candidate = path.resolve(clientRoot, `.${decoded}`);
  if (!candidate.startsWith(`${clientRoot}${path.sep}`)) return null;
  if (!existsSync(candidate)) return null;

  const stat = statSync(candidate);
  if (!stat.isFile()) return null;
  return { filePath: candidate, size: stat.size };
}

function toWebRequest(req) {
  const protoHeader = req.headers['x-forwarded-proto'];
  const protocol =
    typeof protoHeader === 'string' && protoHeader.length > 0
      ? protoHeader.split(',')[0].trim()
      : 'http';
  const reqHost = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${port}`;
  const url = `${protocol}://${reqHost}${req.url || '/'}`;

  const headers = new globalThis.Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }

  const method = (req.method || 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  return new globalThis.Request(url, {
    method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0] || '/';

    if (pathname === '/health/live' || pathname === '/healthz') {
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'dms-univbi-web',
          uptimeSeconds: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const asset = resolveStaticAsset(pathname);
      if (asset) {
        const ext = path.extname(asset.filePath).toLowerCase();
        const contentType = MIME_TYPES.get(ext) || 'application/octet-stream';
        const cacheControl = pathname.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600';

        res.writeHead(200, {
          'content-type': contentType,
          'content-length': String(asset.size),
          'cache-control': cacheControl,
        });

        if (req.method === 'HEAD') {
          res.end();
          return;
        }

        const stream = createReadStream(asset.filePath);
        stream.on('error', () => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
        stream.pipe(res);
        return;
      }
    }

    const webRequest = toWebRequest(req);
    const webResponse = await serverEntry.fetch(webRequest);

    const setCookies =
      typeof webResponse.headers.getSetCookie === 'function'
        ? webResponse.headers.getSetCookie()
        : [];

    const outHeaders = {};
    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      outHeaders[key] = value;
    });
    if (setCookies.length > 0) {
      outHeaders['set-cookie'] = setCookies;
    }

    res.writeHead(webResponse.status, outHeaders);

    if (!webResponse.body || req.method === 'HEAD') {
      res.end();
      return;
    }

    Readable.fromWeb(webResponse.body).pipe(res);
  } catch (err) {
    process.stderr.write(
      `${JSON.stringify({ level: 'error', msg: 'Web SSR unhandled error', error: err instanceof Error ? err.message : String(err) })}\n`,
    );
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  }
});

server.listen(port, host, () => {
  process.stdout.write(
    `${JSON.stringify({ level: 'info', msg: 'DMS UNIVBI Web SSR server listening', host, port })}\n`,
  );
});

function shutdown(signal) {
  process.stdout.write(
    `${JSON.stringify({ level: 'info', msg: 'Shutting down Web SSR server', signal })}\n`,
  );
  const forceTimer = setTimeout(() => {
    process.stderr.write(
      `${JSON.stringify({ level: 'error', msg: 'Web SSR shutdown timed out, forcing exit' })}\n`,
    );
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(() => {
    clearTimeout(forceTimer);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
