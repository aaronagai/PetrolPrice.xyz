import { kvSet } from '../_lib/kv-rest.js';

export const config = {
  runtime: 'nodejs',
};

const SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';
const MY_API_URL = 'https://api.data.gov.my/data-catalogue/?id=fuelprice&sort=-date&limit=120';

// Mirrors SHEETS list in api/dashboard-bundle.js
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

// Approximate per-country refresh cadence in minutes.
// Must stay in sync with the client-facing copy in assets/config.js.
const COUNTRY_REFRESH_MINUTES = {
  default: 60,
  // Malaysia (458) — daily / frequent updates
  458: 15,
  // Singapore (702) — monthly but treated as high-frequency for UX
  702: 15,
};

// Map numeric ISO country id → sheet tab name in the Google Sheet.
const COUNTRY_SHEET_TAB = {
  702: 'Singapore',
  156: 'China',
  158: 'Taiwan',
  392: 'Japan',
  410: 'South Korea',
  344: 'Hong Kong',
  96: 'Brunei',
  360: 'Indonesia',
  764: 'Thailand',
  608: 'Philippines',
  704: 'Vietnam',
  626: 'Timor-Leste',
  376: 'Israel',
  400: 'Jordan',
  422: 'Lebanon',
  368: 'Iraq',
  364: 'Iran',
  887: 'Yemen',
  840: 'USA',
  124: 'Canada',
  484: 'Mexico',
  116: 'Cambodia',
  418: 'Laos',
  104: 'Myanmar',
  356: 'India',
  496: 'Mongolia',
  586: 'Pakistan',
  50: 'Bangladesh',
  144: 'Sri Lanka',
  524: 'Nepal',
  64: 'Bhutan',
  462: 'Maldives',
  4: 'Afghanistan',
  398: 'Kazakhstan',
  860: 'Uzbekistan',
  417: 'Kyrgyzstan',
  762: 'Tajikistan',
  795: 'Turkmenistan',
  784: 'UAE',
  682: 'Saudi Arabia',
  634: 'Qatar',
  414: 'Kuwait',
  48: 'Bahrain',
  512: 'Oman',
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, CRON_SECRET',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
    },
  });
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
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const secretHeader = req.headers.get('CRON_SECRET') || req.headers.get('x-cron-secret');
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretHeader || secretHeader !== expected) {
    return jsonResponse(401, { error: 'Unauthorized cron invocation' });
  }

  const startedAt = Date.now();
  try {
    // Fan-out to Malaysia API + all Sheets in parallel, same as api/dashboard-bundle.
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

    const bundle = {
      v: 1,
      t: Date.now(),
      my: myText || '',
      sheets,
    };

    const ttlSecondsDefault = 20 * 60;

    // Store aggregated bundle.
    await kvSet('prices:all', bundle, { ex: ttlSecondsDefault });
    await kvSet('prices:all:last', bundle);

    // Store per-country blobs keyed by numeric id with TTL derived from config.
    const perCountry = [];
    for (const [idStr, tab] of Object.entries(COUNTRY_SHEET_TAB)) {
      const countryId = Number(idStr);
      const csv = sheets[tab] || '';
      if (!csv && countryId !== 458) continue;
      const minutes = COUNTRY_REFRESH_MINUTES[idStr] || COUNTRY_REFRESH_MINUTES[countryId] || COUNTRY_REFRESH_MINUTES.default || 60;
      const ttlSeconds = Math.max(5 * 60, minutes * 60);
      const key = `prices:${countryId}`;
      const payload =
        countryId === 458
          ? { countryId, source: 'my-api', json: myText || '' }
          : { countryId, source: 'sheet', sheet: tab, csv };
      perCountry.push(
        (async () => {
          await kvSet(key, payload, { ex: ttlSeconds });
          await kvSet(`${key}:last`, payload);
        })(),
      );
    }

    await Promise.all(perCountry);

    const tookMs = Date.now() - startedAt;
    return jsonResponse(200, {
      ok: true,
      tookMs,
      sheetsCount: SHEETS.length,
      countriesCached: Object.keys(COUNTRY_SHEET_TAB).length,
    });
  } catch (err) {
    const tookMs = Date.now() - startedAt;
    return jsonResponse(500, {
      ok: false,
      tookMs,
      error: err && err.message ? String(err.message) : String(err),
    });
  }
}

