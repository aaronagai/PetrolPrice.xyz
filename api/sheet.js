import { kvGet, kvSet } from './_lib/kv-rest.js';
import { isUsableSheetCsv } from './_lib/bundle-quality.js';

/**
 * Generic Google Sheets CSV proxy for petrolprice.xyz.
 *
 * Why:
 * - Keeps origin requests off `docs.google.com` (no third-party CDN cache; better Cloudflare/Vercel cache hit ratio).
 * - Gives one canonical Cache-Control surface (`s-maxage=300, stale-while-revalidate=600`) so CDNs can serve from edge.
 * - Centralizes upstream fetch so client code stays a thin reader.
 *
 * Usage:
 *   GET /api/sheet?sheet=Singapore
 *   GET /api/sheet?sheet=South%20Korea
 *
 * Optional override (defaults to the production SHEET_ID baked in here so the client never
 * has to know the spreadsheet id):
 *   GET /api/sheet?sheet=Singapore&id=<sheet_id>
 *
 * Whitelisted tab names mirror `assets/config.js`. Adding a new country tab requires:
 *   1) adding the `*_SHEET_URL` in `assets/config.js`
 *   2) adding the tab name to `ALLOWED_SHEETS` below.
 */
export const config = {
  runtime: 'edge',
};

const DEFAULT_SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';

const ALLOWED_SHEETS = new Set([
  'Singapore',
  'China',
  'Taiwan',
  'Japan',
  'South Korea',
  'Hong Kong',
  'Brunei',
  'Thailand',
  'Philippines',
  'Cambodia',
  'Laos',
  'Myanmar',
  'Vietnam',
  'Indonesia',
  'India',
  'Mongolia',
  'Pakistan',
  'Bangladesh',
  'Sri Lanka',
  'Nepal',
  'Bhutan',
  'Maldives',
  'Afghanistan',
  'Kazakhstan',
  'Uzbekistan',
  'Kyrgyzstan',
  'Tajikistan',
  'Turkmenistan',
  'UAE',
  'Saudi Arabia',
  'Qatar',
  'Kuwait',
  'Bahrain',
  'Oman',
  'Timor-Leste',
  'Israel',
  'Jordan',
  'Lebanon',
  'Iraq',
  'Iran',
  'Yemen',
  'USA',
  'Canada',
  'Mexico',
  'Guatemala',
  'Costa Rica',
  'Panama',
  'Australia',
  'UK',
  'Ireland',
  'France',
  'Germany',
  'Netherlands',
  'Belgium',
  'Switzerland',
  'Austria',
  'Italy',
  'Spain',
  'Portugal',
  'New Zealand',
  'Fiji',
  'Samoa',
  'Tonga',
  'Denmark',
  'Norway',
  'Sweden',
  'Finland',
  'Poland',
  'Czechia',
  'Hungary',
  'overview',
  'Overview',
  'Currency',
  'Overviews',
  'Planning',
]);

// Map Google Sheet tab name → numeric ISO country id where applicable.
// Used to share the same KV keys as the cron pipeline.
const SHEET_TO_COUNTRY_ID = {
  Singapore: 702,
  China: 156,
  Taiwan: 158,
  Japan: 392,
  'South Korea': 410,
  'Hong Kong': 344,
  Brunei: 96,
  Indonesia: 360,
  Thailand: 764,
  Philippines: 608,
  Cambodia: 116,
  Laos: 418,
  Myanmar: 104,
  Vietnam: 704,
  India: 356,
  Mongolia: 496,
  Pakistan: 586,
  Bangladesh: 50,
  'Sri Lanka': 144,
  Nepal: 524,
  Bhutan: 64,
  Maldives: 462,
  Afghanistan: 4,
  Kazakhstan: 398,
  Uzbekistan: 860,
  Kyrgyzstan: 417,
  Tajikistan: 762,
  Turkmenistan: 795,
  UAE: 784,
  'Saudi Arabia': 682,
  Qatar: 634,
  Kuwait: 414,
  Bahrain: 48,
  Oman: 512,
  'Timor-Leste': 626,
  Israel: 376,
  Jordan: 400,
  Lebanon: 422,
  Iraq: 368,
  Iran: 364,
  Yemen: 887,
  USA: 840,
  Canada: 124,
  Mexico: 484,
  Guatemala: 320,
  'Costa Rica': 188,
  Panama: 591,
  Australia: 801,
  UK: 826,
  Ireland: 372,
  France: 250,
  Germany: 276,
  Netherlands: 528,
  Belgium: 56,
  Switzerland: 756,
  Austria: 40,
  Italy: 380,
  Spain: 724,
  Portugal: 620,
  'New Zealand': 554,
  Fiji: 242,
  Samoa: 882,
  Tonga: 776,
  Denmark: 208,
  Norway: 578,
  Sweden: 752,
  Finland: 246,
  Poland: 616,
  Czechia: 203,
  Hungary: 348,
};

