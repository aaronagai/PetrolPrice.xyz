import { kvGet, kvSet } from './_lib/kv-rest.js';
import { isUsableSheetCsv } from './_lib/bundle-quality.js';
import {
  isMarketFuelSheetCsv,
  sheetTabFetchCandidates,
} from './_lib/sheet-tab-resolve.js';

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
  'Albania',
  'Algeria',
  'Andorra',
  'Angola',
  'Antigua and Barbuda',
  'Argentina',
  'Armenia',
  'Azerbaijan',
  'Bahamas',
  'Barbados',
  'Belarus',
  'Belize',
  'Benin',
  'Bolivia',
  'Bosnia and Herzegovina',
  'Botswana',
  'Brazil',
  'Bulgaria',
  'Burkina Faso',
  'Burundi',
  'Cabo Verde',
  'Cameroon',
  'Central African Republic',
  'Chad',
  'Chile',
  'Colombia',
  'Comoros',
  'Croatia',
  "Côte d'Ivoire",
  'Cuba',
  'Cyprus',
  'Democratic Republic of the Congo',
  'Djibouti',
  'Dominica',
  'Dominican Republic',
  'Ecuador',
  'Egypt',
  'El Salvador',
  'Equatorial Guinea',
  'Eritrea',
  'Estonia',
  'Eswatini',
  'Ethiopia',
  'Gabon',
  'Gambia',
  'Georgia',
  'Ghana',
  'Greece',
  'Grenada',
  'Guinea',
  'Guinea-Bissau',
  'Guyana',
  'Haiti',
  'Honduras',
  'Iceland',
  'Jamaica',
  'Kenya',
  'Kiribati',
  'Latvia',
  'Lesotho',
  'Liberia',
  'Libya',
  'Liechtenstein',
  'Lithuania',
  'Luxembourg',
  'Macau',
  'Madagascar',
  'Malawi',
  'Mali',
  'Malta',
  'Marshall Islands',
  'Mauritania',
  'Mauritius',
  'Micronesia',
  'Moldova',
  'Monaco',
  'Montenegro',
  'Morocco',
  'Mozambique',
  'Namibia',
  'Nauru',
  'Nicaragua',
  'Niger',
  'Nigeria',
  'North Macedonia',
  'Palau',
  'Papua New Guinea',
  'Paraguay',
  'Peru',
  'Republic of the Congo',
  'Romania',
  'Russia',
  'Rwanda',
  'Saint Kitts and Nevis',
  'Saint Lucia',
  'Saint Vincent and the Grenadines',
  'San Marino',
  'Sao Tome and Principe',
  'Senegal',
  'Serbia',
  'Seychelles',
  'Sierra Leone',
  'Slovakia',
  'Slovenia',
  'Solomon Islands',
  'Somalia',
  'South Africa',
  'South Sudan',
  'Sudan',
  'Suriname',
  'Syria',
  'Tanzania',
  'Togo',
  'Trinidad and Tobago',
  'Tunisia',
  'Turkey',
  'Tuvalu',
  'Uganda',
  'Ukraine',
  'Uruguay',
  'Vanuatu',
  'Vatican',
  'Venezuela',
  'Zambia',
  'Zimbabwe',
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
  'Albania': 8,
  'Algeria': 12,
  'Andorra': 20,
  'Angola': 24,
  'Antigua and Barbuda': 28,
  'Argentina': 32,
  'Armenia': 51,
  'Azerbaijan': 31,
  'Bahamas': 44,
  'Barbados': 52,
  'Belarus': 112,
  'Belize': 84,
  'Benin': 204,
  'Bolivia': 68,
  'Bosnia and Herzegovina': 70,
  'Botswana': 72,
  'Brazil': 76,
  'Bulgaria': 100,
  'Burkina Faso': 854,
  'Burundi': 108,
  'Cabo Verde': 132,
  'Cameroon': 120,
  'Central African Republic': 140,
  'Chad': 148,
  'Chile': 152,
  'Colombia': 170,
  'Comoros': 174,
  'Croatia': 191,
  "Côte d'Ivoire": 384,
  'Cuba': 192,
  'Cyprus': 196,
  'Democratic Republic of the Congo': 180,
  'Djibouti': 262,
  'Dominica': 212,
  'Dominican Republic': 214,
  'Ecuador': 218,
  'Egypt': 818,
  'El Salvador': 222,
  'Equatorial Guinea': 226,
  'Eritrea': 232,
  'Estonia': 233,
  'Eswatini': 748,
  'Ethiopia': 231,
  'Gabon': 266,
  'Gambia': 270,
  'Georgia': 268,
  'Ghana': 288,
  'Greece': 300,
  'Grenada': 308,
  'Guinea': 324,
  'Guinea-Bissau': 624,
  'Guyana': 328,
  'Haiti': 332,
  'Honduras': 340,
  'Iceland': 352,
  'Jamaica': 388,
  'Kenya': 404,
  'Kiribati': 296,
  'Latvia': 428,
  'Lesotho': 426,
  'Liberia': 430,
  'Libya': 434,
  'Liechtenstein': 438,
  'Lithuania': 440,
  'Luxembourg': 442,
  'Macau': 446,
  'Madagascar': 450,
  'Malawi': 454,
  'Mali': 466,
  'Malta': 470,
  'Marshall Islands': 584,
  'Mauritania': 478,
  'Mauritius': 480,
  'Micronesia': 583,
  'Moldova': 498,
  'Monaco': 492,
  'Montenegro': 499,
  'Morocco': 504,
  'Mozambique': 508,
  'Namibia': 516,
  'Nauru': 520,
  'Nicaragua': 558,
  'Niger': 562,
  'Nigeria': 566,
  'North Macedonia': 807,
  'Palau': 585,
  'Papua New Guinea': 598,
  'Paraguay': 600,
  'Peru': 604,
  'Republic of the Congo': 178,
  'Romania': 642,
  'Russia': 643,
  'Rwanda': 646,
  'Saint Kitts and Nevis': 659,
  'Saint Lucia': 662,
  'Saint Vincent and the Grenadines': 670,
  'San Marino': 674,
  'Sao Tome and Principe': 678,
  'Senegal': 686,
  'Serbia': 688,
  'Seychelles': 690,
  'Sierra Leone': 694,
  'Slovakia': 703,
  'Slovenia': 705,
  'Solomon Islands': 90,
  'Somalia': 706,
  'South Africa': 710,
  'South Sudan': 728,
  'Sudan': 729,
  'Suriname': 740,
  'Syria': 760,
  'Tanzania': 834,
  'Togo': 768,
  'Trinidad and Tobago': 780,
  'Tunisia': 788,
  'Turkey': 792,
  'Tuvalu': 798,
  'Uganda': 800,
  'Ukraine': 804,
  'Uruguay': 858,
  'Vanuatu': 548,
  'Vatican': 336,
  'Venezuela': 862,
  'Zambia': 894,
  'Zimbabwe': 716,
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

  const fetchInit = {
    method: req.method,
    headers: {
      accept: 'text/csv, text/plain, */*;q=0.8',
      'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
    },
    cache: 'no-store',
  };

  let ures = null;
  let body = req.method === 'HEAD' ? null : '';
  try {
    for (const tabName of sheetTabFetchCandidates(sheet)) {
      const upstream =
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}` +
        `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
      const attempt = await fetch(upstream, fetchInit);
      if (!attempt.ok) {
        ures = attempt;
        continue;
      }
      if (req.method === 'HEAD') {
        ures = attempt;
        break;
      }
      const text = await attempt.text();
      if (isMarketFuelSheetCsv(text)) {
        ures = attempt;
        body = text;
        break;
      }
      ures = attempt;
    }
    if (!ures) {
      throw new Error('No upstream response');
    }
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

  // Warm KV with fresh copy for this country where mapping exists.
  if (kvKey && ures.ok && typeof body === 'string' && isMarketFuelSheetCsv(body)) {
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
