import { readFileSync } from 'fs';
import { join } from 'path';

export const config = {
  runtime: 'nodejs',
};

const PRELOAD_LINK = '<link rel="preload" href="/api/home-bundle" as="fetch" type="application/json" crossorigin fetchpriority="high" />';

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

  // Fetch the bundle via HTTP — same path the browser uses, guaranteed to work.
  // home-bundle is an edge function backed by KV so this is fast intra-datacenter.
  let bundle = null;
  let debugInfo = 'init';
  try {
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.petrolprice.xyz';
    const bundleUrl = `${proto}://${host}/api/home-bundle`;
    debugInfo = `fetching:${bundleUrl}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const bundleRes = await fetch(bundleUrl, { signal: controller.signal });
    clearTimeout(timeout);
    debugInfo = `status:${bundleRes.status}`;
    if (bundleRes.ok) {
      const json = await bundleRes.json();
      debugInfo = `json:${json ? (json.error || 'ok') : 'null'}`;
      if (json && !json.error) bundle = json;
    }
  } catch (e) {
    debugInfo = `err:${e.message}`;
  }

  let output = html;
  if (bundle) {
    // Escape </script> to prevent injected JSON from breaking the HTML parser
    const safe = JSON.stringify(bundle).replace(/<\/script>/gi, '<\\/script>');
    const injection =
      `<script>window.__ppxHomeBundleJson=${safe};` +
      `window.__ppxHomeBundleFetch=Promise.resolve(window.__ppxHomeBundleJson);` +
      `window.__ppxDashboardBundleFetch=window.__ppxHomeBundleFetch;</script>\n  `;
    // Replace the preload link — bundle is now inline, no network fetch needed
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
