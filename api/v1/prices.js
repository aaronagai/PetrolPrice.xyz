/**
 * GET /api/v1/prices            → snapshot for every supported country.
 * GET /api/v1/prices?country=XX → snapshot for one country (ISO 3166-1 alpha-2, case-insensitive).
 *
 * Edge runtime. Fast path: read the cron-maintained KV bundle (`prices:all`, gzip-encoded —
 * see `api/_lib/bundle-kv.js`) once and aggregate every country's snapshot locally, so a cold
 * request costs one KV read instead of ~45 same-origin `/api/sheet` subrequests. Countries
 * missing from the bundle (and the no-KV case) fall back to the original `/api/sheet` /
 * `/api/my-fuel` fan-out. See `api/_lib/v1-common.js` for the country registry, fuel-column
 * mappings, and the documented aggregation strategy.
 */
import {
  COUNTRIES,
  COUNTRIES_BY_ISO2,
  jsonResponse,
  preflightResponse,
  fetchCountrySnapshot,
  snapshotFromSheetCsv,
  snapshotFromMyJson,
  publicCountryRecord,
  latestUpdatedAt,
} from '../_lib/v1-common.js';
import { kvGetBundle } from '../_lib/bundle-kv.js';
import { isUsableSheetCsv } from '../_lib/bundle-quality.js';
import { authenticateRequest, applyAuthHeaders } from '../_lib/api-auth.js';

export const config = { runtime: 'edge' };

/** Reads the same `prices:all` bundle; 3h CDN freshness so intraday sheet edits surface same-day, 24h stale-while-revalidate. */
const SUCCESS_CACHE = 'public, s-maxage=10800, stale-while-revalidate=86400';
const ERROR_CACHE = 'public, max-age=0, must-revalidate';

async function loadKvBundle() {
  try {
    const fresh = await kvGetBundle('prices:all');
    if (fresh && fresh.sheets) return fresh;
    const last = await kvGetBundle('prices:all:last');
    if (last && last.sheets) return last;
  } catch (_) {}
  return null;
}

/** Snapshot from the KV bundle, or null when the country's data isn't in it. */
function snapshotFromBundle(country, bundle) {
  if (!bundle) return null;
  try {
    if (country.source === 'my-fuel') {
      if (typeof bundle.my !== 'string' || bundle.my.trim().length < 20) return null;
      return snapshotFromMyJson(country, JSON.parse(bundle.my));
    }
    if (country.source === 'sheet') {
      const csv = bundle.sheets[country.sheet];
      if (!isUsableSheetCsv(csv)) return null;
      return snapshotFromSheetCsv(country, csv);
    }
  } catch (_) {}
  return null;
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': ERROR_CACHE });
  }

  const auth = await authenticateRequest(req);
  if (auth.response) return auth.response;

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

  const bundle = await loadKvBundle();
  const snapshots = await Promise.all(
    targets.map((c) => {
      const fromBundle = snapshotFromBundle(c, bundle);
      if (fromBundle) return fromBundle;
      return fetchCountrySnapshot(c, req.url).catch(() => null);
    }),
  );

  const items = targets.map((c, i) => {
    const snap = snapshots[i];
    const record = publicCountryRecord(c, snap);
    if (!snap) record.error = 'upstream unavailable';
    return record;
  });

  // A degraded response (rate-limited fan-out etc.) must not occupy the CDN
  // for 6h — cache it briefly so the next revalidation can heal it.
  const errCount = items.filter((it) => it.error).length;
  const degraded = errCount > Math.max(1, Math.floor(items.length / 10));

  const headers = applyAuthHeaders({
    'Cache-Control': degraded ? 'public, s-maxage=300, stale-while-revalidate=600' : SUCCESS_CACHE,
    'Vary': 'Accept-Encoding, Origin',
    'X-PetrolPrice-Api': 'v1',
    'X-PetrolPrice-Source': bundle ? 'kv-bundle' : 'fan-out',
  }, auth);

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
