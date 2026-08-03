import { kvReady } from './_lib/kv-rest.js';
import { kvGetBundle, kvSetBundle } from './_lib/bundle-kv.js';
import { fetchDashboardBundlePayload } from './_lib/bundle-fetch.js';
import { bundleSheetQuality, isBundleServeable, isRegistrySheetCsv, isUsableSheetCsv } from './_lib/bundle-quality.js';
import { summarizeBundle } from './_lib/bundle-summary.js';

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

/**
 * 3h edge freshness so intraday sheet edits propagate same-day; long SWR keeps
 * every region serving instantly while it revalidates in the background.
 *
 * `max-age` is for the browser, and it has to be stated: Vercel consumes
 * `s-maxage` for its own CDN and forwards a bare `public`, under which Chrome
 * re-downloaded the whole bundle on every single navigation. Ten minutes is
 * well inside the 3h refresh cycle, so nobody sees older prices than before.
 */
const SUCCESS_CACHE = 'public, max-age=600, s-maxage=10800, stale-while-revalidate=604800';

/**
 * `?tier=summary` trades history depth for a payload the dashboard can paint
 * from immediately (~50 KB on the wire against ~500 KB). Full is the default:
 * every other consumer — market page builds, MCP, the API — reads whole series.
 */
function wantsSummaryTier(req) {
  try {
    return new URL(req.url).searchParams.get('tier') === 'summary';
  } catch (_) {
    return false;
  }
}

function bundleForTier(bundle, summary) {
  return summary ? summarizeBundle(bundle) : bundle;
}

function jsonBundleResponse(bundle, extraHeaders) {
  return new Response(JSON.stringify(bundle), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': SUCCESS_CACHE,
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'home-bundle',
      'X-PetrolPrice-KV': kvReady() ? 'configured' : 'unconfigured',
      ...extraHeaders,
      ...corsHeaders(),
    },
  });
}

async function loadServeableKvBundle(key) {
  try {
    const cached = await kvGetBundle(key);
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
        'Cache-Control': SUCCESS_CACHE,
        'Vary': 'Accept-Encoding',
        'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
        ...corsHeaders(),
      },
    });
  }
  const q = bundleSheetQuality(bundle, SHEETS);
  const summary = wantsSummaryTier(req);
  return jsonBundleResponse(bundleForTier(bundle, summary), {
    'X-PetrolPrice-Proxy': proxyTag,
    'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
    'X-PetrolPrice-Tier': summary ? 'summary' : 'full',
  });
}

/** Prefer fresh KV; fall back to last-known-good (fresh exists whenever the cron is healthy). */
async function tryServeKvBundle(req) {
  const fresh = await loadServeableKvBundle('prices:all');
  if (fresh) return serveKvBundle(req, fresh, 'home-bundle-kv');
  const last = await loadServeableKvBundle('prices:all:last');
  if (last) return serveKvBundle(req, last, 'home-bundle-kv-last');
  return null;
}

async function storeBundleIfServeable(bundle) {
  const normalized = bundleWithRegistryAliases(bundle);
  if (!isBundleServeable(normalized, SHEETS)) return false;
  try {
    await kvSetBundle('prices:all', normalized, { ex: 3 * 60 * 60 });
    await kvSetBundle('prices:all:last', normalized);
    return true;
  } catch (_) {
    return false;
  }
}

async function refreshKvBundleInBackground() {
  try {
    const bundle = bundleWithRegistryAliases(await fetchDashboardBundlePayload(SHEETS));
    await storeBundleIfServeable(bundle);
  } catch (_) {
    // Best-effort; the cron remains the primary refresher.
  }
}

export default async function handler(req, ctx) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders() },
    });
  }

  const fresh = await loadServeableKvBundle('prices:all');
  if (fresh) return serveKvBundle(req, fresh, 'home-bundle-kv');

  // Fresh KV expired (cron missed a beat): serve last-known-good immediately
  // and rebuild in the background instead of blocking the user ~20s.
  const last = await loadServeableKvBundle('prices:all:last');
  if (last) {
    const refresh = refreshKvBundleInBackground();
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(refresh);
    return serveKvBundle(req, last, 'home-bundle-kv-last');
  }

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
        'Cache-Control': SUCCESS_CACHE,
        'Vary': 'Accept-Encoding',
        'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
        ...corsHeaders(),
      },
    });
  }

  const q = bundleSheetQuality(bundle, SHEETS);
  const summary = wantsSummaryTier(req);
  return jsonBundleResponse(bundleForTier(bundle, summary), {
    'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
    'X-PetrolPrice-Tier': summary ? 'summary' : 'full',
  });
}
