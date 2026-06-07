import { readFileSync } from 'fs';
import { join } from 'path';

export const config = {
  runtime: 'nodejs',
};

const PRELOAD_LINK = '<link rel="preload" href="/api/home-bundle" as="fetch" type="application/json" crossorigin fetchpriority="high" />';

async function kvGet(key) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return { result: null, debug: 'no-env' };

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(url.replace(/\/$/, ''), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['GET', key]),
      signal: controller.signal,
    });
    clearTimeout(t);
    if (!res.ok) return { result: null, debug: `kv-http-${res.status}` };
    const data = await res.json();
    const raw = data.result;
    if (!raw) return { result: null, debug: 'kv-empty' };
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return { result: parsed, debug: 'kv-ok' };
  } catch (e) {
    clearTimeout(t);
    return { result: null, debug: `kv-err:${e.message}` };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end();
    return;
  }

  let html;
  try {
    html = readFileSync(join(process.cwd(), 'home-src.html'), 'utf8');
  } catch (_) {
    res.statusCode = 500;
    res.end('Could not read home-src.html');
    return;
  }

  let bundle = null;
  let debugInfo = 'init';
  try {
    let { result, debug } = await kvGet('prices:all');
    debugInfo = debug;
    if (!result) {
      ({ result, debug } = await kvGet('prices:all:last'));
      debugInfo += `+last:${debug}`;
    }
    if (result && !result.error) bundle = result;
  } catch (e) {
    debugInfo = `outer-err:${e.message}`;
  }

  let output = html;
  if (bundle) {
    const safe = JSON.stringify(bundle).replace(/<\/script>/gi, '<\\/script>');
    const injection =
      `<script>window.__ppxHomeBundleJson=${safe};` +
      `window.__ppxHomeBundleFetch=Promise.resolve(window.__ppxHomeBundleJson);` +
      `window.__ppxDashboardBundleFetch=window.__ppxHomeBundleFetch;</script>\n  `;
    output = html.replace(PRELOAD_LINK, injection);
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('X-PPX-Bundle-Injected', bundle ? 'yes' : 'no');
  res.setHeader('X-PPX-Debug', debugInfo);
  if (req.method === 'HEAD') { res.end(); return; }
  res.end(output);
}
