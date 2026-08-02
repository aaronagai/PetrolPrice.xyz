import http from 'http';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const PORT = Number(process.env.PORT || 8080);
const ROOT = process.cwd();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME[ext] || 'application/octet-stream';
}

function serveFile(res, filePath) {
  try {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
    const contentType = getMimeType(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
    return true;
  } catch {
    return false;
  }
}

function resolveDevHost(req) {
  const raw = (req.headers.host || '').split(':')[0].toLowerCase();
  if (process.env.PPX_DEV_HOST === 'app') return 'app';
  if (raw === 'app.petrolprice.xyz' || raw === 'app.localhost') return 'app';
  return 'marketing';
}

function tryServeStatic(req, res, pathname) {
  let safePath = decodeURIComponent(pathname);

  // Normalize trailing slashes (except for `/`).
  if (safePath.length > 1 && safePath.endsWith('/')) safePath = safePath.slice(0, -1);

  const devHost = resolveDevHost(req);
  const isAppHost = devHost === 'app';
  const legacyDashboardPaths = new Set([
    '/home',
    '/home.html',
    '/dashboard',
    '/dashboard.html',
    '/app',
    '/app.html',
  ]);

  if (legacyDashboardPaths.has(safePath)) {
    const search = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    if (isAppHost) {
      res.writeHead(301, { Location: '/' + search });
      res.end();
      return true;
    }
    const rawHost = (req.headers.host || '').split(':')[0].toLowerCase();
    if (rawHost === 'localhost' || rawHost === '127.0.0.1') {
      return serveFile(res, path.join(ROOT, 'app.html'));
    }
    res.writeHead(301, { Location: 'https://app.petrolprice.xyz/' + search });
    res.end();
    return true;
  }

  if (safePath === '/') {
    const rootFile = isAppHost ? 'app.html' : 'landing.html';
    return serveFile(res, path.join(ROOT, rootFile));
  }

  if (safePath === '/api') {
    return serveFile(res, path.join(ROOT, '/api.html'));
  }

  const fsPath = path.join(ROOT, safePath);

  // Serve exact file if it exists and is not a directory.
  if (serveFile(res, fsPath)) return true;

  // If a directory is requested, try `index.html` inside.
  if (fs.existsSync(fsPath) && fs.statSync(fsPath).isDirectory()) {
    const indexPath = path.join(fsPath, 'index.html');
    if (fs.existsSync(indexPath)) return serveFile(res, indexPath);
    return false;
  }

  // Clean URL fallback: `/foo` -> `/foo.html` (only when the request didn't specify an extension).
  const hasDot = safePath.includes('.');
  if (!hasDot) {
    const htmlPath = path.join(ROOT, `${safePath}.html`);
    if (serveFile(res, htmlPath)) return true;
  }

  // Compatibility: if someone requests `/about.html` but we only have `/about/index.html`.
  if (safePath.endsWith('.html') && safePath.length > '.html'.length) {
    const alt = safePath.slice(0, -5); // drop `.html`
    const altPath = path.join(ROOT, alt);
    if (fs.existsSync(altPath) && fs.statSync(altPath).isDirectory()) {
      const indexPath = path.join(altPath, 'index.html');
      if (fs.existsSync(indexPath)) return serveFile(res, indexPath);
    }
  }

  return false;
}

function incomingHeadersToHeaders(incoming) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(incoming.headers)) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

async function readRequestBody(incoming) {
  const method = incoming.method || 'GET';
  if (method === 'GET' || method === 'HEAD') return undefined;
  const chunks = [];
  for await (const chunk of incoming) chunks.push(chunk);
  const buf = Buffer.concat(chunks);
  return buf.length ? buf : undefined;
}

/**
 * Simulate Vercel edge geo headers locally so geo-driven endpoints
 * (e.g. /api/v1/geo → "Near You" cards) behave like production.
 * Override with DEV_GEO_COUNTRY=XX (or set it empty to disable).
 */
const DEV_GEO_COUNTRY =
  process.env.DEV_GEO_COUNTRY === undefined ? 'MY' : process.env.DEV_GEO_COUNTRY;

function applyDevGeoHeaders(headers) {
  if (!DEV_GEO_COUNTRY) return;
  if (!headers.has('x-vercel-ip-country')) {
    headers.set('x-vercel-ip-country', DEV_GEO_COUNTRY);
  }
}

/** Edge handlers expect a WHATWG Request (headers.get, etc.). */
async function buildEdgeRequest(incoming, fullUrl) {
  const method = incoming.method || 'GET';
  const body = await readRequestBody(incoming);
  const headers = incomingHeadersToHeaders(incoming);
  applyDevGeoHeaders(headers);
  const init = { method, headers };
  if (body !== undefined) init.body = body;
  return new Request(fullUrl, init);
}

async function proxyApi(incoming, res, pathname, fullUrl) {
  // Match vercel.json rewrite: /api/dashboard-bundle → /api/home-bundle
  if (pathname === '/api/dashboard-bundle') {
    pathname = '/api/home-bundle';
    fullUrl = fullUrl.replace('/api/dashboard-bundle', '/api/home-bundle');
  }

  // Expected: /api/<handler>
  const rest = pathname.replace(/^\/api\/?/, ''); // e.g. "sheet" or "v1/countries"
  if (!rest) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Missing /api handler name.' }));
    return;
  }

  const candidates = [
    path.join(ROOT, 'api', `${rest}.js`),
    path.join(ROOT, 'api', rest, 'index.js'),
  ];
  const handlerPath = candidates.find((p) => fs.existsSync(p));
  if (!handlerPath) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: `No local handler for /api/${rest}` }));
    return;
  }

  // Force re-import freshness in case you edit handler files.
  const mod = await import(pathToFileURL(handlerPath).href + `?t=${Date.now()}`);
  const handler = mod?.default;

  if (typeof handler !== 'function') {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: `Handler ${handlerPath} has no default export` }));
    return;
  }

  const edgeReq = await buildEdgeRequest(incoming, fullUrl);
  const edgeRes = await handler(edgeReq);

  // edgeRes is a WHATWG Response
  res.writeHead(edgeRes.status, Object.fromEntries(edgeRes.headers.entries()));
  const buf = Buffer.from(await edgeRes.arrayBuffer());
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    // Match vercel.json rewrite: /s/<slug> → /api/share?slug=<slug>
    const share = pathname.match(/^\/s\/([^/]+)\/?$/);
    if (share) {
      const to = new URL(url.toString());
      to.pathname = '/api/share';
      to.searchParams.set('slug', decodeURIComponent(share[1]));
      await proxyApi(req, res, '/api/share', to.toString());
      return;
    }

    if (pathname.startsWith('/api')) {
      await proxyApi(req, res, pathname, url.toString());
      return;
    }

    const ok = tryServeStatic(req, res, pathname);
    if (!ok) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Local dev server error', detail: e?.message || String(e) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  // eslint-disable-next-line no-console
  console.log(`Local PetrolPrice dev server listening: http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log('Marketing: http://localhost:' + PORT + '/  |  App: Host app.localhost or PPX_DEV_HOST=app npm run dev');
});
