/**
 * GET /api/v1/history?country=GB[&grade=RON95][&from=YYYY-MM-DD][&to=YYYY-MM-DD]
 *
 * Historical retail fuel-price series for one market, per grade, per litre in the
 * market's own currency. This is the paid product: the depth returned is gated by the
 * caller's tier.
 *
 *   anonymous             → none (empty series + a nudge to connect MCP)
 *   Free                  → no keyed history access
 *   Starter               → 3 years   (TIERS.starter.historyDays)
 *   Pro                   → full archive, ~10 years (TIERS.pro.historyDays)
 *   Enterprise            → full
 *   first-party (our app) → none — see below
 *
 * **First-party does not unlock history.** `Origin` is only trustworthy from a browser;
 * any server can send `Origin: https://petrolprice.xyz` from curl, and until 2026-08-23
 * that returned the entire archive with `Cache-Control: public` — the whole paywall,
 * defeated by one header, and the privileged response was CDN-cacheable to boot.
 * Nothing on our own site calls this endpoint (market pages are built from the bundle at
 * build time, the dashboard uses /api/home-bundle), so the bypass guarded nothing.
 * Do not "restore" it: a first-party caller that genuinely needs depth should carry a key.
 *
 * Reuses the exact bundle → normalizedSheetRows/normalizedMyRows → historyCountrySeries
 * pipeline the forecast model uses, so the series matches what /prices reports for today
 * (including US gallon→litre and the Canada/Australia/NZ/SG/HK normalizations).
 */
import {
  COUNTRIES_BY_ISO2,
  jsonResponse,
  preflightResponse,
  normalizedSheetRows,
  normalizedMyRows,
  historyCountrySeries,
} from '../_lib/v1-common.js';
import { kvGetBundle } from '../_lib/bundle-kv.js';
import { isUsableSheetCsv } from '../_lib/bundle-quality.js';
import { authenticateRequest, applyAuthHeaders, TIERS } from '../_lib/api-auth.js';

export const config = { runtime: 'edge' };

const SUCCESS_CACHE = 'public, s-maxage=10800, stale-while-revalidate=86400';
const SOFT_CACHE = 'public, s-maxage=300, stale-while-revalidate=600';
const ERROR_CACHE = 'public, max-age=0, must-revalidate';
const DAY_MS = 86400000;
const DOCS = 'https://petrolprice.xyz/mcp';

async function loadKvBundle() {
  try {
    const fresh = await kvGetBundle('prices:all');
    if (fresh && fresh.sheets) return fresh;
    const last = await kvGetBundle('prices:all:last');
    if (last && last.sheets) return last;
  } catch (_) {}
  return null;
}

/**
 * History depth (days) the caller is entitled to — the paywall lever.
 *
 * Deliberately ignores `first-party`: a forgeable header must not unlock the paid
 * product (see the note at the top of this file).
 */
export function grantedHistoryDays(auth) {
  // KV down mid-request: fail open for a valid-looking key rather than punish a payer,
  // but only to the lower paid depth — a degraded read is not a free upgrade to Pro.
  if (auth.mode === 'keyed-degraded') return TIERS.starter.historyDays;
  const tier = auth.headers && auth.headers['X-PetrolPrice-Tier'];
  if (tier && TIERS[tier]) return TIERS[tier].historyDays;
  return 0; // anonymous and first-party stay closed; Free must arrive as a real credential.
}

