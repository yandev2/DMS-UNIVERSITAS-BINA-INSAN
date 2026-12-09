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

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolvePublicOrigin(req) {
  const configured = (process.env['APP_URL'] || process.env['VITE_APP_URL'] || '').trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    ?.trim();
  const proto = forwardedProto === 'https' ? 'https' : 'http';
  const forwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    ?.trim();
  const hostHeader = forwardedHost || String(req.headers['host'] || `127.0.0.1:${port}`);
  return `${proto}://${hostHeader}`.replace(/\/+$/, '');
}

function resolveApiInternalUrl() {
  const internalUrl = (process.env['API_INTERNAL_URL'] || '').trim();
  if (internalUrl) {
    return internalUrl.replace(/\/+$/, '');
  }
  const apiPort = (process.env['API_PORT'] || '').trim() || '4000';
  return `http://127.0.0.1:${apiPort}`;
}

function isSeoIndexablePath(pathname) {
  if (pathname === '/' || pathname === '/berita') {
    return true;
  }
  return pathname.startsWith('/berita/') && pathname.length > '/berita/'.length;
}

function isSensitiveNoStorePath(pathname) {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/login' ||
    pathname.startsWith('/izin-penelitian/status') ||
    pathname.startsWith('/verify/') ||
    pathname.startsWith('/bukti-borang/')
  );
}

function applyWebSecurityAndRobotHeaders(pathname, outHeaders, statusCode) {
  outHeaders['x-content-type-options'] = outHeaders['x-content-type-options'] || 'nosniff';
  outHeaders['x-frame-options'] = outHeaders['x-frame-options'] || 'SAMEORIGIN';
  outHeaders['referrer-policy'] =
    outHeaders['referrer-policy'] || 'strict-origin-when-cross-origin';
  outHeaders['cross-origin-resource-policy'] =
    outHeaders['cross-origin-resource-policy'] || 'same-origin';
  outHeaders['permissions-policy'] =
    outHeaders['permissions-policy'] || 'camera=(), geolocation=(), microphone=()';

  if (!isSeoIndexablePath(pathname) || statusCode >= 400) {
    outHeaders['x-robots-tag'] = 'noindex, nofollow';
  }
  if (isSensitiveNoStorePath(pathname)) {
    outHeaders['cache-control'] = 'private, no-store, max-age=0';
  }
}

function sendRobotsTxt(req, res) {
  const origin = resolvePublicOrigin(req);
  const body = [
    'User-agent: *',
    'Allow: /',
    'Allow: /berita',
    'Allow: /api/v1/public/media/',
    'Disallow: /admin',
    'Disallow: /login',
    'Disallow: /izin-penelitian',
    'Disallow: /verify',
    'Disallow: /bukti-borang',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');

  res.writeHead(200, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

async function sendSitemapXml(req, res) {
  const origin = resolvePublicOrigin(req);
  let items = [];
  let fetched = false;

  try {
    const response = await globalThis.fetch(
      `${resolveApiInternalUrl()}/api/v1/public/posts/sitemap`,
      {
        headers: { accept: 'application/json' },
        signal: globalThis.AbortSignal.timeout(3000),
      },
    );
    if (response.ok) {
      const json = await response.json();
      if (json && Array.isArray(json.data)) {
        items = json.data;
        fetched = true;
      }
    }
  } catch {
    // Fallback ke URL statis inti (/ dan /berita) saat API sementara belum merespons
  }

  const urls = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0', lastmod: null },
    { loc: `${origin}/berita`, changefreq: 'daily', priority: '0.9', lastmod: null },
    ...items
      .filter((item) => item && typeof item.slug === 'string' && item.slug.trim().length > 0)
      .map((item) => ({
        loc: `${origin}/berita/${encodeURIComponent(item.slug.trim())}`,
        changefreq: 'weekly',
        priority: '0.8',
        lastmod: typeof item.lastModified === 'string' ? item.lastModified : null,
      })),
  ];

  const xmlEntries = urls
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmodTag}<changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`;
    })
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    xmlEntries,
    '</urlset>',
    '',
  ].join('\n');

  res.writeHead(200, {
    'content-type': 'application/xml; charset=utf-8',
    'cache-control': fetched ? 'public, max-age=900' : 'public, max-age=120',
    'x-content-type-options': 'nosniff',
  });
  res.end(xml);
}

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

    if (pathname === '/robots.txt' && (req.method === 'GET' || req.method === 'HEAD')) {
      sendRobotsTxt(req, res);
      return;
    }

    if (pathname === '/sitemap.xml' && (req.method === 'GET' || req.method === 'HEAD')) {
      await sendSitemapXml(req, res);
      return;
    }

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

    applyWebSecurityAndRobotHeaders(pathname, outHeaders, webResponse.status);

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
