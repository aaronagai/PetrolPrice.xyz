import { kvSet } from '../_lib/kv-rest.js';
import { fetchDashboardBundlePayload } from '../_lib/bundle-fetch.js';
import { bundleSheetQuality, isBundleServeable, isUsableSheetCsv } from '../_lib/bundle-quality.js';

export const config = {
  runtime: 'nodejs',
};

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
  'Guatemala', 'Costa Rica', 'Panama',
  'Australia',
  'UK', 'Ireland', 'France', 'Germany', 'Netherlands', 'Belgium', 'Switzerland',
  'Austria', 'Italy', 'Spain', 'Portugal',
  'New Zealand', 'Fiji', 'Samoa', 'Tonga',
  'Denmark', 'Norway', 'Sweden', 'Finland', 'Poland', 'Czechia', 'Hungary',
  'Currency',
];

const COUNTRY_REFRESH_MINUTES = {
  default: 60,
  458: 15,
  702: 15,
};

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
  320: 'Guatemala',
  188: 'Costa Rica',
  591: 'Panama',
  801: 'Australia',
  826: 'UK',
  372: 'Ireland',
  250: 'France',
  276: 'Germany',
  528: 'Netherlands',
  56: 'Belgium',
  756: 'Switzerland',
  40: 'Austria',
  380: 'Italy',
  724: 'Spain',
  620: 'Portugal',
  554: 'New Zealand',
  242: 'Fiji',
  882: 'Samoa',
  776: 'Tonga',
  208: 'Denmark',
  578: 'Norway',
  752: 'Sweden',
  246: 'Finland',
  616: 'Poland',
  203: 'Czechia',
  348: 'Hungary',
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
    const bundle = await fetchDashboardBundlePayload(SHEETS);
    const quality = bundleSheetQuality(bundle, SHEETS);

    if (!isBundleServeable(bundle, SHEETS)) {
      const tookMs = Date.now() - startedAt;
      return jsonResponse(502, {
        ok: false,
        tookMs,
        error: 'Bundle quality check failed; KV not updated',
        filled: quality.filled,
        total: quality.total,
        emptyTabs: quality.emptyTabs,
      });
    }

    const ttlSecondsDefault = 20 * 60;
    await kvSet('prices:all', bundle, { ex: ttlSecondsDefault });
    await kvSet('prices:all:last', bundle);

    const perCountry = [];
    for (const [idStr, tab] of Object.entries(COUNTRY_SHEET_TAB)) {
      const countryId = Number(idStr);
      const csv = bundle.sheets[tab] || '';
      if (countryId !== 458 && !isUsableSheetCsv(csv)) continue;
      const minutes =
        COUNTRY_REFRESH_MINUTES[idStr] ||
        COUNTRY_REFRESH_MINUTES[countryId] ||
        COUNTRY_REFRESH_MINUTES.default ||
        60;
      const ttlSeconds = Math.max(5 * 60, minutes * 60);
      const key = `prices:${countryId}`;
      const payload =
        countryId === 458
          ? { countryId, source: 'my-api', json: bundle.my || '' }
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
      filled: quality.filled,
      countriesCached: perCountry.length,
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