function parseIsoMs(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return Number.isFinite(t) ? t : null;
}

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Parsed, normalized rows for a market from the KV bundle, or null. */
function rowsFromBundle(country, bundle) {
  if (!bundle) return null;
  try {
    if (country.source === 'sheet') {
      const csv = bundle.sheets ? bundle.sheets[country.sheet] : null;
      if (isUsableSheetCsv(csv)) return normalizedSheetRows(country, csv);
    } else if (country.source === 'my-fuel') {
      const my = bundle.my;
      if (typeof my === 'string' && my.trim().length >= 20) {
        return normalizedMyRows(country, JSON.parse(my));
      }
    }
  } catch (_) {}
  return null;
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method_not_allowed' }, { 'Cache-Control': ERROR_CACHE });
  }

  const auth = await authenticateRequest(req);
  if (auth.response) return auth.response;

  const url = new URL(req.url);
  const iso2 = (url.searchParams.get('country') || '').trim().toUpperCase();
  if (!iso2) {
    return jsonResponse(
      400,
      { error: 'missing_country', message: 'Pass ?country=<ISO 3166-1 alpha-2>, e.g. GB.', docs: DOCS },
      { 'Cache-Control': ERROR_CACHE },
    );
  }
  const country = COUNTRIES_BY_ISO2[iso2];
  if (!country) {
    return jsonResponse(404, { error: 'country_not_found', docs: DOCS }, { 'Cache-Control': ERROR_CACHE });
  }

  const gradeKeys = Object.keys(country.map || {});
  const gradeParam = (url.searchParams.get('grade') || '').trim();
  let grades = gradeKeys;
  if (gradeParam) {
    if (!gradeKeys.includes(gradeParam)) {
      return jsonResponse(
        400,
        {
          error: 'unknown_grade',
          message: `"${gradeParam}" is not a grade for ${country.name}. Available: ${gradeKeys.join(', ')}.`,
          docs: DOCS,
        },
        { 'Cache-Control': ERROR_CACHE },
      );
    }
    grades = [gradeParam];
  }

  const now = Date.now();
  const days = grantedHistoryDays(auth);
  const base = {
    country: country.name,
    country_code: country.iso2,
    currency: country.currency,
    history_days_granted: Number.isFinite(days) ? days : null, // null = full
  };

  const emptySeries = () => {
    const s = {};
    for (const g of grades) s[g] = [];
    return s;
  };

  // No history entitlement (anonymous / first-party) — return the shape, empty, with a nudge.
  if (days <= 0) {
    return jsonResponse(
      200,
      {
        ...base,
        notice: 'Historical data is available through MCP on the Free plan, or through paid API keys. See ' + DOCS,
        series: emptySeries(),
      },
      applyAuthHeaders(
        { 'Cache-Control': SUCCESS_CACHE, Vary: 'Accept-Encoding, Origin', 'X-PetrolPrice-Api': 'v1' },
        auth,
      ),
    );
  }

  const bundle = await loadKvBundle();
  const rows = rowsFromBundle(country, bundle);
  if (!rows) {
    return jsonResponse(
      200,
      { ...base, notice: 'Historical series is not available for this market via the API yet.', series: emptySeries() },
      applyAuthHeaders(
        { 'Cache-Control': SOFT_CACHE, Vary: 'Accept-Encoding, Origin', 'X-PetrolPrice-Api': 'v1' },
        auth,
      ),
    );
  }

  const entitlementStartMs = Number.isFinite(days) ? now - days * DAY_MS : -Infinity;
  const fromMs = parseIsoMs(url.searchParams.get('from'));
  const toMs = parseIsoMs(url.searchParams.get('to'));
  const windowStartMs = Math.max(entitlementStartMs, fromMs == null ? -Infinity : fromMs);
  const windowEndMs = toMs == null ? now : toMs;

  const series = {};
  let earliest = Infinity;
  let latest = -Infinity;
  for (const g of grades) {
    const clipped = [];
    for (const [t, v] of historyCountrySeries(country, rows, g)) {
      if (t < windowStartMs || t > windowEndMs) continue;
      clipped.push([isoDay(t), v]);
      if (t < earliest) earliest = t;
      if (t > latest) latest = t;
    }
    series[g] = clipped;
  }

  return jsonResponse(
    200,
    {
      ...base,
      from: Number.isFinite(earliest) ? isoDay(earliest) : null,
      to: Number.isFinite(latest) ? isoDay(latest) : null,
      series,
    },
    applyAuthHeaders(
      {
        'Cache-Control': SUCCESS_CACHE,
        Vary: 'Accept-Encoding, Origin',
        'X-PetrolPrice-Api': 'v1',
        'X-PetrolPrice-Source': 'kv-bundle',
      },
      auth,
    ),
  );
}
