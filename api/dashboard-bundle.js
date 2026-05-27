import { kvGet, kvSet } from './_lib/kv-rest.js';
import { fetchDashboardBundlePayload } from './_lib/bundle-fetch.js';
import { bundleSheetQuality, isBundleServeable, isUsableSheetCsv } from './_lib/bundle-quality.js';

/**
 * Aggregated dashboard data bundle: one edge function that fans out to all
 * ~45 Google Sheets tabs + the Malaysia data.gov.my API in parallel and
 * returns a single JSON blob.
 */
export const config = {
  runtime: 'edge',
};

/** Must mirror the tab list in `assets/config.js` + `api/sheet.js`. */
const SHEETS = [
  'Singapore', 'China', 'Taiwan', 'Japan', 'South Korea', 'Hong Kong',
  'Brunei', 'Thailand', 'Philippines', 'Cambodia', 'Laos', 'Myanmar',
  'Vietnam', 'Indonesia', 'India', 'Mongolia', 'Pakistan', 'Bangladesh',
  'Sri Lanka', 'Nepal', 'Bhutan', 'Maldives', 'Afghanistan', 'Kazakhstan',
  'Uzbekistan', 'Kyrgyzstan', 'Tajikistan', 'Turkmenistan',
  'UAE', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
  'Timor-Leste', 'Israel', 'Jordan', 'Lebanon', 'Iraq', 'Iran', 'Yemen',
  'USA', 'Canada', 'Mexico',
  'Currency',
];

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonBundleResponse(bundle, extraHeaders) {
  return new Response(JSON.stringify(bundle), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'dashboard-bundle',
      ...extraHeaders,
      ...corsHeaders(),
    },
  });
}

async function tryServeKvBundle(req, key, proxyTag) {
  try {
    const cached = await kvGet(key);
    if (!cached || req.method === 'HEAD') return null;
    if (!isBundleServeable(cached, SHEETS)) return null;
    const q = bundleSheetQuality(cached, SHEETS);
    return jsonBundleResponse(cached, {
      'X-PetrolPrice-Proxy': proxyTag,
      'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
    });
  } catch (_) {
    return null;
  }
}

async function storeBundleIfServeable(bundle) {
  if (!isBundleServeable(bundle, SHEETS)) return false;
  try {
    await kvSet('prices:all', bundle, { ex: 20 * 60 });
    await kvSet('prices:all:last', bundle);
    return true;
  } catch (_) {
    return false;
  }
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders() },
    });
  }

  const fromKv = await tryServeKvBundle(req, 'prices:all', 'dashboard-bundle-kv');
  if (fromKv) return fromKv;

  let bundle;
  try {
    bundle = await fetchDashboardBundlePayload(SHEETS);
    await storeBundleIfServeable(bundle);
  } catch (_) {
    const fromLast = await tryServeKvBundle(req, 'prices:all:last', 'dashboard-bundle-kv-last');
    if (fromLast) return fromLast;

    return new Response(JSON.stringify({ error: 'Upstream bundle fetch failed' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=0, must-revalidate',
        ...corsHeaders(),
      },
    });
  }

  if (!isBundleServeable(bundle, SHEETS)) {
    const fromLast = await tryServeKvBundle(req, 'prices:all:last', 'dashboard-bundle-kv-last');
    if (fromLast) return fromLast;

    const q = bundleSheetQuality(bundle, SHEETS);
    const currencyOk = isUsableSheetCsv(bundle.sheets && bundle.sheets.Currency);
    const myOk = typeof bundle.my === 'string' && bundle.my.trim().length > 20;
    /* Prefer a partial bundle over 502 so the client preloads filled tabs and avoids 45 cold fetches. */
    if (currencyOk && myOk && q.filled >= 20) {
      return jsonBundleResponse(bundle, {
        'X-PetrolPrice-Bundle-Partial': '1',
        'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
      });
    }

    return new Response(
      JSON.stringify({
        error: 'Incomplete bundle from upstream',
        filled: q.filled,
        total: q.total,
        emptyTabs: q.emptyTabs.slice(0, 12),
      }),
      {
        status: 502,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=0, must-revalidate',
          ...corsHeaders(),
        },
      },
    );
  }

  if (req.method === 'HEAD') {
    const q = bundleSheetQuality(bundle, SHEETS);
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
        'Vary': 'Accept-Encoding',
        'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
        ...corsHeaders(),
      },
    });
  }

  const q = bundleSheetQuality(bundle, SHEETS);
  return jsonBundleResponse(bundle, {
    'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
  });
}
