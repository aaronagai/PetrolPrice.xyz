export const config = {
  runtime: 'edge',
};

const PRELOAD_LINK = '<link rel="preload" href="/api/home-bundle" as="fetch" type="application/json" crossorigin fetchpriority="high" />';

export default async function handler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(null, { status: 405 });
  }

  const origin = new URL(req.url).origin;

  // Fetch static HTML and price bundle in parallel.
  // /home-src resolves to home-src.html (cleanUrls); /api/home-bundle is the
  // existing edge function that aggregates all sheet data.
  const [htmlRes, bundleRes] = await Promise.all([
    fetch(`${origin}/home-src`),
    fetch(`${origin}/api/home-bundle`),
  ]);

  if (!htmlRes.ok) {
    return new Response('Not found', { status: 404 });
  }

  let html = await htmlRes.text();

  let bundle = null;
  if (bundleRes.ok) {
    try {
      const json = await bundleRes.json();
      if (json && !json.error) bundle = json;
    } catch (_) {}
  }

  if (bundle) {
    // Escape </script> to prevent injected JSON from breaking the HTML parser
    const safe = JSON.stringify(bundle).replace(/<\/script>/gi, '<\\/script>');
    const injection =
      `<script>window.__ppxHomeBundleJson=${safe};` +
      `window.__ppxHomeBundleFetch=Promise.resolve(window.__ppxHomeBundleJson);` +
      `window.__ppxDashboardBundleFetch=window.__ppxHomeBundleFetch;</script>\n  `;
    html = html.replace(PRELOAD_LINK, injection);
  }

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Vary': 'Accept-Encoding',
      'X-PPX-Bundle-Injected': bundle ? 'yes' : 'no',
    },
  });
}