const SHEET_ID_RE = /^[A-Za-z0-9_-]{20,80}$/;

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonError(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      ...corsHeaders(),
    },
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonError(405, { error: 'Method not allowed' });
  }

  const url = new URL(req.url);
  const sheet = (url.searchParams.get('sheet') || '').trim();
  if (!sheet) {
    return jsonError(400, { error: 'Missing required `sheet` query parameter.' });
  }
  if (!ALLOWED_SHEETS.has(sheet)) {
    return jsonError(400, { error: `Sheet tab "${sheet}" is not allowed.` });
  }

  const rawId = (url.searchParams.get('id') || '').trim();
  const sheetId = rawId && SHEET_ID_RE.test(rawId) ? rawId : DEFAULT_SHEET_ID;

  const upstream =
    `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}` +
    `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`;

  const countryId = SHEET_TO_COUNTRY_ID[sheet] || null;
  const kvKey = countryId ? `prices:${countryId}` : null;

  // Fast path: attempt to serve from KV if we have a per-country entry.
  if (kvKey) {
    try {
      const cached = await kvGet(kvKey);
      if (
        cached &&
        cached.source === 'sheet' &&
        typeof cached.csv === 'string' &&
        isUsableSheetCsv(cached.csv)
      ) {
        return new Response(req.method === 'HEAD' ? null : cached.csv, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
            'Vary': 'Accept-Encoding',
            'X-PetrolPrice-Proxy': 'sheet-kv',
            ...corsHeaders(),
          },
        });
      }
    } catch (_) {
      // KV failure should not break Sheets proxy; fall through.
    }
  }

  let ures;
  try {
    ures = await fetch(upstream, {
      method: req.method,
      headers: {
        accept: 'text/csv, text/plain, */*;q=0.8',
        'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
      },
      // Let Vercel/Cloudflare CDN do the caching via Cache-Control below.
      cache: 'no-store',
    });
  } catch (e) {
    // Live Sheets fetch failed; try to fall back to last-known KV snapshot.
    if (kvKey) {
      try {
        const last = await kvGet(`${kvKey}:last`);
        if (
          last &&
          last.source === 'sheet' &&
          typeof last.csv === 'string' &&
          isUsableSheetCsv(last.csv)
        ) {
          return new Response(req.method === 'HEAD' ? null : last.csv, {
            status: 200,
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=900',
              'Vary': 'Accept-Encoding',
              'X-PetrolPrice-Proxy': 'sheet-kv-last',
              ...corsHeaders(),
            },
          });
        }
      } catch (_) {}
    }

    return jsonError(502, {
      error: 'Upstream Google Sheets fetch failed',
      detail: e && e.message ? String(e.message) : String(e),
    });
  }

  // gviz returns text/csv for CSV mode; if Google ever wraps in HTML (auth redirect), still pass through.
  const upstreamCT = ures.headers.get('content-type') || 'text/csv; charset=utf-8';
  const body = req.method === 'HEAD' ? null : await ures.text();

  // Warm KV with fresh copy for this country where mapping exists.
  if (kvKey && ures.ok && typeof body === 'string' && isUsableSheetCsv(body)) {
    const payload = { countryId, source: 'sheet', csv: body };
    try {
      await kvSet(kvKey, payload, { ex: 20 * 60 });
      await kvSet(`${kvKey}:last`, payload);
    } catch (_) {}
  }

  // Cache only successful responses on shared caches. Errors get short edge cache.
  const cacheControl =
    ures.ok
      ? 'public, s-maxage=300, stale-while-revalidate=900'
      : 'public, max-age=0, s-maxage=30, must-revalidate';

  return new Response(body, {
    status: ures.status,
    headers: {
      'Content-Type': upstreamCT.includes('csv') || upstreamCT.includes('text')
        ? 'text/csv; charset=utf-8'
        : upstreamCT,
      'Cache-Control': cacheControl,
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'sheet',
      ...corsHeaders(),
    },
  });
}
