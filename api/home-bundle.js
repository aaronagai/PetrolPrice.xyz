import { kvGet, kvSet } from './_lib/kv-rest.js';
import { fetchDashboardBundlePayload } from './_lib/bundle-fetch.js';
import { bundleSheetQuality, isBundleServeable, isRegistrySheetCsv, isUsableSheetCsv } from './_lib/bundle-quality.js';

/**
 * Aggregated home data bundle: one edge function that fans out to all
 * ~190 Google Sheets tabs + the Malaysia data.gov.my API in parallel and
 * returns a single JSON blob. Served at `/api/home-bundle`; legacy
 * `/api/dashboard-bundle` is rewritten to this route in vercel.json.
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
  'Guatemala', 'Costa Rica', 'Panama',
  'Australia',
  'UK', 'Ireland', 'France', 'Germany', 'Netherlands', 'Belgium', 'Switzerland',
  'Austria', 'Italy', 'Spain', 'Portugal',
  'New Zealand', 'Fiji', 'Samoa', 'Tonga',
  'Denmark', 'Norway', 'Sweden', 'Finland', 'Poland', 'Czechia', 'Hungary',
  'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Azerbaijan', 'Bahamas', 'Barbados', 'Belarus', 'Belize', 'Benin', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cameroon', 'Central African Republic', 'Chad', 'Chile', 'Colombia', 'Comoros', 'Croatia', "Côte d'Ivoire", 'Cuba', 'Cyprus', 'Democratic Republic of the Congo', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Gabon', 'Gambia', 'Georgia', 'Ghana', 'Greece', 'Grenada', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Iceland', 'Jamaica', 'Kenya', 'Kiribati', 'Latvia', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macau', 'Madagascar', 'Malawi', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Micronesia', 'Moldova', 'Monaco', 'Montenegro', 'Morocco', 'Mozambique', 'Namibia', 'Nauru', 'Nicaragua', 'Niger', 'Nigeria', 'North Macedonia', 'Palau', 'Papua New Guinea', 'Paraguay', 'Peru', 'Republic of the Congo', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'San Marino', 'Sao Tome and Principe', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Sudan', 'Sudan', 'Suriname', 'Syria', 'Tanzania', 'Togo', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Tuvalu', 'Uganda', 'Ukraine', 'Uruguay', 'Vanuatu', 'Vatican', 'Venezuela', 'Zambia', 'Zimbabwe',
  'overview',
];

/** Legacy bundle consumers still read `sheets.Currency`. */
function bundleWithRegistryAliases(bundle) {
  if (!bundle || !bundle.sheets) return bundle;
  const reg = bundle.sheets.overview || bundle.sheets.Overview;
  if (reg && !bundle.sheets.Currency) bundle.sheets.Currency = reg;
  if (reg && !bundle.sheets.Overviews) bundle.sheets.Overviews = reg;
  return bundle;
}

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
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'home-bundle',
      ...extraHeaders,
      ...corsHeaders(),
    },
  });
}

async function loadServeableKvBundle(key) {
  try {
    const cached = await kvGet(key);
    if (!cached || !isBundleServeable(cached, SHEETS)) return null;
    return bundleWithRegistryAliases(cached);
  } catch (_) {
    return null;
  }
}

function serveKvBundle(req, bundle, proxyTag) {
  if (req.method === 'HEAD') {
    const q = bundleSheetQuality(bundle, SHEETS);
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        'Vary': 'Accept-Encoding',
        'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
        ...corsHeaders(),
      },
    });
  }
  const q = bundleSheetQuality(bundle, SHEETS);
  return jsonBundleResponse(bundle, {
    'X-PetrolPrice-Proxy': proxyTag,
    'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
  });
}

/** Prefer fresh KV; fall back to last-known-good without a second round-trip. */
async function tryServeKvBundle(req) {
  const [fresh, last] = await Promise.all([
    loadServeableKvBundle('prices:all'),
    loadServeableKvBundle('prices:all:last'),
  ]);
  const bundle = fresh || last;
  if (!bundle) return null;
  return serveKvBundle(req, bundle, fresh ? 'home-bundle-kv' : 'home-bundle-kv-last');
}

async function storeBundleIfServeable(bundle) {
  const normalized = bundleWithRegistryAliases(bundle);
  if (!isBundleServeable(normalized, SHEETS)) return false;
  try {
    await kvSet('prices:all', normalized, { ex: 25 * 60 * 60 });
    await kvSet('prices:all:last', normalized);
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

  const fromKv = await tryServeKvBundle(req);
  if (fromKv) return fromKv;

  let bundle;
  try {
    bundle = bundleWithRegistryAliases(await fetchDashboardBundlePayload(SHEETS));
    await storeBundleIfServeable(bundle);
  } catch (_) {
    const fromLast = await tryServeKvBundle(req);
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
    const fromLast = await tryServeKvBundle(req);
    if (fromLast) return fromLast;

    const q = bundleSheetQuality(bundle, SHEETS);
    const currencyOk = isRegistrySheetCsv(bundle.sheets);
    const myOk = typeof bundle.my === 'string' && bundle.my.trim().length > 20;
    return new Response(
      JSON.stringify({
        error: 'Incomplete bundle from upstream',
        filled: q.filled,
        total: q.total,
        currencyOk,
        myOk,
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
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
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
