/**
 * GET /api/v1/prices            → snapshot for every supported country.
 * GET /api/v1/prices?country=XX → snapshot for one country (ISO 3166-1 alpha-2, case-insensitive).
 *
 * Edge runtime: fans out parallel `fetch()` calls to the same-origin `/api/sheet` and
 * `/api/my-fuel` proxies (both already keyed by the canonical `DEFAULT_SHEET_ID`) and
 * aggregates each country's latest publishable row(s) into the public `{ RON95, RON97, diesel }`
 * shape. See `api/_lib/v1-common.js` for the country registry, fuel-column mappings, and the
 * documented aggregation strategy.
 *
 * Response cache: `public, s-maxage=300, stale-while-revalidate=600` mirrors the upstream
 * proxy cache; the underlying `/api/sheet` fan-out is itself CDN-cached so warm callers see
 * near-zero origin work.
 */
import {
  COUNTRIES,
  COUNTRIES_BY_ISO2,
  jsonResponse,
  preflightResponse,
  fetchCountrySnapshot,
  publicCountryRecord,
  latestUpdatedAt,
} from '../_lib/v1-common.js';

export const config = { runtime: 'edge' };

const SUCCESS_CACHE = 'public, s-maxage=300, stale-while-revalidate=600';
const ERROR_CACHE = 'public, max-age=0, must-revalidate';

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': ERROR_CACHE });
  }

  const url = new URL(req.url);
  const filterRaw = (url.searchParams.get('country') || '').trim();
  const filter = filterRaw ? filterRaw.toUpperCase() : '';

  let targets;
  if (filter) {
    const c = COUNTRIES_BY_ISO2[filter];
    if (!c) {
      return jsonResponse(404, { error: 'country not found' }, { 'Cache-Control': ERROR_CACHE });
    }
    targets = [c];
  } else {
    targets = COUNTRIES;
  }

  const snapshots = await Promise.all(
    targets.map((c) => fetchCountrySnapshot(c, req.url).catch(() => null)),
  );

  const items = targets.map((c, i) => {
    const snap = snapshots[i];
    const record = publicCountryRecord(c, snap);
    if (!snap) record.error = 'upstream unavailable';
    return record;
  });

  const headers = {
    'Cache-Control': SUCCESS_CACHE,
    'Vary': 'Accept-Encoding',
    'X-PetrolPrice-Api': 'v1',
  };

  if (filter) {
    const it = items[0];
    return jsonResponse(200, {
      updated_at: it && it.updated_at ? it.updated_at : latestUpdatedAt([]),
      data: [it],
    }, headers);
  }

  return jsonResponse(200, {
    updated_at: latestUpdatedAt(items),
    data: items,
  }, headers);
}
