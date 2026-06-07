import { kvGet } from './_lib/kv-rest.js';

export const config = {
  runtime: 'edge',
};

const PRELOAD_LINK = '<link rel="preload" href="/api/home-bundle" as="fetch" type="application/json" crossorigin fetchpriority="high" />';

export default async function handler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(null, { status: 405 });
  }

  const origin = new URL(req.url).origin;

  // Fetch the static HTML and KV bundle in parallel.
  // Use /__ppx-home-src (rewritten to home.html in vercel.json) to avoid
  // the cleanUrls redirect loop that /home.html → /home would cause.
  const [htmlRes, bundle] = await Promise.all([
    fetch(`${origin}/__ppx-home-src`),
    (async () => {
      try {
        const b = (await kvGet('prices:all')) || (await kvGet('prices:all:last'));
        return b && !b.error ? b : null;
      } catch {
        return null;
      }
    })(),
  ]);

  if (!htmlRes.ok) {
    return new Response('Not found', { status: 404 });
  }

  let html = await htmlRes.text();

  if (bundle) {
    const safe = JSON.stringify(bundle).replace(/<\/script>/gi, '<\\/script>');
    const injection =
      `<script>window.__ppxHomeBundleJson=${safe};` +
      `window.__ppxHomeBundleFetch=Promise.resolve(window.__ppxHomeBundleJson);` +
      `window.__ppxDashboardBundleFetch=window.__ppxHomeBundleFetch;</script>\n  `;
    html = html.replace(PRELOAD_LINK, injection);
  }

  return new Response(html, {
    status: req.method === 'HEAD' ? 204 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Vary': 'Accept-Encoding',
    },
  });
}
