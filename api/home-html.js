import { kvGet } from './_lib/kv-rest.js';
import { readFileSync } from 'fs';
import { join } from 'path';

export const config = {
  runtime: 'nodejs20.x',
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
    html = readFileSync(join(process.cwd(), 'home.html'), 'utf8');
  } catch (_) {
    res.statusCode = 500;
    res.end('Could not read home.html');
    return;
  }

  let bundle = null;
  try {
    bundle = (await kvGet('prices:all')) || (await kvGet('prices:all:last'));
  } catch (_) {}

  let output = html;
  if (bundle && !bundle.error) {
    // Escape </script> to prevent the injected JSON from breaking the HTML parser
    const safe = JSON.stringify(bundle).replace(/<\/script>/gi, '<\\/script>');
    const injection =
      `<script>window.__ppxHomeBundleJson=${safe};` +
      `window.__ppxHomeBundleFetch=Promise.resolve(window.__ppxHomeBundleJson);` +
      `window.__ppxDashboardBundleFetch=window.__ppxHomeBundleFetch;</script>\n  `;
    // Replace the preload link with the inline bundle (preload is no longer needed)
    output = html.replace(PRELOAD_LINK, injection);
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(output);
}
