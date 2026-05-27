import { kv } from '@vercel/kv';

/**
 * Aggregated dashboard data bundle: one edge function that fans out to all
 * ~45 Google Sheets tabs + the Malaysia data.gov.my API in parallel and
 * returns a single JSON blob.
 *
 * Why:
 * - Replaces ~45 separate `/api/sheet?sheet=...` round-trips with **one** request
 *   from the client. Each separate request previously paid a Vercel edge invocation
 *   plus a Google upstream fetch, compounding to ~6 s first-paint on cold caches.
 * - Cached on Vercel + Cloudflare edge (`s-maxage=300, stale-while-revalidate=3600`).
 *
 * Shape:
 *   { v: 1, t: <ms>, my: "<json text from data.gov.my>", sheets: { Singapore: "<csv>", China: "<csv>", ... } }
 *
 * Each `sheets.<tab>` value is the raw gviz CSV text (same bytes the client
 * already knows how to parse via `ensureSheetRows`). On partial failure the
 * affected tab is `""` (empty string) and the client transparently treats
 * that as an empty result for that country.
 */
export const config = {
  // @vercel/kv → @upstash/redis uses uncrypto, which Edge does not support.
  runtime: 'nodejs',
};

const SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';
const MY_API_URL = 'https://api.data.gov.my/data-catalogue/?id=fuelprice&sort=-date&limit=120';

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

function gvizUrl(sheet) {
  return (
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}` +
    `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`
  );
}

async function fetchText(url, init) {
  try {
    const res = await fetch(url, Object.assign({ cache: 'no-store' }, init || {}));
    if (!res.ok) return '';
    return await res.text();
  } catch (_) {
    return '';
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

  // Fast path: Vercel KV cache populated by cron or first-request warm.
  try {
    const cached = await kv.get('prices:all');
    if (cached && req.method !== 'HEAD') {
      return new Response(JSON.stringify(cached), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
          'Vary': 'Accept-Encoding',
          'X-PetrolPrice-Proxy': 'dashboard-bundle',
          ...corsHeaders(),
        },
      });
    }
  } catch (_) {
    // KV failures should never break the API; fall through to live fetch.
  }

  /* All fan-out happens in parallel; Promise.all + edge keepalive ⇒ single
     round-trip for the slowest upstream, instead of N client-side trips. */
  let bundle;
  try {
    const myPromise = fetchText(MY_API_URL, {
      headers: {
        accept: 'application/json, */*;q=0.8',
        'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
      },
    });
    const sheetPromises = SHEETS.map((tab) =>
      fetchText(gvizUrl(tab), {
        headers: {
          accept: 'text/csv, text/plain, */*;q=0.8',
          'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
        },
      }),
    );

    const [myText, ...csvTexts] = await Promise.all([myPromise, ...sheetPromises]);

    const sheets = {};
    for (let i = 0; i < SHEETS.length; i++) {
      sheets[SHEETS[i]] = csvTexts[i] || '';
    }

    bundle = {
      v: 1,
      t: Date.now(),
      my: myText || '',
      sheets,
    };

    // Warm KV for subsequent requests and KV-first consumers.
    try {
      await kv.set('prices:all', bundle, { ex: 20 * 60 });
      await kv.set('prices:all:last', bundle);
    } catch (_) {}
  } catch (liveErr) {
    // Live fetch failed — serve last known good snapshot from KV if present.
    try {
      const last = await kv.get('prices:all:last');
      if (last && req.method !== 'HEAD') {
        return new Response(JSON.stringify(last), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=900',
            'Vary': 'Accept-Encoding',
            'X-PetrolPrice-Proxy': 'dashboard-bundle',
            ...corsHeaders(),
          },
        });
      }
    } catch (_) {}

    return new Response(JSON.stringify({ error: 'Upstream bundle fetch failed' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=0, must-revalidate',
        ...corsHeaders(),
      },
    });
  }

  const body = JSON.stringify(bundle);

  if (req.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
        'Vary': 'Accept-Encoding',
        ...corsHeaders(),
      },
    });
  }

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      /* 5 min fresh on the edge, then serve stale for up to 1 h while
         revalidating in background. Client paths still hit the per-sheet
         endpoint as fallback. */
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'dashboard-bundle',
      ...corsHeaders(),
    },
  });
}
